"""LoRA from scratch on modular arithmetic: learn a + b (mod 31), then teach a - b (mod 31).

Usage: uv run python modular.py [--out DIR] [--no-profile]
Needs one CUDA GPU and torch only. Writes results.json and, unless --no-profile is given,
timing.json to DIR (default: the current directory).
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
PLUS, MINUS, EQUALS = P, P + 1, P + 2
LAYERS, D, HEADS, FF = 2, 64, 4, 128
LINEARS = ["q", "k", "v", "o", "up", "down"]  # per block: the matrices "dense" and LoRA change

SEED = 42
LR = 1e-3
PRETRAIN = {"weight_decay": 1.0, "steps": 5000}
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
    """All P * P ordered pairs per operation, and one split of the pairs shared by both."""
    a, b = torch.cartesian_prod(torch.arange(P), torch.arange(P)).unbind(1)
    equals = torch.full_like(a, EQUALS)
    data = {
        "add": (torch.stack([a, torch.full_like(a, PLUS), b, equals], 1).cuda(), ((a + b) % P).cuda()),
        "sub": (torch.stack([a, torch.full_like(a, MINUS), b, equals], 1).cuda(), ((a - b) % P).cuda()),
    }
    order = torch.randperm(P * P, generator=torch.Generator().manual_seed(SEED)).cuda()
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


def train(name, model, op, max_steps, weight_decay, data, split, timeline):
    """Full-batch AdamW on one operation. Returns the history and early gradient norms (LoRA only).

    Steps 1..WARMUP run eagerly. One more step is then captured as a CUDA graph; capturing records
    the kernels without running them, so every later step is exactly one replay.
    """
    x, y = (tensor[split["train"]] for tensor in data[op])
    params = [p for p in model.parameters() if p.requires_grad]
    optimizer = torch.optim.AdamW(params, lr=LR, weight_decay=weight_decay, fused=True, capturable=True)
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
        with timeline.phase(name, "train", done + 1, end):
            for _ in range(end - done):
                graph.replay()
        done = end
        with timeline.phase(name, "eval", end, end):
            history.append({"step": end} | evaluate(model, data, split))
        if end % 500 == 0:
            print(f"{name:10s} {end:5d}  {summary(history[-1])}", flush=True)
    assert optimizer.state[params[0]]["step"].item() == max_steps
    return history, grad_norms


def build(start, condition, rank=None):
    """The pretrained model with the parameters of one condition left trainable."""
    model = Transformer().cuda()
    model.load_state_dict(start)
    if condition == "full":
        return model
    model.requires_grad_(False)
    torch.manual_seed(SEED)
    for block in model.blocks:
        for name in LINEARS:
            linear = getattr(block, name)
            if condition == "dense":
                linear.weight.requires_grad_(True)
            else:
                setattr(block, name, LoRALinear(linear, rank))
    return model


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
    parser.add_argument("--out", type=Path, default=Path("."))
    parser.add_argument("--no-profile", action="store_true")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    torch.cuda.set_per_process_memory_fraction(MEMORY_FRACTION)
    torch.set_float32_matmul_precision("high")
    torch.manual_seed(SEED)
    timeline = Timeline(not args.no_profile)
    data, split = make_data()
    model = Transformer().cuda()

    results = {
        "config": {
            "p": P, "layers": LAYERS, "d": D, "heads": HEADS, "ff": FF, "seed": SEED, "lr": LR,
            "pretrain": PRETRAIN, "finetune": FINETUNE, "ranks": RANKS, "lora_std": LORA_STD,
            "lora_scale": 1, "linears": LINEARS, "eval_every": BLOCK, "warmup_steps": WARMUP,
            "memory_fraction": MEMORY_FRACTION, "profiled": timeline.enabled,
        },
        "versions": {"torch": torch.__version__, "cuda": torch.version.cuda,
                     "gpu": torch.cuda.get_device_name()},
        "counts": {"train_pairs": len(split["train"]), "test_pairs": len(split["test"]),
                   "model_parameters": sum(p.numel() for p in model.parameters())},
        "conditions": {},
    }

    def save():
        results["gpu_peak_bytes"] = {"allocated": torch.cuda.max_memory_allocated(),
                                     "reserved": torch.cuda.max_memory_reserved()}
        (args.out / "results.json").write_text(json.dumps(results, indent=1))

    history, _ = train("pretrain", model, "add", PRETRAIN["steps"], PRETRAIN["weight_decay"],
                        data, split, timeline)
    # The unused minus embedding only saw weight decay. Match the norm of plus.
    with torch.no_grad():
        tokens = model.tokens.weight
        tokens[MINUS].mul_(tokens[PLUS].norm() / tokens[MINUS].norm())
    start = {k: v.detach().clone() for k, v in model.state_dict().items()}
    results["pretrain"] = {"steps": history[-1]["step"], "history": history}
    results["baseline"] = evaluate(model, data, split)
    save()
    print(f"baseline after {history[-1]['step']} steps: {summary(results['baseline'])}", flush=True)

    conditions = [("full", "full", None), ("dense", "dense", None)]
    conditions += [(f"lora_r{r}", "lora", r) for r in RANKS]
    for name, condition, rank in conditions:
        model = build(start, condition, rank)
        history, grad_norms = train(name, model, "sub", FINETUNE["steps"], FINETUNE["weight_decay"],
                                    data, split, timeline)
        result = {"trainable_parameters": sum(p.numel() for p in model.parameters() if p.requires_grad),
                  "steps": history[-1]["step"], "history": history}
        if rank == 4:
            result["grad_norms"] = grad_norms
        results["conditions"][name] = result
        if condition == "dense":
            with timeline.phase(name, "svd", result["steps"], result["steps"]):
                results["dense_truncated"] = truncate_dense(model, start, data, split)
        save()

    if timeline.enabled:
        timeline.save(args.out / "timing.json")
    print(f"done, peak allocated {results['gpu_peak_bytes']['allocated'] / 2**20:.0f} MiB", flush=True)


if __name__ == "__main__":
    main()
