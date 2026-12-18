import test from 'node:test'
import assert from 'node:assert/strict'
import {cp,mkdtemp,readFile,writeFile,rm,symlink,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {loadCase,verifyCase,json} from '../src/case.js'
import {analyze} from '../src/analyze.js'
import {renderMarkdown,renderHtml} from '../src/render.js'
const example=resolve('examples/transit/case.json')
const cli=resolve('src/cli.js')
function run(...args){return spawnSync(process.execPath,[cli,...args],{encoding:'utf-8'})}
async function temp(t){
 const dir=await mkdtemp(join(tmpdir(),'evidence-case-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 await cp(resolve('examples/transit'),dir,{recursive:true})
 return {dir,file:join(dir,'case.json')}
}
async function edit(file,fn){const o=JSON.parse(await readFile(file,'utf8'));fn(o);await writeFile(file,json(o))}
const get=(r,id)=>r.claims.find(x=>x.id===id)
test('a reprint shares its group, while a distinct source provides a second group',async()=>{
 const r=analyze(await loadCase(example))
 assert.deepEqual(r.summary,{sources:4,source_groups:3,claims:3,needs_review:2})
 assert.equal(get(r,'platform').status,'multi-source-support')
 assert.equal(get(r,'platform').support_groups.length,2)
 assert.ok(r.group_links.some(x=>x.left==='board'&&x.right==='reprint'&&x.overlap>=70))
})
test('a found contradictory quote keeps a claim in review',async()=>{
 const r=analyze(await loadCase(example)),c=get(r,'ramp')
 assert.equal(c.status,'conflicted')
 assert.equal(c.evidence[1].line,2)
 assert.equal(r.review_queue[0].id,'ramp')
 assert.equal(r.review_queue[0].days_until_review,-1)
})
test('missing quotes do not add support',async()=>{
 const x=get(analyze(await loadCase(example)),'staffing')
 assert.equal(x.status,'needs-evidence');assert.equal(x.unverified_quotes,1);assert.deepEqual(x.support_groups,[])
})
test('the same publisher and host group distinct documents',async t=>{
 const {file}=await temp(t)
 await edit(file,c=>{c.sources[2].publisher=c.sources[0].publisher.toUpperCase();c.sources[3].url='https://www.transit.example/correction'})
 const r=analyze(await loadCase(file))
 assert.equal(r.summary.source_groups,1)
 assert.equal(get(r,'platform').status,'single-source-group')
})
test('unknown references fail closed',async t=>{
 const {file}=await temp(t);await edit(file,c=>{c.claims[0].evidence[0].source='invented'})
 await assert.rejects(()=>loadCase(file),/Unknown evidence source/)
})
test('duplicate source ID fails validation',async t=>{
 const {file}=await temp(t);await edit(file,c=>{c.sources[1].id=c.sources[0].id})
 await assert.rejects(()=>loadCase(file),/Duplicate source id/)
})
test('duplicate evidence is rejected',async t=>{
 const {file}=await temp(t);await edit(file,c=>{c.claims[0].evidence.push({...c.claims[0].evidence[0]})})
 await assert.rejects(()=>loadCase(file),/Duplicate evidence row/)
})
test('invalid calendar dates fail validation',async t=>{
 const {file}=await temp(t);await edit(file,c=>{c.as_of='2026-02-30'})
 await assert.rejects(()=>loadCase(file),/Invalid as_of/)
})
test('source paths cannot leave the sources directory',async t=>{
 const {file}=await temp(t);await edit(file,c=>{c.sources[0].file='sources/../case.json'})
 await assert.rejects(()=>loadCase(file),/relative .txt/)
})
test('link to a file outside the case is rejected',{skip:process.platform==='win32'?'Symlink creation can require elevated permissions on Windows':false},async t=>{
 const {dir,file}=await temp(t)
 const outside=await mkdtemp(join(tmpdir(),'evidence-outside-'));t.after(()=>rm(outside,{recursive:true,force:true}))
 const target=join(outside,'data.txt');await writeFile(target,'Outside content')
 await symlink(target,join(dir,'sources','external.txt'))
 await edit(file,c=>{c.sources[0].file='sources/external.txt'})
 await assert.rejects(()=>loadCase(file),/outside the case/)
})
test('URL metadata rejects credentials and non-HTTP schemes',async t=>{
 const {file}=await temp(t)
 for(const u of ['https://name:secret@host.example','file:///local.txt']){
  await edit(file,c=>{c.sources[0].url=u})
  await assert.rejects(()=>loadCase(file),/without credentials/)
 }
})
test('analysis output is deterministic and does not include source bodies',async()=>{
 const c=await loadCase(example)
 assert.equal(json(analyze(c)),json(analyze(c)))
 assert.ok(analyze(c).sources.every(x=>!Object.hasOwn(x,'body')))
})
test('report renders markup-looking text as text',async()=>{
 const c=await loadCase(example);c.title='<Demo & Notes>'
 const r=analyze(c),out=renderHtml(r)
 assert.match(out,/&lt;Demo &amp; Notes&gt;/);assert.ok(!out.includes('<Demo & Notes>'))
 assert.match(out,/default-src 'none'/);assert.match(renderMarkdown(r),/\\<Demo & Notes\\>/)
})
test('CLI writes four local reports and verifies the manifest',async t=>{
 const {dir,file}=await temp(t),out=join(dir,'generated')
 const p=run('analyze',file,out);assert.equal(p.status,0,p.stderr)
 assert.deepEqual((await readdir(out)).sort(),['manifest.json','report.html','report.json','report.md'])
 assert.equal(run('verify',file,join(out,'manifest.json')).status,0)
})
test('CLI does not overwrite existing reports',async t=>{
 const {dir,file}=await temp(t),out=join(dir,'report')
 assert.equal(run('analyze',file,out).status,0)
 const p=run('analyze',file,out);assert.equal(p.status,1);assert.match(p.stderr,/Choose a new directory/)
})
test('validator detects edited snapshot bytes and reports exit 2',async t=>{
 const {dir,file}=await temp(t),out=join(dir,'report'),manifest=join(out,'manifest.json')
 assert.equal(run('analyze',file,out).status,0)
 await writeFile(join(dir,'sources','bulletin.txt'),'Changed snapshot.')
 assert.equal(await verifyCase(file,manifest),false)
 assert.equal(run('verify',file,manifest).status,2)
})
test('snapshot inventory cannot silently omit a source',async t=>{
 const {dir,file}=await temp(t),m=join(dir,'manifest.json'),data=(await loadCase(file)).manifest
 data.sources.pop();await writeFile(m,json(data))
 assert.equal(await verifyCase(file,m),false)
})
