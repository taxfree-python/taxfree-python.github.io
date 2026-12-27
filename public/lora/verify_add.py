"""CPU float64 check of scratch-add state.pt files from transfer.py; writes cpu.json beside each one that passes."""
import argparse
import hashlib
import io
import json
from pathlib import Path
from unittest import mock
import torch
import transfer


def load_notebook():
    with mock.patch("torch.cuda.is_available", return_value=True), \
         mock.patch("torch.cuda.get_device_name", return_value="cpu"):
        nb = transfer.load_notebook()
    nb["DEVICE"] = "cpu"
    return nb


def verify(nb, path):
    raw = path.read_bytes()
    saved = torch.load(io.BytesIO(raw), map_location="cpu", weights_only=True)
    assert saved["task"] == "add" and saved["method"] == "scratch"
    assert all(v.isfinite().all() for v in saved["state"].values()), "nonfinite weights"
    model = nb["mf"]()
    model.load_state_dict(saved["state"])
    model.double().eval()

    splits = dict(zip(("train", "test"), nb["make_data"](saved["seed"], "add")))
    P = nb["P"]
    pairs = torch.cat([x for x, _ in splits.values()])
    assert torch.equal((pairs[:, 0] * P + pairs[:, 1]).sort().values, torch.arange(P * P)), "incomplete split"

    history = saved["history"]
    result = dict(path=str(path), sha256=hashlib.sha256(raw).hexdigest(), seed=saved["seed"],
                  latest_step=history[-1]["step"], min_test_last6=min(h["test"] for h in history[-6:]),
                  measurements=len(history), torch=torch.__version__)
    for name, (x, y) in splits.items():
        with torch.no_grad():
            logits = model(x)
        assert logits.dtype == torch.float64 and logits.isfinite().all(), f"bad {name} logits"
        correct = (logits.argmax(-1) == y).sum().item()
        result[name] = dict(correct=correct, total=len(y), accuracy=correct / len(y))
    result.update({k: result["train"][k] + result["test"][k] for k in ("correct", "total")})
    print(json.dumps(result), flush=True)
    assert min(result[s]["accuracy"] for s in splits) >= 0.99, f"{path}: accuracy below 99%"
    path.with_name("cpu.json").write_text(json.dumps(result, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("paths", type=Path, nargs="+", help="state.pt files")
    notebook = load_notebook()
    for p in parser.parse_args().paths:
        verify(notebook, p)
