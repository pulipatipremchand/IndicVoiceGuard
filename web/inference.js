// Browser-only inference, with the fixed F6 weights. No network access here.
const F = Float32Array, D = Float64Array
const sigmoid = x => 1 / (1 + Math.exp(-x))
const relu = x => Math.max(0, x)
const leaky = x => x < 0 ? .3 * x : x
const selu = x => 1.05070098735548 * (x < 0 ? 1.6732632423543772 * Math.expm1(x) : x)

export function unpack(buffer) {
  const n = new DataView(buffer).getUint32(0, true)
  const layout = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n)))
  const start = Math.ceil((4 + n) / 8) * 8
  const w = Object.create(null)
  for (const [name, [offset, length, size]] of Object.entries(layout)) {
    const Type = size === 4 ? F : D
    w[name] = new Type(buffer, start + offset, length)
  }
  return w
}

export function segment(samples) {
  if (!samples.length || samples.length > 960000) throw Error('Use a recording of up to 60 seconds.')
  const z = new F(32000), offset = Math.floor(Math.max(0, samples.length - z.length) / 2)
  const left = Math.floor(Math.max(0, z.length - samples.length) / 2)
  let peak = 0
  for (let i = 0; i < Math.min(z.length, samples.length); ++i) {
    const x = samples[offset + i] * 32768
    if (!Number.isFinite(x)) throw Error('The recording contains invalid samples.')
    const q = x % 1 === .5 || x % 1 === -.5 ? 2 * Math.round(x / 2) : Math.round(x)
    const v = Math.min(32767, Math.max(-32768, q)) / 32768
    z[left + i] = v
    peak = Math.max(peak, Math.abs(v))
  }
  if (!peak) throw Error('The middle two seconds are silent. Choose a clip with speech in the middle.')
  for (let i = 0; i < z.length; ++i) z[i] = Math.fround(Math.fround(.95) * z[i]) / peak
  return z
}

// F6 uses a centered 2048-point Hann window, 512-sample hops and Slaney filters.
const N = 2048, T = 63, B = 128
const hann = D.from({length:N}, (_,i) => .5 - .5 * Math.cos(2 * Math.PI * i / N))
const cs = D.from({length:N/2}, (_,i) => Math.cos(-2*Math.PI*i/N))
const sn = D.from({length:N/2}, (_,i) => Math.sin(-2*Math.PI*i/N))
function fftPower(re, im, power) {
  im.fill(0)
  for (let i = 1, j = 0; i < N; ++i) {
    let b = N >> 1
    while (j & b) { j ^= b; b >>= 1 }
    j ^= b
    if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t }
  }
  for (let half = 1; half < N; half *= 2) {
    const step = N / (half * 2)
    for (let k = 0; k < N; k += half * 2) {
      for (let i = k, t = 0; i < k + half; ++i, t += step) {
        const j = i + half
        const a = re[j] * cs[t] - im[j] * sn[t], b = re[j] * sn[t] + im[j] * cs[t]
        re[j] = re[i] - a; im[j] = im[i] - b
        re[i] += a; im[i] += b
      }
    }
  }
  for (let i = 0; i <= N / 2; i++) {
    const a = Math.fround(re[i]), b = Math.fround(im[i])
    const r = Math.fround(Math.sqrt(a*a + b*b))
    power[i] = r*r
  }
}
const edges = D.from({length:B+2}, (_,i) => {
  const step = Math.log(6.4)/27, m = (15 + Math.log(8)/step)*i/(B+1)
  return m < 15 ? m*200/3 : 1000*Math.exp(step*(m-15))
})
const bank = Array.from({length:B}, (_,i) => {
  const l = edges[i], m = edges[i+1], r = edges[i+2], weights = []
  for (let j = Math.ceil(l*N/16000); j <= N/2 && j*16000/N < r; ++j) {
    const hz = j*16000/N
    weights.push([j,Math.fround(Math.fround(Math.min((hz-l)/(m-l),(r-hz)/(r-m))) * 2/(r-l))])
  }
  return weights
})
export function spectral(z) {
  const re = new D(N), im = new D(N), p = new F(N/2+1), db = new F(B*T)
  let max = -Infinity
  for (let t = 0; t < T; ++t) {
    for (let j = 0; j < N; ++j) re[j] = (z[t*512 + j - N/2] ?? 0)*hann[j]
    fftPower(re, im, p)
    for (let i = 0; i < B; ++i) {
      let v = 0
      for (const [j, weight] of bank[i]) v += p[j]*weight
      const d = Math.fround(10*Math.log10(Math.max(1e-10,v)))
      db[i*T+t] = d
      max = Math.max(max,d)
    }
  }
  const relative = new F(db.length)
  for (let i = 0; i < db.length; i++) {
    db[i] = Math.max(db[i], max-80)
    relative[i] = db[i]-max
  }
  return {db, relative}
}
function statistics(x, bands) {
  const out = new F(bands*2)
  for (let i = 0; i < bands; ++i) {
    let sum = 0, total = 0
    for (let j = 0; j < T; j++) sum += x[i*T+j]
    const mean = sum/T
    for (let j = 0; j < T; j++) total += (x[i*T+j]-mean)**2
    out[i] = mean
    out[i+bands] = Math.sqrt(total/T)
  }
  return out
}
function svm(w, {db,relative}) {
  const mfcc = new F(40*T)
  for (let i = 0; i < 40; i++) {
    const alpha = Math.sqrt((i ? 2 : 1)/B)
    const coeff = D.from({length:B}, (_,k) => alpha*Math.cos(Math.PI*(k+.5)*i/B))
    for (let t = 0; t < T; t++) {
      let v = 0
      for (let k = 0; k < B; ++k) v += db[k*T+t]*coeff[k]
      mfcc[i*T+t] = v
    }
  }
  const x = new F(336)
  x.set(statistics(mfcc,40)); x.set(statistics(relative,B),80)
  for (let i = 0; i < x.length; i++) x[i] = Math.fround(x[i]-w.mean[i])/w.scale[i]
  let result = w.bias[0]
  for (let i = 0, a = 0; i < w.dual.length; ++i) {
    let dist = 0
    for (let j = 0; j < x.length; ++j) dist += (x[j]-w.vectors[a++])**2
    result += w.dual[i]*Math.exp(-w.gamma[0]*dist)
  }
  return result
}

// Dense layers are output-major as stored by PyTorch.
function linear(x, weights, bias, act) {
  const out = new F(bias.length)
  for (let i = 0, k = 0; i < bias.length; ++i) {
    let v = bias[i]
    for (let j = 0; j < x.length; ++j) v += weights[k++]*x[j]
    out[i] = act ? act(v) : v
  }
  return out
}
const dense = (w, p, x, act) => linear(x, w[p+'.weight'], w[p+'.bias'], act)
function normalize(w, p, x, act) {
  const mean = w[p+'.running_mean'], variance = w[p+'.running_var']
  const len = x.length / mean.length
  for (let c = 0, k = 0; c < mean.length; ++c) {
    const a = w[p+'.weight'][c] / Math.sqrt(variance[c]+1e-5)
    const b = w[p+'.bias'][c] - mean[c]*a
    for (let i = 0; i < len; ++i, ++k) x[k] = act(a*x[k]+b)
  }
  return x
}
function cnnLayer(w, n, x, height, inC, outC) {
  const weight = w['cnn.'+n+'.weight'], bias = w['cnn.'+n+'.bias']
  const area = height*T, out = new F(area*outC)
  // Pad each channel once so the inner loop needs no bounds checks.
  const width = T+2, plane = (height+2)*width, pad = new F(plane*inC)
  for (let c = 0; c < inC; ++c) {
    for (let i = 0; i < height; ++i) {
      const a = c*area + i*T
      pad.set(x.subarray(a,a+T),c*plane + (i+1)*width + 1)
    }
  }
  for (let o = 0; o < outC; o++) {
    out.fill(bias[o], o*area, (o+1)*area)
    for (let c = 0; c < inC; ++c) {
      const k = (o*inC+c)*9
      const a=weight[k], b=weight[k+1], d=weight[k+2], e=weight[k+3], f=weight[k+4]
      const g=weight[k+5], h=weight[k+6], l=weight[k+7], m=weight[k+8]
      for (let i = 0; i < height; i++) {
        let j = c*plane + i*width, p = o*area + i*T
        for (let t = 0; t < T; ++t, ++j, ++p) {
          out[p] += a*pad[j]+b*pad[j+1]+d*pad[j+2]+e*pad[j+width]+f*pad[j+width+1]
            +g*pad[j+width+2]+h*pad[j+2*width]+l*pad[j+2*width+1]+m*pad[j+2*width+2]
        }
      }
    }
  }
  normalize(w,'cnn.'+(n+1),out,relu)
  const pooled = new F(out.length/2)
  for (let i = 0; i < pooled.length; i++) {
    const j = i + Math.floor(i/T)*T
    pooled[i] = Math.max(out[j],out[j+T])
  }
  return pooled
}
function lstmMean(w, frames, reverse) {
  const n = 128, h = new F(n), state = new F(n), avg = new D(n)
  const param = key => w['lstm.'+key+'_l0'+(reverse?'_reverse':'')]
  for (let t = 0; t < T; t++) {
    const x = frames[reverse ? T-1-t : t]
    const i = linear(x,param('weight_ih'),param('bias_ih'))
    const j = linear(h,param('weight_hh'),param('bias_hh'))
    for (let k = 0; k < n; k++) {
      state[k] = sigmoid(i[k+n]+j[k+n])*state[k] + sigmoid(i[k]+j[k])*Math.tanh(i[k+2*n]+j[k+2*n])
      h[k] = sigmoid(i[k+3*n]+j[k+3*n])*Math.tanh(state[k])
      avg[k] += h[k]/T
    }
  }
  return avg
}
function crnn(w, {relative}) {
  let x = relative.map((v,i) => (v-w.mean[Math.floor(i/T)])/w.std[Math.floor(i/T)])
  x = cnnLayer(w,0,x,128,1,32)
  x = cnnLayer(w,5,x,64,32,64)
  x = cnnLayer(w,10,x,32,64,128)
  const frames = []
  for (let t = 0; t < T; ++t) {
    const frame = F.from({length:2048},(_,i)=>x[i*T+t])
    const proj = dense(w,'projection.0',frame)
    const mu = proj.reduce((a,b)=>a+b,0)/128
    const std = Math.sqrt(proj.reduce((a,b)=>a+(b-mu)**2,0)/128 + 1e-5)
    frames.push(proj.map((v,i)=>relu((v-mu)/std*w['projection.1.weight'][i]+w['projection.1.bias'][i])))
  }
  const pooled = new F(256)
  pooled.set(lstmMean(w,frames,false))
  pooled.set(lstmMean(w,frames,true),128)
  return dense(w,'classifier.3',dense(w,'classifier.0',pooled,relu))[0]
}

function pool3(x, c, len) {
  const n = Math.floor(len/3), y = new F(c*n)
  for (let k = 0; k < c; k++) {
    for (let i = 0, p = k*len; i < n; i++, p+=3) {
      y[k*n+i] = Math.max(x[p],x[p+1],x[p+2])
    }
  }
  return y
}
function conv1d(x, len, outC, weights, single=false) {
  const inC = x.length/len, y = new F(outC*len)
  for (let o = 0; o < outC; ++o) {
    for (let i = 0; i < inC; ++i) {
      const k = (o*inC+i)*(single?1:3), j = i*len, p = o*len
      if (single) {
        for (let t = 0; t < len; ++t) y[p+t] += weights[k]*x[j+t]
        continue
      }
      const a = weights[k], b = weights[k+1], c = weights[k+2]
      y[p] += b*x[j] + c*x[j+1]
      for (let t = 1; t < len-1; ++t) y[p+t] += a*x[j+t-1]+b*x[j+t]+c*x[j+t+1]
      y[p+len-1] += a*x[j+len-2] + b*x[j+len-1]
    }
  }
  return y
}
function rawBlock(w, x, inC, outC, num) {
  const p = 'residual_blocks.'+num+'.', len = x.length/inC
  const residual = inC===outC ? x.slice() : conv1d(x,len,outC,w[p+'shortcut.weight'],true)
  let z = conv1d(normalize(w,p+'bn1',x,leaky),len,outC,w[p+'conv1.weight'])
  z = conv1d(normalize(w,p+'bn2',z,leaky),len,outC,w[p+'conv2.weight'])
  for (let i = 0; i < z.length; ++i) z[i] += residual[i]
  const y = pool3(z,outC,len), n = y.length/outC
  const means = new F(outC)
  for (let c = 0; c < outC; ++c) {
    let sum = 0
    for (let t = 0; t < n; ++t) sum += y[c*n+t]
    means[c] = sum/n
  }
  const scale = dense(w,'feature_scaling.'+num+'.fc',means,sigmoid)
  for (let i = 0; i < y.length; i++) y[i] = (y[i]+1)*scale[Math.floor(i/n)]
  return y
}
function gru(w, x, state, layer) {
  const param = name => w['gru.'+name+'_l'+layer]
  const a = linear(x,param('weight_ih'),param('bias_ih'))
  const b = linear(state,param('weight_hh'),param('bias_hh'))
  const n = state.length
  for (let k = 0; k < n; ++k) {
    const reset = sigmoid(a[k]+b[k]), mix = sigmoid(a[k+n]+b[k+n])
    const candidate = Math.tanh(a[k+2*n]+reset*b[k+2*n])
    state[k] = candidate*(1-mix) + mix*state[k]
  }
}
function rawnet(w,z) {
  const filters = w['sinc.filters'], len = z.length - 128
  const front = new F(len*20)
  for (let c = 0; c < 20; ++c) {
    for (let i = 0; i < len; ++i) {
      let sum = 0
      for (let j = 0; j < 129; j++) sum += z[i+j]*filters[c*129+j]
      front[c*len+i] = Math.abs(sum)
    }
  }
  let x = normalize(w,'front_bn',pool3(front,20,len),selu)
  for (let i = 0; i < 6; ++i) x = rawBlock(w,x,i<3?20:128,i<2?20:128,i)
  normalize(w,'final_bn',x,leaky)
  const n = x.length/128, first = new F(256), second = new F(256)
  for (let i = 0; i < n; ++i) {
    gru(w,F.from({length:128},(_,c)=>x[c*n+i]),first,0)
    gru(w,first,second,1)
  }
  return dense(w,'classifier.3',dense(w,'classifier.0',second,leaky))[0]
}
export function classify(samples, models) {
  const z = segment(samples)
  let bands
  return models.map(([name,params])=>{
    let score
    if (name === 'RawNet2') score = rawnet(params,z)
    else {
      bands ??= spectral(z)
      if (name === 'SVM') score = svm(params,bands)
      else if (name === 'CRNN') score = crnn(params,bands)
      else throw Error('Use your model PC for this detector.')
    }
    if (!Number.isFinite(score)) throw Error('Unable to calculate a finite model score.')
    const label = Number(name==='SVM' ? score>0 : score>=0)
    return {Model:'V4_Multi_'+name, Native_Score:score, Score_Type:name==='SVM'?'decision_function':'logit',
            Experimental_Label:label, Calibrated:false, Label:label?'synthetic':'genuine'}
  })
}
