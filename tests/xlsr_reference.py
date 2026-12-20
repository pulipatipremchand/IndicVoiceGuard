"""Check F6 encoder identity and export anonymous test vectors, never weights.

Accept only the frozen safetensors or the pinned public upstream equivalent.
Usage: python tests/xlsr_reference.py PATH_TO_MODEL_SAFETENSORS
"""
import hashlib
import json
from pathlib import Path
import sys

import numpy as np
from safetensors.torch import load_file
import torch
from transformers import Wav2Vec2Config, Wav2Vec2Model, Wav2Vec2FeatureExtractor

EXPECTED = '696586370744cb5e9b9462a8e3f02c6e58fd01e422132002362ea0ce4dcffc38'
PUBLIC = '683ca455157e8c9da75a67eb0c7737768f3db9f0876e3ca1fec53320babdfe6b'
FROZEN = 'b1b9b504f6cd57151ba1f99a1d034d63feed460e3ee7482cb1c994c43305555b'


def load(path):
    with open(path, 'rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() not in (PUBLIC, FROZEN):
            raise ValueError('Unrecognized model file')
    tensors = load_file(str(path))
    config = Wav2Vec2Config(hidden_size=1024, num_hidden_layers=24, num_attention_heads=16,
                            intermediate_size=4096, conv_bias=True, feat_extract_norm='layer',
                            do_stable_layer_norm=True, mask_time_prob=0.075,
                            conv_kernel=(10, 3, 3, 3, 3, 2, 2))
    with torch.device('meta'):
        model = Wav2Vec2Model(config)
    params = {}
    for name, tensor in tensors.items():
        key = name.removeprefix('wav2vec2.')
        key = key.replace('conv.weight_g', 'conv.parametrizations.weight.original0')
        key = key.replace('conv.weight_v', 'conv.parametrizations.weight.original1')
        if key in model.state_dict().keys():
            params[key] = tensor
    model.load_state_dict(params, strict=True, assign=True)
    check = hashlib.sha256()
    for k, v in model.state_dict().items():
        check.update(k.encode() + b'\0')
        check.update(v.detach().numpy().tobytes())
    print('State SHA256', check.hexdigest())
    if check.hexdigest() != EXPECTED:
        raise ValueError('Weights or parameter ordering differ from F6')
    return model.eval().requires_grad_(False)


def signals():
    for n in (32000, 6144, 44500):
        i = np.arange(n, dtype=np.int64)
        if n == 32000:
            x = i*647 % 12345 - 6172
        elif n == 6144:
            x = np.rint(np.sin(i*.07)*11000+np.sin(i*.21)*2200)
        else:
            x = (i*1234567+i*i*4253) % 65521 - 32760
        z = x.astype(np.float32) / 32768.
        start = max(0, (len(z) - 32000)//2)
        z = z[start:start+32000]
        left = (32000-len(z))//2
        z = np.pad(z, (left, 32000-len(z)-left))
        yield str(n), .95*z/np.max(np.abs(z))


if __name__ == '__main__':
    torch.set_num_threads(2)
    model = load(Path(sys.argv[1]))
    extractor = Wav2Vec2FeatureExtractor(return_attention_mask=True)
    ref = {}
    def trace(module, inputs, y):
        if name != '32000':
            return
        if isinstance(y, tuple):
            y = y[0]
        if module in model.feature_extractor.conv_layers:
            y = y.transpose(1, 2)
        a = y[0].float()
        print('TRACE CPU', tuple(a.shape), float(a.mean()), float(a.std()), a[0, :4].tolist())
    for m in [*model.feature_extractor.conv_layers, model.feature_projection, *model.encoder.layers,
              model.encoder.layer_norm]:
        m.register_forward_hook(trace)
    print(model.feature_extractor.conv_layers[0])
    print(model.encoder.layers[0])
    with torch.inference_mode():
        for name, z in signals():
            inputs = extractor([z], sampling_rate=16000, padding=False, return_tensors='pt')
            h = model(**inputs).last_hidden_state.float()
            assert h.shape == (1, 99, 1024)
            ref[name] = torch.cat([h.mean(1), h.std(1, unbiased=False)], 1)[0].tolist()
    Path('xlsr-reference.json').write_text(json.dumps(ref, allow_nan=False))
    print('Verified frozen encoder. Reference vectors generated for', list(ref))
