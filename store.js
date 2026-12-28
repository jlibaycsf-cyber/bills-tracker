// Everything a person types stays in this browser's own storage (IndexedDB) on their device.
// There is no server, account, analytics or outside request; the page's security policy in
// index.html also blocks sending data anywhere else.
//
// With the lock on, each document is encrypted (AES-GCM) with a random data key. That key is
// saved only in wrapped form: once by a key made from the passcode, and once by a secret that
// the device releases after Face ID or a fingerprint. Nothing saved here can open it alone, so
// a forgotten passcode can't be recovered.
{
const ROUNDS=600000,enc=new TextEncoder,rnd=n=>crypto.getRandomValues(new Uint8Array(n)),C=crypto.subtle;
const open=new Promise((ok,no)=>{const r=indexedDB.open('bills-tracker',2);
  r.onupgradeneeded=()=>{for(const n of['docs','meta'])if(!r.result.objectStoreNames.contains(n))r.result.createObjectStore(n)};
  r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();ok(r.result)};r.onerror=()=>no(r.error)});
open.catch(()=>{});
const tx=async(mode,f)=>{const db=await open;return new Promise((ok,no)=>{const t=db.transaction(['docs','meta'],mode),out={};let why;
  const stop=c=>{why=c;t.abort()};f(t.objectStore('docs'),t.objectStore('meta'),out,stop);
  t.oncomplete=()=>ok(out);t.onabort=()=>no({code:why||(t.error?.name==='QuotaExceededError'?'quota_exceeded':'storage')})})};
const take=(r,o,k)=>{r.onsuccess=()=>{o[k]=r.result}};

/* ---------- lock ---------- */
let lock=null,key=null; // what is saved about the lock, and the data key while unlocked
const readLock=async()=>{lock=(await tx('readonly',(d,m,o)=>take(m.get('lock'),o,'v'))).v||null;return lock};
const aes=raw=>C.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
const seal=async(k,bytes,tag)=>{const iv=rnd(12);return{iv,ct:new Uint8Array(await C.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(tag)},k,bytes))}};
const unseal=async(k,b,tag)=>new Uint8Array(await C.decrypt({name:'AES-GCM',iv:b.iv,additionalData:enc.encode(tag)},k,b.ct));
const passKey=async(pass,salt,iterations)=>C.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations},await C.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const faceKey=async secret=>C.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(32),info:enc.encode('bills-tracker lock')},await C.importKey('raw',secret,'HKDF',false,['deriveKey']),{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const passPart=async(raw,pass)=>{const salt=rnd(16);return{salt,rounds:ROUNDS,wrap:await seal(await passKey(pass,salt,ROUNDS),raw,'pass')}};
const pack=async(k,id,d)=>k?{x:1,...await seal(k,enc.encode(JSON.stringify(d)),id)}:d;
const unpack=async(k,id,v)=>v?.x===1&&v.ct?JSON.parse(new TextDecoder().decode(await unseal(k,v,id))):v;

/* ---------- documents ---------- */
const listeners=new Set,chan='BroadcastChannel'in self?new BroadcastChannel('bills-tracker'):null;
const load=async()=>{
  const o=await tx('readonly',(d,m,o)=>{take(d.getAllKeys(),o,'k');take(d.getAll(),o,'v');take(m.get('rev'),o,'rev')});
  if(lock&&!key)throw{code:'locked'};const k=key;
  return{rev:o.rev||0,a:await Promise.all(o.k.map(async(id,i)=>[id,await unpack(k,id,o.v[i])]))}};
const all=async()=>(await load()).a;
const snap=a=>({docs:a.map(([id,d])=>({id,exists:true,data:()=>d})),empty:!a.length,metadata:{fromCache:false}});
const tell=async()=>{if(!listeners.size)return;const s=snap(await all());for(const l of listeners)l(s)};
const changed=async()=>{chan?.postMessage('docs');await tell()};
// Writes check, in the same step, that the lock wasn't switched in another window meanwhile.
const write=async f=>{if(lock&&!key)throw{code:'locked'};const id=lock?.id;
  await tx('readwrite',(d,m,o,stop)=>{const r=m.get('lock');r.onsuccess=()=>{if(r.result?.id!==id)return stop('locked');f(d);const v=m.get('rev');v.onsuccess=()=>m.put((v.result||0)+1,'rev')}});
  await changed()};
const put=async pairs=>{const k=key,a=await Promise.all(pairs.map(async([id,d])=>[id,await pack(k,id,d)]));await write(s=>{for(const[id,v]of a)s.put(v,id)})};
const one=async id=>unpack(key,id,(await tx('readonly',(d,m,o)=>take(d.get(id),o,'v'))).v);
if(chan)chan.onmessage=e=>e.data==='lock'?location.reload():tell().catch(()=>{});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)tell().catch(()=>{})});
const doc=(id=crypto.randomUUID())=>({id,
  get:async()=>{const d=await one(id);return{id,exists:d!==undefined,data:()=>d}},
  set:async d=>{await put([[id,d]]);navigator.storage?.persist?.().catch(()=>{})},
  update:async d=>put([[id,{...await one(id),...d}]]),
  delete:async()=>write(s=>s.delete(id))});
const col={doc,onSnapshot(next,error){listeners.add(next);all().then(a=>listeners.has(next)&&next(snap(a)),e=>error?.(e));return()=>listeners.delete(next)}};

// Rewrites every document and the lock in one step, so a crash can't leave a mix.
async function recode(next,k){
  const{rev,a}=await load(),was=lock?.id,b=await Promise.all(a.map(async([id,d])=>[id,await pack(k,id,d)]));
  await tx('readwrite',(d,m,o,stop)=>{const l=m.get('lock'),r=m.get('rev');r.onsuccess=()=>{
    if(l.result?.id!==was||(r.result||0)!==rev)return stop('busy');
    for(const[id,v]of b)d.put(v,id);next?m.put(next,'lock'):m.delete('lock');m.put(rev+1,'rev')}});
  lock=next;key=k;chan?.postMessage('lock');
}
const saveLock=async next=>{const id=lock.id;await tx('readwrite',(d,m,o,stop)=>{const l=m.get('lock');l.onsuccess=()=>l.result?.id===id?m.put(next,'lock'):stop('busy')});lock=next};
const ask=(id,salt)=>navigator.credentials.get({publicKey:{challenge:rnd(32),allowCredentials:[{type:'public-key',id,transports:['internal']}],userVerification:'required',timeout:60000,extensions:{prf:{eval:{first:salt}}}}});
const secretOf=c=>c?.getClientExtensionResults?.().prf?.results?.first;
const guard={
  async status(){await readLock();return{on:!!lock,open:!lock||!!key,face:!!lock?.face}},
  close(){if(lock)key=null},
  // Gives the raw data key if the passcode is right, else null
  async check(pass){try{return await unseal(await passKey(pass,lock.salt,lock.rounds),lock.wrap,'pass')}catch{return null}},
  async enter(raw){key=await aes(raw)},
  async create(pass){const raw=rnd(32);await recode({id:crypto.randomUUID(),...await passPart(raw,pass),face:null},await aes(raw));return raw},
  async change(raw,pass){await saveLock({...lock,...await passPart(raw,pass)})},
  async off(){await recode(null,null)},
  async canFace(){try{return!!self.PublicKeyCredential&&await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()}catch{return false}},
  async addFace(raw){
    const salt=rnd(32),c=await navigator.credentials.create({publicKey:{challenge:rnd(32),rp:{name:'Bills tracker'},user:{id:rnd(16),name:'Bills tracker',displayName:'Bills tracker'},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'preferred',userVerification:'required'},timeout:60000,extensions:{prf:{eval:{first:salt}}}}});
    const p=c.getClientExtensionResults().prf;if(!p?.enabled&&!p?.results)throw{code:'unsupported'};
    // Read the secret back the same way opening the app will, since a new passkey can answer differently
    const id=new Uint8Array(c.rawId),s=secretOf(await ask(id,salt));if(!s)throw{code:'unsupported'};
    await saveLock({...lock,face:{id,salt,wrap:await seal(await faceKey(s),raw,'face')}});
  },
  async dropFace(){await saveLock({...lock,face:null})},
  async enterFace(){const f=lock.face,s=secretOf(await ask(f.id,f.salt));if(!s)throw{code:'unsupported'};key=await aes(await unseal(await faceKey(s),f.wrap,'face'))}
};
// Hands a file to the phone's share sheet (Save to Files) or downloads it on a computer
async function save({filename,data}){
  const type=filename.endsWith('.csv')?'text/csv':'application/json',f=new File([data],filename,{type});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]}))return navigator.share({files:[f]});
  const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);
}
self.store={col,save,all,guard,putAll:put,
  async clear(){await tx('readwrite',(d,m)=>{d.clear();m.clear()});const had=lock;lock=key=null;chan?.postMessage(had?'lock':'docs');await tell()}};
}
