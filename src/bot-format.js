export const helpText='Send a public topic, or use /search public transport. Results cover Wikipedia, Crossref, DataCite and, if configured, one local export of a public Telegram channel. For published work use /professional Full name | Institution. This is not a personal lookup tool or a global Telegram search.'

function slice(value, max) {
  let text=value.slice(0,max)
  if (/[\uD800-\uDBFF]$/u.test(text)) text=text.slice(0,-1)
  return text
}

function label(value, max) {
  if (typeof value!=='string') return ''
  return slice(value.replace(/\p{Cc}|\p{Cf}/gu,' ').replace(/(?:https?:\/\/|www\.)\S+/giu,'[link omitted]').replace(/\s+/gu,' ').trim(),max)
}

function publicLink(value) {
  if (typeof value!=='string'||value.length>420) return ''
  try {
    const url=new URL(value)
    if (url.protocol!=='https:'||url.username||url.password||url.port||url.search||url.hash) return ''
    if (url.hostname==='doi.org'&&/^\/10\.\d{4,9}\/.+$/u.test(url.pathname)) return url.href
    if (['en.wikipedia.org','ru.wikipedia.org','kk.wikipedia.org'].includes(url.hostname)&&/^\/wiki\/[^/]/u.test(url.pathname)) return url.href
  } catch {}
  return ''
}

const labels={wikipedia:'Wikipedia',crossref:'Crossref',datacite:'DataCite','telegram-archive':'local public Telegram export'}

export function formatBotReport(report) {
  const sources=Array.isArray(report?.sources)?report.sources:[]
  const items=Array.isArray(report?.items)?report.items:[]
  const unavailable=sources.filter(x=>x?.status==='unavailable'&&Object.hasOwn(labels,x?.name)).map(x=>labels[x.name])
  const topic=label(report?.query,160)
  const heading=topic?'Public results for: '+topic:'Public results'
  const footer=['Results are leads, not verified evidence.',...(unavailable.length?['Unavailable: '+[...new Set(unavailable)].join(', ')+'.']:[])].join('\n')
  const lines=[heading]
  let added=0
  for (const row of items) {
    if (added===8) break
    if (!Object.hasOwn(labels,row?.provider)) continue
    const local=row.provider==='telegram-archive'
    const title=label(row.title,160)
    if (!title) continue
    const url=local?'':publicLink(row.url)
    if (!local&&!url) continue
    const item=title+' ('+labels[row.provider]+')'+(url?'\n'+url:'')
    if ([...lines,item,footer].join('\n\n').length>4000) break
    lines.push(item)
    added++
  }
  if (!added) lines.push('No public results were returned. Try a more specific public topic.')
  return [...lines,footer].join('\n\n')
}

export function formatProfessionalReport(r) {
 const lines=['Professional publications: '+label(r?.name,90)+' | '+label(r?.organization,120)]
 const items=Array.isArray(r?.items)?r.items:[]
 for(const x of items.slice(0,4)){
  const title=label(x?.title,160),url=publicLink(x?.url)
  if(!title||!url.startsWith('https://doi.org/'))continue
  const catalogs=Array.isArray(x.catalogs)?x.catalogs.filter(a=>a==='crossref'||a==='datacite').map(a=>labels[a]):[]
  lines.push(title+(x.year?' ('+x.year+')':'')+' '+catalogs.join(', ')+'\n'+url)
 }
 if(lines.length===1)lines.push('No publication with the exact name and affiliation was found in the checked records.')
 const uncertain=(r?.uncertainties?.missing_or_other_affiliation??0)+(r?.uncertainties?.multiple_matching_authors??0)
 if(uncertain)lines.push('Excluded '+uncertain+' same-name records without a unique matching affiliation.')
 const failed=(Array.isArray(r?.sources)?r.sources:[]).filter(x=>x.status==='unavailable'&&['crossref','datacite'].includes(x.name))
 if(failed.length)lines.push('Unavailable: '+failed.map(x=>labels[x.name]).join(', ')+'.')
 for(const link of (Array.isArray(r?.manual_links)?r.manual_links:[]).slice(0,2)){
  if(!['profile','interview'].includes(link.kind))continue
  try {
   const u=new URL(link.url)
   if(u.origin==='https://www.google.com'&&u.pathname==='/search'&&!u.username&&!u.password&&!u.hash&&u.href.length<=550)
    lines.push('Manual institution-site search ('+link.kind+'): '+u.href)
  }catch{}
 }
 lines.push('Publication metadata is not proof of identity or current employment.')
 return lines.join('\n\n').slice(0,3950)
}
