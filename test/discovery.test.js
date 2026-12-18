import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {discover,queryText,telegramArchive} from '../src/discovery.js'

const demo=resolve('examples/telegram-public-demo.json')
const cli=resolve('src/cli.js')
function reply(data){return new Response(JSON.stringify(data),{headers:{'content-type':'application/json'}})}
async function temp(t){
 const d=await mkdtemp(join(tmpdir(),'public-discovery-'));t.after(()=>rm(d,{recursive:true,force:true}));return d
}
test('topic input normalizes accents and punctuation without providers doing queries by identity',()=>{
 assert.equal(queryText('  Общественный транспорт, 2026  '),'общественный транспорт 2026')
 for(const q of ['@account','hidden@example.test','https://example.test','+1 555 100 2020','home address'])assert.throws(()=>queryText(q),/Use a public topic/)
})
test('only three fixed official endpoints are requested and limit is bounded',async()=>{
 const seen=[]
 await discover({topic:'transit studies',lang:'kk',limit:3},{fetcher:async(u,c)=>{
  seen.push(u.href);assert.equal(c.redirect,'error');assert.equal(c.credentials,'omit')
  if(u.hostname==='kk.wikipedia.org')return reply({pages:[]})
  if(u.hostname==='api.crossref.org')return reply({message:{items:[]}})
  if(u.hostname==='api.datacite.org')return reply({data:[]})
  assert.fail('unexpected host')
 }})
 assert.equal(seen.length,3);assert.ok(seen.some(s=>s.includes('limit=3')));assert.ok(seen.some(s=>s.includes('rows=3')))
})
test('duplicate DOI is merged without hiding contributing catalogs',async()=>{
 const r=await discover({topic:'transport'}, {fetcher:async u=>{
  if(u.hostname.includes('wikipedia'))return reply({pages:[{title:'Public transport',key:'Public_transport'}]})
  if(u.hostname==='api.crossref.org')return reply({message:{items:[{DOI:'10.1234/Transit',title:['Transit report']}]}})
  return reply({data:[{attributes:{doi:'10.1234/transit',titles:[{title:'Transit report'}]}}]})
 }})
 assert.equal(r.items.length,2)
 assert.deepEqual(r.items.find(x=>x.doi).providers,['crossref','datacite'])
 assert.equal(r.items.find(x=>x.doi).url,'https://doi.org/10.1234/transit')
})
test('a rate limited catalog reports unavailability without suppressing other results',async()=>{
 const r=await discover({topic:'transit'}, {fetcher:async u=>u.hostname.includes('wikipedia')?reply({pages:[{title:'Transit',key:'Transit'}]}):new Response('rate limited',{status:429})})
 assert.equal(r.items.length,1);assert.equal(r.sources.filter(x=>x.reason==='HTTP 429').length,2)
})
test('invalid DOI paths and remote-provided URLs never become result links',async()=>{
 const r=await discover({topic:'transit'}, {fetcher:async u=>{
  if(u.hostname.includes('wikipedia'))return reply({pages:[{title:'Transit',key:'Transit',url:'https://untrusted.example'}]})
  if(u.hostname==='api.crossref.org')return reply({message:{items:[{DOI:'10.2222/../other',title:['Invalid']}]}})
  return reply({data:[]})
 }})
 assert.deepEqual(r.items.map(x=>x.url),['https://en.wikipedia.org/wiki/Transit'])
})
test('oversized provider responses are rejected per source',async()=>{
 const r=await discover({topic:'transit'}, {fetcher:async()=>new Response('bounded',{headers:{'content-length':String(2**20)}})})
 assert.ok(r.sources.every(x=>x.status==='unavailable'));assert.equal(r.items.length,0)
})
test('offline Telegram search finds text and rich-text parts without running fetch',async()=>{
 const r=await discover({topic:'public transport',telegram:demo,offline:true},{fetcher:()=>{assert.fail('network must stay offline')}})
 assert.deepEqual(r.items.map(x=>x.post_id),[102,101]);assert.match(r.items[0].archive_id,/^[a-f0-9]{64}$/)
 assert.ok(!Object.hasOwn(r.items[0],'sender'))
})
test('a private or account-wide archive is blocked before any public provider runs',async t=>{
 const dir=await temp(t);const f=join(dir,'result.json')
 for(const x of [{type:'private_channel',name:'Private',messages:[]},{about:'Full export',chats:{list:[]}}]){
  await writeFile(f,JSON.stringify(x))
  await assert.rejects(()=>discover({topic:'transit',telegram:f},{fetcher:()=>{assert.fail('unexpected network call')}}),/single public_channel/)
 }
})
test('a valid Telegram export is not transmitted to the public catalogs',async()=>{
 const visited=[]
 await discover({topic:'transit',telegram:demo},{fetcher:async(url)=>{
  visited.push(url.href)
  if(url.hostname.includes('wikipedia'))return reply({pages:[]})
  if(url.hostname==='api.crossref.org')return reply({message:{items:[]}})
  return reply({data:[]})
 }})
 assert.equal(visited.length,3)
 assert.ok(visited.every(x=>!x.includes('telegram')&&!x.includes('Platform')&&x.includes('transit')))
})
test('Telegram channel search requires all tokens and enforces the result limit',async()=>{
 assert.equal((await telegramArchive(demo,'public library',10)).items.length,0)
 assert.equal((await telegramArchive(demo,'public transport',1)).items[0].post_id,102)
})
test('CLI runs offline search and preserves an existing output',async t=>{
 const dir=await temp(t),out=join(dir,'results.json')
 const args=[cli,'search','public transport','--telegram-archive',demo,'--offline','--out',out]
 const p=spawnSync(process.execPath,args,{encoding:'utf-8'})
 assert.equal(p.status,0,p.stderr)
 const saved=JSON.parse(await readFile(out,'utf8'))
 assert.equal(saved.items.length,2)
 const q=spawnSync(process.execPath,args,{encoding:'utf-8'})
 assert.equal(q.status,1);assert.match(q.stderr,/path exists/)
})
test('offline mode without an archive and invalid configuration fail before fetch',async()=>{
 for(const x of [{topic:'transit',offline:true},{topic:'transit',limit:11},{topic:'transit',lang:'xx'}])
  await assert.rejects(()=>discover(x,{fetcher:()=>{assert.fail('unexpected network call')}}))
})
