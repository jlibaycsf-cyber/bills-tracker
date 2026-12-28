// Light or dark, and the colour theme. Runs in the head so the right colours show from the start.
{
const root=document.documentElement,get=k=>{try{return localStorage.getItem('bt-'+k)||''}catch{return''}},put=(k,v)=>{try{localStorage.setItem('bt-'+k,v)}catch{}};
const COLORS=[['blue','Chromatic'],['violet','Violet'],['teal','Teal'],['rose','Rose'],['sunset','Sunset'],['graphite','Graphite']],system=matchMedia('(prefers-color-scheme:dark)');
const mode=()=>['light','dark'].includes(get('mode'))?get('mode'):'auto',color=()=>COLORS.some(c=>c[0]===get('color'))?get('color'):'blue',dark=()=>mode()==='auto'?system.matches:mode()==='dark';
function apply(){
  root.dataset.theme=dark()?'dark':'light';root.dataset.color=color();
  const m=document.querySelector('meta[name=theme-color]');if(m)m.content=getComputedStyle(root).getPropertyValue(dark()?'--bar-d':'--bar-l').trim()||(dark()?'#0a1230':'#d5e0ff');
}
system.addEventListener('change',apply);addEventListener('storage',apply);document.addEventListener('DOMContentLoaded',apply);apply();
self.theme={COLORS,mode,color,dark,setMode(v){put('mode',v);apply()},setColor(v){put('color',v);apply()}};
}
