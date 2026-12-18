import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {gatewayConfig,makeGateway} from '../src/bot-gateway.js'
import {formatBotReport} from '../src/bot-format.js'

const env={
  TELEGRAM_BOT_TOKEN:'123456:dummy_test_telegram_token',
  TELEGRAM_CHAT_ID:'123456789',
  EVIDENCE_GATEWAY_TOKEN:'local-test-key-not-a-secret'
}
const success=result=>Response.json({ok:true,result})
const result={query:'public transport',sources:[{name:'wikipedia',status:'ok'}],items:[{title:'Public transport',url:'https://en.wikipedia.org/wiki/Public_transport',provider:'wikipedia'}]}
function update(id,text,chat=Number(env.TELEGRAM_CHAT_ID),type='private') {
  return {update_id:id,message:{chat:{id:chat,type},from:{username:'private-handle',phone:'redact'},text}}
}

async function fixture(t) {
  const dir=await mkdtemp(join(tmpdir(),'evidence-gateway-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,'offset.json')
  const config=gatewayConfig({...env,EVIDENCE_STATE_FILE:file,EVIDENCE_TELEGRAM_ARCHIVE:join(dir,'public.json')})
  return {file,config,read:async()=>JSON.parse(await readFile(file,'utf8'))}
}

async function serve(t,config,steps={}) {
  const calls=[],searches=[]
  const server=await makeGateway({
    config,
    telegramFetch:async(url,options)=>{
      const u=new URL(url)
      assert.equal(u.origin,'https://api.telegram.org')
      assert.equal(options.redirect,'error')
      assert.equal(options.credentials,'omit')
      assert.equal(options.method,'POST')
      const route=u.pathname.split('/').at(-1)
      const body=JSON.parse(options.body)
      calls.push({route,body})
      if (!steps[route]) assert.fail('unexpected mocked Telegram operation: '+route)
      return steps[route](body)
    },
    professionalWith:async(input)=>{
      if (!steps.professional) assert.fail('unexpected professional request')
      return steps.professional(input)
    },
    discoverWith:async(input)=>{
      searches.push(input)
      if (!steps.discover) assert.fail('unexpected mocked discovery operation')
      return steps.discover(input)
    }
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const base='http://127.0.0.1:'+server.address().port
  const post=async(path,body={},token=env.EVIDENCE_GATEWAY_TOKEN)=>{
    const r=await fetch(base+path,{
      method:'POST',
      headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      body:JSON.stringify(body)
    })
    return {status:r.status,body:await r.json()}
  }
  return {post,calls,searches}
}

test('configuration requires separate tokens and a positive, safe private chat ID',()=>{
  for (const patch of [{TELEGRAM_BOT_TOKEN:''},{TELEGRAM_CHAT_ID:'-10001'},{TELEGRAM_CHAT_ID:'9999999999999999'},
    {EVIDENCE_GATEWAY_TOKEN:'short'},{EVIDENCE_GATEWAY_TOKEN:env.TELEGRAM_BOT_TOKEN},
    {EVIDENCE_GATEWAY_HOST:'example.test'},{EVIDENCE_GATEWAY_PORT:'65536'}]) {
    assert.throws(()=>gatewayConfig({...env,...patch}))
  }
  const config=gatewayConfig(env)
  assert.equal(config.port,3098)
  assert.equal(config.host,'127.0.0.1')
})

test('bad bearer tokens and malformed route payloads never invoke Telegram or discovery',async t=>{
  const {config}=await fixture(t)
  const a=await serve(t,config)
  assert.equal((await a.post('/poll',{},'incorrect')).status,401)
  assert.equal((await a.post('/unknown')).status,404)
  assert.equal((await a.post('/poll',{chat_id:'123'})).status,400)
  assert.equal((await a.post('/search',{update_id:'7'})).status,400)
  assert.equal((await a.post('/reply',{update_id:7,chat_id:'123'})).status,400)
  assert.deepEqual(a.calls,[])
  assert.deepEqual(a.searches,[])
})

test('one authorized update follows poll, search, reply, with ordered and persistent acknowledgements',async t=>{
  const {config,read}=await fixture(t)
  const a=await serve(t,config,{
    getUpdates:({offset})=>success(offset===0?[
      update(13,'Later update',998),
      update(11,'A group',Number(env.TELEGRAM_CHAT_ID),'group'),
      update(12,'/search Public transport'),
      update(10,'Unauthorized',999)
    ]: [update(13,'Later update',998)]),
    discover:input=>{assert.deepEqual(input,{topic:'public transport',lang:'en',limit:3,telegram:config.archive});return result},
    sendMessage:body=>{
      assert.equal(body.chat_id,Number(env.TELEGRAM_CHAT_ID))
      assert.match(body.text,/Wikipedia/)
      assert.deepEqual(body.link_preview_options,{is_disabled:true})
      assert.ok(!Object.hasOwn(body,'parse_mode'))
      assert.doesNotMatch(body.text,/private-handle|redact/)
      return success({message_id:20})
    }
  })
  assert.equal((await a.post('/search',{update_id:12})).status,409)
  assert.deepEqual(await a.post('/poll'),{status:200,body:{pending:true,update_id:12}})
  assert.equal((await read()).offset,12)
  assert.equal((await a.post('/reply',{update_id:12})).status,409)
  assert.equal((await a.post('/search',{update_id:13})).status,409)
  assert.deepEqual(await a.post('/search',{update_id:12}),{status:200,body:{update_id:12,ready:true}})
  assert.equal((await a.post('/search',{update_id:12})).status,200)
  assert.equal(a.searches.length,1)
  assert.deepEqual(await a.post('/reply',{update_id:12}),{status:200,body:{update_id:12,acknowledged:true}})
  assert.deepEqual(await read(),{offset:13,attempt:null,lastSent:12})
  assert.equal((await a.post('/reply',{update_id:12})).status,200)
  assert.equal(a.calls.filter(x=>x.route==='sendMessage').length,1)
  assert.deepEqual(await a.post('/poll'),{status:200,body:{pending:false}})
  assert.equal((await read()).offset,14)

  const reopened=await serve(t,config,{getUpdates:body=>{assert.equal(body.offset,14);return success([])}})
  assert.deepEqual(await reopened.post('/poll'),{status:200,body:{pending:false}})
  assert.equal((await reopened.post('/reply',{update_id:12})).status,200)
  assert.equal(reopened.calls.filter(x=>x.route==='sendMessage').length,0)
})

test('help commands and personal lookup input are answered without provider queries',async t=>{
  const {config}=await fixture(t)
  const a=await serve(t,config,{
    getUpdates:({offset})=>success(offset===0?[update(1,'/help')]:offset===2?[update(2,'/start')]:[update(3,'/search @private-name')]),
    sendMessage:()=>success({message_id:20})
  })
  for (const id of [1,2,3]) {
    assert.equal((await a.post('/poll')).body.update_id,id)
    assert.equal((await a.post('/reply',{update_id:id})).status,409)
    assert.equal((await a.post('/search',{update_id:id})).status,200)
    assert.equal((await a.post('/reply',{update_id:id})).status,200)
  }
  assert.deepEqual(a.searches,[])
  const sent=a.calls.filter(x=>x.route==='sendMessage')
  assert.match(sent[0].body.text,/global Telegram search/)
  assert.match(sent[2].body.text,/Do not send contact details/)
})

test('a definite rate limit leaves the update pending, then successful retry advances offset',async t=>{
  const {config,read}=await fixture(t)
  let attempts=0
  const a=await serve(t,config,{
    getUpdates:()=>success([update(7,'Transit')]),
    discover:()=>result,
    sendMessage:()=>++attempts===1?Response.json({ok:false,error_code:429,description:'rate limited'},{status:429}):success({message_id:22})
  })
  await a.post('/poll')
  await a.post('/search',{update_id:7})
  assert.equal((await a.post('/reply',{update_id:7})).status,502)
  assert.deepEqual(await read(),{offset:0,attempt:null,lastSent:null})
  assert.deepEqual((await a.post('/poll')).body,{pending:true,update_id:7})
  assert.equal((await a.post('/reply',{update_id:7})).status,200)
  assert.equal((await read()).offset,8)
})

test('an ambiguous send is not retried automatically, even after a restart',async t=>{
  const {config,read}=await fixture(t)
  const a=await serve(t,config,{
    getUpdates:()=>success([update(5,'Transit')]),
    discover:()=>result,
    sendMessage:()=>{throw Error(env.TELEGRAM_BOT_TOKEN+' private response')}
  })
  await a.post('/poll')
  await a.post('/search',{update_id:5})
  const failure=await a.post('/reply',{update_id:5})
  assert.equal(failure.status,502)
  assert.doesNotMatch(JSON.stringify(failure.body),/dummy_test_telegram_token|private response/)
  assert.equal((await a.post('/reply',{update_id:5})).status,409)
  assert.equal(a.calls.filter(x=>x.route==='sendMessage').length,1)
  assert.deepEqual(await read(),{offset:0,attempt:5,lastSent:null})
  const reopened=await serve(t,config)
  assert.equal((await reopened.post('/poll')).status,409)
  assert.deepEqual(reopened.calls,[])
})

test('a discovery error leaves the verified update ready to search again without sending',async t=>{
  const {config}=await fixture(t)
  let attempts=0
  const a=await serve(t,config,{
    getUpdates:()=>success([update(4,'Transit')]),
    discover:()=>{if(++attempts===1)throw Error('Private detail');return result},
    sendMessage:()=>success({message_id:20})
  })
  await a.post('/poll')
  const failed=await a.post('/search',{update_id:4})
  assert.equal(failed.status,502)
  assert.doesNotMatch(JSON.stringify(failed.body),/Private detail/)
  assert.equal((await a.post('/reply',{update_id:4})).status,409)
  assert.equal((await a.post('/search',{update_id:4})).status,200)
  assert.equal(a.calls.filter(x=>x.route==='sendMessage').length,0)
})

test('invalid persisted offset is not reset automatically',async t=>{
  const {config,file}=await fixture(t)
  await writeFile(file,'{"offset":-1,"attempt":null,"lastSent":null}\n')
  await assert.rejects(()=>makeGateway({config}),/state is invalid/)
  assert.match(await readFile(file,'utf8'),/"offset":-1/)
})

test('formatting bounds the message, suppresses Telegram excerpts and discards unsafe links',()=>{
  const rows=Array.from({length:22},()=>({provider:'datacite',title:'😀'.repeat(250),url:'https://doi.org/10.5555/'+('a'.repeat(330))}))
  rows.unshift({provider:'wikipedia',title:'Untrusted',url:'https://evil.example/x'})
  rows.unshift({provider:'telegram-archive',title:'Public channel #1',excerpt:'personal payload',channel:'metadata value',archive_id:'hidden digest'})
  const text=formatBotReport({query:'public transport',items:rows,sources:[{name:'crossref',status:'unavailable',reason:'private details'}]})
  assert.ok(text.length<=4000)
  assert.match(text,/Public channel #1/)
  assert.match(text,/Unavailable: Crossref/)
  assert.doesNotMatch(text,/evil\.example|personal payload|metadata value|hidden digest|private details/)
  assert.equal(formatBotReport({}).includes('No public results'),true)
})

test('plain Cyrillic goes to Russian Wikipedia, and Kazakh-specific letters select Kazakh',async t=>{
  const {config}=await fixture(t)
  const a=await serve(t,config,{
    getUpdates:({offset})=>success(offset===0?[update(1,'Городской транспорт')]:[update(2,'Қоғамдық көлік')]),
    discover:()=>result,
    sendMessage:()=>success({message_id:20})
  })
  for(const id of [1,2]) {
    assert.equal((await a.post('/poll')).body.update_id,id)
    assert.equal((await a.post('/search',{update_id:id})).status,200)
    assert.equal((await a.post('/reply',{update_id:id})).status,200)
  }
  assert.deepEqual(a.searches.map(x=>x.lang),['ru','kk'])
})

test('authorized professional command goes only to the publications adapter',async t=>{
  const {config}=await fixture(t)
  const a=await serve(t,config,{
    getUpdates:()=>success([update(25,'/professional Aida Example | Example University')]),
    professional:input=>{
      assert.deepEqual(input,{name:'Aida Example',organization:'Example University',domain:null,limit:4})
      return {name:input.name,organization:input.organization,items:[{title:'Public paper',url:'https://doi.org/10.1234/demo',catalogs:['crossref']}],sources:[]}
    },
    sendMessage:body=>{
      assert.match(body.text,/Professional publications/)
      assert.match(body.text,/https:\/\/doi.org\/10.1234\/demo/)
      return success({message_id:25})
    }
  })
  assert.equal((await a.post('/poll')).body.update_id,25)
  assert.equal((await a.post('/search',{update_id:25})).body.ready,true)
  assert.equal((await a.post('/reply',{update_id:25})).body.acknowledged,true)
  assert.deepEqual(a.searches,[])
})
