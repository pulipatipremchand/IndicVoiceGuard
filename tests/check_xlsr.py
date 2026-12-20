"""Evaluate browser embeddings with the verified project classifier only locally.

Use the generated-signal-reference CI artifact as the second argument. No
recordings or held-out data are used. The check is for implementation parity.
"""
from pathlib import Path
import json
import sys
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
from pack_models import tensors

weights = tensors(Path(sys.argv[1]), 'XLSR')
folder = Path(sys.argv[2])


def scores(name):
    values = json.loads((folder / (name+'.json')).read_text())
    results = {}
    for key, vector in values.items():
        a = np.array(vector, dtype=np.float32)
        if a.shape != (2048,) or not np.isfinite(a).all():
            raise ValueError('Invalid reference embedding')
        x = (a-weights['mean']) / weights['std']
        h = np.maximum(0, weights['0.weight'] @ x + weights['0.bias'])
        results[key] = float((weights['3.weight'] @ h + weights['3.bias'])[0])
    return results


ref = scores('xlsr-reference')
print('Full-precision CPU', ref)
passed = []
for bits in (8,16):
    pred = scores('embeddings-'+str(bits))
    assert pred.keys() == ref.keys() and len(ref) >= 3
    max_delta = max(abs(pred[k]-ref[k]) for k in ref)
    agreement = sum((v>=0)==(ref[k]>=0) for k,v in pred.items())
    print(bits, 'bits', pred, 'same labels', agreement, '/', len(ref), 'max change', max_delta)
    if agreement == len(ref) and max_delta < .15:
        passed.append(bits)
if not passed:
    raise SystemExit('No representation met the local numerical check')
print('Smallest passing representation', min(passed), 'bits')
