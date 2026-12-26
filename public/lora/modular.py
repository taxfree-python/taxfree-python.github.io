"""LoRA from scratch on modular arithmetic: learn a + b (mod 31), then teach a new operation.

One Transformer is pretrained on addition. From that single snapshot, independent copies learn
subtraction (a - b) or multiplication (a * b), both mod 31. Both tasks write their operation with
the same NEW token, so the vocabulary is the same for each; a copy only ever sees one of them.
Each task compares full fine-tuning, dense changes to the block matrices, LoRA at several ranks,
and training from the untrained initial weights ("scratch"). --seed sets the model and LoRA
initialization; the train/test split is the same for every seed.

Usage: uv run python modular.py [--seed N] [--out DIR] [--no-profile]
Needs one CUDA GPU and torch only. Writes to DIR (default: the current directory):
  results.json  metrics; within a task, add_* is addition and new_* is the task's operation
  L2_D64.pt     the pretrained state_dict on the CPU, saved before the stability check
  states.pt     plain Transformer state_dicts on the CPU, with LoRA merged into W
  timing.json   phase timings, unless --no-profile is given
Fails before any fine-tuning unless pretraining ends stable (see is_stable).
"""

import argparse
import json
import time
from contextlib import contextmanager
from pathlib import Path

import torch
import torch.nn.functional as F
from torch import nn
from torch.nn.utils import get_total_norm

P = 31
PLUS, NEW, EQUALS = P, P + 1, P + 2
LAYERS, D, HEADS, FF = 2, 64, 4, 128
LINEARS = ["q", "k", "v", "o", "up", "down"]  # per block: the matrices "dense" and LoRA change

TASKS = ["sub", "mul"]
DATA_SEED = 42  # fixes the train/test split, whatever --seed is
LR = 1e-3
PRETRAIN = {"weight_decay": 1.0, "steps": 5000,
            # LR until decay_start, linear to final_factor * LR at decay_end, then constant
            "lr_schedule": {"decay_start": 2500, "decay_end": 4500, "final_factor": 0.01}}
STABLE_EVALS = 6  # final pretraining evaluations that must all be perfect: 4500, 4600, ..., 5000
FINETUNE = {"weight_decay": 0.0, "steps": 2000}
RANKS = [1, 4, 16]
LORA_STD = 0.1
BLOCK = 100  # steps between evaluations
WARMUP = 5  # eager steps before the CUDA graph is captured; they count as training steps
MEMORY_FRACTION = 0.08


class Block(nn.Module):
    def __init__(self):
        super().__init__()
        self.norm1, self.norm2 = nn.LayerNorm(D), nn.LayerNorm(D)
        self.q, self.k, self.v, self.o = (nn.Linear(D, D, bias=False) for _ in range(4))
        self.up, self.down = nn.Linear(D, FF, bias=False), nn.Linear(FF, D, bias=False)

    def forward(self, h):
        n, t, _ = h.shape
        z = self.norm1(h)
        q, k, v = (f(z).view(n, t, HEADS, -1).transpose(1, 2) for f in (self.q, self.k, self.v))
        attended = F.scaled_dot_product_attention(q, k, v, is_causal=True)
        h = h + self.o(attended.transpose(1, 2).reshape(n, t, D))
        return h + self.down(F.relu(self.up(self.norm2(h))))


class Transformer(nn.Module):
    def __init__(self):
        super().__init__()
        self.tokens = nn.Embedding(P + 3, D)
        self.positions = nn.Parameter(torch.randn(4, D))
        self.blocks = nn.ModuleList(Block() for _ in range(LAYERS))
        self.norm = nn.LayerNorm(D)
        self.head = nn.Linear(D, P, bias=False)

    def forward(self, x):
        h = self.tokens(x) + self.positions
        for block in self.blocks:
            h = block(h)
        return self.head(self.norm(h[:, -1]))


class LoRALinear(nn.Module):
    """Frozen W plus a trainable B A, with scale s = 1."""

    def __init__(self, base, rank):
        super().__init__()
        self.base = base
        # Share the first r rows of the initial A across rank settings.
        rows = torch.randn(max(RANKS), base.in_features)
        self.A = nn.Parameter(LORA_STD * rows[:rank].cuda())
        self.B = nn.Parameter(torch.zeros(base.out_features, rank).cuda())

    def forward(self, x):
        return self.base(x) + F.linear(F.linear(x, self.A), self.B)


class Timeline:
    """CPU clock and CUDA events around each phase; the events are read once, at the end."""

    def __init__(self, enabled):
        self.enabled, self.records = enabled, []
        if enabled:
            torch.cuda.synchronize()
            self.origin = self.mark()
            self.origin_ns = time.monotonic_ns()

    @staticmethod
    def mark():
        event = torch.cuda.Event(enable_timing=True)
        event.record()
        return event

    @contextmanager
    def phase(self, condition, phase, first_step, last_step):
        if not self.enabled:
            yield
            return
        cpu_start, cuda_start = time.monotonic_ns(), self.mark()
        yield
        cuda_end, cpu_end = self.mark(), time.monotonic_ns()
        labels = {"condition": condition, "phase": phase,
                  "first_step": first_step, "last_step": last_step}
        self.records.append((labels, cpu_start, cpu_end, cuda_start, cuda_end))

    def save(self, path):
        torch.cuda.synchronize()
        rows = [
            labels | {
                "cpu_start_ms": (cpu_start - self.origin_ns) / 1e6,
                "cpu_end_ms": (cpu_end - self.origin_ns) / 1e6,
                "cuda_start_ms": self.origin.elapsed_time(cuda_start),
                "cuda_end_ms": self.origin.elapsed_time(cuda_end),
            }
            for labels, cpu_start, cpu_end, cuda_start, cuda_end in self.records
        ]
        path.write_text(json.dumps(rows, indent=1))


def make_data():
    """All P * P ordered pairs per operation, and one split of the pairs shared by all three."""
    a, b = torch.cartesian_prod(torch.arange(P), torch.arange(P)).unbind(1)
    equals = torch.full_like(a, EQUALS)
    plus, new = (torch.stack([a, torch.full_like(a, op), b, equals], 1).cuda() for op in (PLUS, NEW))
    data = {
        "add": (plus, ((a + b) % P).cuda()),
        "sub": (new, ((a - b) % P).cuda()),
        "mul": (new, ((a * b) % P).cuda()),
    }
    order = torch.randperm(P * P, generator=torch.Generator().manual_seed(DATA_SEED)).cuda()
    n_train = int(0.8 * P * P)
    return data, {"train": order[:n_train], "test": order[n_train:]}


@torch.no_grad()
def evaluate(model, data, split):
    keys, values = [], []
    for op, (x, y) in data.items():
        logits = model(x)
        loss = F.cross_entropy(logits, y, reduction="none")
        correct = (logits.argmax(-1) == y).float()
        for name, rows in split.items():
            keys += [f"{op}_{name}_loss", f"{op}_{name}_acc"]
            values += [loss[rows].mean(), correct[rows].mean()]
    return dict(zip(keys, torch.stack(values).tolist()))


def summary(metrics):
    return "  ".join(f"{k[:-4]} {metrics[k]:6.1%}" for k in metrics if k.endswith("_acc"))


def scheduled_lr(schedule, step):
    start, end = schedule["decay_start"], schedule["decay_end"]
    progress = min(max((step - start) / (end - start), 0.0), 1.0)
    return LR * (1 - progress * (1 - schedule["final_factor"]))


def train(name, model, op, max_steps, weight_decay, data, split, timeline, lr_schedule=None):
    """Full-batch AdamW on one operation. Returns the history and early gradient norms (LoRA only).

    Steps 1..WARMUP run eagerly. One more step is then captured as a CUDA graph; capturing records
    the kernels without running them, so every later step is exactly one replay.

    With lr_schedule, the learning rate is a GPU scalar that the graph reads at each replay. It is
    set once before each block of BLOCK steps, to the schedule value at the end of that block.
    """
    x, y = (tensor[split["train"]] for tensor in data[op])
    params = [p for p in model.parameters() if p.requires_grad]
    lr = LR if lr_schedule is None else torch.tensor(LR, device="cuda")
    optimizer = torch.optim.AdamW(params, lr=lr, weight_decay=weight_decay, fused=True, capturable=True)
    lora = [m for m in model.modules() if isinstance(m, LoRALinear)]
    history, grad_norms = [{"step": 0} | evaluate(model, data, split)], []

    def step():
        F.cross_entropy(model(x), y).backward()
        optimizer.step()

    with timeline.phase(name, "warmup", 1, WARMUP):
        for i in range(1, WARMUP + 1):
            optimizer.zero_grad(set_to_none=True)
            step()
            if lora and i <= 2:  # AdamW leaves .grad untouched, so this is the gradient of step i
                grad_norms.append({"step": i,
                                   "A": get_total_norm([m.A.grad for m in lora]).item(),
                                   "B": get_total_norm([m.B.grad for m in lora]).item()})

    with timeline.phase(name, "capture", WARMUP, WARMUP):
        optimizer.zero_grad(set_to_none=True)  # the graph then writes gradients, not accumulates
        graph = torch.cuda.CUDAGraph()
        with torch.cuda.graph(graph):
            step()

    done = WARMUP
    for end in range(BLOCK, max_steps + 1, BLOCK):
        if lr_schedule is not None:
            lr.fill_(scheduled_lr(lr_schedule, end))
        with timeline.phase(name, "train", done + 1, end):
            for _ in range(end - done):
                graph.replay()
        done = end
        with timeline.phase(name, "eval", end, end):
            history.append({"step": end} | evaluate(model, data, split))
        if end % 500 == 0:
            print(f"{name:12s} {end:5d}  {summary(history[-1])}", flush=True)
    assert optimizer.state[params[0]]["step"].item() == max_steps
    return history, grad_norms


def is_stable(history, split):
    """Whether all addition pairs, train and test, are correct at each of the last STABLE_EVALS evals.

    Accuracies are turned back into counts, because a fp32 mean of ones need not be exactly 1.
    """
    return all(round(row[f"add_{name}_acc"] * len(rows)) == len(rows)
               for row in history[-STABLE_EVALS:] for name, rows in split.items())


def pretrain(name, model, data, split, timeline):
    """Train model on addition and rescale its NEW embedding. Returns the history and is_stable."""
    history, _ = train(name, model, "add", PRETRAIN["steps"], PRETRAIN["weight_decay"],
                       data, split, timeline, PRETRAIN["lr_schedule"])
    # The unused NEW embedding only saw weight decay. Match the norm of plus.
    with torch.no_grad():
        tokens = model.tokens.weight
        tokens[NEW].mul_(tokens[PLUS].norm() / tokens[NEW].norm())
    stable = is_stable(history, split)
    print(f"{name}: stable {stable}", flush=True)
    return history, stable


def build(start, condition, rank, seed):
    """A model loaded from start, with the parameters of one condition left trainable."""
    model = Transformer().cuda()
    model.load_state_dict(start)
    if condition == "full":
        return model
    model.requires_grad_(False)
    torch.manual_seed(seed)  # the initial A does not depend on the conditions run before
    for block in model.blocks:
        for name in LINEARS:
            linear = getattr(block, name)
            if condition == "dense":
                linear.weight.requires_grad_(True)
            else:
                setattr(block, name, LoRALinear(linear, rank))
    return model


def cpu_copy(state):
    return {k: v.detach().cpu().clone() for k, v in state.items()}


@torch.no_grad()
def plain_state(model, start):
    """The state_dict of model as a plain Transformer: each LoRALinear becomes W + B A in fp32.

    B A is computed in fp64 and rounded once, because the matmul precision set in main() lets fp32
    products run in TF32.
    """
    lora = {name: m for name, m in model.named_modules() if isinstance(m, LoRALinear)}
    if not lora:
        return cpu_copy(model.state_dict())
    merged = {f"{name}.weight": (m.base.weight.double() + m.B.double() @ m.A.double()).float()
              for name, m in lora.items()}
    return cpu_copy(start | merged)  # LoRA leaves every other parameter at its start value


@torch.no_grad()
def truncate_dense(dense, start, data, split):
    """Replace each dense change W - W0 by its best rank-r approximation and evaluate again."""
    model = Transformer().cuda()
    model.load_state_dict(start)
    keys = [f"blocks.{i}.{name}.weight" for i in range(LAYERS) for name in LINEARS]
    trained, weights = dict(dense.named_parameters()), dict(model.named_parameters())
    svds = {k: torch.linalg.svd(trained[k] - start[k], full_matrices=False) for k in keys}
    total = sum(S.square().sum() for _, S, _ in svds.values())
    rows = []
    for r in RANKS:
        for k, (U, S, Vh) in svds.items():
            weights[k].copy_(start[k] + (U[:, :r] * S[:r]) @ Vh[:r])
        kept = sum(S[:r].square().sum() for _, S, _ in svds.values())
        rows.append({"rank": r, "squared_frobenius_retained": (kept / total).item()}
                    | evaluate(model, data, split))
        print(f"dense->r{r:<3d} kept {rows[-1]['squared_frobenius_retained']:.1%}  {summary(rows[-1])}",
              flush=True)
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", type=Path, default=Path("."))
    parser.add_argument("--no-profile", action="store_true")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    torch.cuda.set_per_process_memory_fraction(MEMORY_FRACTION)
    torch.set_float32_matmul_precision("high")
    torch.manual_seed(args.seed)
    timeline = Timeline(not args.no_profile)
    data, split = make_data()
    model = Transformer().cuda()
    initial = {k: v.detach().clone() for k, v in model.state_dict().items()}

    results = {
        "seed": args.seed,
        "config": {
            "p": P, "layers": LAYERS, "d": D, "heads": HEADS, "ff": FF, "data_seed": DATA_SEED,
            "lr": LR, "pretrain": PRETRAIN, "finetune": FINETUNE, "ranks": RANKS,
            "lora_std": LORA_STD, "lora_scale": 1, "linears": LINEARS, "eval_every": BLOCK,
            "warmup_steps": WARMUP, "memory_fraction": MEMORY_FRACTION, "profiled": timeline.enabled,
        },
        "versions": {"torch": torch.__version__, "cuda": torch.version.cuda,
                     "gpu": torch.cuda.get_device_name()},
        "counts": {"train_pairs": len(split["train"]), "test_pairs": len(split["test"]),
                   "model_parameters": sum(p.numel() for p in model.parameters())},
        "tasks": {},
    }

    def save():
        results["gpu_peak_bytes"] = {"allocated": torch.cuda.max_memory_allocated(),
                                     "reserved": torch.cuda.max_memory_reserved()}
        (args.out / "results.json").write_text(json.dumps(results, indent=1))

    history, stable = pretrain("pretrain", model, data, split, timeline)
    start = {k: v.detach().clone() for k, v in model.state_dict().items()}
    results["pretrain"] = {"steps": history[-1]["step"], "stable": stable, "history": history}
    save()
    states = {"initial": cpu_copy(initial), "pretrain": cpu_copy(start)}
    torch.save(states["pretrain"], args.out / f"L{LAYERS}_D{D}.pt")
    if not stable:
        if timeline.enabled:
            timeline.save(args.out / "timing.json")
        raise RuntimeError("pretraining is not stable; no fine-tuning was run")

    conditions = [("full", start, "full", None), ("dense", start, "dense", None)]
    conditions += [(f"lora_r{r}", start, "lora", r) for r in RANKS]
    conditions += [("scratch", initial, "full", None)]
    for task in TASKS:
        task_data = {"add": data["add"], "new": data[task]}
        baseline = evaluate(build(start, "full", None, args.seed), task_data, split)
        task_results = {"baseline": baseline, "conditions": {}}
        results["tasks"][task] = task_results
        print(f"{task} baseline: {summary(baseline)}", flush=True)

        for name, weights, condition, rank in conditions:
            label = f"{task}_{name}"
            model = build(weights, condition, rank, args.seed)
            history, grad_norms = train(label, model, "new", FINETUNE["steps"], FINETUNE["weight_decay"],
                                        task_data, split, timeline)
            result = {"trainable_parameters": sum(p.numel() for p in model.parameters() if p.requires_grad),
                      "steps": history[-1]["step"], "history": history}
            if rank == 4:
                result["grad_norms"] = grad_norms
            task_results["conditions"][name] = result
            if name in ("full", "lora_r4"):
                states[label] = plain_state(model, weights)
            if condition == "dense":
                with timeline.phase(label, "svd", result["steps"], result["steps"]):
                    task_results["dense_truncated"] = truncate_dense(model, start, task_data, split)
            save()

    torch.save(states, args.out / "states.pt")
    if timeline.enabled:
        timeline.save(args.out / "timing.json")
    print(f"done, peak allocated {results['gpu_peak_bytes']['allocated'] / 2**20:.0f} MiB", flush=True)


if __name__ == "__main__":
    main()
