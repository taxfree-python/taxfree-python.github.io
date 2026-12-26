"""Depth and width diagnostic for modular.py: pretrain on a + b, then fully fine-tune on a * b (mod 31).

Data, split, initialization, training routine and hyperparameters come from modular.py; only the
architecture changes. The first architecture is the one in modular.py, and it also fine-tunes with
weight decay 1 from the same pretrained snapshot.

Usage: uv run python depth.py [--seed N] --out DIR
Needs one CUDA GPU and torch only. Writes to DIR after each architecture:
  results.json  parameter counts, correct counts, histories and peak memory
  timing.json   phase timings, with conditions named <architecture>/<run>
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


def run(name, weight_decays, seed, data, split, groups, timeline):
    """Pretrain the architecture set in modular's globals, then fine-tune one copy per weight decay."""
    torch.manual_seed(seed)
    model = m.Transformer().cuda()
    result = {"layers": m.LAYERS, "d": m.D, "ff": m.FF, "heads": m.HEADS,
              "parameters": sum(p.numel() for p in model.parameters())}
    print(f"{name}: {result['parameters']} parameters", flush=True)

    history, _ = m.train(f"{name}/pretrain", model, "add", m.PRETRAIN["steps"],
                         m.PRETRAIN["weight_decay"], data, split, timeline)
    with torch.no_grad():  # as in modular.py: match the norm of the unused NEW embedding to plus
        tokens = model.tokens.weight
        tokens[m.NEW].mul_(tokens[m.PLUS].norm() / tokens[m.NEW].norm())
    start = {k: v.detach().clone() for k, v in model.state_dict().items()}
    result["pretrain"] = {"weight_decay": m.PRETRAIN["weight_decay"],
                          "add_counts": count_correct(model, data["add"], groups), "history": history}
    show(f"{name}/pretrain add", result["pretrain"]["add_counts"])

    task_data = {"add": data["add"], "new": data["mul"]}
    result["mul"] = {}
    for weight_decay in weight_decays:
        label = f"{name}/mul_wd{weight_decay:g}"
        model = m.build(start, "full", None, seed)
        history, _ = m.train(label, model, "new", m.FINETUNE["steps"], weight_decay,
                             task_data, split, timeline)
        counts = count_correct(model, task_data["new"], groups)
        result["mul"][f"wd{weight_decay:g}"] = {"weight_decay": weight_decay, "mul_counts": counts,
                                                "history": history}
        show(label, counts)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", type=Path, required=True)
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

    for i, (layers, width, ff, heads) in enumerate(ARCHITECTURES):
        m.LAYERS, m.D, m.FF, m.HEADS = layers, width, ff, heads
        name = f"L{layers}_D{width}"
        gc.collect()  # release the previous architecture before measuring this one's peak
        torch.cuda.reset_peak_memory_stats()
        weight_decays = [0.0, 1.0] if i == 0 else [0.0]
        result = run(name, weight_decays, args.seed, data, split, groups, timeline)
        result["peak_allocated_bytes"] = torch.cuda.max_memory_allocated()
        results["architectures"][name] = result
        (args.out / "results.json").write_text(json.dumps(results, indent=1))
        timeline.save(args.out / "timing.json")
        print(f"{name}: peak allocated {result['peak_allocated_bytes'] / 2**20:.0f} MiB", flush=True)


if __name__ == "__main__":
    main()
