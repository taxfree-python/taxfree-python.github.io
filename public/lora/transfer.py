"""Transfer from a+b to a-b / a*b (mod 97) with the Transformer of Rupawheatly/Grok d89011c.

Runs the pinned notebook's own training loop. Scratch add writes state.pt, which the
other methods load with --source. Outputs go to the current directory.
"""
import argparse
import hashlib
import json
from pathlib import Path
import time
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.nn.utils import parametrize

NOTEBOOK = Path(__file__).with_name("Exp_Mod_Multiplication.ipynb")
SHA256 = "f97c62eaffe1f1c50323982ab4f5e1b13fe9797327fd0d8b20d95ffc5e390824"
RANKS = {"r1": 1, "r4": 4, "r16": 16}
THRESHOLD = 0.99
EXTRA = 5  # measurements after the first test crossing


def stable(history):
    last = history[-(EXTRA + 1):]
    return len(last) == EXTRA + 1 and all(min(h["train"], h["test"]) >= THRESHOLD for h in last)


class Recorder:
    """Hooks called from the patched notebook loop."""

    def __init__(self, steps, log_every, profile=False, fixed=False):
        self.fixed = fixed
        self.steps, self.log_every, self.profile = steps, log_every, profile
        self.start = time.perf_counter()
        self.clock, self.events, self.last_step = {}, [], -1

    def mark(self, phase):
        self.clock[phase] = time.perf_counter()
        if self.profile:
            event = torch.cuda.Event(enable_timing=True)
            event.record()
            self.events.append((phase, (self.clock[phase] - self.start) * 1000, event))

    def initial(self, model, tx, ty, vx, vy):
        """Measure before any update, on the uncompiled module so torch.compile sees only the loop."""
        model = model._orig_mod
        params = list(model.parameters())
        with torch.no_grad():
            loss = F.cross_entropy(model(tx), ty).item()
            norm = (sum(p.pow(2).sum() for p in params) / sum(p.numel() for p in params)).sqrt().item()
            model.eval()
            with torch.amp.autocast("cuda"):
                train, test = ((model(x).argmax(-1) == y).float().mean().item() for x, y in ((tx, ty), (vx, vy)))
            model.train()
        self.first = dict(updates=0, train=train, test=test, weight_norm=norm, loss=loss)
        self.trainable = {n: p.numel() for n, p in model.named_parameters() if p.requires_grad}
        self.total = sum(p.numel() for p in params)
        print("initial", self.first, "trainable", sum(self.trainable.values()), "/", self.total, flush=True)

    def save(self, history, loss, model):
        """Complete the newest measurement; loss is the training loss just before its last update."""
        row = history[-1]
        train_s = self.clock["eval"] - self.clock["train"]
        row.update(updates=row["step"] + 12, loss=loss.item(), train_s=train_s,
                   eval_s=time.perf_counter() - self.clock["eval"],
                   steps_per_s=(row["step"] - self.last_step) / train_s,
                   elapsed_s=time.perf_counter() - self.start,
                   peak_allocated=torch.cuda.max_memory_allocated())
        self.last_step = row["step"]
        if not self.fixed and min(row["train"], row["test"]) >= THRESHOLD and not hasattr(self, "checkpoint"):
            self.checkpoint = row["step"]
            torch.save(dict(task="add", method="scratch", seed=self.seed, history=history,
                            state={k: v.cpu() for k, v in model._orig_mod.state_dict().items()}), "state.pt")
        Path("history.json").write_text(json.dumps([self.first, *history]))
        print("measurement", row, flush=True)

    def stop(self, step, first_test):
        """End on a measurement: EXTRA after the crossing, or the last one within the cap."""
        crossed = hasattr(self, "checkpoint") and step >= self.checkpoint + EXTRA * self.log_every
        return (crossed and not self.fixed) or step + self.log_every >= self.steps


def load_notebook():
    """Execute the verified setup cell plus the Transformer/AdamW factories; return their namespace."""
    raw = NOTEBOOK.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SHA256:
        raise ValueError("Expected Exp_Mod_Multiplication.ipynb at d89011c")
    cells = json.loads(raw)["cells"]
    setup, h2 = ("".join(cells[i]["source"]) for i in (1, 2))
    for old, new in [
        (", pandas as pd", ""),
        ("import matplotlib.pyplot as plt, warnings", "import warnings"),
        ("    model.train()\n\n    # Static",
         '    rec.initial(model, tx, ty, vx, vy)\n    rec.mark("warmup")\n    model.train()\n\n    # Static'),
        ("    # Capture graph:", '    rec.mark("capture")\n    # Capture graph:'),
        ("    for step in range(steps):", '    rec.mark("train")\n    for step in range(steps):'),
        ("            model.eval()", '            rec.mark("eval")\n            model.eval()'),
        ("            if T_train is None", '            rec.save(history, loss_g, model)\n            rec.mark("train")\n            if T_train is None'),
        ('f"delay={T_test-T_train} wn={wn:.4f} "', 'f"wn={wn:.4f} "'),  # T_train may still be None
        ("                break\n", ""),
        ("            if step % (log_every*10) == 0:",
         "            if rec.stop(step, T_test): break\n            if step % (log_every*10) == 0:"),
    ]:
        assert setup.count(old) == 1, old
        setup = setup.replace(old, new)
    factories = h2[h2.index("for arch, mf, of in ["):h2.index('    print(f"\\n  {arch}')]
    nb = {}
    exec(compile(setup + "\n" + factories + '    if arch == "Transformer": break\n', "notebook", "exec"), nb)
    assert nb["arch"] == "Transformer"
    make_data = nb["make_data"]

    def with_sub(seed=0, op="add"):
        if op != "sub":
            return make_data(seed, op)
        return tuple((x, (x[:, 0] - x[:, 1]) % nb["P"]) for x, _ in make_data(seed, "add"))

    nb["make_data"] = with_sub
    return nb


class LoRA(nn.Module):
    """weight + B @ A (scale 1), independently for each of `groups` row blocks."""

    def __init__(self, weight, rank, groups=1):
        super().__init__()
        rows, cols = weight.shape
        self.A = nn.Parameter(weight.new_empty(groups, rank, cols).uniform_(-cols ** -0.5, cols ** -0.5))
        self.B = nn.Parameter(weight.new_zeros(groups, rows // groups, rank))

    def forward(self, weight):
        return weight + (self.B @ self.A).reshape(weight.shape)


def add_lora(model, rank):
    """Freeze everything, then adapt Q, K, V, O and both FFN weights of the single encoder layer."""
    model.requires_grad_(False)
    layer, = model.transformer.layers
    for module, name, groups in [(layer.self_attn, "in_proj_weight", 3), (layer.self_attn.out_proj, "weight", 1),
                                 (layer.linear1, "weight", 1), (layer.linear2, "weight", 1)]:
        parametrize.register_parametrization(module, name, LoRA(getattr(module, name).detach(), rank, groups))
    return model


def load_source(path):
    source = torch.load(path, map_location="cpu", weights_only=True)
    assert source["task"] == "add" and source["method"] == "scratch"
    assert min(source["history"][-1][s] for s in ("train","test")) >= THRESHOLD
    return source


def build(model, method, source):
    if method != "scratch":
        model.load_state_dict(source["state"])
    return add_lora(model, RANKS[method]) if method in RANKS else model


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, choices=range(5), required=True)
    parser.add_argument("--task", choices=["add", "sub", "mul"], required=True)
    parser.add_argument("--method", choices=["scratch", "full", *RANKS], required=True)
    parser.add_argument("--source", type=Path, help="first scratch add measurement with train and test >=0.99")
    parser.add_argument("--steps", type=int, default=600_000)
    parser.add_argument("--profile", action="store_true")
    args = parser.parse_args()
    if (args.source is None) != (args.method == "scratch"):
        parser.error("--source is required for, and only for, non-scratch methods")
    source = load_source(args.source) if args.source else None
    if source and source["seed"] != args.seed:
        parser.error("source and target seed must match")
    torch.cuda.set_per_process_memory_fraction(0.08)
    nb = load_notebook()
    rec = nb["rec"] = Recorder(args.steps, nb["LOG_EVERY"], args.profile, fixed=args.task != "add")
    rec.seed = args.seed
    rec.mark("setup")
    r = nb["run_config"]("Transformer", lambda: build(nb["mf"](), args.method, source), nb["of"],
                         seed=args.seed, steps=args.steps, op=args.task)
    rec.mark("end")
    torch.cuda.synchronize()
    wall = time.perf_counter() - rec.start
    del r["model"]
    history = r["history"]
    if args.task == "add":
        r["checkpoint"] = rec.checkpoint
    crossed = r["T_train"] is not None and r["T_test"] is not None
    r.update(task=args.task, method=args.method, initial=rec.first, final=history[-1], stable=stable(history),
             delay=r["T_test"] - r["T_train"] if crossed else None,
             trainable=sum(rec.trainable.values()), trainable_by_name=rec.trainable, total_params=rec.total,
             source=source and dict(path=str(args.source), seed=source["seed"],
                                    sha256=hashlib.sha256(args.source.read_bytes()).hexdigest()),
             notebook_sha256=SHA256, torch=torch.__version__, cuda=torch.version.cuda,
             gpu=torch.cuda.get_device_name(), cap=args.steps, profiled=args.profile,
             peak_allocated=torch.cuda.max_memory_allocated(), wall=wall)
    Path("results.json").write_text(json.dumps(r, indent=2))
    if args.profile:
        origin = rec.events[0][2]
        rows = [dict(condition=f"{args.task}-{args.method}", phase=phase, cpu_start_ms=a, cpu_end_ms=b,
                     cuda_start_ms=origin.elapsed_time(e), cuda_end_ms=origin.elapsed_time(f))
                for (phase, a, e), (_, b, f) in zip(rec.events, rec.events[1:])]
        Path("timing.json").write_text(json.dumps(rows))
    print({k: v for k, v in r.items() if k != "history"})


if __name__ == "__main__":
    main()
