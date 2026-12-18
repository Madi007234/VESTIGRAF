import {createHash} from 'node:crypto'
import {open,realpath} from 'node:fs/promises'
import {dirname,relative,resolve,sep,isAbsolute} from 'node:path'
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const decoder=new TextDecoder('utf-8',{fatal:true})
export const json=v=>JSON.stringify(v,null,2)+'\n'
const fail=m=>{throw new Error(m)}
function text(v,label,max=320){if(typeof v!=='string'||!v.trim()||v.length>max||/\p{Cc}/u.test(v))fail('Invalid '+label);return v.trim()}
function date(v,label){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))fail('Invalid '+label);const n=new Date(v);if(!Number.isFinite(+n)||n.toISOString().slice(0,10)!==v)fail('Invalid '+label);return v}
function id(v,label){if(typeof v!=='string'||!/^[a-z][a-z0-9-]{0,31}$/.test(v))fail('Invalid '+label);return v}
function array(a,label,max,min=1){if(!Array.isArray(a)||a.length<min||a.length>max)fail('Invalid '+label+', expected '+min+'-'+max+' entries');return a}
function object(o,label){if(!o||typeof o!=='object'||Array.isArray(o))fail('Invalid '+label);return o}
function unique(set,key,label){if(set.has(key))fail('Duplicate '+label+': '+key);set.add(key)}
async function read(path,max){
 const f=await open(path,'r')
 try{const st=await f.stat();if(!st.isFile()||st.size>max)fail('Invalid file size: '+path)
 const buf=Buffer.alloc(max+1)
 const {bytesRead}=await f.read(buf,0,buf.length,0)
 if(bytesRead>max)fail('File too large: '+path)
 return buf.subarray(0,bytesRead)
 }finally{await f.close()}
}
function safeFile(v){
 if(typeof v!=='string'||v.length>160||!/^sources\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.txt$/.test(v)||v.split('/').some(x=>x==='.'||x==='..'))fail('Use a relative .txt file inside sources/')
 return v
}
function httpUrl(v){
 const raw=text(v,'source URL',500); let u
 try{u=new URL(raw)}catch{fail('Invalid source URL')}
 if(!['https:','http:'].includes(u.protocol)||!u.hostname||u.username||u.password)fail('Source URL must be public HTTP(S) metadata without credentials')
 return {url:u.href,host:u.hostname.replace(/^www\./,'')}
}
export async function loadCase(filename){
 const full=await realpath(filename),root=dirname(full),bytes=await read(full,128*1024)
 const raw=object(JSON.parse(decoder.decode(bytes)),'case')
 if(raw.schema!==1)fail('Unsupported case schema')
 const ids=new Set(),names=new Set(),claims=new Set(),src=[]
 for(const s of array(raw.sources,'sources',16)){
  object(s,'source');const key=id(s.id,'source id'),file=safeFile(s.file)
  unique(ids,key,'source id');unique(names,file,'source file')
  const to=await realpath(resolve(root,file)), rel=relative(root,to)
  if(isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))fail('Source is outside the case directory')
  const content=await read(to,64*1024), body=decoder.decode(content)
  if(!body.trim()||body.length>16000)fail('Source text must be 1-16,000 characters: '+key)
  src.push({id:key,file,title:text(s.title,'source title'),publisher:text(s.publisher,'publisher',120),captured:date(s.captured,'capture date'),...httpUrl(s.url),sha256:hash(content),bytes:content.length,body})
 }
 const asOf=date(raw.as_of,'as_of'), cases=[]
 for(const c of array(raw.claims,'claims',80)){
  object(c,'claim');const key=id(c.id,'claim id');unique(claims,key,'claim id')
  const seen=new Set()
  const evidence=array(c.evidence,'claim evidence',32,0).map(e=>{
   object(e,'evidence');const source=id(e.source,'evidence source')
   if(!ids.has(source))fail('Unknown evidence source: '+source)
   if(!['supports','contradicts','context'].includes(e.stance))fail('Invalid evidence stance')
   const quote=text(e.quote,'evidence quote',500);unique(seen,JSON.stringify([source,e.stance,quote]),'evidence row')
   return {source,stance:e.stance,quote}
  })
  cases.push({id:key,text:text(c.text,'claim text',800),review_by:c.review_by===undefined?null:date(c.review_by,'review date'),evidence})
 }
 const title=text(raw.title,'case title'), key=id(raw.id,'case id')
 return {id:key,title,asOf,sources:src,claims:cases,manifest:{schema:1,case_id:key,case_sha256:hash(bytes),sources:src.map(({id,file,bytes,sha256})=>({id,file,bytes,sha256})).sort((a,b)=>a.id.localeCompare(b.id))}}
}
export async function verifyCase(filename,manifestFile){
 const supplied=JSON.parse(decoder.decode(await read(manifestFile,128*1024)))
 const actual=(await loadCase(filename)).manifest
 if(supplied?.schema!==1||supplied.case_id!==actual.case_id||supplied.case_sha256!==actual.case_sha256||!Array.isArray(supplied.sources)||supplied.sources.length!==actual.sources.length)return false
 const byId=new Map(supplied.sources.map(o=>[o?.id,o]))
 return byId.size===supplied.sources.length&&actual.sources.every(row=>{const check=byId.get(row.id);return check&&['id','file','bytes','sha256'].every(k=>check[k]===row[k])})
}
