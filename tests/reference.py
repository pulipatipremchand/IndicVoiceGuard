"""Independent NumPy/SciPy check for the device port, using generated PCM only."""
from pathlib import Path
import json
import sys
import numpy as np
from scipy.fft import dct, rfft
from scipy.special import expit
from numpy.lib.stride_tricks import sliding_window_view as slide

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from pack_models import tensors, verified, joblib


def features(z):
    hann = np.hanning(2049)[:-1]
    frames = slide(np.pad(z,1024),2048)[::512]
    spec = abs(rfft(frames * hann).astype(np.complex64))**2
    m = np.linspace(0,15 + 27*np.log(8)/np.log(6.4),130)
    edge = np.where(m < 15, m*(200/3), 1000*6.4**((m-15)/27))
    delta = np.subtract.outer(edge,np.fft.rfftfreq(2048,1/16000))
    slopes = np.diff(edge)[:,None]
    filters = np.maximum(0,np.minimum(-delta[:-2]/slopes[:-1],delta[2:]/slopes[1:])).astype('f')
    filters *= (2 / (edge[2:] - edge[:-2]))[:,None]
    db = 10*np.log10(np.maximum(1e-10, filters @ spec.T))
    db = np.maximum(db, db.max()-80)
    mel = db - db.max()
    cepstra = dct(db, type=2, norm='ortho', axis=0)[:40]
    return mel, np.hstack([a for x in [cepstra,mel] for a in (x.mean(1),x.std(1))])


def lin(w,name,x):
    return x @ w[name+'.weight'].T + w[name+'.bias']


def norm(w,name,x):
    a = w[name+'.weight']/np.sqrt(w[name+'.running_var']+1e-5)
    return ((x.T - w[name+'.running_mean'])*a+w[name+'.bias']).T


def gates(w,name,part,x):
    return x @ w[name+'.weight_'+part].T + w[name+'.bias_'+part]


def crnn(w,mel):
    x = (mel[None,:,:] - w['mean'].reshape(1,128,1))/w['std'].reshape(1,128,1)
    for k in (0,5,10):
        p = f'cnn.{k}'
        mat = slide(np.pad(x,((0,0),(1,1),(1,1))), (3,3),axis=(1,2))
        x = np.einsum('cijhw,ochw->oij',mat,w[p+'.weight'],optimize=True)+w[p+'.bias'][:,None,None]
        x = np.maximum(norm(w,f'cnn.{k+1}',x),0)
        x = np.maximum(x[:,::2], x[:,1::2])
    x = lin(w,'projection.0',x.transpose(2,0,1).reshape(63,2048))
    x = (x-x.mean(1,keepdims=True))/np.sqrt(x.var(1,keepdims=True)+1e-5)
    x = np.maximum(x*w['projection.1.weight']+w['projection.1.bias'],0)
    output = []
    for seq,suffix in ((x,'_l0'),(x[::-1],'_l0_reverse')):
        h,c = np.zeros((2,128),'f')
        hs = []
        for item in seq:
            i,f,g,o = np.split(gates(w,'lstm','ih'+suffix,item)+gates(w,'lstm','hh'+suffix,h),4)
            c = expit(f)*c + expit(i)*np.tanh(g)
            h = expit(o)*np.tanh(c)
            hs.append(h)
        output.append(np.mean(hs,0))
    hidden = lin(w,'classifier.0',np.hstack(output))
    return lin(w,'classifier.3',np.maximum(0,hidden))[0]


def rawnet(w,z):
    def pool(x):
        return x[:,:x.shape[1]//3*3].reshape(len(x),-1,3).max(2)
    def leak(x):
        return np.where(x>0,x,.3*x)
    def conv(x,k):
        weight = w[k+'.weight']
        window = slide(np.pad(x,((0,0),(1,1))),3,axis=1)
        return np.einsum('cij,ocj->oi',window,weight,optimize=True)
    x = pool(abs(w['sinc.filters'][:,0] @ slide(z,129).T))
    x = norm(w,'front_bn',x)
    x = 1.05070098735548*np.where(x>0,x,1.6732632423543772*np.expm1(np.minimum(x,0)))
    for k in range(6):
        p = f'residual_blocks.{k}.'
        identity = x if k!=2 else w[p+'shortcut.weight'][:,:,0] @ x
        x = conv(leak(norm(w,p+'bn1',x)),p+'conv1')
        x = pool(conv(leak(norm(w,p+'bn2',x)),p+'conv2') + identity)
        mult = expit(lin(w,f'feature_scaling.{k}.fc',x.mean(1)))[:,None]
        x = mult*x+mult
    x = leak(norm(w,'final_bn',x)).T
    for k in range(2):
        h = np.zeros(256,'f')
        hs = []
        for item in x:
            r,z,n = np.split(gates(w,'gru',f'ih_l{k}',item),3)
            rh,zh,nh = np.split(gates(w,'gru',f'hh_l{k}',h),3)
            update = expit(z+zh)
            h = (1-update)*np.tanh(n+expit(r+rh)*nh) + update*h
            hs.append(h)
        x = np.stack(hs)
    return lin(w,'classifier.3',leak(lin(w,'classifier.0',x[-1])))[0]


def fixture(n):
    i = np.arange(n,dtype=np.int64)
    if n == 32000:
        return (i*647 % 12345 - 6172).astype('f')/32768
    if n == 6144:
        return np.rint(np.sin(i*.07)*11000+np.sin(i*.21)*2200).astype('f')/32768
    return ((i*1234567 + i*i*4253) % 65521 - 32760).astype('f')/32768


if __name__=='__main__':
    root=Path(sys.argv[1])
    svm=joblib.load(verified(root,'V4_Multi_SVM/model/model.joblib'))
    w=tensors(root,'CRNN')
    r=tensors(root,'RawNet2')
    reference={}
    for n in (32000,6144,43333):
        x=fixture(n)
        if n<32000:
            x=np.pad(x,((32000-n)//2,32000-n-(32000-n)//2))
        else:
            x=x[(n-32000)//2:(n-32000)//2+32000]
        z=.95*x/abs(x).max()
        mel,stats=features(z)
        reference[n]=[float(crnn(w,mel)),float(svm.decision_function(stats[None])[0]),float(rawnet(r,z))]
    print(json.dumps(reference,indent=2))
