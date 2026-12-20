import http from 'node:http'
import {readFile} from 'node:fs/promises'
import app from '../dist/server/index.js'
const options=process.argv.slice(2)
const port=Number((options.includes('--port')?options[options.indexOf('--port')+1]:process.env.PORT)||5173)
const BUCKET={async get(key,{range}={}){
  if(!/^encoder\/v1\/[a-f0-9]{64}$/.test(key))return null
  try{
    const body=await readFile('packs/encoder/'+key.split('/').pop())
    return {size:body.length,body:range?body.subarray(range.offset,range.offset+range.length):body}
  }catch{return null}
}}
http.createServer(async(req,res)=>{
 const response=await app.fetch(new Request('http://localhost'+req.url,{method:req.method}),{BUCKET})
 res.writeHead(response.status,Object.fromEntries(response.headers))
 res.end(Buffer.from(await response.arrayBuffer()))
}).listen(port,'0.0.0.0')
