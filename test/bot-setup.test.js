import test from 'node:test'
import assert from 'node:assert/strict'
import {pair} from '../src/bot-setup.js'
const code='2ab456ef90',token='123456:mock_token_not_a_real_credential'
const response=result=>new Response(JSON.stringify({ok:true,result}),{headers:{'content-type':'application/json'}})
function message(type,id,text,from=id,bot=false){return {message:{chat:{type,id},from:{id:from,is_bot:bot},text}}}
test('pairing selects only an exact challenge from a matching human private chat',async()=>{
 const printed=[]
 const chat=await pair({token,code,print:s=>printed.push(s),fetcher:async(url,opts)=>{
  assert.equal(new URL(url).hostname,'api.telegram.org')
  assert.equal(opts.method,'POST')
  assert.deepEqual(JSON.parse(opts.body).allowed_updates,['message'])
  return response([message('group',1,'/pair '+code),message('private',2,'/pair '+code,3),message('private',4,'/pair '+code,4,true),message('private',5,'/pair incorrect'),message('private',6,'/pair '+code)])
 }})
 assert.equal(chat,6)
 assert.ok(printed.every(s=>!s.includes(token)))
})
test('pairing never exposes an access token in a network exception',async()=>{
 await assert.rejects(()=>pair({token,code,print:()=>{},fetcher:async()=>{throw Error('private URL '+token)}}),error=>!error.message.includes(token)&&/Could not reach/.test(error.message))
})
test('separate poller conflicts are explained without making changes',async()=>{
 await assert.rejects(()=>pair({token,code,print:()=>{},fetcher:async()=>new Response('',{status:409})}),/another polling process/)
})
test('pairing expires without an exact private response',async()=>{
 let now=0,count=0
 await assert.rejects(()=>pair({token,code,timeoutMs:2000,now:()=>now,sleep:async ms=>{now+=ms},print:()=>{},fetcher:async()=>{count++;return response([])}}),/Pairing expired/)
 assert.equal(count,2)
})
