const html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const readable=s=>s.replaceAll('-',' ')
const md=s=>String(s??'').replace(/[\\`*_{}\[\]<>()#+!|~]/g,m=>'\\'+m)
export function renderMarkdown(r){
 const parts=['# '+md(r.title),'As of '+r.as_of,'## Summary',...Object.entries(r.summary).map(([k,v])=>'- '+k.replaceAll('_',' ')+': '+v),md(r.policy.note),'## Review queue',...r.review_queue.map(x=>'- '+x.id+': '+readable(x.status)+(x.review_by?' (review '+x.review_by+')':'')),'## Claims']
 for(const c of r.claims){
  parts.push('### '+c.id+': '+md(c.text),readable(c.status))
  for(const e of c.evidence)parts.push('- '+e.source+' ('+e.stance+'), '+(e.line?'snapshot line '+e.line:'quote not located')+': '+md(e.quote))
 }
 parts.push('## Sources',...r.sources.map(x=>'- '+x.id+': '+md(x.title)+' ('+md(x.publisher)+'), captured '+x.captured+'. URL: '+md(x.url)+'. SHA-256: '+x.sha256))
 return parts.join('\n\n')+'\n'
}
export function renderHtml(r){
 const cards=Object.entries(r.summary).map(([k,v])=>'<div class="metric"><strong>'+v+'</strong><span>'+html(k.replaceAll('_',' '))+'</span></div>').join('')
 const queue=r.review_queue.map(x=>'<li><strong>'+html(x.id)+'</strong> <span class="tag">'+html(readable(x.status))+'</span>'+ (x.review_by?' <span class="dim">Review by '+html(x.review_by)+'</span>':'')+'</li>').join('')
 const claims=r.claims.map(c=>'<article><p class="label">'+html(c.id)+'</p><h3>'+html(c.text)+'</h3><p class="tag">'+html(readable(c.status))+'</p><p class="dim">'+c.support_groups.length+' supporting group(s), '+c.contradiction_groups.length+' contradicting group(s)</p>'+c.evidence.map(e=>'<blockquote><p>'+html(e.quote)+'</p><footer>'+html(e.source)+' · '+html(e.stance)+' · '+html(e.line?'snapshot line '+e.line:'quote not located')+'</footer></blockquote>').join('')+'</article>').join('')
 const sources=r.sources.map(x=>'<details><summary>'+html(x.id)+': '+html(x.title)+'</summary><p>'+html(x.publisher)+' · Captured '+html(x.captured)+' · Group '+html(x.group)+'</p><p>'+html(x.url)+'</p><code>'+html(x.sha256)+'</code></details>').join('')
 const grouping=r.group_links.map(x=>'<li>'+html(x.left)+' + '+html(x.right)+': '+html(x.reasons.join(', '))+(x.overlap!==null?' ('+html(x.overlap)+'%)':'')+'</li>').join('')
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'"><title>'+html(r.title)+'</title><style>'+(
  ':root{color-scheme:dark;--bg:#101b20;--card:#192831;--line:#38505d;--text:#edf4f5;--dim:#b1c2ca;--accent:#a5ebcf}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:1rem/1.55 system-ui,sans-serif}main{max-width:940px;margin:auto;padding:clamp(20px,5vw,58px)}h1{font-size:clamp(2.3rem,8vw,4.1rem);line-height:1.02;margin:.2em 0;letter-spacing:-.045em}h2{margin:38px 0 12px}h3,p{margin:7px 0}.label,.tag{color:var(--accent);font:700 .82rem ui-monospace,monospace}.label{letter-spacing:.08em}.dim,footer{color:var(--dim)}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px;margin:24px 0}.metric,article,details{background:var(--card);border:1px solid var(--line);padding:15px;border-radius:10px}.metric{display:grid}.metric strong{font-size:1.8rem}.metric span{color:var(--dim)}article,details{margin-bottom:12px}blockquote{border-left:3px solid var(--line);margin:12px 0 0;padding-left:13px}summary{cursor:pointer;font-weight:650}li{margin:7px 0}code,p,summary{overflow-wrap:anywhere}@media print{:root{color-scheme:light;--bg:white;--card:white;--line:#777;--text:black;--dim:#333;--accent:#124333}article{break-inside:avoid}}'
 )+'</style><main><p class="label">OPEN EVIDENCE WORKBENCH</p><h1>'+html(r.title)+'</h1><p class="dim">Case '+html(r.id)+' · As of '+html(r.as_of)+'</p><div class="metrics">'+cards+'</div><p class="dim">'+html(r.policy.note)+'</p><h2>Review queue</h2>'+(queue?'<ul>'+queue+'</ul>':'<p>No items queued under the current rules.</p>')+'<h2>Claim review</h2>'+claims+'<h2>Source groups</h2>'+(grouping?'<ul>'+grouping+'</ul>':'<p>No group links detected.</p>')+'<h2>Evidence inventory</h2>'+sources+'</main></html>\n'
}
