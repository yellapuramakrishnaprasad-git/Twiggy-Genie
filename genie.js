const {allergens}=require('./commerce')
module.exports=async function genie({text,confirmation_id,order_id},call){
 const t=text.trim().toLowerCase().replace(/[.!?]+$/,'')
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
 const last=c.items.at(-1)
 if(/^(checkout|preview|place order|order now|show cart)/.test(t))return last?preview():ask('Your bag is empty. What should I add?')
 const count=t.match(/(?:^|order |make it |for |add |get me )(\d+|two|do|three|one|ek|teen)\b/)?.[1]
 const n=Number(count)||({one:1,ek:1,two:2,do:2,three:3,teen:3}[count]||1)
 if(/^(make it|change quantity|double it|remove)/.test(t)){
  if(!last)return ask('Which dish should I change?')
  const target=c.items.find(d=>t.includes(d.name.toLowerCase().split(' (')[0]))||(c.items.length===1||t.includes('it')?last:null)
  if(!target)return ask('Which item in your bag should I change?')
  const updated=await call('edit_cart',{dish_id:target.id,quantity:t.startsWith('remove')?0:t==='double it'?target.quantity*2:n})
  return updated.items.length?preview():{kind:'empty',text:'Your bag is empty.'}
 }
 if(t.includes('usual')){
  if(!c.usual.length)return ask('No past orders yet. Which dish do you like?')
  const d=c.usual[0]
  await call('add_to_cart',{dish_id:d.id,quantity:d.quantity})
  return preview()
 }
 const swap=/swap|replace|less spicy/.test(t)
 const old=swap?(c.items.find(d=>d.name.toLowerCase().split(' ').some(w=>w.length>3&&t.includes(w)))||last):null
 if(swap&&!old)return ask('Which dish do you want to swap?')
 const quantity=old?.quantity||n
 const limit=t.match(/(?:under|below|within|budget|less than|upto|up to|₹)\s*₹?(\d+)/)?.[1]||t.match(/(\d+) ke andar/)?.[1]
 const eta=t.match(/(\d+)\s*min/)?.[1]
 const f={max_price:Math.floor((Math.min(c.budget,Number(limit)||Infinity)-c.total+(old?old.price*quantity:0))/quantity)}
 if(f.max_price<1)return refuse('This exceeds your budget. Please reduce the quantity.')
 if(eta)f.max_eta=+eta
 if(/jain/.test(t))f.diet='jain'
 else if(/\bveg(etarian)?\b/.test(t.replace(/non[ -]?veg/g,'')))f.veg=true
 if(/less spicy|mild|kam teekha/.test(t))f.max_spice=old?old.spice_level-1:2
 else if(/spicy|teekha|tikha/.test(t))f.min_spice=4
 f.exclude_allergens=allergens.filter(a=>new RegExp('(?:no |without |avoid |allergic to )'+a.replace('_',' ')+'s?\\b|'+a.replace('_',' ')+'[ -]free').test(t))
 const phrase=swap?t.split(/ for | with /).at(-1):t
 const restaurant=t.match(/from ([\w ']+? \d+)\b/)?.[1]
 const cuisine=phrase.match(/chinese|south indian|north indian|dessert|street food|healthy|seafood/)?.[0]
 const dish=phrase.replace(/biryanis/g,'biryani').match(/(?:chicken|paneer|egg|mutton) biryani|egg fried rice|prawn curry|masala dosa|fried rice|paneer|biryani|dosa|idli|chicken|noodles|rice|prawn|pizza|burger|sushi|salad|kulfi|gulab jamun|samosa|dal|vada|chole|rajma|paratha|thali|fish|roll|chaat|pav bhaji|upma/)?.[0]
 if(restaurant||dish)f.query=restaurant||dish
 if(cuisine)f.cuisine=cuisine
 if(!dish&&!restaurant&&!cuisine&&!swap&&!/lunch|dinner|breakfast|food|spicy|teekha|tikha|recommend|suggest|khana|surprise/.test(t))return ask('What dish or cuisine are you craving?')
 const results=await call('search_restaurants',f)
 const choices=results.restaurants.flatMap(r=>r.dishes).filter(d=>d.id!==old?.id)
 choices.sort((a,b)=>t.includes('light')?a.price-b.price:b.rating-a.rating||a.eta_minutes-b.eta_minutes)
 const pick=choices[0]
 if(!pick)return refuse('No eligible match for '+quantity+' at ₹'+f.max_price+' each within your filters. Nothing changed. Try another dish or a smaller quantity.')
 await call(old?'edit_cart':'add_to_cart',old?{dish_id:old.id,replacement_id:pick.id,quantity}:{dish_id:pick.id,quantity})
 return preview()
}
