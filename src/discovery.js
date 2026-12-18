import {open} from 'node:fs/promises'
import {createHash} from 'node:crypto'

const USER_AGENT='OpenEvidenceWorkbench/0.2.0 (https://github.com/Madi007234/open-evidence-workbench)'
const API_BYTES=512*1024
const ARCHIVE_BYTES=4*1024*1024
export const providers=['wikipedia','crossref','datacite']
export const languages=['en','ru','kk']
const lower=s=>s.normalize('NFKC').toLowerCase()
const tokens=s=>lower(s).match(/[\p{L}\p{N}\p{M}]+/gu)??[]
const bounded=(s,n)=>Array.from(s).slice(0,n).join('')
const plain=(s,n=250)=>typeof s==='string'?bounded(s.replace(/\p{Cc}|\p{Cf}/gu,' ').replace(/\s+/gu,' ').trim(),n):''
function valueAt(data,key){const out=data?.[key];if(!Array.isArray(out))throw Error('Unexpected provider response');return out}
export function queryText(input){
 if(typeof input!=='string'||input.length>160||!input.trim())throw Error('Enter a topic of 1-160 characters.')
 const proposed=input.normalize('NFKC').trim()
 if(/[@]|https?:|(?:\d[ .()+-]*){7,}|\b(?:doxx?|home address|personal phone|account recovery)\b|домашний адрес|номер телефона|пробив/iu.test(proposed))throw Error('Use a public topic, not handles, contact data, URLs or personal lookup terms.')
 const normalized=tokens(proposed).join(' ')
 if(!normalized||normalized.length>160)throw Error('Enter a topic with letters or numbers.')
 return normalized
}
function config(name,q,lang,limit){
 if(name==='wikipedia'){
  const url=new URL('https://'+lang+'.wikipedia.org/w/rest.php/v1/search/page');url.search=new URLSearchParams({q,limit})
  return {url,decode:data=>valueAt(data,'pages').slice(0,limit).map(x=>({title:plain(x?.title,160),url:typeof x?.key==='string'?'https://'+lang+'.wikipedia.org/wiki/'+encodeURIComponent(x.key):'',kind:'encyclopedia'}))}
 }
 if(name==='crossref'){
  const url=new URL('https://api.crossref.org/works');url.search=new URLSearchParams({'query.bibliographic':q,rows:String(limit),select:'DOI,title,published'})
  return {url,decode:data=>valueAt(data?.message,'items').slice(0,limit).map(x=>doiRow(x?.DOI,x?.title?.[0],x?.published?.['date-parts']?.[0]?.[0],'publication'))}
 }
 if(name==='datacite'){
  const url=new URL('https://api.datacite.org/dois');url.search=new URLSearchParams({query:q,'page[size]':String(limit),'fields[dois]':'doi,titles,publicationYear'})
  return {url,decode:data=>valueAt(data,'data').slice(0,limit).map(x=>doiRow(x?.attributes?.doi??x?.id,x?.attributes?.titles?.[0]?.title,x?.attributes?.publicationYear,'research record'))}
 }
 throw Error('Unknown provider')
}
function doiRow(doi,title,year,kind){
 if(typeof doi!=='string'||doi.length>180||!/^10\.\d{4,9}\/[a-zA-Z0-9./_():;-]+$/u.test(doi)||doi.split('/').some(x=>x==='..'||x==='.'))return {}
 const key=doi.toLowerCase()
 return {title:plain(title,160),doi:key,url:'https://doi.org/'+key.split('/').map(encodeURIComponent).join('/'),...(Number.isInteger(year)?{year}:{}),kind}
}
async function boundedJson(response,max){
 if(!response.ok)throw Error('HTTP '+response.status)
 if(/^(?:text\/html)/i.test(response.headers.get('content-type')??''))throw Error('Provider returned a page instead of JSON')
 const advertised=Number(response.headers.get('content-length')??0)
 if(advertised>max||!response.body)throw Error('Provider response size limit exceeded')
 const reader=response.body.getReader(), chunks=[]
 let size=0
 try{
  while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>max)throw Error('Provider response size limit exceeded');chunks.push(Buffer.from(r.value))}
 }finally{await reader.cancel().catch(()=>{})}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,size)))
}
export async function readPublicCatalog(url,fetcher=globalThis.fetch) {
 const opts={signal:AbortSignal.timeout(7000),redirect:'error',credentials:'omit',headers:{accept:'application/json','user-agent':USER_AGENT}}
 return boundedJson(await fetcher(url,opts),API_BYTES)
}
async function request(name,query,lang,limit,fetcher){
 const c=config(name,query,lang,limit)
 try{
  return {provider:name,status:'ok',items:c.decode(await readPublicCatalog(c.url,fetcher)).filter(a=>a.title&&a.url).map(a=>({...a,provider:name}))}
 }catch(e){
  return {provider:name,status:'unavailable',reason:/^HTTP \d+$|^Provider |^Unexpected provider/.test(e.message??'')?plain(e.message,150):'Request failed or timed out',items:[]}
 }
}
function archiveText(text){
 if(typeof text==='string')return text
 if(!Array.isArray(text))return ''
 return text.slice(0,200).map(x=>typeof x==='string'?x:typeof x?.text==='string'?x.text:'').join('')
}
export async function telegramArchive(filename,query,limit){
 const handle=await open(filename,'r');let bytes
 try{
  const st=await handle.stat()
  if(!st.isFile()||st.size>ARCHIVE_BYTES)throw Error('Telegram archive must be a JSON file of at most 4 MiB.')
  const buf=Buffer.alloc(ARCHIVE_BYTES+1)
  const read=await handle.read(buf,0,buf.length,0)
  if(read.bytesRead>ARCHIVE_BYTES)throw Error('Telegram archive exceeds 4 MiB.')
  bytes=buf.subarray(0,read.bytesRead)
 }finally{await handle.close()}
 const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
 if(data?.type!=='public_channel'||!Array.isArray(data.messages)||!plain(data.name,100))throw Error('Only a single public_channel export is supported. Account exports, chats, contacts and private channels are not accepted.')
 if(data.messages.length>15000)throw Error('Telegram export is limited to 15,000 posts.')
 const archive_id=createHash('sha256').update(bytes).digest('hex')
 const words=new Set(tokens(query)), channel=plain(data.name,100), items=[]
 for(const post of data.messages){
  if(post?.type!=='message'||!Number.isSafeInteger(post.id)||post.id<=0)continue
  const body=bounded(archiveText(post.text),6000), textTokens=new Set(tokens(body))
  if(![...words].every(x=>textTokens.has(x)))continue
  const dated=typeof post.date==='string'&&/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2})?$/.test(post.date)?post.date:null
  items.push({provider:'telegram-archive',kind:'public channel post',title:channel+' #'+post.id,channel,post_id:post.id,date:dated,excerpt:plain(body,220),archive_id})
 }
 return {provider:'telegram-archive',status:'ok',items:items.sort((a,b)=>b.post_id-a.post_id).slice(0,limit)}
}
export async function discover(input,{fetcher=globalThis.fetch}={}){
 const {topic,lang='en',limit=5,telegram=null,offline=false}=input
 const q=queryText(topic)
 if(!languages.includes(lang))throw Error('Wikipedia language must be en, ru or kk.')
 if(!Number.isInteger(limit)||limit<1||limit>10)throw Error('Result limit must be 1-10 per source.')
 if(offline&&!telegram)throw Error('Offline search needs --telegram-archive FILE.')
 // Validate the local input before making any network request. It is never included in an online request.
 const local=telegram?await telegramArchive(telegram,q,limit):null
 const returned=offline?[]:await Promise.all(providers.map(name=>request(name,q,lang,limit,fetcher)))
 if(local)returned.push(local)
 const items=[], merged=new Map()
 for(const r of returned)for(const item of r.items){
  if(item.doi&&merged.has(item.doi)){merged.get(item.doi).providers.push(item.provider);continue}
  const copy={...item,providers:[item.provider]};items.push(copy)
  if(item.doi)merged.set(item.doi,copy)
 }
 return {schema:1,query:q,mode:offline?'offline':'public catalogs',sources:returned.map(r=>({name:r.provider,status:r.status,returned:r.items.length,...(r.reason?{reason:r.reason}:{})})),
  items,note:'Discovery results are leads, not verified evidence. Telegram results come from the selected local export, not global Telegram search.'}
}
