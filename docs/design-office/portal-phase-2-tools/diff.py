# Copied from the Phase 1 pack's portal-launch-tools/diff.py; same 24/765 colour-distance test.
# Usage: python3 diff.py <beforeDir> <afterDir>
import os, sys, numpy as np
from PIL import Image
b, a = sys.argv[1], sys.argv[2]
out = []
for f in sorted(os.listdir(a)):
    if not f.endswith(".png"): continue
    p = os.path.join(b, f)
    if not os.path.exists(p): out.append((f, "NEW", 0, None)); continue
    A = Image.open(os.path.join(a, f)).convert("RGB"); B = Image.open(p).convert("RGB")
    if A.size != B.size:
        out.append((f, "SIZE", 1.0, f"{B.size}->{A.size}")); continue
    d = np.abs(np.asarray(A, dtype=int) - np.asarray(B, dtype=int)).sum(axis=2) > 24
    frac = d.mean()
    ys, xs = np.where(d)
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())) if len(xs) else None
    out.append((f, "DIFF" if frac > 0 else "SAME", frac, bbox))
for f, k, fr, bb in out:
    print(f"{k:5} {fr*100:6.2f}% {f} {bb}")
print(sum(1 for o in out if o[1]=="SAME"), "of", len(out), "identical")
