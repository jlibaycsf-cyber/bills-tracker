// Everything a person types stays in this browser's own storage (IndexedDB) on their device.
// There is no server, account, analytics or outside request; the page's security policy in
// index.html also blocks sending data anywhere else.
{
const open=new Promise((ok,no)=>{const r=indexedDB.open('bills-tracker',1);r.onupgradeneeded=()=>r.result.createObjectStore('docs');r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();ok(r.result)};r.onerror=()=>no(r.error)});
open.catch(()=>{});
const run=async(mode,f)=>{const db=await open;return new Promise((ok,no)=>{const t=db.transaction('docs',mode),r=f(t.objectStore('docs'));t.oncomplete=()=>ok(r?.result);t.onabort=t.onerror=()=>no({code:t.error?.name==='QuotaExceededError'?'quota_exceeded':'storage'})})};
const listeners=new Set,chan='BroadcastChannel'in self?new BroadcastChannel('bills-tracker'):null;
const all=async()=>{const db=await open;return new Promise((ok,no)=>{const t=db.transaction('docs'),s=t.objectStore('docs'),k=s.getAllKeys(),v=s.getAll();t.oncomplete=()=>ok(k.result.map((id,i)=>[id,v.result[i]]));t.onerror=()=>no(t.error)})};
const snap=a=>({docs:a.map(([id,d])=>({id,exists:true,data:()=>d})),empty:!a.length,metadata:{fromCache:false}});
const tell=async()=>{const s=snap(await all());for(const l of listeners)l(s)};
const changed=async()=>{chan?.postMessage(1);await tell()};
if(chan)chan.onmessage=()=>tell().catch(()=>{});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)tell().catch(()=>{})});
const doc=(id=crypto.randomUUID())=>({id,
  get:async()=>{const d=await run('readonly',s=>s.get(id));return{id,exists:d!==undefined,data:()=>d}},
  set:async d=>{await run('readwrite',s=>s.put(d,id));navigator.storage?.persist?.().catch(()=>{});await changed()},
  update:async d=>{const o=await run('readonly',s=>s.get(id));await run('readwrite',s=>s.put({...o,...d},id));await changed()},
  delete:async()=>{await run('readwrite',s=>s.delete(id));await changed()}});
const col={doc,onSnapshot(next,error){listeners.add(next);all().then(a=>next(snap(a)),e=>error?.(e));return()=>listeners.delete(next)}};
// Hands a file to the phone's share sheet (Save to Files) or downloads it on a computer
async function save({filename,data}){
  const type=filename.endsWith('.csv')?'text/csv':'application/json',f=new File([data],filename,{type});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]}))return navigator.share({files:[f]});
  const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);
}
self.store={col,save,all,
  putAll:async a=>{await run('readwrite',s=>{for(const[id,d]of a)s.put(d,id)});await changed()},
  clear:async()=>{await run('readwrite',s=>{s.clear()});await changed()}};
}
