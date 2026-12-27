"""Local runner for the reviewed H2-mul Transformer cells of Rupawheatly/Grok d89011c."""
import argparse
import hashlib
import json
from pathlib import Path
import time
import torch

parser = argparse.ArgumentParser()
parser.add_argument("seed", type=int, choices=range(5))
parser.add_argument("--steps", type=int, default=600_000)
parser.add_argument("--profile", action="store_true")
args = parser.parse_args()
raw = Path(__file__).with_name("Exp_Mod_Multiplication.ipynb").read_bytes()
digest = hashlib.sha256(raw).hexdigest()
if digest != "f97c62eaffe1f1c50323982ab4f5e1b13fe9797327fd0d8b20d95ffc5e390824":
    raise ValueError("Expected Exp_Mod_Multiplication.ipynb at d89011c")
cells = json.loads(raw)["cells"]
setup = "".join(cells[1]["source"]).replace(", pandas as pd", "").replace("import matplotlib.pyplot as plt, warnings", "import warnings")
h2 = "".join(cells[2]["source"])
factories = h2[h2.index("for arch, mf, of in ["):h2.index('    print(f"\\n  {arch}')]
torch.cuda.set_per_process_memory_fraction(0.08)
events = []
start = time.perf_counter()


def mark(phase):
    if args.profile:
        event = torch.cuda.Event(enable_timing=True)
        event.record()
        events.append((phase, (time.perf_counter() - start) * 1000, event))


def save(history):
    Path("history.json").write_text(json.dumps(history))
    print("measurement", history[-1], flush=True)


setup = setup.replace("    # Capture graph:", '    mark("capture")\n    # Capture graph:')
setup = setup.replace("    for step in range(steps):", '    mark("train")\n    for step in range(steps):')
setup = setup.replace("            model.eval()", '            mark("eval")\n            model.eval()')
setup = setup.replace("            if T_train is None", '            save(history)\n            mark("train")\n            if T_train is None')
setup = setup.replace("    model.train()\n\n    # Static", '    mark("warmup")\n    model.train()\n\n    # Static')
exec(compile(setup + "\n" + factories + '    if arch == "Transformer": break\n', "H2-mul", "exec"))
assert arch == "Transformer"
mark("setup")
r = run_config(arch, mf, of, seed=args.seed, steps=args.steps, op="mul")
mark("end")
torch.cuda.synchronize()
del r["model"]
r.update(notebook_sha256=digest, torch=torch.__version__, cuda=torch.version.cuda,
         gpu=torch.cuda.get_device_name(), cap=args.steps, profiled=args.profile,
         peak_allocated=torch.cuda.max_memory_allocated(), wall=time.perf_counter()-start)
Path("results.json").write_text(json.dumps(r, indent=2))
if args.profile:
    rows = [dict(condition="H2-mul",phase=phase,cpu_start_ms=a,cpu_end_ms=b,
                 cuda_start_ms=events[0][2].elapsed_time(e),cuda_end_ms=events[0][2].elapsed_time(f))
            for (phase,a,e),(_,b,f) in zip(events,events[1:])]
    Path("timing.json").write_text(json.dumps(rows))
print({k:v for k,v in r.items() if k!="history"})
