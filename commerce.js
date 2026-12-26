const restaurants = require('./twiggy_genie_v1/restaurants.json').map(({description,...r})=>r)
const dishes = require('./twiggy_genie_v1/dishes.json')
const {randomUUID}=require('node:crypto')
const cities=[...new Set(restaurants.map(r=>r.city))]
const allergens=[...new Set(dishes.flatMap(d=>d.allergens))]
const diets=['veg','jain','nonveg','eggetarian']
function check(ok,message){if(!ok)throw Error(message)}
function profile(p){
 const {city,diet,budget=500,address=city}=p
 check(cities.includes(city)&&diets.includes(diet),'Select a supported city and diet.')
 check(Number.isInteger(budget)&&budget>0&&budget<=100000,'Invalid budget.')
 check(typeof address==='string'&&address.trim()&&address.length<=300,'Enter a delivery address.')
 const avoid=(p.allergens||[]).map(a=>({peanuts:'peanut',eggs:'egg',milk:'dairy','tree nuts':'tree_nut'}[a.toLowerCase()]||a.toLowerCase()))
 check(avoid.every(a=>allergens.includes(a)),'Unsupported allergen. Choose '+allergens.join(', '))
 const local=restaurants.filter(r=>r.city===city)
 const coord=(k,max)=>{
  const v=p[k]??local.reduce((s,r)=>s+r[k],0)/local.length
  check(Number.isFinite(v)&&Math.abs(v)<=max,'Invalid coordinates.')
  return v
 }
 return {city,diet,budget,address,allergens:avoid,lat:coord('lat',90),lng:coord('lng',180)}
}
function eligible(d,diet,avoid){
 return (diet==='nonveg'||(diet==='eggetarian'&&d.veg_type!=='nonveg')||
 (d.veg_type==='veg'&&(diet!=='jain'||d.jain_friendly)))&&!avoid.some(a=>d.allergens.includes(a))
}
function travel(r,p){
 const rad=Math.PI/180
 const h=Math.sin((r.lat-p.lat)*rad/2)**2+Math.cos(p.lat*rad)*Math.cos(r.lat*rad)*Math.sin((r.lng-p.lng)*rad/2)**2
 return Math.ceil(12742*Math.asin(Math.sqrt(h))*3)
}
function status(o){
 return o.cancelled?'CANCELLED':['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'][Math.min(4,Math.floor((Date.now()-o.created)/15000))]
}
const str={type:'string',minLength:1,maxLength:120},num={type:'number',minimum:0},qty={type:'integer',minimum:1,maximum:50}
const rid={restaurant_id:str},did={dish_id:str},oid={order_id:str}
const filters={query:str,cuisine:str,city:str,veg:{type:'boolean'},diet:{enum:diets,type:'string'},max_price:num,min_rating:num,max_eta:num,min_spice:num,max_spice:num,exclude_allergens:{type:'array',items:{type:'string',enum:allergens}}}
const record=properties=>({type:'object',properties,required:Object.keys(properties)})
const array=items=>({type:'array',items})
const bool={type:'boolean'}
const dishFields={id:str,name:str,...rid,restaurant:str,price:num,prep_minutes:num,rating:num,veg_type:str,jain_friendly:bool,spice_level:num,allergens:array(str),eligible:bool,eta_minutes:num}
const menuSchema=array(record(dishFields))
const restaurantFields={id:str,name:str,city:str,cuisine:str,is_open:bool,rating:num,lat:{type:'number'},lng:{type:'number'},open_hours:str,price_band:num}
const list=array(record({...dishFields,quantity:{type:'integer',minimum:1}}))
const cart={items:list,total:num,eta_minutes:num,budget:num},order={...cart,...oid,status:str,created:num}
const tools=[]
const limits={max_total:num,max_eta:num,diet:filters.diet,exclude_allergens:filters.exclude_allergens}
const limitsSchema={type:'object',properties:limits,additionalProperties:false}
// Limits only tighten while the cart contains items. A client can't erase
// a restriction by omitting it from a later edit or passing a higher cap.
function combine(previous={},next={}){
 const result={}
 for(const key of ['max_total','max_eta']){
  const limit=Math.min(previous[key]??Infinity,next[key]??Infinity)
  if(Number.isFinite(limit))result[key]=limit
 }
 result.diet=['jain','veg','eggetarian','nonveg'].find(d=>[previous.diet,next.diet].includes(d))||'nonveg'
 result.exclude_allergens=[...new Set([...(previous.exclude_allergens||[]),...(next.exclude_allergens||[])])]
 return result
}
function tool(name,description,properties,required,out,optional={}){
 const schema=(properties,required)=>({type:'object',properties,required,additionalProperties:false})
 tools.push({name,description,inputSchema:schema(properties,required),outputSchema:schema({...out,...optional},Object.keys(out))})
}
tool('search_restaurants','Open nearby restaurants with matching safe dishes. Prices in INR and ETA in minutes.',filters,[],{restaurants:array(record({...restaurantFields,dishes:menuSchema}))})
tool('get_menu','Menu with eligibility and ETA. Check is_open.',rid,['restaurant_id'],{restaurant:record(restaurantFields),dishes:menuSchema})
tool('add_to_cart','Add quantity (default 1). Optional total, diet, time and allergy limits persist until empty.',{...did,quantity:qty,...limits},['dish_id'],cart)
tool('edit_cart','Replace or set quantity. Zero removes a line. Limits only tighten.',{...did,quantity:{...qty,minimum:0},replacement_id:str,...limits},['dish_id','quantity'],cart)
tool('view_cart','Read cart, active limits and last non-cancelled order.',{},[],cart,{usual:list,limits:limitsSchema})
tool('preview_order','Show total and address. Ask for approval. Confirmation expires in 5 minutes.',{},[],{...cart,address:{type:'string'},confirmation_id:str,expires_at:num})
tool('place_order','Only after explicit approval. If requires_confirmation is true ask again and use the new ID.',{confirmation_id:str},['confirmation_id'],{requires_confirmation:{type:'boolean'}},{...order,confirmation_id:str,total:num})
for(const verb of ['track','cancel'])tool(verb+'_order',verb+' your order by ID.',oid,['order_id'],order)
function valid(v,s){
 if(s.type==='array')return Array.isArray(v)&&v.every(i=>valid(i,s.items))
 if(s.type==='integer'? !Number.isInteger(v):typeof v!==s.type)return false
 return !(v<s.minimum||v>s.maximum||v.length<s.minLength||v.length>s.maxLength)&&(!s.enum||s.enum.includes(v))
}
function run(u,name,a={}){
 const schema=tools.find(t=>t.name===name)?.inputSchema
 check(schema&&a&&a.constructor===Object&&schema.required.every(k=>Object.hasOwn(a,k))&&Object.entries(a).every(([k,v])=>Object.hasOwn(schema.properties,k)&&valid(v,schema.properties[k])),'Invalid tool or arguments.')
 const p=u.profile
 const rest=id=>restaurants.find(r=>r.id===id)
 function item(id){
  const d=dishes.find(d=>d.id===id)
  check(d,'Unknown dish.')
  const r=rest(d.restaurant_id)
  return {...d,restaurant:r.name,eta_minutes:d.prep_minutes+travel(r,p),eligible:r.city===p.city&&r.is_open&&eligible(d,p.diet,p.allergens)}
 }
 function summary(lines=u.cart,rules=u.limits||{}){
  const items=lines.map(({id,quantity})=>{
   const d=item(id)
   check(d.eligible,'Closed, outside city or incompatible with your diet or allergies.')
   check(eligible(d,rules.diet||'nonveg',rules.exclude_allergens||[]),'This conflicts with the diet or allergens for this bag.')
   check(d.eta_minutes<=(rules.max_eta??Infinity),'This exceeds the delivery time for this bag.')
   return {...d,quantity}
  })
  const total=items.reduce((s,d)=>s+d.quantity*d.price,0)
  const cap=Math.min(p.budget,rules.max_total??Infinity)
  check(total<=cap,'₹'+total+' exceeds your ₹'+cap+' limit. Reduce the quantity or empty the bag to start over.')
  return {items,total,budget:p.budget,eta_minutes:Math.max(0,...items.map(d=>d.eta_minutes))}
 }
 const menu=r=>dishes.filter(d=>d.restaurant_id===r.id).map(d=>item(d.id))
 if(name==='get_menu'){
  const restaurant=rest(a.restaurant_id)
  check(restaurant,'Unknown restaurant.')
  return {restaurant,dishes:menu(restaurant)}
 }
 if(name==='search_restaurants'){
  const matches=(v,q)=>v.toLowerCase().includes((q||'').toLowerCase())
  return {restaurants:restaurants.filter(r=>r.city===p.city&&(!a.city||a.city===r.city)&&r.is_open&&matches(r.cuisine,a.cuisine)&&r.rating >= (a.min_rating??0)).map(r=>({...r,dishes:menu(r).filter(d=>d.eligible&&eligible(d,a.diet||p.diet,a.exclude_allergens||[])&&(!a.veg||d.veg_type==='veg')&&d.price<=Math.min(p.budget,a.max_price??Infinity)&&d.eta_minutes<=(a.max_eta??Infinity)&&d.spice_level>=(a.min_spice??0)&&d.spice_level<=(a.max_spice??5)&&matches([r.name,r.cuisine,d.name].join(' '),a.query)).sort((x,y)=>y.rating-x.rating)})).filter(r=>r.dishes.length).sort((x,y)=>y.rating-x.rating)}
 }
 if(name==='view_cart')return {...summary(),limits:u.limits||{},usual:u.orders.find(o=>!o.cancelled)?.items||[]}
 if(name==='add_to_cart'||name==='edit_cart'){
  let lines=structuredClone(u.cart)
  if(name==='edit_cart'){
   check(lines.some(l=>l.id===a.dish_id),'Item missing.')
   lines=lines.filter(l=>l.id!==a.dish_id)
  }
  const id=a.replacement_id||a.dish_id
  const line=lines.find(l=>l.id===id)
  if(line)line.quantity+=a.quantity??1
  else if(a.quantity!==0)lines.push({id,quantity:a.quantity??1})
  const rules=combine(u.limits,a)
  const result=summary(lines,rules)
  u.cart=lines
  if(lines.length)u.limits=rules
  else delete u.limits
  delete u.pending
  return result
 }
 if(name==='preview_order'||name==='place_order'){
  const c=summary()
  check(c.total,'Your cart is empty.')
  const issue=second=>u.pending={confirmation_id:randomUUID(),expires_at:Date.now()+300000,second}
  if(name==='preview_order'){
   const {confirmation_id,expires_at}=issue(false)
   return {...c,address:p.address,confirmation_id,expires_at}
  }
  check(u.pending?.confirmation_id===a.confirmation_id&&Date.now()<u.pending.expires_at,'Preview again. Confirmation missing or expired.')
  if(c.total>2000&&!u.pending.second)return {requires_confirmation:true,total:c.total,confirmation_id:issue(true).confirmation_id}
  const o={...c,order_id:randomUUID(),created:Date.now()}
  u.orders.unshift(o)
  u.cart=[]
  delete u.limits
  delete u.pending
  return {...o,status:status(o),requires_confirmation:false}
 }
 const o=u.orders.find(o=>o.order_id===a.order_id)
 check(o,'Order not found.')
 if(name==='cancel_order'){
  check(['PLACED','ACCEPTED'].includes(status(o)),'Too late to cancel.')
  o.cancelled=true
 }
 const {cancelled,...data}=o
 return {...data,status:status(o)}
}
module.exports={tools,run,profile,status,cities,allergens,diets,check,combine}
