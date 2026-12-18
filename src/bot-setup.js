import {randomBytes, timingSafeEqual} from 'node:crypto'
import {setTimeout as pause} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'

function tokenCheck(token){
 if(typeof token!=='string'||!/^\d{5,20}:[\w-]{20,100}$/.test(token))
  throw new Error('Set TELEGRAM_BOT_TOKEN in your local .env before pairing.')
}
function ownerChat(result,expected){
 const secret=Buffer.from(expected)
 for(const item of result){
  const m=item?.message, t=m?.text
  if(m?.chat?.type!=='private'||m?.from?.is_bot!==false||!Number.isSafeInteger(m?.chat?.id)||m.chat.id<=0||m?.from?.id!==m.chat.id||typeof t!=='string')continue
  const candidate=Buffer.from(t)
  if(candidate.length===secret.length&&timingSafeEqual(candidate,secret))return m.chat.id
 }
 return null
}
async function readUpdates(token,fetcher){
 try{
  const r=await fetcher('https://api.telegram.org/bot'+token+'/getUpdates',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
   headers:{'content-type':'application/json'},body:JSON.stringify({limit:100,timeout:3,allowed_updates:['message']})
  })
  if(r.status===409)throw new Error('Telegram reports another polling process or an active webhook. Stop it before pairing.')
  if(!r.ok)throw new Error('Telegram pairing request failed (HTTP '+r.status+').')
  const data=await r.json()
  if(data.ok!==true||!Array.isArray(data.result))throw new Error('Telegram returned an unexpected pairing response.')
  return data.result
 }catch(error){
  if(/^Telegram (reports|pairing|returned)/.test(error.message??''))throw error
  throw new Error('Could not reach Telegram. Check your connection and try again.')
 }
}
export async function pair({
 token=process.env.TELEGRAM_BOT_TOKEN,fetcher=fetch,code=randomBytes(5).toString('hex'),
 print=console.log,now=Date.now,sleep=pause,timeoutMs=90000
}={}){
 tokenCheck(token)
 if(!/^[a-f0-9]{10}$/.test(code))throw new Error('Invalid pairing code.')
 const message='/pair '+code
 print('Send this in your new bot\'s private Telegram chat within 90 seconds: '+message)
 const end=now()+timeoutMs
 while(now()<end){
  const id=ownerChat(await readUpdates(token,fetcher),message)
  if(id!==null&&now()<end)return id
  await sleep(Math.min(1500,Math.max(0,end-now())))
 }
 throw new Error('Pairing expired. Run again for a new code.')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const id=await pair()
  console.log('Set this in your local .env: TELEGRAM_CHAT_ID='+id)
 }catch(error){console.error(error.message);process.exitCode=1}
}
