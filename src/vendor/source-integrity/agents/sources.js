import {arr,obj,str,tokens,summary,round,InputError} from '../core/input.js'

function phrases(value, length){
 const text=value.normalize('NFKC')
 const words=Array.from(text.matchAll(/[\p{L}\p{N}\p{M}]+/gu),m=>({value:m[0].toLowerCase(),start:m.index,end:m.index+m[0].length}))
 const index=new Map()
 for(let i=0;i+length<=words.length;i++){
  const key=words.slice(i,i+length).map(w=>w.value).join(' ')
  if(!index.has(key))index.set(key,i)
 }
 function excerpt(i){
  const start=words[Math.max(0,i-4)].start
  const end=words[Math.min(words.length-1,i+length+3)].end
  const match=words[i]
  // Keep the first matching word in view even if neighboring tokens are unusually long.
  const from=Math.max(start,match.start-100)
  const to=Math.min(end,from+360)
  return {word:i+1,excerpt:(from>0?'…':'')+text.slice(from,to)+(to<text.length?'…':'')}
 }
 return {index,excerpt}
}
export function sources(input){
 const length=input.matchLength??4
 if(!Number.isInteger(length)||length<3||length>12)throw new InputError('Match length must be a whole number from 3 to 12.')
 const draft=str(input.draft,'draft'),q=phrases(draft,length)
 const query=input.query?new Set(tokens(str(input.query,'source search',200))):null
 const related=[]
 const findings=arr(input.sources,'sources',30).map(x=>{
  obj(x,'source');const title=str(x.title,'title',160),text=str(x.text,'source text'),original=phrases(text,length)
  const overlap=[...q.index.keys()].filter(t=>original.index.has(t))
  if(query){const t=new Set(tokens(title+' '+text));const hits=[...query].filter(word=>t.has(word)).length;if(hits)related.push({title,hits})}
  const score=q.index.size?round(overlap.length/q.index.size*100):0
  const evidence=overlap.slice(0,3).map(phrase=>({
   phrase:phrase.slice(0,240),draft:q.excerpt(q.index.get(phrase)),source:original.excerpt(original.index.get(phrase))
  }))
  return {title,detail:overlap.length+' shared '+length+'-word phrases ('+score+'% of unique draft phrases).',status:overlap.length?'review':'no match',score,evidence}
 }).sort((a,b)=>b.score-a.score)
 return {...summary('Source overlap',{Sources:findings.length,Matches:findings.filter(f=>f.status==='review').length,'Words per match':length},findings,'Compares supplied sources only. Similarity is not a plagiarism finding or an AI-authorship score. Check quotations and citations manually.'),related:related.sort((a,b)=>b.hits-a.hits)}
}
