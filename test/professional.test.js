import test from 'node:test'
import assert from 'node:assert/strict'
import {findProfessional,professionalInput,professionalCommand} from '../src/professional.js'
import {formatProfessionalReport} from '../src/bot-format.js'

const query={name:'Aida Example',organization:'Example University'}
const response=x=>new Response(JSON.stringify(x),{headers:{'content-type':'application/json'}})
const a=(affiliation='Example University')=>({given:'Aida',family:'Example',affiliation:[{name:affiliation}],ORCID:'discarded'})
const x=(doi,author,title='A public research paper')=>({DOI:doi,title:[title],author,published:{'date-parts':[[2025]]}})
const d=(doi,creator)=>({id:doi,attributes:{titles:[{title:'DataCite result'}],creators:[creator],publicationYear:2024}})
const sampleFetch=({cross=[],data=[]}={})=>async u=>{
 if(u.hostname==='api.crossref.org')return response({message:{items:cross}})
 if(u.hostname==='api.datacite.org')return response({data})
 assert.fail('Unexpected catalog origin')
}
test('matches require the exact name and institution on the same author record',async()=>{
 const r=await findProfessional(query,{fetcher:sampleFetch({cross:[
  x('10.1234/yes',[a()]),x('10.1234/wrong',[a('Other University'),{given:'Someone',family:'Else',affiliation:[{name:'Example University'}]}]),
  x('10.1234/no',[a('Example University Extension')]),x('10.1234/ambiguous',[a(),a('Remote Institute')])
 ]})})
 assert.deepEqual(r.items.map(v=>v.url),['https://doi.org/10.1234/yes'])
 assert.deepEqual(r.uncertainties,{exact_name_records:4,missing_or_other_affiliation:2,multiple_matching_authors:1})
 assert.ok(!JSON.stringify(r).includes('discarded'))
})
test('reversed DataCite creator name matches and catalog duplicates share a DOI',async()=>{
 const r=await findProfessional(query,{fetcher:sampleFetch({cross:[x('10.1234/SAME',[a()])],data:[d('10.1234/same',{name:'Example, Aida',nameType:'Personal',affiliation:[{name:'Example University'}]})]})})
 assert.equal(r.items.length,1)
 assert.deepEqual(r.items[0].catalogs,['crossref','datacite'])
})
test('organization names and initial-only authors are never claimed as person matches',async()=>{
 const r=await findProfessional(query,{fetcher:sampleFetch({cross:[x('10.1234/partial',[{given:'A',family:'Example',affiliation:[{name:'Example University'}]}])],data:[d('10.1234/org',{name:'Aida Example',nameType:'Organizational',affiliation:['Example University']})]})})
 assert.deepEqual(r.items,[])
})
test('professional commands reject handles, contact details and social network domains',()=>{
 for(const s of ['A. Example | Example University','@account | Example University','Aida 123456789 | University','Aida Example | +7 555 555 55 55','Aida Example | example@test','Aida Example | Example University | instagram.com','Aida Example | Example University | https://university.example'])assert.throws(()=>professionalCommand(s))
 assert.equal(professionalInput({name:'Айда Мысал',organization:'SDU University'}).name,'Айда Мысал')
})
test('a supplied institution domain generates labeled manual links only',async()=>{
 const hosts=[]
 const fetcher=async url=>{hosts.push(url.hostname);return sampleFetch()(url)}
 const r=await findProfessional({...query,domain:'university.example'},{fetcher})
 assert.deepEqual(hosts,['api.crossref.org','api.datacite.org'])
 assert.deepEqual(r.manual_links.map(x=>x.kind),['profile','interview'])
 assert.ok(r.manual_links.every(x=>new URL(x.url).searchParams.get('q').includes('site:university.example')))
 assert.match(formatProfessionalReport(r),/Manual institution-site search/)
})
test('a failed provider does not erase another provider result',async()=>{
 const fetcher=async u=>u.hostname.includes('crossref')?new Response('',{status:429}):response({data:[d('10.1234/yes',{givenName:'Aida',familyName:'Example',affiliation:['Example University']})]})
 const r=await findProfessional(query,{fetcher})
 assert.equal(r.items.length,1)
 assert.equal(r.sources[0].status,'unavailable')
 assert.match(formatProfessionalReport(r),/Unavailable: Crossref/)
})
test('manual profile and interview URLs cannot be injected by metadata',async()=>{
 const r=await findProfessional(query,{fetcher:sampleFetch({cross:[x('10.1234/../bad',[a()],'Untrusted title')]})})
 assert.deepEqual(r.items,[])
 assert.doesNotMatch(formatProfessionalReport({...r,manual_links:[{kind:'profile',url:'https://bad.example'}]}),/bad.example/)
})
