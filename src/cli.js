import {mkdir,writeFile} from 'node:fs/promises'
import {dirname,join,resolve} from 'node:path'
import {loadCase,verifyCase,json} from './case.js'
import {analyze} from './analyze.js'
import {renderHtml,renderMarkdown} from './render.js'
const args=process.argv.slice(2)
async function main(){
 if(!args.length||args[0]==='--help'){
  console.log('Usage:\n  node src/cli.js analyze CASE.json OUTPUT-DIRECTORY\n  node src/cli.js verify CASE.json manifest.json')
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
main().catch(e=>{console.error(e.code==='EEXIST'?'Output directory exists. Choose a new directory to preserve the old report.':e.message);process.exitCode=1})
