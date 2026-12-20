"""Pack the verified XLS-R-300M encoder for a streaming WebAssembly client.

No project classifier, recordings or credentials are used in this step.
"""
from pathlib import Path
import sys
import json
import hashlib
import numpy as np
from safetensors.numpy import load_file

PUBLIC = '683ca455157e8c9da75a67eb0c7737768f3db9f0876e3ca1fec53320babdfe6b'
FROZEN = 'b1b9b504f6cd57151ba1f99a1d034d63feed460e3ee7482cb1c994c43305555b'


def emit(params, directory, compact):
    # Keep normalization and bias in FP32. Quantize large linear weights in
    # blocks across input channels, with a separate scale per output channel.
    desc, raw = {}, bytearray()
    for key, tensor in sorted(params.items()):
        a = tensor.astype('<f4', copy=False)
        if not np.isfinite(a).all():
            raise ValueError(key)
        fmt = 'f32'
        if key.endswith('.matrix'):
            n, k = a.shape
            assert n % 16 == 0
            if compact and k % 64 == 0:
                blocks = a.reshape(n, k//64, 64)
                scales = np.maximum(np.max(np.abs(blocks), axis=2), 1e-12) / 127
                a = np.rint(blocks / scales[..., None]).clip(-127, 127).astype('i1').reshape(n, k)
                scales = scales.reshape(-1, 16, k//64).transpose(0, 2, 1).astype('<f4')
                fmt = 'q8'
            else:
                a = a.astype('<f2')
                if not np.isfinite(a).all():
                    raise ValueError('Half precision overflow')
                fmt = 'f16'
            a = a.reshape(-1, 16, k).transpose(0, 2, 1)
        desc[key] = [len(raw), a.size, fmt]
        raw.extend(a.tobytes())
        if fmt == 'q8':
            raw.extend(scales.tobytes())
    header = json.dumps(desc, separators=(',', ':')).encode('ascii')
    blob = len(header).to_bytes(4, 'little') + header + bytes(-(4+len(header)) % 4) + raw
    out = []
    for i in range(0, len(blob), 7*1024**2):
        part = blob[i:i+7*1024**2]
        key = hashlib.sha256(part).hexdigest()
        (directory/key).write_bytes(part)
        out.append([key, len(part)])
    return out


def pack(path, directory, bits):
    with open(path, 'rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() not in (PUBLIC, FROZEN):
            raise ValueError('Unrecognized encoder')
    directory.mkdir(exist_ok=True, parents=True)
    data = {k.removeprefix('wav2vec2.').replace('conv.weight_g','conv.parametrizations.weight.original0')
            .replace('conv.weight_v','conv.parametrizations.weight.original1'):v
            for k,v in load_file(str(path)).items()}
    w, chunks = {}, []

    def layer(label, key, matrix=False):
        weight = data[key+'.weight']
        # PyTorch stores kernels [out, channel, time], the browser extracts
        # contiguous time-major input windows [time, channel].
        if matrix and weight.ndim == 3:
            weight = weight.transpose(0, 2, 1)
        w[label+('.matrix' if matrix else '.weight')] = weight.reshape(len(weight), -1) if matrix else weight
        w[label+'.bias'] = data[key+'.bias']

    def save(compact=False):
        chunks.append(emit(w, directory, compact))
        w.clear()

    for i in range(7):
        base = f'feature_extractor.conv_layers.{i}.'
        layer('c'+str(i), base+'conv', True)
        layer('n'+str(i), base+'layer_norm')
    layer('norm', 'feature_projection.layer_norm')
    layer('proj', 'feature_projection.projection', True)
    save()
    key = 'encoder.pos_conv_embed.conv.'
    # PyTorch weight_norm with dim=2, then convert [out, in, t] to [out, t, in].
    v = data[key+'parametrizations.weight.original1']
    g = data[key+'parametrizations.weight.original0']
    assert v.shape == (1024, 64, 128) and g.shape == (1,1,128)
    v = v * (g / np.sqrt(np.sum(v.astype('f8')**2, axis=(0,1), keepdims=True)))
    for i in range(16):
        w[f'p{i}.matrix'] = v[64*i:64*(i+1)].transpose(0,2,1).reshape(64, -1)
        w[f'p{i}.bias'] = data[key+'bias'][64*i:64*(i+1)]
    layer('norm', 'encoder.layer_norm')
    save()
    for i in range(24):
        key = f'encoder.layers.{i}.'
        layer('a', key+'layer_norm')
        layer('f', key+'final_layer_norm')
        for proj in ('q', 'k', 'v', 'out'):
            layer(proj, key+'attention.'+proj+'_proj', True)
        layer('up', key+'feed_forward.intermediate_dense', True)
        layer('down', key+'feed_forward.output_dense', True)
        save(bits==8)
    index = dict(bits=bits, layers=chunks, size=sum(n for chunk in chunks for _,n in chunk))
    (directory/'manifest.json').write_text(json.dumps(index, separators=(',',':')))
    print('Encoder', bits, 'bits, bytes', index['size'], flush=True)


if __name__ == '__main__':
    bits = int(sys.argv[3])
    assert bits in (8,16)
    pack(Path(sys.argv[1]), Path(sys.argv[2]), bits)
