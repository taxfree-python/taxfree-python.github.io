"""Depth and width diagnostic for modular.py: pretrain on a + b, then fully fine-tune on a * b (mod 31).

Data, split, initialization, training routine and hyperparameters come from modular.py; only the
architecture changes. The first architecture is the one in modular.py, and it also fine-tunes with
weight decay 1 from the same pretrained snapshot. All architectures are pretrained first, and nothing
is fine-tuned unless every one of them ends stable (see is_stable in modular.py).

Usage: uv run python depth.py [--seed N] [--pretrain-only] --out DIR
--pretrain-only stops after pretraining and records stability without failing on it.
Needs one CUDA GPU and torch only. Writes to DIR as each architecture finishes a phase:
  results.json  parameter counts, correct counts, stability, histories and peak memory
  timing.json   phase timings, with conditions named <architecture>/<run>
  L*_D*.pt      the pretrained state_dict of each architecture, on the CPU
"""

import argparse
import gc
import json
from pathlib import Path

import torch

import modular as m

ARCHITECTURES = [(2, 64, 128, 4), (4, 64, 128, 4), (2, 92, 184, 4)]  # layers, width, FF, heads


def make_groups(split):
    """Pair indices to count over. A test pair (a, b) is "seen" if (b, a) is a training pair.

    A test pair with a = b is its own reverse, so it is unseen.
    """
    test = split["test"]
    a, b = test // m.P, test % m.P
    in_train = torch.zeros(m.P * m.P, dtype=torch.bool, device="cuda")
    in_train[split["train"]] = True
    seen = in_train[b * m.P + a]
    return {
        "train": split["train"],
        "test": test,
        "test_reverse_seen": test[seen],
        "test_reverse_unseen": test[~seen],
        "test_reverse_unseen_nonzero": test[~seen & (a != 0) & (b != 0)],
    }


@torch.no_grad()
def count_correct(model, xy, groups):
    x, y = xy
    correct = model(x).argmax(-1) == y
    counts = torch.stack([correct[rows].sum() for rows in groups.values()]).tolist()
    return {name: {"correct": count, "total": len(rows)}
            for (name, rows), count in zip(groups.items(), counts)}


def show(label, counts):
    cells = "  ".join(f"{name} {c['correct']}/{c['total']}" for name, c in counts.items())
    print(f"{label}: {cells}", flush=True)


def select(architecture):
    """Set the architecture in modular's globals and restart the peak-memory measurement."""
    m.LAYERS, m.D, m.FF, m.HEADS = architecture
    gc.collect()  # release the previous model before measuring this one's peak
    torch.cuda.reset_peak_memory_stats()
    return f"L{m.LAYERS}_D{m.D}"


def pretrain(name, seed, data, split, groups, timeline):
    """Pretrain the selected architecture. Returns its result and its state_dict on the CPU."""
    torch.manual_seed(seed)
    model = m.Transformer().cuda()
    result = {"layers": m.LAYERS, "d": m.D, "ff": m.FF, "heads": m.HEADS,
              "parameters": sum(p.numel() for p in model.parameters())}
    print(f"{name}: {result['parameters']} parameters", flush=True)

    history, stable = m.pretrain(f"{name}/pretrain", model, data, split, timeline)
    result["pretrain"] = {"weight_decay": m.PRETRAIN["weight_decay"], "stable": stable,
                          "add_counts": count_correct(model, data["add"], groups), "history": history}
    show(f"{name}/pretrain add", result["pretrain"]["add_counts"])
    return result, m.cpu_copy(model.state_dict())


def finetune(name, start, weight_decays, seed, data, split, groups, timeline):
    """Fully fine-tune one copy of start on multiplication per weight decay."""
    task_data = {"add": data["add"], "new": data["mul"]}
    results = {}
    for weight_decay in weight_decays:
        label = f"{name}/mul_wd{weight_decay:g}"
        model = m.build(start, "full", None, seed)
        history, _ = m.train(label, model, "new", m.FINETUNE["steps"], weight_decay,
                             task_data, split, timeline)
        counts = count_correct(model, task_data["new"], groups)
        results[f"wd{weight_decay:g}"] = {"weight_decay": weight_decay, "mul_counts": counts,
                                          "history": history}
        show(label, counts)
    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--pretrain-only", action="store_true")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)

    torch.cuda.set_per_process_memory_fraction(m.MEMORY_FRACTION)
    torch.set_float32_matmul_precision("high")
    timeline = m.Timeline(True)
    data, split = m.make_data()
    groups = make_groups(split)
    results = {
        "seed": args.seed,
        "config": {"p": m.P, "data_seed": m.DATA_SEED, "lr": m.LR, "pretrain": m.PRETRAIN,
                   "finetune_steps": m.FINETUNE["steps"], "eval_every": m.BLOCK,
                   "warmup_steps": m.WARMUP, "memory_fraction": m.MEMORY_FRACTION},
        "versions": {"torch": torch.__version__, "cuda": torch.version.cuda,
                     "gpu": torch.cuda.get_device_name()},
        "architectures": {},
    }

    def save(name, peak):
        results["architectures"][name]["peak_allocated_bytes"] = peak
        (args.out / "results.json").write_text(json.dumps(results, indent=1))
        timeline.save(args.out / "timing.json")
        print(f"{name}: peak allocated {peak / 2**20:.0f} MiB", flush=True)

    starts = {}
    for architecture in ARCHITECTURES:
        name = select(architecture)
        result, starts[name] = pretrain(name, args.seed, data, split, groups, timeline)
        results["architectures"][name] = result
        torch.save(starts[name], args.out / f"{name}.pt")
        save(name, torch.cuda.max_memory_allocated())

    if args.pretrain_only:
        return
    unstable = [name for name, result in results["architectures"].items()
                if not result["pretrain"]["stable"]]
    if unstable:
        raise RuntimeError(f"pretraining is not stable for {unstable}; no fine-tuning was run")

    for i, architecture in enumerate(ARCHITECTURES):
        name = select(architecture)
        result = results["architectures"][name]
        weight_decays = [0.0, 1.0] if i == 0 else [0.0]
        result["mul"] = finetune(name, starts[name], weight_decays, args.seed,
                                 data, split, groups, timeline)
        save(name, max(result["peak_allocated_bytes"], torch.cuda.max_memory_allocated()))


if __name__ == "__main__":
    main()
