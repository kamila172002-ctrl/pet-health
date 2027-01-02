// Isolated tests of the actual application scripts. No external network or real data.
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

const nodes=new Map(),store=new Map(),timers=[];
function node(id){
 if(!nodes.has(id))nodes.set(id,{id,hidden:false,textContent:'',innerHTML:'',open:false,
  addEventListener(){},close(){this.open=false},showModal(){this.open=true},append(){},classList:{toggle(){}},querySelector(){return null}});
 return nodes.get(id);
}
const mock={uid:null,rows:new Map(),writes:0,failure:false};
let authCallback;
function fakeClient(){
 return {
  auth:{onAuthStateChange(cb){authCallback=cb;}, async signOut(){mock.uid=null;return {error:null}}},
  from(table){
   assert.equal(table,'pet_health_state');
   let op='read', incoming, fields, filters={};
   const q={select(v){fields=v;return q},eq(k,v){filters[k]=v;return q},
     insert(v){op='insert';incoming=v;return q},update(v){op='update';incoming=v;return q},
     async maybeSingle(){
       const id=op==='insert'?incoming.user_id:filters.user_id;
       if(id!==mock.uid)return {error:{code:'42501'}};
       let row=mock.rows.get(id);
       if(op!=='read'){
         mock.writes++;
         if(mock.failure)return {error:{code:'503'}};
         if(op==='insert'&&row)return {error:{code:'23505'}};
         if(op==='update'&&(!row||row.version!==filters.version))return {data:null};
         row={payload:structuredClone(incoming.payload),version:(row?.version||0)+1};
         mock.rows.set(id,row);
       }
       return {data:row?Object.fromEntries(fields.split(',').map(k=>[k,row[k]])):null,error:null};
     }};
   return q;
  }
 };
}
const sandbox={TextEncoder,structuredClone,crypto:{randomUUID},navigator:{onLine:true},console,URL,AbortController,Blob,
 location:{origin:'https://mylapy.pages.dev',protocol:'https:',hostname:'mylapy.pages.dev',hash:'#home'},
 document:{getElementById:node,querySelector:()=>node('nav'),querySelectorAll:()=>[],createElement:()=>node('created'),addEventListener(){},hidden:false},
 localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},
 alert(){},confirm:()=>false,setTimeout(fn,delay){timers.push({fn,delay});return timers.length},clearTimeout(){},setInterval(){},addEventListener(){},scrollTo(){},
 fetch(){throw Error('External network disallowed in tests')},supabase:{createClient:fakeClient}};
sandbox.window=sandbox;
vm.createContext(sandbox);
const run=code=>vm.runInContext(code,sandbox);
run(fs.readFileSync(new URL('./diary.js',import.meta.url),'utf8'));
// Expose internal functions only to this test VM, never to production.
let src=fs.readFileSync(new URL('./account.js',import.meta.url),'utf8');
const marker=src.lastIndexOf('})();');
assert(marker>=0);
run(src.slice(0,marker)+'window.testOnly={activate,sync,combine,authAction,get cacheKey(){return cacheKey},get dirty(){return dirty},get nextAttempt(){return nextAttempt},forceRetry(){nextAttempt=0}};'+src.slice(marker));
const t=sandbox.testOnly;
const pet={id:'one',name:'Кот',type:'Кошка'};
sandbox.fixture=pet;
const state=(pets,records=[])=>({pets,records,current:''});
const r={id:'r1',petId:'one',kind:'Заметка',date:'2026-01-01',note:'hello',done:false};
sandbox.validSamples=[
 [state([pet]),true],[state([pet],[r]),true],[state([pet,pet]),false],
 [state([pet],[{...r,petId:'other'}]),false],
 [state([{...pet,weights:{'2026-01-01':-1}}]),false],
 [state([{...pet,weights:{'2026-02-31':3}}]),false],
 [state([{...pet,photo:'data:image/svg+xml;base64,AAAA'}]),false],
 [state([{...pet,photo:'data:image/jpeg;base64,'+'A'.repeat(1000001)}]),false],
 [state(Array.from({length:51},(_,i)=>({...pet,id:'p'+i}))),false],
 [state([pet],Array.from({length:2001},(_,i)=>({...r,id:'r'+i}))),false],
 [state([{...pet,unexpected:'bad'}]),false],
 [state([pet],[{...r,done:'false'}]),false],
 [state([{...pet,photo:'data:image/jpeg;base64,'+'A'.repeat(950000)},
         {...pet,id:'two',photo:'data:image/jpeg;base64,'+'A'.repeat(950000)},
         {...pet,id:'three',photo:'data:image/jpeg;base64,'+'A'.repeat(950000)}]),false],
];
assert.equal(run('validSamples.filter(([value,expected])=>validState(value)!==expected).length'),0);
assert.equal(run("esc('<img onerror=1>')"),'&#60;img onerror=1&#62;');
assert.equal(run("validDate('2026-02-31')"),false);
console.log('PASS 13 payload validations, HTML escaping, invalid calendar date');
const user=id=>({id,email:id+'@example.invalid',user_metadata:{name:id}});
mock.uid='alice';t.activate(user('alice'));await t.sync();await Promise.resolve();await t.sync();
assert.equal(run('ready'),true);
assert.equal(sandbox.commit(s=>s.pets.push({...pet,name:'Alice pet'})),true);
await t.sync();assert.equal(mock.rows.get('alice').version,1);assert.equal(t.dirty,false);
mock.failure=true;
assert.equal(sandbox.commit(s=>s.records.push(r)),true);
await t.sync();assert.equal(t.dirty,true);assert(t.nextAttempt>Date.now());
let requests=mock.writes;await t.sync();assert.equal(mock.writes,requests);
mock.failure=false;t.forceRetry();await t.sync();assert.equal(mock.rows.get('alice').payload.records.length,1);assert.equal(t.dirty,false);
await t.sync();assert.equal(mock.rows.get('alice').payload.records.length,1);
mock.uid='bob';t.activate(user('bob'));await t.sync();await Promise.resolve();await t.sync();
assert.equal(run('state.pets.length'),0);
assert.equal(sandbox.commit(s=>s.pets.push({...pet,name:'Bob pet'})),true);
await t.sync();assert.equal(mock.rows.get('bob').payload.pets[0].name,'Bob pet');assert.equal(mock.rows.get('alice').payload.pets[0].name,'Alice pet');
console.log('PASS mock sync: save, failed write, backoff, retry, no duplicate record, account isolation in client');
const b=state([pet]),l=state([{...pet,name:'local'}]),remote=state([{...pet,breed:'remote'}]);
const m=t.combine(b,l,remote);assert.equal(m.clash,false);assert.equal(m.result.pets[0].name,'local');assert.equal(m.result.pets[0].breed,'remote');
assert.equal(t.combine(b,l,state([{...pet,name:'remote'}])).clash,true);
console.log('PASS independent merge and conflicting merge');
// Verify static-only cache routing and offline fallback cannot capture backend data.
let handlers={},cached=new Map(),calls=0;
const scope='https://mylapy.pages.dev/';
const sw={URL,Request,Response,Map,location:{},self:{registration:{scope},addEventListener:(name,fn)=>handlers[name]=fn,skipWaiting:async()=>{},clients:{claim:async()=>{}}},
 caches:{open:async()=>({addAll:async()=>{},put:async(req,res)=>cached.set(req.url,res),match:async(req)=>cached.get(req.url)}),keys:async()=>[],delete:async()=>true},
 fetch:async()=>{calls++;return new Response('asset',{status:200})}};
vm.createContext(sw);vm.runInContext(fs.readFileSync(new URL('./worker.js',import.meta.url),'utf8'),sw);
async function fetchWorker(url){let response;handlers.fetch({request:new Request(url),respondWith:v=>response=v});return response?await response:null}
assert.equal(await fetchWorker('https://anlxihexciiyfgywcpjc.supabase.co/rest/v1/pet_health_state'),null);
assert.equal(await fetchWorker(scope+'index.html?token=synthetic'),null);
assert.equal(await (await fetchWorker(scope+'index.html')).text(),'asset');assert.equal(calls,1);
sw.fetch=async()=>{throw Error('offline')};assert.equal(await (await fetchWorker(scope+'index.html')).text(),'asset');
console.log('PASS service worker: skips backend and unknown URL; updates known static cache and uses offline fallback');
console.log('No real DB, credentials or production requests were used.');
