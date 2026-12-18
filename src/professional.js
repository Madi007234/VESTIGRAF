import {readPublicCatalog} from './discovery.js'

const normalize=s=>typeof s==='string'?(s.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)??[]).join(' '):''
const label=(s,max=190)=>typeof s==='string'?s.replace(/[<>\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/gu,' ').trim().slice(0,max):''
function clean(value,max,pattern,error){
 if(typeof value!=='string'||value.length>max)throw Error(error)
 const s=value.normalize('NFKC').trim().replace(/\s+/g,' ')
 if(s.length>max||!pattern.test(s))throw Error(error)
 return s
}
const excludedDomains=['instagram.com','facebook.com','t.me','telegram.me','tiktok.com','linkedin.com','x.com','twitter.com','vk.com','github.com','youtube.com']
function officialDomain(input){
 if(input===null||input===undefined||input==='')return null
 if(typeof input!=='string'||input.length>180)throw Error('Enter only the institution domain, without a path.')
 const d=input.trim().toLowerCase()
 if(!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,18}$/u.test(d)||/(?:^|\.)(local|localhost|internal|onion|invalid)$/u.test(d)||excludedDomains.some(x=>d===x||d.endsWith('.'+x)))throw Error('Enter a public institution domain, not a social network or profile URL.')
 return d
}
export function professionalInput({name,organization,domain=null,limit=5}){
 const n=clean(name,90,/^[\p{L}\p{M}][\p{L}\p{M} .’'-]*$/u,'Enter a full professional name without handles or contact details.')
 const o=clean(organization,120,/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,’'()&-]*$/u,'Enter an institution name without links or contact details.')
 if(normalize(n).split(' ').filter(word=>Array.from(word).length>=2).length<2||!/\p{L}/u.test(o)||/\d{7,}/u.test(o))throw Error('Enter a full name and an institution.')
 if(!Number.isInteger(limit)||limit<1||limit>10)throw Error('Limit must be 1-10.')
 return {name:n,organization:o,domain:officialDomain(domain),limit}
}
function doiLink(value){
 if(typeof value!=='string'||value.length>180||!/^10\.\d{4,9}\/[a-z0-9./_():;-]+$/iu.test(value)||value.split('/').some(x=>x==='..'||x==='.'))return null
 return 'https://doi.org/'+value.toLowerCase().split('/').map(encodeURIComponent).join('/')
}
const orderedName=person=>[person?.given??person?.givenName,person?.family??person?.familyName].filter(x=>typeof x==='string'&&x.trim()).join(' ')
function authorNames(person){
 const ordered=orderedName(person)
 if(ordered&&person?.given&&person?.family||ordered&&person?.givenName&&person?.familyName)return [ordered]
 const full=person?.name
 if(typeof full!=='string'||person?.nameType==='Organizational')return []
 const comma=full.split(',')
 return comma.length===2?[full,comma.reverse().join(' ')]:[full]
}
function affiliationList(person){
 return Array.isArray(person?.affiliation)?person.affiliation.slice(0,20).map(x=>typeof x==='string'?x:x?.name).filter(v=>typeof v==='string'):[]
}
function crossref(conf){
 const url=new URL('https://api.crossref.org/works')
 url.search=new URLSearchParams({'query.author':conf.name,'query.affiliation':conf.organization,rows:'20',select:'DOI,title,published,author'})
 return {url,parse:x=>x?.message?.items?.slice(0,20).map(w=>({doi:w?.DOI,title:w?.title?.[0],year:w?.published?.['date-parts']?.[0]?.[0],authors:w?.author}))}
}
function dataCite(conf){
 const esc=v=>v.replaceAll('\\','\\\\').replaceAll('"','\\"')
 const name=esc(conf.name), familyLast=conf.name.split(' '), reversed=esc(familyLast.pop()+', '+familyLast.join(' '))
 const url=new URL('https://api.datacite.org/dois')
 url.search=new URLSearchParams({query:'(creators.name:"'+name+'" OR creators.name:"'+reversed+'") AND creators.affiliation.name:"'+esc(conf.organization)+'"','page[size]':'20',affiliation:'true','fields[dois]':'doi,titles,publicationYear,creators'})
 return {url,parse:x=>x?.data?.slice(0,20).map(({id,attributes:w}={})=>({doi:w?.doi??id,title:w?.titles?.[0]?.title,year:w?.publicationYear,authors:w?.creators}))}
}
function domainSearch(conf,kind){
 const url=new URL('https://www.google.com/search')
 const term='site:'+conf.domain+' "'+conf.name+'" '+(kind==='profile'?'profile OR faculty OR staff':'interview OR lecture')
 url.search=new URLSearchParams({q:term})
 return {kind,url:url.href}
}
export async function findProfessional(input,{fetcher=globalThis.fetch}={}){
 const conf=professionalInput(input)
 const nameKey=normalize(conf.name),orgKey=normalize(conf.organization)
 const groups=await Promise.all([['crossref',crossref(conf)],['datacite',dataCite(conf)]].map(async ([source,adapter])=>{
  try{
   const data=adapter.parse(await readPublicCatalog(adapter.url,fetcher))
   if(!Array.isArray(data))throw Error('Unexpected response')
   return {source,status:'ok',records:data}
  }catch{return {source,status:'unavailable',records:[]}}
 }))
 const matches=new Map()
 const uncertainties={exact_name_records:0,missing_or_other_affiliation:0,multiple_matching_authors:0}
 for(const g of groups)for(const record of g.records){
  const authors=Array.isArray(record.authors)?record.authors.slice(0,100):[]
  const same=authors.filter(a=>authorNames(a).some(n=>normalize(n)===nameKey))
  if(!same.length)continue
  uncertainties.exact_name_records++
  const sameOrg=same.map(a=>affiliationList(a).find(n=>normalize(n)===orgKey)).filter(Boolean)
  if(same.length>1){uncertainties.multiple_matching_authors++;continue}
  if(!sameOrg.length){uncertainties.missing_or_other_affiliation++;continue}
  const url=doiLink(record.doi),title=label(record.title)
  if(!url||!title)continue
  if(matches.has(url)){const p=matches.get(url);if(!p.catalogs.includes(g.source))p.catalogs.push(g.source);continue}
  matches.set(url,{title,url,year:Number.isSafeInteger(record.year)&&record.year>=1450&&record.year<2200?record.year:null,affiliation:label(sameOrg[0],120),catalogs:[g.source],basis:'exact name and institution on the same author record'})
 }
 const items=[...matches.values()].sort((a,b)=>(b.year??0)-(a.year??0)||(a.url<b.url?-1:1)).slice(0,conf.limit)
 return {
  mode:'professional-publications',name:conf.name,organization:conf.organization,
  sources:groups.map(g=>({name:g.source,status:g.status,records_checked:g.records.length})),
  items,matched_dois:matches.size,uncertainties,
  manual_links:conf.domain?['profile','interview'].map(k=>domainSearch(conf,k)):[],
  note:'Matches are publication metadata, not identity verification or evidence of current employment. Manual domain searches are links, not verified pages.'
 }
}
export function professionalCommand(args){
 if(typeof args!=='string'||args.length>400)throw Error('Invalid command')
 const values=args.split('|').map(s=>s.trim())
 if(values.length<2||values.length>3)throw Error('Use Name | Institution | optional official domain.')
 return professionalInput({name:values[0],organization:values[1],domain:values[2]})
}
