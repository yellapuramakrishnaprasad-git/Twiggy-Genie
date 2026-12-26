const {combine}=require('./commerce')
const names=[...new Set(require('./twiggy_genie_v1/dishes.json').map(d=>d.name.split(' (')[0].toLowerCase()))]
names.sort((a,b)=>b.length-a.length)

function constraints(t,previous){
 const rule={}
 const amount=t.match(/(?:under|below|within|budget(?: of)?|less than|upto|up to|maximum|₹)\s*(?:rs\.?|₹|inr)?\s*(\d+)(?!\d|\s*min)/)?.[1]||
   t.match(/(\d+)\s*(?:rupees?|rupaye|rs|ke andar|se kam|tak)\b/)?.[1]
 const eta=t.match(/(\d+)\s*min/)?.[1]
 if(amount)rule.max_total=Number(amount)
 if(eta)rule.max_eta=Number(eta)
 if(/\bjain\b/.test(t))rule.diet='jain'
 else if(/\bveg(etarian)?\b/.test(t.replace(/non[ -]?veg/g,'')))rule.diet='veg'
 else if(/eggetarian/.test(t))rule.diet='eggetarian'
 const aliases={peanut:'peanuts?|moongfali|groundnuts?',tree_nut:'tree[ _-]?nuts?|cashews?|almonds?',egg:'eggs?',gluten:'gluten',shellfish:'shellfish|prawns?|shrimp|crab',soy:'soy(?:a)?',dairy:'dairy|milk|doodh'}
 const excluded=t.match(/(?:\bno\b|without|avoid|allergic to|allergy to|bina|exclude)\s+[^.;]*/g)||[]
 rule.exclude_allergens=Object.entries(aliases).filter(([,a])=>{
  const pattern=new RegExp('\\b(?:'+a+')\\b')
  return excluded.some(x=>pattern.test(x))||new RegExp('\\b(?:'+a+')[ -](?:free|allergy|mat|nahi|ke bina)\\b').test(t)
 }).map(([a])=>a)
 if(/\b(?:no nuts|nut[ -]free|without nuts|allergic to nuts)\b/.test(t))rule.exclude_allergens.push('peanut','tree_nut')
 return combine(previous,rule)
}

function dishName(phrase){
 const clean=phrase.replace(/biryanis/g,'biryani').replace(/(?:no|without|avoid|bina|allergic to) (?:peanuts?|eggs?|prawns?|milk|dairy|soy|gluten)/g,'')
 return names.find(n=>clean.includes(n))||clean.match(/\b(?:chicken biryani|masala dosa|fried rice|paneer|biryani|dosa|idli|chicken|noodles|rice|prawn|pizza|burger|sushi|salad|kulfi|samosa|dal|vada|chole|rajma|paratha|thali|fish|roll|chaat|upma|khichdi|brownie|custard|chikki|manchurian|tikka|sambar|mutton)\b/)?.[0]
}

// A substitute is only an offer. Preserve cost, food safety and time limits.
// If the full quantity is impossible, quote the affordable quantity explicitly.
async function alternative(call,filters,quantity,available,old,limits,reason){
 const broad={...filters,max_price:available}
 delete broad.query
 delete broad.cuisine
 const result=await call('search_restaurants',broad)
 const options=result.restaurants.flatMap(r=>r.dishes).filter(d=>d.id!==old?.id)
 const count=d=>Math.min(quantity,Math.floor(available/d.price))
 const relevance=d=>filters.query?.split(' ').filter(w=>w.length>3&&d.name.toLowerCase().includes(w)).length||0
 options.sort((a,b)=>count(b)-count(a)||relevance(b)-relevance(a)||b.rating-a.rating||a.price-b.price)
 const d=options[0]
 const text='No match for '+reason+' within ₹'+available+' and your filters. '
 if(!d)return {kind:'refuse',text:text+'Nothing changed. Which dish should I look for instead?'}
 const n=count(d)
 const offer={id:d.id,quantity:n,limits}
 if(old)offer.replace=old.id
 return {kind:'refuse',offer,text:text+'Nothing changed. Would you like '+n+' × '+d.name+' from '+d.restaurant+' for ₹'+n*d.price+' ('+d.eta_minutes+' min) instead? Choose “Use alternative” to preview.'}
}
module.exports={constraints,dishName,alternative}
