"""Export browser inference arrays from a trusted F6 models directory, without training.
Usage: python scripts/pack_models.py PATH_TO_20261214_125828_376810
"""
from pathlib import Path
import collections
import hashlib
import io
import json
import pickle
import sys
import zipfile

import joblib
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
BASELINE = ROOT / 'host/baseline.json'
DEST = ROOT / 'packs'
FROZEN = '06bae4006d5f5f05794a26a444305b58981f8bb66fa4fd375c3a99ec75ed279d'


def verified(base, path):
    if hashlib.sha256(BASELINE.read_bytes()).hexdigest() != FROZEN:
        raise ValueError('Manifest mismatch')
    relative = ('application_ready_models/versions/20261214_125828_376810/bundles/' + path)
    digest = json.loads(BASELINE.read_bytes())['frozen'][relative.replace('/', '\\')]
    data = (base / 'bundles' / path).read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError('Unverified F6 file ' + path)
    return io.BytesIO(data)


class TensorReader(pickle.Unpickler):
    """Read only the contiguous tensors from the two approved PyTorch archives."""
    def find_class(self, mod, name):
        return {('collections', 'OrderedDict'): collections.OrderedDict,
                ('torch', 'FloatStorage'): '<f4', ('torch', 'LongStorage'): '<i8',
                ('torch._utils', '_rebuild_tensor_v2'): self.rebuild}[mod, name]

    def persistent_load(self, key):
        tag, dtype, name, device, length = key
        if tag != 'storage' or not name.isdigit():
            raise ValueError('Unexpected tensor storage')
        return np.frombuffer(self.archive.read(self.prefix + '/data/' + name), dtype, length)

    @staticmethod
    def rebuild(storage, offset, size, stride, *_):
        tensor = storage[offset:].reshape(size)
        if any(n > 1 and a != b * tensor.itemsize for n, a, b in zip(size, tensor.strides, stride)):
            raise ValueError('Unexpected tensor stride')
        return tensor

    @classmethod
    def read(cls, stream):
        with zipfile.ZipFile(stream) as archive:
            prefix = archive.namelist()[0].split('/')[0]
            reader = cls(io.BytesIO(archive.read(prefix + '/data.pkl')))
            reader.prefix, reader.archive = prefix, archive
            return {k: v for k, v in reader.load().items() if v.dtype == np.dtype('<f4')}


def tensors(base, model):
    folder = 'V4_Multi_' + model + '/model/'
    def get(filename):
        return verified(base, folder + filename)
    if model == 'XLSR':
        state = TensorReader.read(get('best_xlsr_classifier.pth'))
        for key in ('mean','std'):
            state[key] = np.load(get('training_embedding_'+key+'.npy'), allow_pickle=False)
        if (state['0.weight'].shape != (256,2048) or state['3.weight'].shape != (1,256)
                or state['mean'].shape != (2048,) or state['std'].shape != (2048,)
                or np.any(state['std']<=0)):
            raise ValueError('Invalid XLS-R parameters')
        return state
    if model == 'SVM':
        scale, svc = joblib.load(get('model.joblib')).steps
        scale, svc = scale[1], svc[1]
        v = svc.support_vectors_
        if (svc.kernel != 'rbf' or list(svc.classes_) != [0, 1] or v.shape[1] != 336
                or not np.array_equal(v, v.astype('<f4'))):
            raise ValueError('Unsupported SVM representation')
        return dict(vectors=v.astype('<f4'), mean=scale.mean_, scale=scale.scale_,
                    dual=svc.dual_coef_, bias=svc.intercept_, gamma=np.array([svc._gamma]))
    state = TensorReader.read(get('best_' + model.lower() + '_model.pth'))
    if model == 'CRNN':
        for key in ['mean', 'std']:
            state[key] = np.load(get('training_mel_' + key + '.npy'), allow_pickle=False)
    else:
        fixed = np.load(verified(base, 'V4_Multi_RawNet2/fixed_sinc_filters.npy'), allow_pickle=False)
        if not np.array_equal(state['sinc.filters'], fixed):
            raise ValueError('Sinc filter mismatch')
    return state


def package(params):
    desc, raw = {}, bytearray()
    for name, a in sorted(params.items()):
        if a.dtype.str not in ('<f4','<f8') or not np.isfinite(a).all():
            raise ValueError(name)
        raw.extend(bytes(-len(raw) % 8))
        desc[name] = [len(raw), a.size, a.dtype.itemsize]
        raw.extend(a.tobytes())
    header = json.dumps(desc, separators=(',', ':')).encode('ascii')
    return len(header).to_bytes(4,'little') + header + bytes(-(4 + len(header)) % 8) + raw


if __name__ == '__main__':
    DEST.mkdir(exist_ok=True)
    for name in ('SVM', 'CRNN', 'RawNet2', 'XLSR'):
        data = package(tensors(Path(sys.argv[1]), name))
        (DEST / (name + '.ivg')).write_bytes(data)
        print(name, len(data), hashlib.sha256(data).hexdigest())

