const {constraints,dishName,alternative}=require('./planner')
module.exports=async function genie({text,confirmation_id,order_id,offer},call){
 const t=text.trim().toLowerCase().replace(/[.!?]+$/,'').replace(/\s+/g,' ').replace(/(\d),(\d{3})/g,'$1$2')
 const ask=text=>({kind:'ask',text})
 const refuse=text=>({kind:'refuse',text})
 if(/^(yes|haan|ha|confirm)$/.test(t)){
  if(!confirmation_id)return ask('What would you like me to preview first?')
  const o=await call('place_order',{confirmation_id})
  if(o.requires_confirmation)return {kind:'again',text:'₹'+o.total+' is above ₹2,000. Say yes again to place this order.',confirmation_id:o.confirmation_id}
  return {kind:'placed',text:'Order '+o.order_id.slice(0,8)+' placed for ₹'+o.total+'. I’ll post updates here.',order_id:o.order_id}
 }
 if(/^(no|nahi|stop)$/.test(t))return {kind:'stop',text:'Nothing ordered. Your items are still in the bag.'}
 if(/^(track|cancel|status)/.test(t)){
  if(!order_id)return ask('Which order do you mean?')
  const o=await call(t.startsWith('cancel')?'cancel_order':'track_order',{order_id})
  return {kind:'status',text:'Order '+o.order_id.slice(0,8)+' · '+o.status}
 }
 async function preview(){
  const p=await call('preview_order')
  return {kind:'preview',confirmation_id:p.confirmation_id,text:p.items.map(i=>i.quantity+' × '+i.name+' from '+i.restaurant+' (₹'+i.quantity*i.price+')').join(', ')+' · ₹'+p.total+' · '+p.eta_minutes+' min to '+p.address+'. Say yes to order.'}
 }
 const c=await call('view_cart')
 const limits=constraints(t,c.limits)
 const last=c.items.at(-1)
 if(t==='use alternative'&&offer){
  const {id,quantity,replace}=offer
  const rules=constraints('',offer.limits)
  if(replace)await call('edit_cart',{...rules,dish_id:replace,replacement_id:id,quantity})
  else await call('add_to_cart',{...rules,dish_id:id,quantity})
  return preview()
 }
 if(/vegan|lactose intolerance|sesame|mustard allergy|celiac/.test(t))
  return refuse('I cannot verify that dietary requirement from this menu. Nothing changed.')
 if(/^(checkout|preview|place order|order now|show cart)$/.test(t))return last?preview():ask('Your bag is empty. What should I add?')
 if(/^(?:no|without|avoid|exclude|allergic to|bina) (?:chicken|meat|fish|paneer|onion|garlic)\b/.test(t))
  return ask('I can filter by saved diet and listed allergens only. Which specific dish would you like to check?')
 // A standalone constraint can tighten the current bag, never add another dish.
 if(last&&/^(?:under|below|within|budget|no |without |avoid |allergic to |bina |only veg|jain only)/.test(t)&&!dishName(t)&&!/(?:lunch|dinner|breakfast|food|dessert|khana)/.test(t)){
  const stated=constraints(t,{})
  if(stated.max_total===undefined&&stated.max_eta===undefined&&stated.diet==='nonveg'&&!stated.exclude_allergens.length)
   return ask('Which budget, diet or listed allergen should I apply?')
  await call('edit_cart',{...limits,dish_id:last.id,quantity:last.quantity})
  return preview()
 }
 const count=t.match(/(?:^|order |make it |change quantity to |for |add |get me |mujhe |chahiye |kar )(\d+|two|do|three|one|ek|teen|four|five|ten)\b(?!\s*(?:min|rupees|ke andar|rs|rupaye|se kam))/)?.[1]
 const n=Number(count)||({one:1,ek:1,two:2,do:2,three:3,teen:3,four:4,five:5,ten:10}[count]||1)
 if(count==='0'||n>50)return ask('How many portions between 1 and 50 would you like?')
 if(/^(make it|change quantity|double it|remove|do kar do|quantity)/.test(t)&&!/less spicy|mild|kam teekha/.test(t)){
  if(!last)return ask('Which dish should I change?')
  const key=dishName(t)
  const matches=c.items.filter(d=>key&&d.name.toLowerCase().includes(key))
  const target=key?(matches.length===1?matches[0]:null):(c.items.length===1||t.includes('it')?last:null)
  if(!target)return ask('Which item in your bag should I change?')
  if(!count&&!/^(remove|double it)/.test(t))return ask('How many portions would you like?')
  const updated=await call('edit_cart',{...limits,dish_id:target.id,quantity:t.startsWith('remove')?0:t==='double it'?target.quantity*2:n})
  return updated.items.length?preview():{kind:'empty',text:'Your bag is empty.'}
 }
 if(t.includes('usual')){
  if(!c.usual.length)return ask('No past orders yet. Which dish do you like?')
  const d=c.usual[0]
  await call('add_to_cart',{...limits,dish_id:d.id,quantity:d.quantity})
  return preview()
 }
 const swap=/swap|replace/.test(t)||!!last&&/make it mild|kam teekha|less spicy/.test(t)
 const source=dishName(t.split(/ for | with /)[0])
 const candidates=c.items.filter(d=>source&&d.name.toLowerCase().includes(source))
 const old=swap?(source?(candidates.length===1?candidates[0]:null):last):null
 if(swap&&!old)return ask('Which dish do you want to swap?')
 const quantity=old?.quantity||n
 const available=Math.min(c.budget,limits.max_total??Infinity)-c.total+(old?old.price*quantity:0)
 const f={max_price:Math.floor(available/quantity),diet:limits.diet,exclude_allergens:limits.exclude_allergens}
 if(f.max_price<1)return refuse('This exceeds your budget. Please reduce the quantity.')
 if(limits.max_eta!==undefined)f.max_eta=limits.max_eta
 if(/less spicy|mild|kam teekha|not spicy|no spice/.test(t))f.max_spice=old?old.spice_level-1:2
 else if(/spicy|teekha|tikha/.test(t))f.min_spice=4
 const phrase=swap?t.split(/ for | with /).at(-1):t
 const restaurant=t.match(/from ([\w ']+? \d+)\b/)?.[1]
 const cuisine=phrase.match(/chinese|south indian|north indian|dessert|street food|healthy|seafood/)?.[0]
 const dish=dishName(phrase)
 if(restaurant||dish)f.query=restaurant||dish
 if(cuisine)f.cuisine=cuisine
 if(!dish&&!restaurant&&!cuisine&&!swap&&!/lunch|dinner|breakfast|food|spicy|teekha|tikha|recommend|suggest|khana|surprise/.test(t))return ask('What dish or cuisine are you craving?')
 const results=await call('search_restaurants',f)
 const choices=results.restaurants.filter(r=>!restaurant||r.name.toLowerCase()===restaurant).flatMap(r=>r.dishes).filter(d=>d.id!==old?.id&&(!dish||d.name.toLowerCase().includes(dish)))
 choices.sort((a,b)=>t.includes('light')?a.price-b.price:b.rating-a.rating||a.eta_minutes-b.eta_minutes)
 const pick=choices[0]
 if(!pick)return alternative(call,f,quantity,available,old,limits,quantity+' × '+(restaurant||dish||cuisine||'that request'))
 await call(old?'edit_cart':'add_to_cart',old?{...limits,dish_id:old.id,replacement_id:pick.id,quantity}:{...limits,dish_id:pick.id,quantity})
 return preview()
}
