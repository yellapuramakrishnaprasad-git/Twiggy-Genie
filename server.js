const http=require('node:http')
const fs=require('node:fs')
const crypto=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const {run,profile,tools,status,cities,diets,allergens,check}=require('./commerce')
const genie=require('./genie')
const db=new DatabaseSync(process.env.DB_PATH||'twiggy.sqlite')
db.exec('CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,password TEXT,session TEXT UNIQUE,expiry INTEGER,state TEXT)')
const hash=t=>crypto.createHash('sha256').update(t).digest('hex')
const derive=(pw,salt)=>new Promise((resolve,reject)=>crypto.scrypt(pw,salt,64,(e,b)=>e?reject(e):resolve(b)))
async function auth(path,b){
 const test=path.endsWith('/eval/token')
 const email=test?null:String(b.email||'').trim().toLowerCase()
 const token=crypto.randomBytes(32).toString('hex')
 const session=hash(token),expiry=Date.now()+86400000
 let password=null
 if(!test){
  check(/^.+@.+\..+$/.test(email)&&typeof b.password==='string'&&b.password.length>=8,'Enter an email and at least 8 password characters.')
  const row=db.prepare('SELECT * FROM users WHERE email=?').get(email)
  const salt=row?.password.split('.')[0]||crypto.randomBytes(16).toString('hex')
  const key=await derive(b.password,salt)
  if(path==='/api/login'){
   check(row&&crypto.timingSafeEqual(key,Buffer.from(row.password.split('.')[1],'hex')),'Invalid login.')
   db.prepare('UPDATE users SET session=?,expiry=? WHERE id=?').run(session,expiry,row.id)
   return {token}
  }
  check(!row,'Email already registered.')
  password=salt+'.'+key.toString('hex')
 }
 db.prepare('INSERT INTO users(email,password,session,expiry,state) VALUES(?,?,?,?,?)').run(email,password,session,expiry,JSON.stringify({profile:profile(b),cart:[],orders:[]}))
 return {token}
}
function rpc(b,u){
 const reply={jsonrpc:'2.0',id:b.id??null}
 const error=(code,message)=>({...reply,error:{code,message}})
 if(b.jsonrpc!=='2.0'||typeof b.method!=='string')return error(-32600,'Invalid Request')
 if(b.id===undefined)return null
 switch(b.method){
 case 'initialize':
  const v=b.params?.protocolVersion
  reply.result={protocolVersion:['2025-03-26','2025-06-18','2025-11-25'].includes(v)?v:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'twiggy',version:'1.0.0'}}
  break
 case 'ping':reply.result={};break
 case 'tools/list':reply.result={tools};break
 case 'tools/call':
  try{
   const data=run(u,b.params?.name,b.params?.arguments)
   reply.result={structuredContent:data,content:[{type:'text',text:JSON.stringify(data)}]}
  }catch(e){reply.result={isError:true,content:[{type:'text',text:e.message}]}}
  break
 default:return error(-32601,'Unknown method')
 }
 return reply
}
const server=http.createServer(async(req,res)=>{
 const path=req.url.split('?')[0]
 function send(data,code=200,type='application/json'){
  res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'})
  res.end(typeof data==='string'?data:JSON.stringify(data))
 }
 try{
  if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return send({},403)
  if(path==='/'&&req.method==='GET')return send(fs.readFileSync('index.html','utf8'),200,'text/html')
  if(path==='/api/options')return send({cities,diets,allergens})
  if(req.method!=='POST')return send({},405)
  let raw=''
  req.setEncoding('utf8')
  for await(const chunk of req){raw+=chunk;check(raw.length<16384,'Request too large.')}
  const b=JSON.parse(raw||'{}')
  if(['/api/signup','/api/login','/api/eval/token'].includes(path))return send(await auth(path,b))
  const authorization=req.headers.authorization||''
  const read=()=>db.prepare('SELECT * FROM users WHERE session=? AND expiry>?').get(hash(authorization.slice(7)),Date.now())
  const row=read()
  if(!authorization.startsWith('Bearer ')||!row)return send({error:'Please sign in again.'},401)
  const u=JSON.parse(row.state)
  const save=()=>db.prepare('UPDATE users SET state=? WHERE id=?').run(JSON.stringify(u),row.id)
  if(path==='/api/logout'){db.prepare('UPDATE users SET session=NULL WHERE id=?').run(row.id);return send({})}
  if(path==='/api/state')return send({profile:u.profile,cart:run(u,'view_cart'),orders:u.orders.slice(0,10).map(o=>({...o,status:status(o)}))})
  if(path==='/api/profile'){
   u.profile=profile(b)
   run(u,'view_cart')
   delete u.pending
   save()
   return send(u.profile)
  }
  if(path==='/mcp'){
   const result=rpc(b,u)
   save()
   return result?send(result):send('',202)
  }
  if(path==='/api/chat'||path==='/api/events'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','X-Accel-Buffering':'no'})
   const emit=data=>res.write('data: '+JSON.stringify(data)+'\n\n')
   if(path==='/api/events'){
    let last=''
    const timer=setInterval(()=>{
     const current=read()
     if(!current)return res.end()
     const orders=JSON.parse(current.state).orders.slice(0,10).map(o=>({id:o.order_id,status:status(o)}))
     if(last!==JSON.stringify(orders)){emit({orders});last=JSON.stringify(orders)}
    },1000)
    res.on('close',()=>clearInterval(timer))
    return
   }
   async function call(name,args={}){
    emit({tool:name,args:Object.keys(args).filter(k=>k!=='confirmation_id')})
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/mcp',{method:'POST',headers:{authorization,'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})})
    const {result}=await response.json()
    check(result,'Session unavailable.')
    check(!result.isError,result.content[0].text)
    return result.structuredContent
   }
   let answer
   try{answer=await genie(b,call)}catch(e){answer={kind:'blocked',text:e.message}}
   for(const word of answer.text.match(/\S+\s*/g)||[]){
    emit({word})
    await new Promise(resolve=>setTimeout(resolve,12))
   }
   emit({done:answer})
   return res.end()
  }
  if(path.startsWith('/api/')){
   const result=run(u,path.slice(5),b)
   save()
   return send(result)
  }
  send({},404)
 }catch(e){if(!res.headersSent)send({error:e.message},400);else res.end()}
})
if(require.main===module)server.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('Twiggy listening on '+server.address().port))
module.exports=server
