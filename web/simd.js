// Small WebAssembly SIMD microkernel, emitted from source to avoid a compiler
// dependency. Multiply a row-major A by B packed in panels of 16 columns.
// The worker calls this with 4-row padding and N divisible by 16.
function kernel() {
  const u = n => n<128 ? [n] : [(n&127)|128,...u(n>>>7)]
  const section=(id,bytes)=>[id,...u(bytes.length),...bytes]
  const get=i=>[32,i], set=i=>[33,i], con=i=>[65,i]
  const add=(a,b)=>[...a,...b,106], mul=(a,b)=>[...a,...b,108]
  const assign=(i,a)=>[...a,...set(i)], inc=(i,n)=>assign(i,add(get(i),n))
  const simd=n=>[253,...u(n)]
  const loop=(idx,stop,...code)=>[3,64,...code.flat(),...get(idx),...stop,73,13,0,11]
  // params: A, B, C, M, K, N. Local i32: row, column, k, a, b, c, stride.
  const [A,B,C,M,K,N,row,col,k,a,b,c,stride]=Array.from({length:13},(_,i)=>i)
  // 4 vectors of weights, 1 broadcast, 16 running sums.
  const w=13,x=17,acc=(r,j)=>18+r*4+j
  const four=op=>[0,1,2,3].flatMap(op)
  const dot=loop(k,get(K),
    four(j=>[...get(b),...simd(0),4,j*16,...set(w+j)]),
    four(r=>[...add(get(a),mul(get(stride),con(r))),...simd(9),2,0,...set(x),
      ...four(j=>[...get(acc(r,j)),...get(x),...get(w+j),...simd(230),...simd(228),...set(acc(r,j))])]),
    inc(b,[65,192,0]),inc(a,con(4)),inc(k,con(1)))
  const block=loop(col,get(N),
    assign(a,add(get(A),mul(get(row),get(stride)))), assign(k,con(0)),
    four(r=>four(j=>[...simd(12),...Array(16).fill(0),...set(acc(r,j))])),
    dot,
    four(r=>four(j=>[...add(get(c),mul(get(N),con(4*r))),...get(acc(r,j)),...simd(11),4,j*16])),
    inc(c,[65,192,0]),inc(col,con(16)))
  const body=[2,7,127,21,123,...assign(stride,mul(get(K),con(4))),
    ...loop(row,get(M),assign(col,con(0)),assign(b,get(B)),
      assign(c,add(get(C),mul(mul(get(row),get(N)),con(4)))),block,inc(row,con(4))),11]
  return new Uint8Array([0,97,115,109,1,0,0,0,
    ...section(1,[1,96,6,127,127,127,127,127,127,0]),
    ...section(3,[1,0]),...section(5,[1,1,1,...u(1280)]),
    ...section(7,[2,3,109,101,109,2,0,3,109,117,108,0,0]),
    ...section(10,[1,...u(body.length),...body])])
}

export async function matrixEngine(half){
  let core
  try { core=(await WebAssembly.instantiate(kernel())).instance.exports }
  catch {throw Error('XLS-R needs WebAssembly SIMD. Try a recent browser or Model PC.')}
  return (a,weights,k,n,bias)=>{
    const rows=a.length/k, m=Math.ceil(rows/4)*4
    const start=m*k, out=start+k*n, end=out+m*n
    if(!Number.isInteger(rows)||!m||!k||!n||n%16||weights.length!==k*n||bias.length!==n||
       end>20971520) throw Error('Unexpected XLS-R matrix shape.')
    const delta=Math.ceil((end*4-core.mem.buffer.byteLength)/65536)
    if(delta>0)core.mem.grow(delta)
    const mem=new Float32Array(core.mem.buffer)
    mem.set(a)
    mem.fill(0,a.length,start)
    if(weights instanceof Uint16Array){
      for(let i=0;i<weights.length;i++)mem[start+i]=half[weights[i]]
    }else mem.set(weights,start)
    core.mul(0,4*start,4*out,m,k,n)
    const y=mem.slice(out,out+rows*n)
    for(let i=0;i<y.length;i+=n)for(let j=0;j<n;j++) y[i+j]+=bias[j]
    return y
  }
}
