// Optional independent test client. The production server has no SDK dependency.
const {Client}=require('@modelcontextprotocol/sdk/client/index.js')
const {StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {once}=require('node:events')
async function check(){
 let server,base=process.env.TEST_ORIGIN
 if(!base){
  process.env.DB_PATH=':memory:'
  server=require('./server').listen(0,'127.0.0.1')
  await once(server,'listening')
  base='http://127.0.0.1:'+server.address().port
 }else assert.equal(base,'https://twiggy-genie-production-934a07bb.up.railway.app')
 const client=new Client({name:'twiggy-sdk-check',version:'1.0'},{capabilities:{}})
 let token
 async function post(path,body={}){
  const response=await fetch(base+'/api/'+path,{method:'POST',redirect:'error',
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)})
  assert.equal(response.status,200,path)
  if(path==='chat')return JSON.parse((await response.text()).trim().split('\n\n').at(-1).slice(6)).done
  return response.json()
 }
 async function tool(name,args={},fail=false){
  const result=await client.callTool({name,arguments:args})
  assert.equal(!!result.isError,fail,name+' unexpected response: '+(result.isError?result.content[0].text:'success'))
  return result.structuredContent
 }
 try{
  const account={email:randomUUID()+'@example.invalid',password:randomUUID(),city:'Bengaluru',diet:'veg',budget:5000,allergens:['peanut']}
  token=(await post('signup',account)).token
  token=(await post('login',account)).token
  const transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}})
  await client.connect(transport)
  const {tools}=await client.listTools()
  assert.equal(tools.length,9)
  assert(tools.every(t=>t.inputSchema&&t.outputSchema))
  console.log('SDK connected:',client.getServerVersion(),tools.length,'tools')
  const {restaurants}=await tool('search_restaurants',{query:'dosa',max_price:400,veg:true})
  assert(restaurants.length)
  const menu=await tool('get_menu',{restaurant_id:'R001'})
  assert.equal(menu.dishes.length,25)
  await tool('add_to_cart',{dish_id:'D0002'},true)
  await tool('add_to_cart',{dish_id:'D0001',quantity:1,max_total:400})
  await tool('edit_cart',{dish_id:'D0001',quantity:2,max_total:5000},true)
  assert.equal((await tool('view_cart')).total,343)
  await tool('edit_cart',{dish_id:'D0001',quantity:0})
  await tool('add_to_cart',{dish_id:'D0001',quantity:6})
  const preview=await tool('preview_order')
  const first=await tool('place_order',{confirmation_id:preview.confirmation_id})
  assert(first.requires_confirmation)
  const order=await tool('place_order',{confirmation_id:first.confirmation_id})
  const id={order_id:order.order_id}
  assert.equal((await tool('track_order',id)).status,'PLACED')
  assert.equal((await tool('cancel_order',id)).status,'CANCELLED')
  console.log('All 9 SDK calls, profile, cap and double confirmation passed')
  const say=(text,args={})=>post('chat',{text,...args})
  assert.equal((await say('mujhe teekha khana 300 ke andar')).kind,'preview')
  const basket=await tool('view_cart')
  assert(basket.total<=300&&basket.items[0].spice_level>=4)
  assert.equal(basket.limits.max_total,300)
  assert.equal((await say('make it ten')).kind,'blocked')
  const repeated=await say('checkout')
  assert.equal((await say('haan',{confirmation_id:repeated.confirmation_id})).kind,'placed')
  assert.equal((await say('my usual')).kind,'preview')
  assert.equal((await tool('view_cart')).items[0].id,basket.items[0].id)
  await say('remove it')
  const fallback=await say('pizza under 300 without dairy')
  assert(fallback.offer)
  assert.equal((await tool('view_cart')).total,0)
  assert.equal((await say('Use alternative',{offer:fallback.offer})).kind,'preview')
  const updated=await tool('view_cart')
  assert(updated.total<=300&&!updated.items[0].allergens.includes('dairy'))
  console.log('Hinglish, multi-turn limits, usual and explicit alternative passed')
 }finally{
  await client.close().catch(()=>{})
  if(token)await post('logout')
  server?.close()
 }
}
check().catch(e=>{console.error(e.message);process.exitCode=1})
