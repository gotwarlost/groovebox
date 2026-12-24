import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {files} from './assets.mjs'

const port=Number(process.env.PORT||4173)
export const server=createServer(async(req,res)=>{
  const name=req.url==='/'?'index.html':req.url.slice(1)
  if(!Object.hasOwn(files,name))return res.writeHead(404).end()
  try{
    const bytes=await readFile(new URL(name,import.meta.url))
    res.writeHead(200,{'Content-Type':files[name],'Cache-Control':'no-store'}).end(bytes)
  }catch{res.writeHead(500).end('Missing build file')}
}).listen(port,'127.0.0.1',()=>console.log('Pulse at http://127.0.0.1:'+server.address().port))
