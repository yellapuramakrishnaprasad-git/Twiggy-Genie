// No network or microphone. Test the same handlers shipped in index.html.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const {profile,run}=require('./commerce')
const genie=require('./genie')
const dishes=require('./twiggy_genie_v1/dishes.json')
const restaurants=require('./twiggy_genie_v1/restaurants.json')

function catalogue(){
 let checks=0
 for(const d of dishes){
  const r=restaurants.find(r=>r.id===d.restaurant_id)
  for(const [diet,avoid] of [...['veg','nonveg','jain','eggetarian'].map(x=>[x,null]),...d.allergens.map(a=>['nonveg',a])]){
   const p=profile({city:r.city,diet,allergens:avoid?[avoid]:[],budget:10000})
   const ok=r.is_open&&!avoid&&(diet==='nonveg'||(diet==='eggetarian'?d.veg_type!=='nonveg':d.veg_type==='veg'&&(diet!=='jain'||d.jain_friendly)))
   const add=()=>run({profile:p,cart:[],orders:[]},'add_to_cart',{dish_id:d.id})
   if(ok)assert.equal(add().items[0].id,d.id)
   else assert.throws(add,/Closed, outside city or incompatible/)
   checks++
  }
 }
 console.log(checks,'catalogue checks passed')
}

function voice(){
 const js=fs.readFileSync('index.html','utf8').split('<script>')[1].split('</script>')[0]
 new vm.Script(js)
 const fields={mic:{},example:{},speak:{checked:true},voice:{},prompt:{}}
 let spoken
 const window={SpeechRecognition:class{
  start(){this.onstart();this.onresult({results:[[{transcript:'  mujhe teekha khana 300 ke andar  '}] ]})}
 },speechSynthesis:{cancel(){},speak(s){spoken=s.text;s.onstart();s.onend()}}}
 const ctx={window,$:k=>fields[k],speechSynthesis:window.speechSynthesis,SpeechSynthesisUtterance:class{constructor(t){this.text=t}}}
 vm.runInNewContext(js.slice(js.indexOf('function readReply'),js.indexOf("api('options')")),ctx)
 fields.mic.onclick()
 assert.equal(fields.prompt.value,'mujhe teekha khana 300 ke andar')
 fields.speak.onchange()
 assert.equal(spoken,'Twiggy Genie is ready.')
 assert.equal(fields.voice.textContent,'Read aloud complete')
 console.log('Simulated recognition and synthesis callbacks passed')
 return fields.prompt.value
}

async function conversation(){
 const state={profile:profile({diet:'nonveg',city:'Bengaluru',budget:1000}),cart:[],orders:[]}
 const call=(name,args)=>run(state,name,args)
 const say=text=>genie({text},call)
 assert.equal((await say(voice())).kind,'preview')
 assert.equal(call('view_cart').limits.max_total,300)
 await assert.rejects(say('make it ten'),/exceeds/)
 await say('remove it')
 assert.equal((await say('veg dosa under Rs 400 in 35 minutes without peanuts and dairy')).kind,'preview')
 const before=call('view_cart')
 assert.deepEqual(before.limits,{max_total:400,max_eta:35,diet:'veg',exclude_allergens:['peanut','dairy']})
 assert.throws(()=>call('edit_cart',{dish_id:before.items[0].id,quantity:10,max_total:1000}),/exceeds/)
 assert.deepEqual(before,call('view_cart'))
 assert.equal((await say('make it')).kind,'ask')
 await say('remove it')
 assert.equal((await say('butter chicken')).kind,'preview')
 assert.match(call('view_cart').items[0].name,/Butter Chicken/)
 console.log('Diet, budget, ETA, allergy carryover, atomic edits, empty reset and named dishes passed')
}
catalogue()
conversation().catch(e=>{console.error(e);process.exitCode=1})
