import http from 'node:http'
import app from '../dist/server/index.js'
const options=process.argv.slice(2)
const port=Number((options.includes('--port')?options[options.indexOf('--port')+1]:process.env.PORT)||5173)
http.createServer(async(req,res)=>{
 const response=await app.fetch(new Request('http://localhost'+req.url),{})
 res.writeHead(response.status,Object.fromEntries(response.headers))
 res.end(Buffer.from(await response.arrayBuffer()))
}).listen(port,'0.0.0.0')
