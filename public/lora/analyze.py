"""PCA and Fourier analysis of the hidden state at token b, before and after fine-tuning.

Usage: uv run python analyze.py DIR
Runs on CPU. Reads DIR/states.pt, a dict of merged Transformer state_dicts, and writes DIR/pca.json.
"""

import argparse
import json
import math
from pathlib import Path

import torch

from modular import DATA_SEED, EQUALS, NEW, P, PLUS, Transformer
B_POSITION = 2  # inputs are [a, op, b, =]
PANELS = {  # panel: (key in states.pt, operator id)
    "initial": ("initial", PLUS),
    "pretrain": ("pretrain", PLUS),
    "before": ("pretrain", NEW),
    "sub_full": ("sub_full", NEW),
    "sub_lora_r4": ("sub_lora_r4", NEW),
    "mul_full": ("mul_full", NEW),
    "mul_lora_r4": ("mul_lora_r4", NEW),
}


@torch.no_grad()
def b_means(state, op):
    """Residual stream at token b averaged over a: one (P, D) float64 tensor per layer."""
    model = Transformer()
    model.load_state_dict(state)
    model.double().eval()
    a, b = torch.cartesian_prod(torch.arange(P), torch.arange(P)).unbind(1)
    x = torch.stack([a, torch.full_like(a, op), b, torch.full_like(a, EQUALS)], 1)
    h = model.tokens(x) + model.positions
    layers = [h]
    for block in model.blocks:
        h = block(h)
        layers.append(h)
    return [h[:, B_POSITION].view(P, P, -1).mean(0) for h in layers]


def fit_pca(means):
    """Origin (D,) and the top two axes (2, D); the largest-magnitude entry of each is positive."""
    origin = means.mean(0)
    axes = torch.linalg.svd(means - origin, full_matrices=False).Vh[:2]
    largest = axes.gather(1, axes.abs().argmax(1, keepdim=True))
    return origin, axes * largest.sign()


def analyze(means, origin, axes, before):
    centered = means - means.mean(0)
    variance = (centered @ axes.T).square().sum() / centered.square().sum()
    power = torch.fft.rfft(centered, dim=0)[1:].abs().square().sum(1)  # modes 1..(P - 1) / 2
    power = power / power.sum()
    movement = (means - before).square().sum(1).mean().sqrt()  # RMS distance over b
    points = (means - origin) @ axes.T

    for values in (points, variance, power, movement):
        assert values.isfinite().all()
    assert power.shape == (P // 2,)
    assert math.isclose(power.sum().item(), 1, abs_tol=1e-9)
    return {
        "points": [[round(v, 6) for v in point] for point in points.tolist()],
        "variance": round(variance.item(), 6),
        "power": [round(v, 6) for v in power.tolist()],
        "movement": round(movement.item(), 6),
    }


@torch.no_grad()
def reversed_pairs(states):
    """Check test accuracy separately when the reverse ordered pair occurs in training."""
    order = torch.randperm(P * P, generator=torch.Generator().manual_seed(DATA_SEED))
    split = int(0.8 * P * P)
    a, b = (order[split:] // P, order[split:] % P)
    seen = torch.isin(b * P + a, order[:split])
    x = torch.stack([a, torch.full_like(a, NEW), b, torch.full_like(a, EQUALS)], 1)
    model = Transformer().double().eval()
    scores = {"seen": int(seen.sum()), "unseen": int((~seen).sum())}
    for task, y in (("mul", a * b), ("sub", a - b)):
        for method in ("full", "lora_r4"):
            key = f"{task}_{method}"
            model.load_state_dict(states[key])
            correct = model(x).argmax(-1) == y % P
            scores[key] = {"seen": int(correct[seen].sum()), "unseen": int(correct[~seen].sum())}
            if task == "mul":
                scores[key]["unseen_correct_pairs"] = torch.stack([a, b], 1)[correct & ~seen].tolist()
    return scores


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("dir", type=Path)
    args = parser.parse_args()

    states = torch.load(args.dir / "states.pt", map_location="cpu", weights_only=True)
    means = {panel: b_means(states[key], op) for panel, (key, op) in PANELS.items()}
    layers = []
    for i in range(len(means["pretrain"])):
        origin, axes = fit_pca(means["pretrain"][i])
        layers.append({"panels": {panel: analyze(m[i], origin, axes, means["before"][i])
                                  for panel, m in means.items()}})
    (args.dir / "pca.json").write_text(json.dumps({"layers": layers}, allow_nan=False) + "\n")
    (args.dir / "reverse.json").write_text(json.dumps(reversed_pairs(states)) + "\n")


if __name__ == "__main__":
    main()
