import {sources as compare} from './vendor/source-integrity/agents/sources.js'
const KEYWORDS=5
const SAME_TEXT=70
const reasonOrder={conflicted:0,'needs-evidence':1,'single-source-group':2,'multi-source-support':3}
const canon=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'')
const cmp=(a,b)=>a<b?-1:a>b?1:0
function groups(sources){
 const docs=[...sources].sort((a,b)=>cmp(a.id,b.id))
 const parent=new Map(docs.map(x=>[x.id,x.id]))
 const links=[]
 function root(key){while(parent.get(key)!==key)key=parent.get(key);return key}
 function join(a,b){let x=root(a),y=root(b);if(x>y)[x,y]=[y,x];if(x!==y)parent.set(y,x)}
 function similarity(a,b){return compare({draft:a.body,matchLength:KEYWORDS,sources:[{title:b.id,text:b.body}]}).findings[0].score}
 for(let i=0;i<docs.length;i++)for(let j=i+1;j<docs.length;j++){
  const a=docs[i],b=docs[j],reasons=[]
  if(a.host===b.host)reasons.push('same URL host')
  const p=canon(a.publisher)
  if(p&&p===canon(b.publisher))reasons.push('same declared publisher')
  if(a.sha256===b.sha256)reasons.push('identical file hash')
  const overlap=reasons.length?null:Math.min(similarity(a,b),similarity(b,a))
  if(overlap!==null&&overlap>=SAME_TEXT)reasons.push('substantial wording overlap')
  if(reasons.length){join(a.id,b.id);links.push({left:a.id,right:b.id,reasons,overlap})}
 }
 return {groupOf:new Map(docs.map(a=>[a.id,root(a.id)])),links}
}
const days=(a,b)=>(Date.parse(a)-Date.parse(b))/86400000
export function analyze(input){
 const byId=new Map(input.sources.map(x=>[x.id,x]))
 const {groupOf,links}=groups(input.sources)
 const claims=input.claims.map(c=>{
  const evidence=c.evidence.map(e=>{
   const body=byId.get(e.source).body,offset=body.indexOf(e.quote)
   return {...e,verified_in_snapshot:offset>=0,line:offset<0?null:body.slice(0,offset).split(/\r?\n/).length,group:groupOf.get(e.source)}
  })
  const support=[...new Set(evidence.filter(x=>x.verified_in_snapshot&&x.stance==='supports').map(x=>x.group))].sort()
  const contradictions=[...new Set(evidence.filter(x=>x.verified_in_snapshot&&x.stance==='contradicts').map(x=>x.group))].sort()
  const status=contradictions.length?'conflicted':support.length>=2?'multi-source-support':support.length?'single-source-group':'needs-evidence'
  return {id:c.id,text:c.text,status,support_groups:support,contradiction_groups:contradictions,unverified_quotes:evidence.filter(e=>!e.verified_in_snapshot).length,days_until_review:c.review_by?days(c.review_by,input.asOf):null,review_by:c.review_by,evidence}
 })
 const queue=claims.filter(c=>c.status!=='multi-source-support'||c.unverified_quotes||c.days_until_review!==null&&c.days_until_review<=0)
  .sort((a,b)=>(a.days_until_review??Infinity)-(b.days_until_review??Infinity)||reasonOrder[a.status]-reasonOrder[b.status]||cmp(a.id,b.id))
  .map(({id,status,review_by,days_until_review,unverified_quotes})=>({id,status,review_by,days_until_review,unverified_quotes}))
 return {schema:1,id:input.id,title:input.title,as_of:input.asOf,summary:{sources:input.sources.length,source_groups:new Set(groupOf.values()).size,claims:claims.length,needs_review:queue.length},
  policy:{match_words:KEYWORDS,minimum_bilateral_overlap_percent:SAME_TEXT,note:'Groups are conservative hints, not proof of source independence. Stances are supplied by the reviewer. Matching a quote verifies occurrence in a local snapshot, not truth.'},
  sources:input.sources.map(({body,...safe})=>({...safe,group:groupOf.get(safe.id)})),group_links:links,claims,review_queue:queue}
}
