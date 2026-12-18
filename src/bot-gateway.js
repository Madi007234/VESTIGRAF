import {createServer} from 'node:http'
import {createHash,timingSafeEqual,randomUUID} from 'node:crypto'
import {readFile,mkdir,writeFile,rename,rm} from 'node:fs/promises'
import {dirname,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {discover,queryText} from './discovery.js'
import {findProfessional,professionalCommand} from './professional.js'
import {formatBotReport,formatProfessionalReport,helpText} from './bot-format.js'

class GatewayError extends Error {
  constructor(status,message) { super(message); this.status=status }
}
class TelegramRejection extends Error {}

const updateNumber=id=>Number.isSafeInteger(id)&&id>=0&&id<Number.MAX_SAFE_INTEGER
const digest=value=>createHash('sha256').update(value).digest()
const plainObject=x=>x&&typeof x==='object'&&!Array.isArray(x)
const validChat=value=>/^[1-9]\d{0,15}$/u.test(value)&&Number.isSafeInteger(Number(value))

export function gatewayConfig(env=process.env) {
  const botToken=env.TELEGRAM_BOT_TOKEN??''
  const chatId=env.TELEGRAM_CHAT_ID??''
  const gatewayToken=env.EVIDENCE_GATEWAY_TOKEN??''
  const host=env.EVIDENCE_GATEWAY_HOST??'127.0.0.1'
  const port=Number(env.EVIDENCE_GATEWAY_PORT??3098)
  if (!/^\d{1,16}:[A-Za-z0-9_-]{1,150}$/u.test(botToken)) throw Error('Set a valid TELEGRAM_BOT_TOKEN.')
  if (!validChat(chatId)) throw Error('Set TELEGRAM_CHAT_ID to the positive numeric ID of the allowed private chat.')
  if (!/^[!-~]{16,250}$/u.test(gatewayToken)) throw Error('Set EVIDENCE_GATEWAY_TOKEN to a random token of at least 16 characters, without spaces.')
  if (gatewayToken===botToken) throw Error('Use different bot and gateway tokens.')
  if (!['127.0.0.1','0.0.0.0'].includes(host)) throw Error('EVIDENCE_GATEWAY_HOST must be 127.0.0.1 or 0.0.0.0.')
  if (!Number.isInteger(port)||port<1024||port>65535) throw Error('EVIDENCE_GATEWAY_PORT must be a port from 1024 to 65535.')
  const stateFile=resolve(env.EVIDENCE_STATE_FILE??'/state/offset.json')
  const archive=env.EVIDENCE_TELEGRAM_ARCHIVE?.trim()||null
  return {botToken,chatId,gatewayToken,host,port,stateFile,archive}
}

async function loadState(file) {
  let text
  try { text=await readFile(file,'utf8') }
  catch (e) {
    if(e.code==='ENOENT') return {offset:0,attempt:null,lastSent:null}
    throw Error('Cannot read gateway state.')
  }
  try {
    const s=JSON.parse(text)
    if (!plainObject(s)||!Number.isSafeInteger(s.offset)||s.offset<0
      || !(s.attempt===null||updateNumber(s.attempt)&&s.attempt>=s.offset)
      || !(s.lastSent===null||updateNumber(s.lastSent)&&s.lastSent<s.offset)) throw Error('Invalid')
    return {offset:s.offset,attempt:s.attempt,lastSent:s.lastSent}
  } catch {
    throw Error('Gateway state is invalid. Inspect it before restarting. It was not overwritten.')
  }
}

async function saveState(file,value) {
  const temp=file+'.'+randomUUID()+'.tmp'
  await mkdir(dirname(file),{recursive:true,mode:0o700})
  try {
    await writeFile(temp,JSON.stringify(value)+'\n',{flag:'wx',mode:0o600,flush:true})
    await rename(temp,file)
  } finally {
    await rm(temp,{force:true}).catch(()=>{})
  }
}

async function readJsonBody(req) {
  if (!/^application\/json(?:\s*;|$)/iu.test(req.headers['content-type']??'')) {
    req.resume()
    throw new GatewayError(415,'Set Content-Type to application/json.')
  }
  let size=0
  const chunks=[]
  for await (const buf of req.iterator({destroyOnReturn:false})) {
    size+=buf.length
    if (size>1024) break
    chunks.push(buf)
  }
  if (size>1024) {req.resume();throw new GatewayError(413,'JSON body exceeds 1 KiB.')}
  let body
  try { body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))) }
  catch { throw new GatewayError(400,'Send a JSON object.') }
  if (!plainObject(body)) throw new GatewayError(400,'Send a JSON object.')
  return body
}

async function boundedResponse(response) {
  const max=1024*1024
  if (!response.body||Number(response.headers.get('content-length')??0)>max) throw Error('Unavailable')
  const reader=response.body.getReader(),chunks=[]
  let size=0
  try {
    while(true) {
      const part=await reader.read()
      if(part.done) break
      size+=part.value.length
      if(size>max) throw Error('Unavailable')
      chunks.push(Buffer.from(part.value))
    }
  } finally { await reader.cancel().catch(()=>{}) }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,size)))
}

async function telegramCall(fetcher,token,route,body) {
  let response,data
  try {
    response=await fetcher('https://api.telegram.org/bot'+token+'/'+route,{
      method:'POST',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(10_000),
      headers:{'content-type':'application/json'},body:JSON.stringify(body)
    })
    data=await boundedResponse(response)
  } catch { throw Error('Telegram could not be reached or returned an invalid response.') }
  if (data?.ok===false&&Number.isInteger(data.error_code)&&data.error_code>=400&&data.error_code<500&&data.error_code===response.status) throw new TelegramRejection('Telegram rejected the request.')
  if (!response.ok||data?.ok!==true||!Object.hasOwn(data,'result')) throw Error('Telegram returned an unexpected response.')
  return data.result
}

function routeText(text) {
  const value=text.trim()
  const command=/^\/([a-z]+)(?:@[a-zA-Z0-9_]+)?(?=\s|$)/iu.exec(value)
  if (command) {
    const name=command[1].toLowerCase()
    if (name==='start'||name==='help') return {answer:helpText}
    if (name==='professional') {
      try { return {professional:professionalCommand(value.slice(command[0].length).trim())} }
      catch { return {answer:'Use /professional Full name | Institution | optional official domain. Enter professional information only.'} }
    }
    if (name!=='search') return {answer:'I do not recognize this command. '+helpText}
  }
  let topic
  try { topic=queryText(command?value.slice(command[0].length).trim():value) }
  catch { return {answer:'Send a public topic of 1-160 characters. Do not send contact details, handles, links or personal lookup requests.'} }
  const lang=/[әғқңөұүһі]/u.test(topic)?'kk':/\p{Script=Cyrillic}/u.test(topic)?'ru':'en'
  return {topic,lang}
}

export async function makeGateway({config=gatewayConfig(),telegramFetch=globalThis.fetch,discoverWith=discover,professionalWith=findProfessional}={}) {
  let state=await loadState(config.stateFile)
  let pending=null,busy=false
  const expected=digest('Bearer '+config.gatewayToken)
  const telegram=(route,body)=>telegramCall(telegramFetch,config.botToken,route,body)

  async function updateState(next) {
    try { await saveState(config.stateFile,next) }
    catch { throw new GatewayError(503,'Gateway state could not be saved.') }
    state=next
  }

  function ensureCertain() {
    if(state.attempt!==null) throw new GatewayError(409,'Previous delivery is uncertain. Check the private chat and gateway state before resuming.')
  }

  async function poll() {
    ensureCertain()
    if (pending) return {pending:true,update_id:pending.id}
    let received
    try { received=await telegram('getUpdates',{offset:state.offset,limit:25,timeout:0,allowed_updates:['message']}) }
    catch { throw new GatewayError(502,'Telegram polling failed.') }
    if (!Array.isArray(received)||received.length>25||received.some(row=>!updateNumber(row?.update_id))) throw new GatewayError(502,'Telegram returned invalid updates.')
    const ordered=[...received].sort((a,b)=>a.update_id-b.update_id)
    let offset=state.offset
    for (const row of ordered) {
      if (row.update_id<offset) continue
      const msg=row.message
      if (msg?.chat?.type==='private'&&String(msg.chat.id)===config.chatId
        &&typeof msg.text==='string'&&msg.text.trim()) {
        if (offset!==state.offset) await updateState({...state,offset})
        pending={id:row.update_id,ready:false,...routeText(msg.text)}
        return {pending:true,update_id:pending.id}
      }
      offset=row.update_id+1
    }
    if (offset!==state.offset) await updateState({...state,offset})
    return {pending:false}
  }

  async function search(id) {
    ensureCertain()
    if (pending?.id!==id) throw new GatewayError(409,'No matching pending update. Poll again.')
    if (!pending.answer) {
      try {
        if (pending.professional) {
          const report=await professionalWith({...pending.professional,limit:4})
          pending.answer=formatProfessionalReport(report)
        } else {
          const report=await discoverWith({topic:pending.topic,lang:pending.lang,limit:3,telegram:config.archive})
          pending.answer=formatBotReport(report)
        }
      } catch { throw new GatewayError(502,'Public discovery could not finish. Try again.') }
    }
    pending.ready=true
    return {update_id:id,ready:true}
  }

  async function reply(id) {
    ensureCertain()
    if (id===state.lastSent) return {update_id:id,acknowledged:true}
    if (pending?.id!==id||!pending.ready||!pending.answer) throw new GatewayError(409,'No matching prepared update. Poll and search first.')
    await updateState({...state,attempt:id})
    try {
      const sent=await telegram('sendMessage',{
        chat_id:Number(config.chatId),text:pending.answer,link_preview_options:{is_disabled:true}
      })
      if (!Number.isSafeInteger(sent?.message_id)||sent.message_id<0) throw Error('Invalid confirmation')
    } catch (e) {
      if(e instanceof TelegramRejection) {
        await updateState({...state,attempt:null})
        throw new GatewayError(502,'Telegram rejected the message. The update is still pending.')
      }
      throw new GatewayError(502,'Telegram delivery could not be confirmed. Automatic retry is blocked.')
    }
    await updateState({offset:id+1,attempt:null,lastSent:id})
    pending=null
    return {update_id:id,acknowledged:true}
  }

  return createServer({requestTimeout:20_000,headersTimeout:10_000},async(req,res)=>{
    const out=(level,value)=>{
      res.writeHead(level,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'})
      res.end(JSON.stringify(value)+'\n')
    }
    if (!timingSafeEqual(digest(req.headers.authorization??''),expected)) {
      req.resume();return out(401,{error:'Unauthorized.'})
    }
    const path=req.url
    if (req.method!=='POST'||!['/poll','/search','/reply'].includes(path)) {
      req.resume();return out(404,{error:'Endpoint not found.'})
    }
    let owned=false
    try {
      const body=await readJsonBody(req)
      if (path==='/poll'&&Object.keys(body).length!==0) throw new GatewayError(400,'Poll expects an empty JSON object.')
      if (path!=='/poll'&&(Object.keys(body).length!==1||!updateNumber(body.update_id))) throw new GatewayError(400,'Provide only a numeric update_id.')
      if (busy) throw new GatewayError(409,'Gateway is busy. Retry after the current request.')
      busy=true;owned=true
      return out(200,await (path==='/poll'?poll():path==='/search'?search(body.update_id):reply(body.update_id)))
    } catch(e) {
      return out(e instanceof GatewayError?e.status:500,{error:e instanceof GatewayError?e.message:'Gateway operation failed.'})
    } finally {
      if (owned) busy=false
    }
  })
}

async function main() {
  const config=gatewayConfig()
  const server=await makeGateway({config})
  server.on('error',()=>{console.error('Gateway could not listen on the configured address.');process.exitCode=1})
  server.listen(config.port,config.host,()=>console.log('Gateway listening on '+config.host+':'+config.port+'.'))
}
if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(error=>{console.error(error.message);process.exitCode=1})
}
