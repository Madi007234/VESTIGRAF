export const helpText='Send a public topic, or use /search public transport. Results cover Wikipedia, Crossref, DataCite and, if configured, one local export of a public Telegram channel. This is not a personal lookup tool or a global Telegram search.'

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
