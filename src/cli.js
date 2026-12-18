import {mkdir,writeFile} from 'node:fs/promises'
import {dirname,join,resolve} from 'node:path'
import {loadCase,verifyCase,json} from './case.js'
import {analyze} from './analyze.js'
import {renderHtml,renderMarkdown} from './render.js'
import {discover} from './discovery.js'
import {findProfessional} from './professional.js'
const args=process.argv.slice(2)
async function main(){
 if(!args.length||args[0]==='--help'){
  console.log('Usage:\n  node src/cli.js analyze CASE.json OUTPUT-DIRECTORY\n  node src/cli.js verify CASE.json manifest.json\n  node src/cli.js search TOPIC [--lang en|ru|kk] [--limit N] [--telegram-archive FILE] [--offline] [--out FILE]\n  node src/cli.js professional NAME INSTITUTION [OFFICIAL-DOMAIN]')
  return
 }
 if(args[0]==='professional'){
  if(args.length<3||args.length>4)throw Error('Use professional NAME INSTITUTION [OFFICIAL-DOMAIN].')
  const report=await findProfessional({name:args[1],organization:args[2],domain:args[3]})
  process.stdout.write(json(report))
  if(report.sources.every(x=>x.status==='unavailable'))process.exitCode=3
  return
 }
 if(args[0]==='search'){
  const options={topic:args[1]},used=new Set()
  let out
  for(let i=2;i<args.length;i++){
   const key=args[i]
   if(used.has(key))throw Error('Duplicate option: '+key)
   used.add(key)
   if(key==='--offline'){options.offline=true;continue}
   if(!['--lang','--limit','--telegram-archive','--out'].includes(key)||!args[i+1]||args[i+1].startsWith('--'))throw Error('Invalid search option: '+key)
   const value=args[++i]
   if(key==='--lang')options.lang=value
   if(key==='--limit')options.limit=Number(value)
   if(key==='--telegram-archive')options.telegram=value
   if(key==='--out')out=value
  }
  const report=await discover(options)
  if(out){await writeFile(out,json(report),{flag:'wx'});console.log('Saved search results to '+out)}
  else process.stdout.write(json(report))
  if(report.sources.every(x=>x.status==='unavailable'))process.exitCode=3
  return
 }
 const [cmd,input,dest]=args
 if(args.length!==3||!['analyze','verify'].includes(cmd))throw Error('Run with --help for usage.')
 if(cmd==='verify'){
  if(await verifyCase(input,dest))console.log('Integrity verified: case and all source snapshots match the manifest.')
  else{console.error('Integrity mismatch: case or source snapshots changed.');process.exitCode=2}
  return
 }
 const c=await loadCase(input),r=analyze(c),dir=resolve(dest)
 const outputs={'manifest.json':json(c.manifest),'report.json':json(r),'report.md':renderMarkdown(r),'report.html':renderHtml(r)}
 await mkdir(dirname(dir),{recursive:true})
 await mkdir(dir)
 await Promise.all(Object.entries(outputs).map(([f,s])=>writeFile(join(dir,f),s,{flag:'wx'})))
 console.log('Saved '+Object.keys(outputs).join(', ')+' in '+dir)
}
main().catch(e=>{console.error(e.code==='EEXIST'?'Output path exists. Choose a new directory or file to preserve the old report.':e.message);process.exitCode=1})
