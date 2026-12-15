// Servidor exclusivo do experimento, restrito ao loopback.
import {createServer} from 'vite'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {mkdtemp, writeFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const cwd=fileURLToPath(new URL('.',import.meta.url))
const root=fileURLToPath(new URL('../../',import.meta.url))
const host='127.0.0.1', port=5193
const origin='http://'+host+':'+port
let busy=false
async function create(req,res,next){
  if(req.url!=='/api/gerador-v1') return next()
  res.setHeader('Content-Type','application/json')
  const send=(code,message)=>{res.statusCode=code;res.end(JSON.stringify({message}))}
  if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')
    return send(403,'Use a página local do gerador.')
  if(busy) return send(409,'Outra geração está em andamento.')
  busy=true
  let dir
  try{
    let bytes=0
    const chunks=[]
    for await(const chunk of req){
      bytes+=chunk.length
      if(bytes>16*1024*1024) return send(413,'Folha grande demais. Use até 11 MB.')
      chunks.push(chunk)
    }
    const {id,name,base,image,recipe}=JSON.parse(Buffer.concat(chunks).toString())
    if(![id,base].every(s=>typeof s==='string'&&/^[a-z][a-z0-9_-]{0,47}$/.test(s))
       ||typeof name!=='string'||!name.trim()||name.length>48) return send(400,'Confira o nome e o identificador.')
    dir=await mkdtemp(join(tmpdir(),'manequim-'))
    const args=['generate.py',id,'--name='+name,'--base',base,'--recipe',join(dir,'recipe.json')]
    await writeFile(args.at(-1), JSON.stringify(recipe))
    if(image){
      const file=join(dir,'folha')
      await writeFile(file,Buffer.from(image,'base64'))
      args.push('--sheet',file)
    }
    await promisify(execFile)('python3',args,{cwd,timeout:45000,
      env:{...process.env,OPENCV_IO_MAX_IMAGE_PIXELS:'24000000'}})
    send(201,id)
  }catch(error){
    send(400,error.stderr?.split('error: ').at(-1).trim()||'Falha na geração. Confira o Python e a folha.')
  }finally{
    busy=false
    if(dir) await rm(dir,{recursive:true,force:true})
  }
}
const server=await createServer({root,configFile:false,define:{__GERADOR_LOCAL__:'true'},
  server:{host,port,strictPort:true,watch:null,hmr:false,cors:false},
  plugins:[{name:'gerador-local',configureServer(s){s.middlewares.use(create)}}]})
await server.listen()
console.log(origin+'/experiments/gerador-v1/')
