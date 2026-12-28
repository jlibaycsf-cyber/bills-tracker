{
const PAID=['Cash','GCash','Debit card','Credit card','Borrowed'];
const ETYPE=['Expense','Personal','I paid','They paid me','They paid for me','I paid back'];
const SETTLE=['I paid','They paid me','They paid for me','I paid back'];
const CTYPE=['Purchase','Installment','Fee or interest','Refund','Payment'];
const ITYPE=['Money in','To savings','From savings','Starting balance','Transfer'];
// Where money is kept. Everyday kinds make up the available fund; savings are counted apart.
const KINDS=[['bank','Bank or debit card','Debit card'],['wallet','E-wallet','GCash'],['savings','Savings account','Debit card'],['cash','Cash','Cash']];
const kindOf=k=>KINDS.find(x=>x[0]===k)||KINDS[0],MOVES=['To savings','From savings','Transfer'];
const ACC=['Bank account','Savings account','GCash','Cash','Other'];
const CATS=['Groceries','Dining','Transport & fuel','Bills & utilities','Shopping','Online subscriptions','Health','Travel','Education','Installment','Bank fees & interest','Sports activities','Other'];
const SRC=['Salary','Freelance project','Other job','Other income'];
const SOON=7,AMBER=.3,RED=.5; // days before due, credit used thresholds
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const N=v=>typeof v==='number'&&isFinite(v)?v:0;
const r2=n=>Math.round(n*100)/100;
// Typed money: blank gives null, nonsense gives NaN
const typed=s=>{s=String(s??'').replace(/[₱,\s]/g,'');return s===''?null:/^\d*\.?\d+$|^\d+\.$/.test(s)?r2(parseFloat(s)):NaN};
const peso=n=>(n<-.004?'-':'')+'₱'+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const short=n=>n>=1e6?(n/1e6).toFixed(1)+'M':n>=1e3?(n/1e3).toFixed(n<1e4?1:0)+'k':String(Math.round(n));
const LONG='January February March April May June July August September October November December'.split(' '),MON=LONG.map(m=>m.slice(0,3));
const day=s=>{const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(s||'');return m?new Date(+m[1],m[2]-1,+m[3]):null};
const kd=d=>d.getFullYear()*12+d.getMonth(),kname=k=>LONG[k%12]+' '+Math.floor(k/12);
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const today=()=>{const d=new Date();return new Date(d.getFullYear(),d.getMonth(),d.getDate())};
const dshow=d=>d?d.getDate()+' '+MON[d.getMonth()]+(d.getFullYear()!==new Date().getFullYear()?' '+d.getFullYear():''):'No date';
const on=(k,n)=>new Date(Math.floor(k/12),k%12,Math.min(n,new Date(Math.floor(k/12),k%12+1,0).getDate()));
const sum=(a,f)=>a.reduce((t,x)=>t+f(x),0);

let col=null,D=null,sure=false,view='home',F=null,toastT,saving=false,stale=false,dl=null,sub=null;
let month=kd(today());
const VIEWS=['home','cards','spending','income','setup'];

/* ---------- the sums ---------- */
function build(docs){
  const all=docs.map(d=>({...d.data(),id:d.id})),of=t=>all.filter(x=>x.t===t);
  const s=all.find(x=>x.id==='options')||{};
  const n={limits:[0,1,2].map(i=>N(s.limits?.[i])),saved:N(s.saved),goal:N(s.goal),cats:s.cats?.length?s.cats:CATS,sources:s.sources?.length?s.sources:SRC};
  n.cards=of('card').sort((a,b)=>N(a.at)-N(b.at));
  n.notes={};for(const x of of('note'))n.notes[x.card+':'+x.k]=x.text;
  const dated=x=>{const d=day(x.date);return{...x,d,k:d&&kd(d),amount:N(x.amount)}};
  n.allAccts=of('acct').sort((a,b)=>N(a.at)-N(b.at));n.accts=n.allAccts.filter(a=>!a.closed);
  n.hasDay=n.accts.some(a=>a.kind!=='savings');n.hasSav=n.accts.some(a=>a.kind==='savings');
  const A=id=>n.allAccts.find(a=>a.id===id),nm=id=>A(id)?.name||'';
  n.exp=of('exp').map(dated).map(x=>({...x,how:nm(x.acct)||x.paid,
    spent:['I paid','I paid back','They paid me'].includes(x.type)?0:x.amount,
    owe:x.type==='I paid back'?-x.amount:x.type==='They paid for me'||(x.paid==='Borrowed'&&x.type!=='They paid me')?x.amount:0,
    owed:x.type==='They paid me'?-x.amount:x.type==='I paid'?x.amount:0}));
  n.cc=of('cc').map(dated).map(x=>{const c=n.cards.find(c=>c.id===x.card);return{...x,name:c?.name||'Deleted card',k:c&&x.d?period(c,x.d,x.type):null,charge:x.type==='Payment'?0:x.type==='Refund'?-x.amount:x.amount,pay:x.type==='Payment'?x.amount:0}});
  n.inc=of('inc').map(dated).map(x=>({...x,how:nm(x.acct)||(MOVES.includes(x.type)?'':x.acc),into:nm(x.to)}));
  const t=today(),past=x=>x.d&&x.d<=t;
  const sb=n.inc.filter(x=>x.type==='Starting balance'&&past(x)).sort((a,b)=>b.d-a.d||N(b.at)-N(a.at))[0];
  const live=x=>past(x)&&(!sb||x.d>=sb.d);
  const saves=x=>A(x.acct)?.kind==='savings';
  // Without accounts, the fund is the starting balance and everything since. With them, it's what the accounts hold.
  n.old=r2((sb?.amount||0)+sum(n.inc.filter(live),x=>x.type==='Money in'&&saves(x)?0:x.type==='Money in'||x.type==='From savings'?x.amount:x.type==='To savings'?-x.amount:0)-sum(n.exp.filter(live),x=>saves(x)?0:ownOut(x))-sum(n.cc.filter(live),x=>saves(x)?0:x.pay));
  n.oldSav=r2(n.saved+sum(n.inc.filter(past),x=>x.type==='To savings'?x.amount:x.type==='From savings'?-x.amount:0));
  const bal=new Map(n.allAccts.map(a=>[a.id,N(a.opening)]));
  for(const x of[...n.exp,...n.cc,...n.inc])if(past(x))for(const[id,v]of moves(x)){const a=A(id);if(a&&(x.date>a.date||(x.date===a.date&&N(x.at)>=N(a.since))))bal.set(id,bal.get(id)+v)}
  for(const a of n.allAccts)a.bal=r2(bal.get(a.id));
  const tot=s=>r2(sum(n.accts.filter(a=>(a.kind==='savings')===s),a=>a.bal));
  n.fund=n.hasDay?tot(false):n.old;n.sav=n.hasSav?tot(true):n.oldSav;
  n.started=!!n.accts.length||!!sb||n.inc.some(x=>x.type==='Money in');
  return n;
}
// What an entry adds to or takes from each account: [[account id, change]]
const moves=x=>(x.t==='exp'?[[x.acct,x.type==='They paid for me'?0:x.type==='They paid me'?x.amount:-x.amount]]:x.t==='cc'?[[x.acct,-x.pay]]:x.type==='Money in'?[[x.acct,x.amount]]:MOVES.includes(x.type)?[[x.acct,-x.amount],[x.to,x.amount]]:[]).filter(([id,v])=>id&&v);
// Cash, GCash and debit money leaving (or coming back to) your pocket
const own=x=>['Cash','GCash','Debit card'].includes(x.paid)&&x.type!=='They paid for me';
const ownOut=x=>own(x)?(x.type==='They paid me'?-x.amount:x.amount):0;
// A charge after the statement day goes on the next month's bill; a payment settles the bill that closed before it.
const period=(c,d,type)=>kd(d)+(d>on(kd(d),c.stmt)?1:0)-(type==='Payment'?1:0);
function bill(c,k){
  const t=today(),stmt=on(k,c.stmt),due=c.due>c.stmt?on(k,c.due):on(k+1,c.due),tx=D.cc.filter(x=>x.card===c.id);
  const carry=stmt>t?0:r2((k>=N(c.since)?N(c.opening):0)+sum(tx.filter(x=>x.k<k),x=>x.charge-x.pay));
  const charges=r2(sum(tx.filter(x=>x.k===k),x=>x.charge)),paid=r2(sum(tx.filter(x=>x.k===k),x=>x.pay));
  const total=r2(carry+charges),left=Math.max(0,r2(total-paid));
  const status=stmt>t?'Open':total<=0?'No bill':left===0?'Paid':on(k+1,c.stmt)<=t?'Carried over':t>due?'Overdue':(due-t)/864e5<=SOON?'Due soon':paid>0?'Partly paid':'Unpaid';
  return{c,k,stmt,due,carry,charges,paid,total,left,status,use:c.limit?Math.max(0,total)/c.limit:null,note:D.notes[c.id+':'+k]||''};
}
const payable=b=>b.left>0&&!['Open','Carried over'].includes(b.status);
const dueBills=()=>{const k=kd(today());return D.cards.flatMap(c=>[k-1,k].map(m=>bill(c,m))).filter(payable).sort((a,b)=>a.due-b.due)};

/* ---------- drawing ---------- */
const nameOf=id=>D.allAccts.find(a=>a.id===id)?.name||'';
const ICON={swap:'<path d="M4 8h15l-4-4M20 16H5l4 4"/>',bank:'<path d="M3 9.500 12 4l9 5.500zM5 10v7M10 10v7M14 10v7M19 10v7M3 20h18"/>',home:'<path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z"/>',cards:'<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',spending:'<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M16 3.500A9 9 0 0 1 20.500 8H16z"/>',income:'<path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-4v4M16 13.500h1"/>',
 cart:'<path d="M3 4h2l2.500 11h10l2-8H6"/><circle cx="9" cy="19" r="1.300"/><circle cx="16" cy="19" r="1.300"/>',food:'<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-3 1-4 4-4 8h4"/>',car:'<path d="M4 16v-4l2-5h12l2 5v4zM4 12h16"/><circle cx="8" cy="17" r="1.500"/><circle cx="16" cy="17" r="1.500"/>',bolt:'<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',bag:'<path d="M5 8h14l1 13H4zM9 10V6a3 3 0 0 1 6 0v4"/>',play:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',heart:'<path d="M12 20C5 15 3 12 3 8.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 9 1.500C21 12 19 15 12 20z"/>',plane:'<path d="m3 13 18-9-6 17-4-7z"/>',book:'<path d="M12 6c-2-2-5-2-8-2v14c3 0 6 0 8 2 2-2 5-2 8-2V4c-3 0-6 0-8 2zM12 6v14"/>',cal:'<rect x="4" y="5" width="16" height="15" rx="2.500"/><path d="M4 10h16M8 3v4M16 3v4"/>',pct:'<path d="M5 19 19 5"/><circle cx="7.500" cy="7.500" r="2.500"/><circle cx="16.500" cy="16.500" r="2.500"/>',ball:'<circle cx="12" cy="12" r="9"/><path d="M5.500 6c4 3 4 9 0 12M18.500 6c-4 3-4 9 0 12"/>',dots:'<circle cx="6" cy="12" r="1.200"/><circle cx="12" cy="12" r="1.200"/><circle cx="18" cy="12" r="1.200"/>',cash:'<rect x="2.500" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.500"/>',phone:'<rect x="7" y="2.500" width="10" height="19" rx="2.500"/><path d="M11 18h2"/>',person:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3-7 8-7s8 2 8 7"/>',check:'<path d="m5 12 5 5 9-10"/>',down:'<path d="M12 4v14M6 12l6 6 6-6"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500 19 19M19 5l-1.500 1.500M6.500 17.500 5 19"/>',moon:'<path d="M20 14A8.500 8.500 0 0 1 10 4a8.500 8.500 0 1 0 10 10z"/>',save:'<path d="M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3"/>'};
const svg=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]||ICON.dots}</svg>`;
const KEY=[[/grocer|market/i,'cart'],[/din|food|drink|coffee|restau/i,'food'],[/transp|fuel|car|gas/i,'car'],[/bill|util|electric|water/i,'bolt'],[/shop|cloth/i,'bag'],[/subscr|stream/i,'play'],[/health|medic/i,'heart'],[/travel|flight/i,'plane'],[/educ|school/i,'book'],[/install/i,'cal'],[/bank|fee|interest/i,'pct'],[/sport|gym/i,'ball'],[/gcash/i,'phone'],[/debit|credit card/i,'cards'],[/^cash/i,'cash'],[/borrow/i,'person']];
const iconFor=n=>(KEY.find(([r])=>r.test(n||''))||[0,'dots'])[1];
const ico=(n,c)=>`<span class="ico" style="--c:var(--c${c})">${svg(n)}</span>`;
const LABEL={home:'Home',cards:'Cards',spending:'Spending',income:'Income'};
function drawNav(){
  const b=v=>`<button data-v="${v}" ${v===(view==='account'?'income':view)?'aria-current="page"':''}>${svg(v)}${LABEL[v]}</button>`;
  $('#nav').innerHTML=b('home')+b('cards')+`<button id="add" aria-label="Add an entry" ${D?'':'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`+b('spending')+b('income');
}
const head=t=>`<div class="top"><h1>${t}</h1><div><button class="sq" data-mode="${theme.dark()?'light':'dark'}" aria-label="Switch to ${theme.dark()?'light':'dark'} mode">${svg(theme.dark()?'sun':'moon')}</button>${view==='setup'?'<button data-v="home">Done</button>':'<button data-v="setup">Set up</button>'}</div></div>${stale?'<p class="soft">Can’t reach your data right now. This may be out of date.</p>':''}`;
const stepper=(l,a='m')=>`<div class="step"><button data-${a}="-1" aria-label="Previous">‹</button><b>${l}</b><button data-${a}="1" aria-label="Next">›</button></div>`;
const tag=s=>`<span class="tag ${s==='Overdue'?'r':['Due soon','Partly paid','Carried over'].includes(s)?'a':s==='Paid'?'g':''}">${esc(s)}</span>`;
const bar=(p,cls='',c='')=>`<div class="bar"><i class="${cls}" style="width:${Math.max(0,Math.min(100,p*100)).toFixed(1)}%${c?`;background:var(--c${c})`:''}"></i></div>`;
const meter=(name,val,p,under,cls='')=>`<div class="m"><div><span>${esc(name)}</span><b>${val}</b></div>${bar(p,cls)}${under?`<span class="soft">${under}</span>`:''}</div>`;
const none=t=>`<p class="soft">${t}</p>`;
const panel=(t,b,x='',p='')=>`<section class="panel" ${p?`data-p="${p}"`:''}>${t?`<div class="hd"><h2>${t}</h2>${x}</div>`:''}${b}</section>`;
const days=d=>Math.round((d-today())/864e5);
const dueText=d=>{const n=days(d);return`Due ${dshow(d)}, `+(n<0?`${-n} day${n===-1?'':'s'} late`:n===0?'today':n===1?'tomorrow':`in ${n} days`)};
const limit=(name,spent,lim)=>lim?meter(name,`${peso(spent)} of ${peso(lim)}`,spent/lim,spent>lim?`${peso(spent-lim)} over your limit`:`${peso(lim-spent)} left`,spent>lim?'r':spent>lim*.8?'a':''):'';
const act=(a,t,s,n='',i='dots')=>`<button class="row" data-open="${a}">${ico(i,'a')}<span><b>${esc(t)}</b><small>${esc(s)}</small></span><span class="n">${n}</span></button>`;

/* Colours stay with the category, whatever period or filter is showing: the seven you spend
   most on overall get one each, and the rest share grey. */
let hue={};
const group=x=>x.t==='cc'?(sp.by==='cat'?x.cat||'No category':x.name):sp.by==='cat'?x.cat||'No category':x.type==='They paid for me'?'Borrowed':x.how||'Not set';
const worth=x=>x.t==='cc'?x.charge:x.spent;
function paint(){
  const rank=(a,f)=>{const o=new Map;for(const x of a)if(f(x)>0){const c=x.cat||'No category';o.set(c,(o.get(c)||0)+f(x))}return[...o].sort((a,b)=>b[1]-a[1]).slice(0,7).map(x=>x[0])};
  const m=a=>new Map(a.slice(0,7).map((n,i)=>[n,i+1]));
  hue={cat:m([...new Set([...rank([...D.exp,...D.cc],worth),...D.cats])]),exp:m([...D.accts.map(a=>a.name),...PAID]),cc:m(D.cards.map(c=>c.name))};
}
const hueOf=(n,k='cat')=>hue[k].get(n)||0;
const catIco=c=>ico(iconFor(c),hueOf(c));
function entry(x,acct){
  const t=x.desc||(x.type==='Transfer'?'Moved money':x.t==='exp'?x.cat||x.type:x.t==='cc'?x.type:x.source||x.type);
  const s=x.t==='exp'?[x.type==='They paid for me'?'':x.how,x.type==='Expense'?x.cat:x.type,x.person]:x.t==='cc'?[x.name,x.type,x.type==='Payment'&&nameOf(x.acct)]:MOVES.includes(x.type)?[x.how||x.into?`${x.how||'Everyday money'} to ${x.into||(x.type==='To savings'?'Savings':'Everyday money')}`:'']:[x.type==='Money in'?x.source||'Money in':x.type,x.how];
  const mine=acct&&moves(x).find(m=>m[0]===acct)?.[1],flat=!acct&&x.type==='Transfer',plus=mine?mine>0:flat?false:x.t==='inc'?x.type!=='To savings':x.t==='cc'?x.type==='Refund':x.type==='They paid me';
  const pic=x.t==='inc'?ico(x.type==='Transfer'?'swap':/savings/.test(x.type)?'save':'down',3):x.type==='Payment'?ico('check',3):catIco(x.cat);
  return`<button class="row" data-e="${esc(x.id)}">${pic}<span><b>${esc(t)}</b><small>${esc([dshow(x.d),...s].filter(Boolean).join(' · '))}</small></span><span class="n" ${plus?'style="color:var(--ok)"':''}>${plus?'+':flat||(!mine&&x.t==='cc'&&x.type==='Payment')?'':'-'}${peso(x.amount)}</span></button>`;
}
let more=30;
const entries=(a,empty,acct)=>{const s=a.slice().sort((x,y)=>(y.d||0)-(x.d||0)||N(y.at)-N(x.at));return s.length?s.slice(0,more).map(x=>entry(x,acct)).join('')+(s.length>more?'<button class="btn q w" data-a="more">Show more</button>':''):none(empty)};

/* ---------- charts ---------- */
const CH={}; // what each chart on screen needs to answer a touch
const wide=()=>Math.max(260,Math.min(640,$('#main').clientWidth)-32-32);
const nice=m=>{const p=10**Math.floor(Math.log10(m||1)),f=m/p;return(f<=1?1:f<=2?2:f<=3?3:f<=4?4:f<=5?5:f<=8?8:10)*p};
// Columns or a filled line, one shared scale. pts: [{label,tick,go}], series: [{name,c,v}]
function chart(id,{pts,series,kind='cols',ref,h=170,hero,sel,label}){
  const W=wide(),top=52,bot=22,L=hero?0:38,H=h+top+bot,all=series.flatMap(s=>s.v),peak=Math.max(...all,ref&&ref<=Math.max(...all)*3?ref:0),mx=nice(peak);
  const y=v=>top+h-Math.max(0,v)/mx*h,bw=(W-L)/pts.length,x=i=>kind==='line'?L+6+i*(W-L-12)/Math.max(1,pts.length-1):L+bw*(i+.5);
  let g='';
  if(!hero)for(const t of[0,.5,1])g+=`<line x1="${L}" x2="${W}" y1="${y(mx*t)}" y2="${y(mx*t)}" stroke="var(--grid)"/><text x="${L-6}" y="${y(mx*t)+4}" text-anchor="end">${peak?short(mx*t):t?'':'0'}</text>`;
  if(kind==='line'){
    const p=series[0].v.map((v,i)=>[x(i),y(v)]),d=p.map(([a,b],i)=>i?`C${(p[i-1][0]+a)/2} ${p[i-1][1]} ${(p[i-1][0]+a)/2} ${b} ${a} ${b}`:`M${a} ${b}`).join('');
    g+=`<defs><linearGradient id="g-${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><path d="${d}L${x(pts.length-1)} ${top+h}L${x(0)} ${top+h}Z" fill="url(#g-${id})"/><path d="${d}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`;
  }else{
    const n=series.length,w=Math.min(24,Math.max(2,(bw*.72-(n-1)*2)/n));
    series.forEach((s,j)=>s.v.forEach((v,i)=>{if(!(v>0))return;const a=x(i)-(w*n+(n-1)*2)/2+j*(w+2),t=Math.min(y(v),top+h-2),r=Math.min(4,w/2,top+h-t);
      g+=`<path class="col" data-i="${i}" d="M${a} ${top+h}V${t+r}q0 ${-r} ${r} ${-r}h${w-2*r}q${r} 0 ${r} ${r}V${top+h}z" fill="${s.c}" ${sel!=null&&sel!==i?'opacity=".45"':''}/>`}));
    if(ref&&ref<=mx)g+=`<line x1="${L}" x2="${W}" y1="${y(ref)}" y2="${y(ref)}" stroke="var(--soft)" stroke-width="1.500" stroke-dasharray="6 4"/><text x="${W}" y="${y(ref)-5}" text-anchor="end" style="paint-order:stroke;stroke:var(--panel);stroke-width:4px">Limit ${peso(ref).replace('.00','')}</text>`;
  }
  pts.forEach((q,i)=>{if(q.tick)g+=`<text x="${x(i)}" y="${H-4}" text-anchor="${kind==='line'?(i?i===pts.length-1?'end':'middle':'start'):'middle'}">${esc(q.tick)}</text>`});
  CH[id]={x,y,pts,series,W,L,top,h,kind,at:null};
  return`<div class="chart" id="${id}" data-chart="${id}" tabindex="0" role="img" aria-label="${esc(label)}. Use the left and right arrow keys to read each value."><svg height="${H}" viewBox="0 0 ${W} ${H}"><line class="hair" y1="${top}" y2="${top+h}" stroke="${hero?'#fff8':'var(--soft)'}" hidden/>${g}<circle class="dot" r="5" fill="#fff" stroke="var(--h3)" stroke-width="2" hidden/></svg><div class="tip" hidden></div></div>`;
}
function point(id,i){
  const c=CH[id],e=$('#'+id);if(!c||!e||i<0||i>=c.pts.length)return;c.at=i;
  const X=c.x(i),t=e.querySelector('.tip'),hair=e.querySelector('.hair'),dot=e.querySelector('.dot');
  if(c.kind==='line'){hair.removeAttribute('hidden');hair.setAttribute('x1',X);hair.setAttribute('x2',X);dot.removeAttribute('hidden');dot.setAttribute('cx',X);dot.setAttribute('cy',c.y(c.series[0].v[i]))}
  else for(const b of e.querySelectorAll('.col'))b.setAttribute('opacity',+b.dataset.i===i?1:.45);
  t.replaceChildren();const lab=document.createElement('span');lab.textContent=c.pts[i].label;
  for(const s of c.series){const b=document.createElement('b');b.textContent=peso(s.v[i]);if(c.series.length>1){const r=document.createElement('span'),k=document.createElement('i');k.style.background=s.c;r.append(k,b,document.createTextNode(s.name));t.append(r)}else t.append(b)}
  t[c.series.length>1?'prepend':'append'](lab);t.hidden=false;
  const f=e.clientWidth/c.W,w=t.offsetWidth;t.style.left=Math.max(0,Math.min(e.clientWidth-w,X*f-w/2))+'px';
  if(c.kind==='line')t.style.top=Math.max(-8,c.y(c.series[0].v[i])-t.offsetHeight-12)+'px';
}
const near=(id,e)=>{const c=CH[id],r=$('#'+id).getBoundingClientRect(),px=(e.clientX-r.left)*c.W/r.width;let b=0;for(let i=1;i<c.pts.length;i++)if(Math.abs(c.x(i)-px)<Math.abs(c.x(b)-px))b=i;return b};
const table=(cols,rows)=>`<details><summary>See the numbers</summary><table><tr>${cols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr>${rows.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${cols.length}">Nothing yet</td></tr>`}</table></details>`;
const arc=(cx,cy,r,a,b)=>{const p=t=>[cx+r*Math.sin(t),cy-r*Math.cos(t)].map(n=>n.toFixed(2)).join(' ');return`M${p(a)}A${r} ${r} 0 ${b-a>Math.PI?1:0} 1 ${p(b)}`};
const REST='\u0000rest';
// parts: [{n,v,c}] in fixed colour order, so neighbours stay easy to tell apart
function donut(parts,pick,mid,small){
  const tot=sum(parts,p=>p.v),gap=parts.length>1?.03:0;let a=0;
  return`<div class="donut"><svg viewBox="0 0 220 220" role="group" aria-label="Spending split">${tot?parts.map(p=>{const s=p.v/tot*Math.PI*2,b=a+gap/2,e=Math.max(b+.012,a+s-gap/2);a+=s;return`<path d="${parts.length>1?arc(110,110,88,b,e):'M110 22A88 88 0 1 1 109.99 22'}" fill="none" stroke="var(--c${p.c})" stroke-width="${pick===p.n?30:22}" opacity="${pick!=null&&pick!==p.n?.3:1}" data-g="${esc(p.n===REST?'rest':'='+p.n)}" tabindex="0" role="button" aria-pressed="${pick===p.n}" aria-label="${esc(p.n===REST?'Everything else':p.n)}, ${peso(p.v)}, ${Math.round(p.v/tot*100)}%"/>`}).join(''):'<circle cx="110" cy="110" r="88" fill="none" stroke="var(--track)" stroke-width="22"/>'}</svg><div><b>${mid}</b><span class="soft">${small}</span></div></div>`;
}
function gauge(p,mid,small,c){
  const q=Math.PI/2,v=Math.max(0,Math.min(1,p));
  return`<div class="gauge"><svg viewBox="0 0 240 132" aria-hidden="true"><path d="${arc(120,120,104,-q,q)}" fill="none" stroke="var(--track)" stroke-width="18" stroke-linecap="round"/>${v>.004?`<path d="${arc(120,120,104,-q,-q+v*Math.PI)}" fill="none" stroke="${c}" stroke-width="18" stroke-linecap="round"/>`:''}</svg><div><b>${mid}</b><span class="soft">${small}</span></div></div>`;
}
const heat=(p,a=.8,r=1)=>p>=r?'#dc3a32':p>=a?'#e79a10':'var(--c3)';

/* ---------- spending period ---------- */
const sp={src:'exp',by:'cat',range:'m',at:today(),pick:null};
const plus=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
const from=(r,d)=>r==='w'?plus(d,-((d.getDay()+6)%7)):new Date(d.getFullYear(),r==='m'?d.getMonth():0,1);
const shift=(r,d,n)=>r==='w'?plus(d,7*n):r==='m'?new Date(d.getFullYear(),d.getMonth()+n,1):new Date(d.getFullYear()+n,0,1);
function span(r,d){
  const a=from(r,d),b=shift(r,a,1),pts=[];
  if(r==='y')for(let m=0;m<12;m++)pts.push({a:new Date(a.getFullYear(),m,1),b:new Date(a.getFullYear(),m+1,1),label:LONG[m],tick:MON[m][0]});
  else for(let x=a;x<b;x=plus(x,1)){const n=x.getDate(),w=x.toLocaleDateString('en-US',{weekday:'short'});pts.push({a:x,b:plus(x,1),label:`${w}, ${n} ${MON[x.getMonth()]}`,tick:r==='w'?w:n===1||n%7===0?String(n):''})}
  const z=plus(b,-1);
  return{a,b,pts,label:r==='y'?String(a.getFullYear()):r==='m'?kname(kd(a)):`${a.getDate()} ${a.getMonth()===z.getMonth()?'':MON[a.getMonth()]+' '}to ${z.getDate()} ${MON[z.getMonth()]}`};
}
const inside=(x,a,b)=>x.d&&x.d>=a&&x.d<b;
const totals=(a,f)=>{const o=new Map;for(const x of a)o.set(f(x),(o.get(f(x))||0)+worth(x));return[...o].filter(x=>x[1]>.004).sort((a,b)=>b[1]-a[1])};
function slices(g,k){const s=g.filter(([n])=>hueOf(n,k)).map(([n,v])=>({n,v,c:hueOf(n,k)})).sort((a,b)=>a.c-b.c),r=sum(g.filter(([n])=>!hueOf(n,k)),x=>x[1]);return r>0?[...s,{n:REST,v:r,c:0}]:s}

const TURN=[0,24,-26,46,-48]; // how far each card's shimmer turns from the theme colour
const TAP='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9c1.500 2 1.500 4 0 6M10 7c2.500 3 2.500 7 0 10M14 5c3.500 4 3.500 10 0 14"/></svg>';
const PIC={bank:'bank',wallet:'phone',savings:'save',cash:'cash'};
const plate=(attr,i,name,under,amount,foot,pic)=>`<button class="plate" ${attr} style="--t:${TURN[i%TURN.length]}"><header><span>${esc(name)}</span><span class="chip">${pic?svg(pic):TAP}</span></header><span><small>${under}</small><span class="amt" style="display:block">${amount}</span><small>${foot}</small></span></button>`;
const acctPlate=(a,i)=>plate(`data-acct="${esc(a.id)}"`,i,a.name,'Balance',peso(a.bal),kindOf(a.kind)[1],PIC[a.kind]);
const quick=(attr,i,l)=>`<button ${attr}>${svg(i)}${l}</button>`;
const WAL={id:'all'};
const cents=n=>peso(r2(n)).replace(/(\.\d\d)$/,'<span>$1</span>');
let AC=null; // the account being looked at
const DRAW={
account(){
  const a=D.allAccts.find(a=>a.id===AC);if(!a){view='income';return DRAW.income()}
  const k=kd(today()),all=[...D.exp,...D.cc,...D.inc].filter(x=>moves(x).some(m=>m[0]===a.id)),chg=x=>sum(moves(x).filter(m=>m[0]===a.id),m=>m[1]),now=all.filter(x=>x.d&&kd(x.d)===k).map(chg);
  return`<div class="in">${head(esc(a.name))}<button class="lnk back" data-v="income">‹ All accounts</button>
  <div class="bal"><p>${a.closed?'Closed account':kindOf(a.kind)[1]}</p><p class="big">${cents(a.bal)}</p><p>${a.date===iso(today())?'Balance set today':`Counted from ${dshow(day(a.date))}, when you set the balance`}</p></div>
  ${a.closed?'':`<div class="acts" style="margin:0 0 16px"><button class="btn" data-into="${esc(a.id)}">Add income</button>${D.accts.length>1||!D.hasDay||!D.hasSav?`<button class="btn q" data-move="${esc(a.id)}">Move money</button>`:''}</div>`}
  <section class="panel"><div class="trio" style="grid-template-columns:1fr 1fr"><span>In this month<b>${peso(sum(now,v=>Math.max(0,v)))}</b></span><span>Out this month<b>${peso(sum(now,v=>Math.max(0,-v)))}</b></span></div><button class="btn q w" style="margin-top:14px" data-open="acct:${esc(a.id)}">${a.closed?'Edit or reopen':'Edit or fix the balance'}</button></section>
  ${panel('Entries',entries(all,'Nothing yet. Choose this account when you add income or an expense.',a.id))}</div>`;
},
home(){
  const due=dueBills(),owe=r2(sum(due,b=>b.left)),left=r2(D.fund-owe),t=today(),k=kd(t);
  const mine=D.exp.filter(e=>e.k===k),mo=sum(mine,e=>e.spent),td=sum(D.exp.filter(e=>+e.d===+t),e=>e.spent),yr=sum(D.exp.filter(e=>e.d?.getFullYear()===t.getFullYear()),e=>e.spent);
  const inn=sum(D.inc.filter(x=>x.k===k&&x.type==='Money in'),x=>x.amount);
  const steps=[!D.accts.length&&act('acct',D.started?'See your money by account':'Add your accounts','Bank, debit card, GCash, savings or cash','','bank'),!D.limits.some(Boolean)&&act('limits','Set spending limits','Daily, monthly and yearly, plus savings','','check'),!recall('tour')&&`<button class="row" data-a="tour">${ico('play','a')}<span><b>Take the tour</b><small>See how everything works in a minute</small></span><span></span></button>`].filter(Boolean);
  const ds=Array.from({length:14},(_,i)=>plus(t,i-13)),v=ds.map(d=>sum(D.exp.filter(e=>+e.d===+d),e=>e.spent));
  const by=sp.by;sp.by='cat';const cats=totals(mine,group),parts=slices(cats,'cat');sp.by=by;
  return`<div class="in">${head('Bills tracker')}
  <div class="bal"><p>Available fund</p><p class="big">${cents(D.fund)}</p><p>${owe>0?left<0?`${peso(-left)} short for your card bills`:`${peso(left)} left after card bills`:D.cards.length?'No card bills waiting':D.hasDay?`Across ${D.accts.filter(a=>a.kind!=='savings').length} ${D.accts.filter(a=>a.kind!=='savings').length===1?'account':'accounts'}`:'Cash, GCash and bank'}</p></div>
  ${D.cards.length?`<div class="sub"><h2>Cards</h2><button data-open="card">Add +</button></div><div class="wallet duo" tabindex="0" role="group" aria-label="Your cards">${D.cards.map((c,i)=>{const x=due.find(b=>b.c.id===c.id)||bill(c,k);return plate(`data-card="${esc(c.id)}:${x.k}"`,i,c.name,payable(x)?'To pay':'Total bill',peso(payable(x)?x.left:x.total),payable(x)?`Due ${dshow(x.due)}`:x.status==='Open'?`Closes ${dshow(x.stmt)}`:x.status)}).join('')}${D.cards.length===1?'<button class="plate new" data-open="card">Add a card</button>':''}</div>`:'<button class="plate new" data-open="card" style="width:100%;min-height:96px;margin-bottom:16px">Add your first card</button>'}
  ${panel('Quick actions',`<div class="qa">${quick('data-q="exp"','cart','Expense')}${quick('data-q="cc"','cards','Card charge')}${quick('data-q="pay"','check','Pay a card')}${quick('data-q="inc"','down','Income')}${quick('data-q="sav"',D.accts.length?'swap':'save',D.accts.length?'Move money':'Savings')}${quick('data-open="limits"','pct','Limits')}${quick('data-v="spending"','spending','Charts')}${quick('data-v="setup"','dots','More')}</div>`)}
  ${steps.length?panel('Get started',steps.join('')):''}
  ${panel('Latest entries',[...D.exp,...D.cc,...D.inc].sort((a,b)=>N(b.at)-N(a.at)).slice(0,5).map(x=>entry(x)).join('')||none('Tap the plus button to add your first one.'),'<button class="lnk" data-v="spending">View all</button>')}
  <div class="hero over"><p>Daily spending, last 14 days</p>
  ${chart('c-home',{kind:'line',hero:1,h:76,pts:ds.map((d,i)=>({label:i===13?'Spent today':'Spent '+dshow(d),tick:i===0?dshow(d):i===13?'Today':i===6?dshow(d):''})),series:[{name:'Spent',v}],label:'Daily spending for the last 14 days'})}</div>
  <div class="trio float"><button data-v="income">Money in<b>${peso0(inn)}</b></button><button data-v="spending">Spent<b>${peso0(mo)}</b></button><button data-v="cards">Bills due<b>${peso0(owe)}</b></button></div>
  ${!LOCK.on&&!recall('nolock')?panel('Protect your entries',`<p class="soft">Lock the app with a passcode${hasFace?` and ${FACE}`:''}.</p><div class="acts"><button class="btn" data-a="lock-on">Set up log-in</button><button class="btn q" data-a="lock-later">Not now</button></div>`):''}
  ${stalest()?panel('Back up your entries','<p class="soft">They’re only on this phone, so save a copy somewhere safe.</p><button class="btn w" data-a="backup">Save a backup</button>'):''}
  ${panel('Where your money goes',parts.length?donut(parts,null,peso0(mo),LONG[t.getMonth()])+cats.slice(0,3).map(([n,x])=>catRow(n,x,x/sum(cats,c=>c[1]),'cat',true)).join(''):donut([],null,peso(0),LONG[t.getMonth()])+none('Add an expense and it will show up here by category.'),'<button class="lnk" data-v="spending">See more</button>')}
  ${D.cards.length?panel('Bills to pay',due.length?due.map(b=>`<button class="row" data-pay="${esc(b.c.id)}:${b.k}">${ico('cards','a')}<span><b>${esc(b.c.name)}</b><small>${dueText(b.due)}</small></span><span class="n">${peso(b.left)}<br>${tag(b.status)}</span></button>`).join('')+none('Tap a bill to record a payment.'):none('You’re all paid up.')):''}
  ${D.limits[1]?panel(LONG[t.getMonth()]+' limit',gauge(mo/D.limits[1],peso(mo),mo>D.limits[1]?peso(mo-D.limits[1])+' over':`${peso(D.limits[1]-mo)} left of ${peso0(D.limits[1])}`,heat(mo/D.limits[1]))+(D.limits[0]||D.limits[2]?'<div style="height:18px"></div>':'')+limit('Today',td,D.limits[0])+limit('Year '+t.getFullYear(),yr,D.limits[2]),'<button class="lnk" data-open="limits">Change</button>'):D.limits.some(Boolean)?panel('Spending limits',limit('Today',td,D.limits[0])+limit('Year '+t.getFullYear(),yr,D.limits[2])):''}</div>`;
},
spending(){
  const S=span(sp.range,sp.at),base=sp.src==='exp'?D.exp:D.cc,cur=base.filter(x=>inside(x,S.a,S.b)&&worth(x)),k=sp.by==='cat'?'cat':sp.src;
  const g=totals(cur,group),gt=sum(g,x=>x[1]);
  if(sp.pick!=null&&!(sp.pick===REST?g.some(([n])=>!hueOf(n,k)):g.some(([n])=>n===sp.pick)))sp.pick=null;
  const hit=x=>sp.pick==null||(sp.pick===REST?!hueOf(group(x),k):group(x)===sp.pick),sel=cur.filter(hit),tot=sum(sel,worth);
  // Compare with the same number of days in the period before
  const t1=plus(today(),1),live=S.a<t1&&S.b>t1,pa=shift(sp.range,S.a,-1),pb=live?new Date(Math.min(S.a,plus(pa,Math.round((t1-S.a)/864e5)))):S.a;
  const was=sum(base.filter(x=>inside(x,pa,pb)&&hit(x)),worth),diff=tot-was,word={w:'week',m:'month',y:'year'}[sp.range];
  const vals=S.pts.map(p=>sum(sel.filter(x=>inside(x,p.a,p.b)),worth)),name=sp.pick==null?'':sp.pick===REST?'Everything else':sp.pick;
  const c=sp.pick==null?'a':hueOf(sp.pick,k),lim=sp.src==='exp'&&sp.pick==null?(sp.range==='y'?D.limits[1]:D.limits[0]):0;
  const press=(a,v,cur,l)=>`<button data-${a}="${v}" aria-pressed="${v===cur}">${l}</button>`;
  const people=key=>{const o=new Map;for(const x of D.exp)if(x[key]){const id=(x.person||'').trim().toLowerCase(),p=o.get(id)||{n:(x.person||'').trim()||'No name',v:0};p.v+=x[key];o.set(id,p)}return[...o.values()].filter(p=>Math.abs(p.v)>.004).sort((a,b)=>b.v-a.v).map(p=>`<div class="row">${ico('person',key==='owe'?2:3)}<b>${esc(p.n)}</b><span class="n">${peso(p.v)}</span></div>`).join('')||none('Nobody.')};
  const col=S.pts.filter((p,i)=>vals[i]).map(p=>[p.label,peso(vals[S.pts.indexOf(p)])]);
  const all=base.filter(x=>inside(x,S.a,S.b)&&(sp.src==='exp'||x.type!=='Payment')&&(sp.pick==null||hit(x)));
  return`<div class="in">${head('Spending')}
  <div class="seg" role="group" aria-label="What to show">${press('src','exp',sp.src,'Daily expenses')}${press('src','cc',sp.src,'Card charges')}</div>
  <div class="seg" role="group" aria-label="Period">${press('range','w',sp.range,'Week')}${press('range','m',sp.range,'Month')}${press('range','y',sp.range,'Year')}</div>
  <section class="panel">${stepper(S.label,'s')}<p class="soft" style="margin:0">${name?`Spent on ${esc(name)}`:sp.src==='exp'?'Spent':'Charged to cards'}</p><p class="big">${peso(tot)}</p>
  <p class="soft" style="min-height:21px">${was>0&&Math.abs(diff)>.004?`<span class="tag ${diff>0?'r':'g'}">${diff>0?'▲':'▼'} ${peso(Math.abs(diff))}</span> ${diff>0?'more':'less'} than ${live?`this point last ${word}`:`the ${word} before`}`:''}</p>
  ${chart('c-sp',{pts:S.pts,series:[{name:'Spent',c:`var(--c${c})`,v:vals}],ref:lim,label:`${name||'Spending'} ${sp.range==='y'?'by month':'by day'}, ${S.label}`})}${table([sp.range==='y'?'Month':'Day','Spent'],col)}</section>
  <section class="panel"><div class="hd"><h2>Where it went</h2>${sp.pick!=null?'<button class="lnk" data-g="">Show all</button>':''}</div><div class="seg" style="margin-bottom:16px">${press('by','cat',sp.by,'Category')}${press('by','how',sp.by,sp.src==='exp'?'Paid with':'Card')}</div>
  ${donut(slices(g,k),sp.pick,peso0(sp.pick==null?gt:sum(g.filter(([n])=>sp.pick===REST?!hueOf(n,k):n===sp.pick),x=>x[1])),name?esc(name):'Total')}${g.length?none('Tap a colour or a row to see only that.')+g.map(([n,v])=>catRow(n,v,v/gt,k)).join(''):none('Nothing here for this period.')}</section>
  ${panel(name?esc(name)+' entries':'Entries',entries(all,'Nothing here for this period.'))}
  ${sp.src==='exp'?panel('Who you owe',people('owe'))+panel('Who owes you',people('owed')):''}</div>`;
},
cards(){
  if(WAL.id!=='all'&&!D.cards.some(c=>c.id===WAL.id))WAL.id='all';
  const b=D.cards.map(c=>bill(c,month));
  return`<div class="in">${head('Cards')}${stepper(kname(month))}
  ${D.cards.length?`<div class="wallet" id="wallet" tabindex="0" role="group" aria-label="Your cards">${plate('data-w="all"',0,D.cards.length===1?'All cards':`All ${D.cards.length} cards`,'Total bill',peso(sum(b,x=>x.total)),`${peso(sum(b,x=>x.left))} still to pay`)}${b.map((x,i)=>plate(`data-w="${esc(x.c.id)}"`,i,x.c.name,'Total bill',peso(x.total),payable(x)?dueText(x.due):`${x.status}, due ${dshow(x.due)}`)).join('')}</div>
  <div class="dots"><button data-w-step="-1" aria-label="Previous card">‹</button><span id="wpos"></span><button data-w-step="1" aria-label="Next card">›</button></div><div id="cd">${cardDetail()}</div>`:`<button class="plate new" data-open="card" style="width:100%;margin-bottom:16px">Add your first card</button>`}</div>`;
},
income(){
  const e=D.inc.filter(x=>x.k===month),ins=e.filter(x=>x.type==='Money in');
  const got=k=>sum(D.inc.filter(x=>x.k===k&&x.type==='Money in'),x=>x.amount),spent=k=>sum(D.exp.filter(x=>x.k===k&&own(x)),x=>x.spent),paid=k=>sum(D.cc.filter(x=>x.d&&kd(x.d)===k),x=>x.pay);
  const inn=got(month),ex=spent(month),pay=paid(month),sv=sum(e,x=>x.type==='To savings'?x.amount:x.type==='From savings'?-x.amount:0),base=Math.max(inn,ex,pay,sv,1),p=v=>inn&&v>0?`${v/inn<.01?'Less than 1':Math.round(v/inn*100)}% of money in`:'';
  const ks=Array.from({length:6},(_,i)=>month-5+i),a=ks.map(got),o=ks.map(k=>spent(k)+paid(k)),src=new Map;for(const x of ins){const s=x.source||'No source';src.set(s,(src.get(s)||0)+x.amount)}
  return`<div class="in">${head('Income and savings')}
  ${D.accts.length?`<div class="bal"><p>Total money</p><p class="big">${cents(D.fund+D.sav)}</p><p>${peso(D.fund)} to spend, ${peso(D.sav)} in savings</p></div>
  <div class="sub"><h2>Your accounts</h2><button data-open="acct">Add +</button></div><div class="wallet duo" id="accts" tabindex="0" role="group" aria-label="Your accounts">${D.accts.map(acctPlate).join('')}${D.accts.length===1?'<button class="plate new" data-open="acct">Add another</button>':''}</div>
  ${D.accts.length>1?`<div class="acts" style="margin:0 0 16px"><button class="btn" data-q="sav">Move money</button><button class="btn q" data-q="inc">Add income</button></div>`:''}`
  :`<button class="plate new" id="accts" data-open="acct" style="width:100%;min-height:104px;margin:8px 0 16px"><span style="text-align:center">Add your accounts<small style="font-weight:500">Bank, debit card, GCash, savings or cash, each with its own balance</small></span></button>`}
  <section class="panel">${stepper(kname(month))}<p class="soft" style="margin:0">Money in</p><p class="big">${peso(inn)}</p>
  <div class="key"><span><i style="background:var(--c1)"></i>Money in</span><span><i style="background:var(--c2)"></i>Money out</span></div>
  ${chart('c-in',{pts:ks.map(k=>({label:kname(k),tick:MON[k%12]})),sel:5,series:[{name:'in',c:'var(--c1)',v:a},{name:'out',c:'var(--c2)',v:o}],h:140,label:'Money in and money out for six months'})}${table(['Month','In','Out'],ks.map((k,i)=>[MON[k%12]+' '+Math.floor(k/12),peso(a[i]),peso(o[i])]))}</section>
  ${panel('Savings',D.goal?gauge(D.sav/D.goal,peso(D.sav),`${Math.round(D.sav/D.goal*100)}% of ${peso0(D.goal)}`,'var(--c3)'):`<p class="big">${peso(D.sav)}</p>`,`<button class="lnk" data-open="limits">${D.goal?'Change goal':'Set a goal'}</button>`)}
  ${panel('Where it went',meter('Expenses from cash and bank',peso(ex),ex/base,p(ex))+meter('Card bills paid',peso(pay),pay/base,p(pay))+meter('Moved to savings',peso(sv),sv/base,p(sv)))}
  ${panel('Where it came from',[...src].sort((a,b)=>b[1]-a[1]).map(([n,v])=>meter(n,peso(v),v/inn,'')).join('')||none('No income this month.'))}
  ${panel('Entries',entries(e,'Nothing here for this month.'))}</div>`;
},
setup(){
  return`<div class="in">${head('Set up')}
  ${panel('Your cards',(D.cards.map(c=>act('card:'+esc(c.id),c.name,`Closes on day ${c.stmt}, due on day ${c.due}`,c.limit?peso0(c.limit):'','cards')).join('')||none('No cards yet.'))+'<button class="btn q w" data-open="card" style="margin-top:8px">Add a card</button>')}
  ${panel('Your accounts',D.allAccts.map(a=>act('acct:'+esc(a.id),a.name,a.closed?'Closed':kindOf(a.kind)[1],a.closed?'':peso(a.bal),PIC[a.kind])).join('')+(D.hasDay?'':act('start','Set my starting balance','If you’d rather not add accounts','','cash'))+act('limits','Limits and savings goal',D.limits[1]?`${peso(D.limits[1])} a month`:'Not set yet','','check')+'<button class="btn q w" data-open="acct" style="margin-top:8px">Add an account</button>')}
  ${panel('Log-in',LOCK.on?`<p class="soft">The app asks for your passcode when you open it, or after a minute away. Your entries are encrypted on this phone.</p>${hasFace||LOCK.face?`<button class="btn ${LOCK.face?'q':''} w" data-a="${LOCK.face?'face-off':'face-on'}">${LOCK.face?'Turn off':'Turn on'} ${FACE}</button>`:''}<button class="btn q w" data-a="lock-now" style="margin-top:8px">Lock now</button><button class="btn q w" data-a="code-new" style="margin-top:8px">Change passcode</button><button class="btn q w" data-a="lock-off" style="margin-top:8px">Turn off the lock</button>`:`<p class="soft">Lock the app with a passcode${hasFace?` and ${FACE}`:''}, so nobody else can see your entries.</p><button class="btn w" data-a="lock-on">Set a passcode</button>`,'','login')}
  ${panel('Look',`<div class="seg" role="group" aria-label="Light or dark">${[['auto','Automatic'],['light','Light'],['dark','Dark']].map(([v,l])=>`<button data-mode="${v}" aria-pressed="${v===theme.mode()}">${l}</button>`).join('')}</div><p class="soft" style="margin:8px 0 0">Automatic follows your phone’s setting.</p><div class="swatch" role="group" aria-label="Color theme">${theme.COLORS.map(([v,l])=>`<button data-color="${v}" aria-pressed="${v===theme.color()}"><i></i>${l}</button>`).join('')}</div>`,'','look')}
  ${panel('Help',`<button class="row" data-a="tour">${ico('play','a')}<span><b>Take the tour</b><small>A quick look at how to use the app</small></span><span></span></button>`)}
  ${panel('Lists',act('lists','Categories and income sources',`${D.cats.length} categories, ${D.sources.length} sources`))}
  ${panel('Backup',`<p class="soft">Your entries are only on this phone. If it’s lost, or you delete the app, a backup is the only way to get them back. ${recall('backup')?'Last backup: '+dshow(day(recall('backup')))+'.':'You haven’t made one yet.'}</p><button class="btn w" data-a="backup">Save a backup</button><label class="btn q w" style="display:grid;place-items:center;margin-top:8px;cursor:pointer;color:var(--ink);font-size:16px" for="restore-file">Restore from a backup<input type="file" id="restore-file" accept=".json,application/json" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0;padding:0"></label><button class="btn q w" data-a="csv" style="margin-top:8px">Export for Excel</button><p class="soft" style="margin:12px 0 0">Backup files aren’t locked with a password, so keep them private.</p>`,'','backup')}
  ${panel('Privacy','<p class="soft">Everything you enter stays on this device. The app has no account and sends nothing to anyone, including the person who shared it with you.</p><button class="btn d w" data-a="erase">Erase everything</button>')}</div>`;
}};
const peso0=n=>Math.abs(n)>=1e6?peso(n).replace(/\.\d\d$/,''):Math.abs(n%1)<.005||Math.abs(n)>=1e5?peso(Math.round(n)).replace('.00',''):peso(n);
function catRow(n,v,p,k,home){const c=hueOf(n,k);return`<button class="row" ${home?`data-jump="${esc(n)}"`:`data-g="${esc('='+n)}" aria-pressed="${sp.pick===n}"`}>${ico(k==='cc'?'cards':iconFor(n),c)}<span><b>${esc(n)}</b>${bar(p,'',c)}</span><span class="n">${peso(v)}<small>${p<.01?'Under 1':Math.round(p*100)}%</small></span></button>`}
function cardDetail(){
  const b=D.cards.map(c=>bill(c,month)),one=b.find(x=>x.c.id===WAL.id),list=one?[one]:b,tot=sum(list,x=>x.total),lim=sum(list,x=>N(x.c.limit)),u=lim?Math.max(0,tot)/lim:0,ch=sum(b,x=>Math.max(0,x.charges));
  const ks=Array.from({length:6},(_,i)=>month-5+i),v=ks.map(k=>sum(list,x=>Math.max(0,bill(x.c,k).total)));
  return`${panel('Credit used',(lim?gauge(u,(u*100).toFixed(1)+'%',`${peso0(Math.max(0,tot))} of ${peso0(lim)}`,heat(u,AMBER,RED)):none('Add a credit limit to see this.'))+`<div class="trio" style="margin-top:18px"><span>Paid<b>${peso0(sum(list,x=>x.paid))}</b></span><span>Still to pay<b>${peso0(sum(list,x=>x.left))}</b></span><span>${one?'Share of cards':'New charges'}<b>${one?(ch&&one.charges>0?Math.round(one.charges/ch*100)+'%':'0%'):peso0(sum(list,x=>x.charges))}</b></span></div>${one?`${one.carry>0?`<p class="soft" style="margin-top:14px">Includes ${peso(one.carry)} unpaid from before.</p>`:''}${one.note?`<p style="margin-top:14px">${esc(one.note)}</p>`:''}<div class="acts">${payable(one)?`<button class="btn" data-pay="${esc(one.c.id)}:${one.k}">Record payment</button>`:''}<button class="btn q" data-note="${esc(one.c.id)}:${one.k}">${one.note?'Edit note':'Add note'}</button><button class="btn q" data-open="card:${esc(one.c.id)}">Edit card</button></div>`:''}`,one?tag(one.status):'')}
  ${one?'':panel('Bills by card',b.map(x=>`<button class="row" data-w="${esc(x.c.id)}">${ico('cards',hueOf(x.c.name,'cc'))}<span><b>${esc(x.c.name)}</b><small>${payable(x)?dueText(x.due):'Due '+dshow(x.due)}</small></span><span class="n">${peso(x.total)}<br>${tag(x.status)}</span></button>`).join('')+'<button class="btn q w" data-open="card" style="margin-top:8px">Add a card</button>')}
  ${panel('Last six bills',chart('c-cd',{pts:ks.map(k=>({label:kname(k),tick:MON[k%12]})),sel:5,series:[{name:'Bill',c:'var(--ca)',v}],h:110,label:'Total bill for six months'})+table(['Bill','Total'],ks.map((k,i)=>[kname(k),peso(v[i])])))}
  ${panel(one?'On this bill':'On these bills',entries(D.cc.filter(x=>x.k===month&&(!one||x.card===one.c.id)),'No card transactions on this month’s bill.'))}`;
}
const wpos=()=>{const w=$('#wallet'),e=$('#wpos');if(!w||!e)return;const i=[...w.children].findIndex(c=>c.dataset.w===WAL.id);e.textContent=`${i+1} of ${w.children.length}`};
const wgo=(id,smooth=true)=>{const w=$('#wallet'),c=w&&[...w.children].find(c=>c.dataset.w===id);if(c)w.scrollTo({left:c.offsetLeft-(w.clientWidth-c.clientWidth)/2,behavior:smooth?'smooth':'instant'})};
function rest(){ // leave each chart showing one useful value
  if($('#c-home')){const v=CH['c-home'].series[0].v,m=Math.max(...v);if(m>0)point('c-home',v.lastIndexOf(m))}
}
function draw(top){
  if(PAD)return;drawNav();if(!D)return;paint();
  const m=$('#main'),y=m.scrollTop,open=[...m.querySelectorAll('details')].map(d=>d.open);m.innerHTML=DRAW[view]()+'<div class="end"></div>';
  if(!top)m.querySelectorAll('details').forEach((d,i)=>d.open=!!open[i]);
  m.scrollTop=top?0:y;wgo(WAL.id,false);wpos();rest();
}
function screen(big,text,btn){D=null;drawNav();$('#main').innerHTML=`<div class="in msg"><h1 style="margin-bottom:10px">${big}</h1><p>${text}</p>${btn?'<button class="btn" data-a="retry">Try again</button>':''}</div>`}
function toast(t,label,fn){
  const e=$('#toast');clearTimeout(toastT);e.replaceChildren(document.createTextNode(t));
  if(fn){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{e.hidden=true;fn()};e.append(b)}
  e.hidden=false;toastT=setTimeout(()=>e.hidden=true,fn?9000:4500);
}

/* ---------- forms ---------- */
const opts=(a,v,blank)=>(blank!=null?`<option value="">${blank}</option>`:'')+[...new Set(v&&!a.includes(v)?[v,...a]:a)].map(x=>`<option ${x===v?'selected':''}>${esc(x)}</option>`).join('');
const sel=(id,l,a,v,blank)=>`<label for="f-${id}">${l}<select id="f-${id}">${opts(a,v,blank)}</select></label>`;
const txt=(id,l,v,x='')=>`<label for="f-${id}">${l}<input id="f-${id}" value="${esc(v)}" autocomplete="off" ${x}></label>`;
const money=(id,l,v)=>txt(id,l,v,'inputmode="decimal" placeholder="0.00"');
// Tap-to-choose fields; tapping the chosen one again clears it when it can be empty
const chips=(id,l,a,v)=>`<div class="lab" role="group" aria-label="${l}">${l}<div class="chips">${[...new Set(v&&!a.includes(v)?[...a,v]:a)].map(x=>`<button type="button" data-set="${id}" data-val="${esc(x)}" aria-pressed="${x===v}">${esc(x)}</button>`).join('')}</div></div>`;
const cats=v=>`<div class="lab" role="group" aria-label="Category">Category<div class="pick">${[...new Set(v&&!D.cats.includes(v)?[...D.cats,v]:D.cats)].map(x=>`<button type="button" data-set="cat" data-val="${esc(x)}" aria-pressed="${x===v}">${catIco(x)}${esc(x)}</button>`).join('')}</div></div>`;
const two=(a,b)=>`<div class="two">${a}${b}</div>`;
const recall=k=>{try{return localStorage.getItem('bt-'+k)||''}catch{return''}},keep=(k,v)=>{try{localStorage.setItem('bt-'+k,v)}catch{}};
const LOGS=['exp','cc','inc'];
const TITLE={acct:'Account',card:'Card',limits:'Limits and savings',lists:'Categories and sources',note:'Bill note'};
const acctChips=(id,l,list,v)=>`<div class="lab" role="group" aria-label="${l}">${l}<div class="chips">${list.map(([a,n])=>`<button type="button" data-set="${id}" data-val="${esc(a)}" aria-pressed="${a===v}">${esc(n)}</button>`).join('')}</div></div>`;
// Accounts to choose from; 'day' and 'sav' stand for money not kept in an account yet
const places=(v,move)=>{const l=D.accts.map(a=>[a.id,a.name]);if(!D.hasDay)l.push(['day','Everyday money']);if(move&&!D.hasSav)l.push(['sav','Savings']);if(!l.some(x=>x[0]===v))l.push([v,nameOf(v)||'Not set']);return l.filter(x=>x[0])};
const pays=v=>{const l=[...D.accts.map(a=>['a:'+a.id,a.name]),...(D.hasDay?['Credit card','Borrowed']:PAID).map(x=>[x,x])];if(v&&!l.some(x=>x[0]===v))l.push([v,nameOf(v.slice(2))||v]);return l};
const usual=()=>{const l=recall('acct');return D.accts.some(a=>a.id===l)?l:D.hasDay?D.accts.find(a=>a.kind!=='savings').id:'day'};
const usualPay=()=>{const p=recall('paid')||'GCash';if(p.startsWith('a:')?D.accts.some(a=>'a:'+a.id===p):!D.hasDay||['Credit card','Borrowed'].includes(p))return p;const a=D.accts.find(a=>a.kind!=='savings'&&kindOf(a.kind)[2]===p)||D.accts.find(a=>a.kind!=='savings');return a?'a:'+a.id:'GCash'};
const other=id=>{const s=D.accts.find(a=>a.kind==='savings'&&a.id!==id)?.id;return s||(D.hasSav?D.accts.find(a=>a.id!==id)?.id||'day':'sav')};
const real=id=>D.allAccts.some(a=>a.id===id)?id:'',savesIn=id=>id==='sav'||D.allAccts.find(a=>a.id===id)?.kind==='savings';
const moving=(f=usual(),t=other(f))=>blankForm('inc',D.accts.length?{type:'Move money',acct:f,to:t}:{type:'To savings'});
function blankForm(kind,v={}){
  const card=D.cards.some(c=>c.id===recall('card'))?recall('card'):D.cards[0]?.id||'';
  return{kind,isNew:1,id:col.doc().id,v:{date:iso(today()),amount:'',desc:'',notes:'',...{acct:{kind:'bank',name:'',bal:''},exp:{cat:'',paid:usualPay(),type:'Expense',person:''},cc:{card,cat:'',type:'Purchase',acct:usual()},inc:{type:'Money in',acct:usual(),to:other(usual()),source:'',acc:recall('acc')||'Bank account',client:''},card:{name:'',limit:'',stmt:'',due:'',opening:''}}[kind],...v}};
}
const show=v=>v?String(v):'';
function openThing(a){
  const[k,id]=a.split(':');
  if(k==='start')return openForm(blankForm('inc',{type:'Starting balance',desc:'Money I have now'}));
  if(k==='card'){const c=D.cards.find(c=>c.id===id);return openForm(c?{kind:'card',id,old:c,v:{name:c.name,limit:show(c.limit),stmt:String(c.stmt),due:String(c.due),opening:show(c.opening)}}:blankForm('card'))}
  if(k==='acct'){const a=D.allAccts.find(a=>a.id===id);return openForm(a?{kind:'acct',id,old:a,v:{kind:a.kind,name:a.name,bal:a.bal.toFixed(2)}}:blankForm('acct'))}
  if(k==='limits')return openForm({kind:'limits',id:'options',v:{day:show(D.limits[0]),mon:show(D.limits[1]),year:show(D.limits[2]),saved:show(D.saved),goal:show(D.goal)}});
  if(k==='lists')return openForm({kind:'lists',id:'options',v:{cats:D.cats.join('\n'),sources:D.sources.join('\n')}});
}
const MV=v=>v.type==='Move money';
function hint(){
  const v=F.v;
  if(F.kind==='cc'){const c=D.cards.find(c=>c.id===v.card),d=day(v.date);if(!c||!d)return'';const b=bill(c,period(c,d,v.type));return`${v.type==='Payment'?'Counts toward':'Goes on'} the ${kname(b.k)} bill, due ${dshow(b.due)}.`}
  if(D.accts.length&&(F.kind==='exp'||F.kind==='inc'||v.type==='Payment')){const ids=F.kind==='exp'?[v.paid?.slice(2)]:MV(v)?[v.acct,v.to]:[v.acct],a=D.accts.find(a=>ids.includes(a.id)&&v.date&&v.date<a.date);if(a)return`This is dated before ${dshow(day(a.date))}, when you set the balance of ${a.name}, so that balance won’t change.`}
  if(F.kind==='exp'&&v.type!=='They paid for me'&&v.paid==='Credit card')return'This counts as spending only. To put it on a card bill, use the Card tab above.';
  if(F.kind==='inc'&&v.type==='Starting balance')return'Your available fund starts from this amount. Entries dated from this day on are added or taken away.';
  return'';
}
function drawForm(){
  if(F.kind==='acct')F.used=[...D.exp,...D.cc,...D.inc].some(x=>x.acct===F.id||x.to===F.id);
  const v=F.v,k=F.kind,log=LOGS.includes(k),dt=log?txt('date','Date',v.date,'type="date"'):'';
  let b='';
  if(k==='exp')b=cats(v.cat)+(v.type==='They paid for me'?'':(D.accts.length?acctChips('paid',v.type==='They paid me'?'Goes into':'Paid with',pays(v.paid),v.paid):chips('paid','Paid with',PAID,v.paid)))+txt('desc','Description',v.desc,'placeholder="What was it for?"')+two(sel('type','What happened',ETYPE,v.type),dt)+(SETTLE.includes(v.type)||v.paid==='Borrowed'?txt('person','Person',v.person,'placeholder="Who is it with?"'):'');
  if(k==='cc')b=(D.cards.length>4?`<label for="f-card">Card<select id="f-card">${D.cards.map(c=>`<option value="${esc(c.id)}" ${c.id===v.card?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label>`:`<div class="lab" role="group" aria-label="Card">Card<div class="chips">${D.cards.map(c=>`<button type="button" data-set="card" data-val="${esc(c.id)}" aria-pressed="${c.id===v.card}">${esc(c.name)}</button>`).join('')}</div></div>`)+(v.type==='Payment'?D.accts.length?acctChips('acct','Paid from',places(v.acct),v.acct):'':cats(v.cat))+txt('desc','Description',v.desc,'placeholder="What was it for?"')+two(sel('type','Type',CTYPE,v.type),dt);
  if(k==='inc'){const A=D.accts.length,m=v.type==='Money in';
    b=chips('type','What happened',A?['Money in','Move money']:ITYPE.slice(0,4),v.type)+(MV(v)?acctChips('acct','From',places(v.acct,1),v.acct)+acctChips('to','To',places(v.to,1),v.to):'')+(m?(A?acctChips('acct','Goes into',places(v.acct),v.acct):'')+chips('source','Source',D.sources,v.source):'')+txt('desc','Description',v.desc)+(m&&!A?two(sel('acc','Account',ACC,v.acc,'None'),dt):dt)+(m?txt('client','Client or employer',v.client):'')}
  if(k==='acct'){const first=F.isNew&&D.started&&(v.kind==='savings'?!D.hasSav&&D.oldSav:!D.hasDay&&D.old),names={bank:['BDO','BPI','Metrobank','UnionBank'],wallet:['GCash','Maya'],savings:['BDO savings','BPI savings'],cash:['Cash','Cash at home']}[v.kind];
    b=acctChips('kind','Kind',KINDS,v.kind)+txt('name','Name',v.name,'placeholder="For example, '+names[0]+'" maxlength="40"')+(F.isNew?`<div class="chips" style="margin-top:-6px">${names.map(n=>`<button type="button" data-name="${n}">${n}</button>`).join('')}</div>`:'')+money('bal',F.isNew?'What’s in it now (₱)':'Balance now (₱)',v.bal)+none(first?`Your ${v.kind==='savings'?'savings':'available fund'}, now ${peso(first)}, will become the total of the ${v.kind==='savings'?'savings ':''}accounts you add. So add each place you keep money.`:F.isNew?'Use a nickname only. Don’t type your account number.':'If this doesn’t match your real balance, type the real one and it carries on from there.')}
  if(k==='card')b=txt('name','Card name',v.name,'placeholder="For example, BDO Gold" maxlength="40"')+money('limit','Credit limit (₱)',v.limit)+two(txt('stmt','Statement day',v.stmt,'inputmode="numeric" placeholder="1 to 31"'),txt('due','Due day',v.due,'inputmode="numeric" placeholder="1 to 31"'))+money('opening','Already owed before using this app (₱)',v.opening)+none('Use a nickname only. Don’t type your card number.');
  if(k==='limits')b=money('day','Daily spending limit (₱)',v.day)+money('mon','Monthly spending limit (₱)',v.mon)+money('year','Yearly spending limit (₱)',v.year)+money('saved','Already saved before using this app (₱)',v.saved)+money('goal','Savings goal (₱)',v.goal);
  if(k==='lists')b=`<label for="f-cats">Categories, one per line<textarea id="f-cats" rows="9">${esc(v.cats)}</textarea></label><label for="f-sources">Income sources, one per line<textarea id="f-sources" rows="5">${esc(v.sources)}</textarea></label>`;
  if(k==='note')b=txt('notes',F.label,v.notes);
  const y=$('#dlg').scrollTop,noCard=k==='cc'&&!D.cards.length;
  if(noCard)b=`<p>Add a card first, then you can log what you spend on it.</p><button type="button" class="btn" data-open="card">Add a card</button>`;
  $('#dlg').innerHTML=`<form id="form" novalidate><header><h2 id="dlg-h">${log?F.pay?'Record payment':F.isNew?'Add an entry':'Edit entry':TITLE[k]}</h2><button type="button" data-a="close">Cancel</button></header>
  ${log&&F.isNew&&!F.pay?`<div class="seg">${[['exp','Expense'],['cc','Card'],['inc','Income']].map(([a,t])=>`<button type="button" data-k="${a}" aria-pressed="${a===k}">${t}</button>`).join('')}</div>`:''}
  ${log&&!noCard?money('amount','Amount (₱)',v.amount)+(F.pay?'':`<div class="quick">${[50,100,500,1000].map(n=>`<button type="button" data-plus="${n}" aria-label="Add ${n} pesos">+${n.toLocaleString('en-US')}</button>`).join('')}</div>`):''}${b}${log&&!noCard?txt('notes','Notes',v.notes)+`<p class="soft" id="hint">${esc(hint())}</p>`:''}
  <p class="err" id="err" role="alert" hidden></p>${noCard?'':`<button class="btn" id="save">Save</button>`}${k==='acct'&&!F.isNew&&(F.old.closed||F.used)?`<button type="button" class="btn ${F.old.closed?'q':'d'}" data-a="shut-acct" id="shut">${F.old.closed?'Reopen':'Close'} account</button>`:''}${!F.isNew&&(log||k==='card'||(k==='acct'&&!F.used))?`<button type="button" class="btn d" data-a="del" id="del">Delete ${log?'entry':k==='acct'?'account':'card'}</button>`:''}</form>`;
  if(!$('#dlg').open)$('#dlg').showModal();$('#dlg').scrollTop=y;
}
function openForm(f){F=f;drawForm();if(f.isNew&&!f.pay)$('#f-amount,#f-name')?.focus()}
function closeForm(){rawKey=null;F=null;saving=false;if($('#dlg').open)$('#dlg').close()}
const say=t=>{const p=$('#err');if(p){p.textContent=t;p.hidden=false;p.scrollIntoView({block:'nearest'})}};
const T=s=>String(s??'').trim();
// Returns the document to save, or a sentence saying what to fix.
function pack(){
  const v=F.v,k=F.kind,at=F.old?.at||Date.now();
  if(k==='acct'){
    const name=T(v.name)||(v.kind==='cash'?'Cash':''),b=typed(v.bal);if(!name)return'Enter a name.';if(Number.isNaN(b)&&T(v.bal)!==F.old?.bal.toFixed(2))return'Use numbers only for the balance.';
    if(D.accts.some(a=>a.id!==F.id&&a.name.toLowerCase()===name.toLowerCase()))return'You already have an account with that name.';
    const o=F.old,same=o&&(T(v.bal)===o.bal.toFixed(2)||(b??0)===o.bal); // a corrected balance starts the count again from now
    return{t:'acct',name,kind:v.kind,...(same?{opening:N(o.opening),date:o.date,since:o.since}:{opening:b||0,date:iso(today()),since:Date.now()}),closed:o?.closed?1:0,at};
  }
  if(LOGS.includes(k)){
    const a=typed(v.amount);if(!(a>0)&&!(a===0&&v.type==='Starting balance'))return'Enter an amount above zero.';
    if(!day(v.date))return'Choose a date.';
    const base={t:k,date:v.date,amount:a,type:v.type,desc:T(v.desc),notes:T(v.notes),at};
    if(k==='exp'){if(SETTLE.includes(v.type)&&!T(v.person))return'Enter the person’s name.';const x=v.type!=='They paid for me'&&v.paid?.startsWith('a:')?v.paid.slice(2):'';return{...base,cat:v.cat,...(x?{acct:x}:{}),paid:v.type==='They paid for me'?'':x?kindOf(D.allAccts.find(a=>a.id===x)?.kind)[2]:v.paid,person:SETTLE.includes(v.type)||v.paid==='Borrowed'?T(v.person):''}}
    if(k==='cc')return D.cards.some(c=>c.id===v.card)?{...base,cat:v.cat,card:v.card,...(v.type==='Payment'&&real(v.acct)?{acct:v.acct}:{})}:'Choose a card.';
    const m=v.type==='Money in',f=real(v.acct),to=real(v.to);
    if(MV(v)){if(v.acct===v.to)return'Choose two different places.';
      const a=savesIn(v.acct),b=savesIn(v.to);return{...base,type:a===b?'Transfer':b?'To savings':'From savings',source:'',acc:'',client:'',...(f?{acct:f}:{}),...(to?{to}:{})}}
    return{...base,...(m&&f?{acct:f}:{}),source:m?v.source:'',acc:m?(f?nameOf(f):v.acc):'',client:m?T(v.client):''};
  }
  if(k==='card'){
    const s=+v.stmt,d=+v.due,l=typed(v.limit),o=typed(v.opening),ok=n=>Number.isInteger(n)&&n>=1&&n<=31;
    if(!T(v.name))return'Enter a card name.';if(!ok(s)||!ok(d))return'Statement day and due day must be 1 to 31.';if(Number.isNaN(l)||Number.isNaN(o))return'Use numbers only for the amounts.';
    // Money owed at the start sits on the last bill that closed.
    const t=today(),k0=kd(t)-(on(kd(t),s)<=t?0:1);
    return{t:'card',name:T(v.name),limit:l||0,stmt:s,due:d,opening:o||0,since:F.old?.since??k0,at};
  }
  if(k==='limits'){const a=['day','mon','year','saved','goal'].map(x=>typed(v[x]));if(a.some(Number.isNaN))return'Use numbers only for the amounts.';const z=a.map(x=>x||0);return{t:'options',limits:z.slice(0,3),saved:z[3],goal:z[4]}}
  if(k==='lists'){const l=s=>[...new Set(T(s).split('\n').map(T).filter(Boolean))].slice(0,40);const c=l(v.cats),s=l(v.sources);return c.length&&s.length?{t:'options',cats:c,sources:s}:'Keep at least one category and one source.'}
  if(k==='note')return{t:'note',card:F.card,k:F.k,text:T(v.notes)};
}
const why=e=>e?.code==='locked'?'The app was locked in another window. Close it and open it again.':e?.code==='quota_exceeded'?'This phone’s storage is full. Free up some space, then try again.':'That didn’t save. Close the app, open it again and retry.';
const timed=p=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no({code:'slow'}),15000))]);
const lock=(yes,id,t)=>{saving=yes;for(const b of document.querySelectorAll('#dlg .btn'))b.disabled=yes;const b=$(id);if(b)b.textContent=t};
const write=async(id,d)=>{const r=col.doc(id);if(id==='options'&&(await r.get()).exists)return r.update(d);return r.set(d)};
async function submit(){
  if(saving)return;const d=pack();if(typeof d==='string')return say(d);
  if(!sure)return say('Your data is still loading. Try again in a moment.');
  const f=F;lock(true,'#save','Saving…');
  try{
    await timed(f.kind==='note'&&!d.text?col.doc(f.id).delete():write(f.id,d));
    if(f.kind==='exp'&&f.v.paid)keep('paid',f.v.paid);if(f.kind==='cc')keep('card',d.card);if(f.kind==='inc'&&d.type==='Money in'){if(d.acct)keep('acct',d.acct);else if(d.acc)keep('acc',d.acc)}
    if(F===f)closeForm();
    f.isNew&&LOGS.includes(f.kind)?toast('Saved','Undo',()=>remove(f.id,'Entry removed')):toast('Saved');
  }catch(e){if(F===f){lock(false,'#save','Save');say(why(e))}else toast(why(e))}
}
async function remove(id,t){try{await timed(col.doc(id).delete());toast(t)}catch(e){toast('That didn’t delete. Try again.')}}
async function del(){
  if(saving)return;const f=F,b=$('#del');
  if(f.kind==='card'){const n=D.cc.filter(x=>x.card===f.id).length;if(n)return say(`This card has ${n} ${n===1?'entry':'entries'}. Delete ${n===1?'it':'them'} first, so your bills stay correct.`)}
  if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Tap again to delete';return}
  lock(true,'#del','Deleting…');
  try{const old=await timed(col.doc(f.id).get()),d=old.data();await timed(col.doc(f.id).delete());if(F===f)closeForm();
    d?toast('Deleted','Undo',async()=>{try{await timed(col.doc(f.id).set({...d}));toast('Restored')}catch(e){toast(why(e))}}):toast('Deleted')
  }catch(e){if(F===f){lock(false,'#del','Delete');say('That didn’t delete. Try again.')}}
}
async function shutAcct(){
  if(saving)return;const f=F,b=$('#shut'),open=f.old.closed;
  if(!open&&!D.accts.some(a=>a.id!==f.id&&(a.kind==='savings')===(f.old.kind==='savings')))return say(`This is your only ${f.old.kind==='savings'?'savings':'everyday'} account. Add another one first, then close it.`);
  if(!open&&!b.dataset.sure){b.dataset.sure=1;b.textContent='Tap again to close';return say(`${f.old.name} and its ${peso(f.old.bal)} will no longer count in your totals. Its entries stay, and you can reopen it in Set up.`)}
  lock(true,'#shut','Saving…');
  try{await timed(col.doc(f.id).update({closed:open?0:1}));if(F===f)closeForm();toast(open?'Account reopened':'Account closed')}catch(e){if(F===f){lock(false,'#shut',open?'Reopen account':'Close account');say(why(e))}}
}
async function csv(){
  const q=x=>{let s=String(x??'');if(/^[=+\-@]/.test(s))s="'"+s;return'"'+s.replace(/"/g,'""')+'"'};
  const rows=[['Kind','Date','Amount','Type','Description','Category','Paid with','Card','Person','Source','Account','Moved to','Client','Notes'],...[...D.exp,...D.cc,...D.inc].sort((a,b)=>(a.d||0)-(b.d||0)).map(x=>[{exp:'Expense',cc:'Card',inc:'Income'}[x.t],x.date,x.amount,x.type,x.desc,x.cat,x.t==='exp'?x.how:'',x.name,x.person,x.source,x.t==='cc'?nameOf(x.acct):x.t==='inc'?x.how:'',x.into,x.client,x.notes])];
  try{await dl.save({filename:`bills-tracker-${iso(today())}.csv`,data:'\ufeff'+rows.map(r=>r.map(q).join(',')).join('\r\n')})}catch{toast('The file wasn’t saved.')}
}

/* ---------- guided tour ---------- */
// Each stop: the screen, the part to light up, and what to say about it
const STOPS=[
  ['home','','Welcome to Bills tracker','This short tour shows you around. Nothing is changed while you look, and you can skip it at any time.'],
  ['home','.bal','Your available fund','This is the money you have now. It goes up with income and down with what you spend or pay.'],
  ['home','#add','Add an entry','Tap the plus button whenever you spend or get paid. Choose Expense, Card or Income, type the amount and save.'],
  ['home','.qa','Quick actions','Shortcuts to the things you do most, like paying a card or moving money between accounts.'],
  ['cards','.wallet,.plate.new','Your credit cards','Add each card with its limit, statement day and due day. Swipe between them to see the bill, how much credit you’ve used, and to record a payment.'],
  ['spending','#c-sp','See where money goes','Switch between week, month and year. Touch the chart to read a day, or tap a category below it to see only that.'],
  ['income','#accts','Your accounts','Add each place you keep money, like a bank, debit card, GCash, savings or cash. Each one gets its own card with its balance, and the total shows at the top.'],
  ['income','#c-in','Income and savings','Compare money in with money out over six months, and follow your savings goal further down.'],
  ['setup','[data-p=login]','Lock it','Set a passcode, and Face ID if your phone has it. A forgotten passcode can’t be recovered, so choose one you’ll remember.'],
  ['setup','[data-p=look]','Make it yours','Choose light or dark, and pick a color.'],
  ['setup','[data-p=backup]','Keep a backup','Your entries are only on this phone. Save a backup now and then, and keep the file somewhere private.']
];
let tourN=0;const tour=document.createElement('dialog');tour.id='tour';tour.setAttribute('aria-labelledby','tour-h');tour.innerHTML='<i></i><section></section>';document.body.append(tour);
function tourAt(n){
  if(!D||PAD)return;if(n>=STOPS.length)return tourEnd();
  tourN=Math.max(0,n);const[v,q,t,p]=STOPS[tourN],last=tourN===STOPS.length-1;
  if(view!==v)go(v);
  tour.lastChild.innerHTML=`<span class="soft">${tourN+1} of ${STOPS.length}</span><h2 id="tour-h">${t}</h2><p aria-live="polite">${p}</p><footer>${last?'':'<button class="lnk" data-a="tour-end">Skip</button>'}${tourN?`<button class="btn q" data-a="tour-back" ${last?'style="margin-right:auto"':''}>Back</button>`:''}<button class="btn" data-a="tour-next" autofocus>${last?'Done':tourN?'Next':'Start'}</button></footer>`;
  if(!tour.open)tour.showModal();tour.querySelector('.btn:not(.q)').focus();tourPlace(true);
}
function tourPlace(scroll){
  if(!tour.open)return;const q=STOPS[tourN][1],e=q&&$(q),m=$('#main'),hole=tour.firstChild,box=tour.lastChild,H=innerHeight,h=box.offsetHeight;
  if(!e){hole.style.cssText='left:50%;top:50%;width:0;height:0;opacity:1;box-shadow:0 0 0 200vmax #04071ac7';box.style.top=(H-h)/2+'px';return}
  if(scroll&&m.contains(e)){const r=e.getBoundingClientRect();m.scrollTop+=r.top-Math.max(70,(H-h-r.height)/3)}
  const r=e.getBoundingClientRect(),top=Math.max(6,r.top-8),bottom=Math.min(H-6,r.bottom+8),left=Math.max(6,r.left-8),right=Math.min(innerWidth-6,r.right+8);
  hole.style.cssText=`left:${left}px;top:${top}px;width:${right-left}px;height:${bottom-top}px${q==='#add'?';border-radius:50%':''}`;
  // Under the lit part if there's room, else above it, else at the bottom
  box.style.top=(bottom+14+h<=H-10?bottom+14:top-14-h>=10?top-14-h:H-h-16)+'px';
}
function tourEnd(){keep('tour','1');tour.close();if(!PAD&&D)go('home')}
tour.addEventListener('cancel',e=>{e.preventDefault();tourEnd()});
addEventListener('resize',()=>tourPlace());
// People opening the app for the first time get the tour on its own
function firstTour(){if(D&&!PAD&&!F&&!recall('tour')&&!D.started&&!D.cards.length&&!D.exp.length&&!dlg.open&&!tour.open){view='home';tourAt(0)}}

/* ---------- events ---------- */
function go(v){view=v;more=30;if(v!=='setup')try{history.replaceState(null,'','#'+v)}catch{}draw(true)}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const d=b.dataset;
  if(d.set&&F){const v=d.val;F.v[d.set]=F.v[d.set]===v&&['cat','source'].includes(d.set)?'':v;if(['type','paid','kind'].includes(d.set))return drawForm();for(const x of b.parentNode.children)x.setAttribute('aria-pressed',x.dataset.val===F.v[d.set]);$('#hint').textContent=hint();return}
  if(d.name&&F){F.v.name=d.name;$('#f-name').value=d.name;return}
  if(d.plus&&F){F.v.amount=String(r2((typed(F.v.amount)||0)+ +d.plus));$('#f-amount').value=F.v.amount;return}
  if(d.a==='retry')return boot();
  if(d.a==='close')return saving||closeForm();
  if(d.mode){theme.setMode(d.mode);return draw()}
  if(d.color){theme.setColor(d.color);return draw()}
  if(d.a==='browser'){keep('browser','1');return boot()}
  if(d.a==='wipe')return wipe();
  if(d.n)return key(d.n);
  if(ACT[d.a])return ACT[d.a]();
  if(!D)return;
  if(d.a==='backup')return backup();if(d.a==='restore')return restore();if(d.a==='erase')return askWipe();
  if(b.id==='add')return openForm(blankForm(view==='cards'||(view==='spending'&&sp.src==='cc')?'cc':view==='income'||view==='account'?'inc':'exp',view==='account'&&D.accts.some(a=>a.id===AC)?{acct:AC}:view==='cards'&&WAL.id!=='all'?{card:WAL.id}:{}));
  if(d.v)return go(d.v);
  if(d.m){month+=+d.m;more=30;return draw()}
  if(d.src){sp.src=d.src;sp.pick=null;return draw()}
  if(d.by){sp.by=d.by;sp.pick=null;return draw()}
  if(d.range){sp.range=d.range;const t=today();sp.at=+span(d.range,sp.at).a<=+t&&t<shift(d.range,from(d.range,sp.at),1)?t:from(d.range,sp.at);return draw()}
  if(d.s){sp.at=shift(sp.range,from(sp.range,sp.at),+d.s);more=30;return draw()}
  if(d.jump!=null){Object.assign(sp,{src:'exp',by:'cat',range:'m',at:today(),pick:d.jump});return go('spending')}
  if(d.g!=null)return choose(d.g);
  if(d.card){const[id,k]=d.card.split(':');WAL.id=id;month=+k;return go('cards')}
  if(d.acct){AC=d.acct;view='account';more=30;return draw(true)}
  if(d.into)return openForm(blankForm('inc',{acct:d.into}));
  if(d.move)return openForm(savesIn(d.move)?moving(d.move,D.hasDay?D.accts.find(a=>a.kind!=='savings').id:'day'):moving(d.move));
  if(d.q)return openForm(d.q==='sav'?moving():d.q==='pay'?blankForm('cc',{type:'Payment'}):blankForm(d.q));
  if(d.w)return wgo(d.w);
  if(d.wStep){const w=[...$('#wallet').children],i=w.findIndex(c=>c.dataset.w===WAL.id)+ +d.wStep;return w[i]&&wgo(w[i].dataset.w)}
  if(d.open)return openThing(d.open);
  if(d.k){const o=F.v;F=blankForm(d.k,{amount:o.amount,date:o.date,desc:o.desc,notes:o.notes});return drawForm()}
  if(d.e){const x=[...D.exp,...D.cc,...D.inc].find(y=>y.id===d.e);return x&&openForm({kind:x.t,id:x.id,old:{at:x.at},v:{date:x.date,amount:String(x.amount),desc:x.desc,notes:x.notes,type:x.t==='inc'&&D.accts.length&&MOVES.includes(x.type)?'Move money':x.type,cat:x.cat,paid:x.acct?'a:'+x.acct:x.paid||'GCash',person:x.person,card:x.card,source:x.source,acc:x.acc,acct:x.acct||(x.type==='From savings'?'sav':'day'),to:x.to||(x.type==='To savings'?'sav':'day'),client:x.client}})}
  if(d.pay||d.note){const[id,k]=(d.pay||d.note).split(':'),c=D.cards.find(c=>c.id===id);if(!c)return;const x=bill(c,+k);
    return openForm(d.pay?{...blankForm('cc',{card:id,type:'Payment',amount:x.left.toFixed(2),desc:`Payment for ${kname(x.k)} bill`}),pay:1}:{kind:'note',id:`note-${id}-${k}`,card:id,k:+k,label:`${c.name}, ${kname(x.k)}`,v:{notes:x.note}})}
  if(d.a==='del')del();if(d.a==='shut-acct')shutAcct();if(d.a==='csv')csv();if(d.a==='more'){more+=100;draw()}
});
const choose=g=>{const v=g===''?null:g==='rest'?REST:g.slice(1);sp.pick=sp.pick===v?null:v;draw()};
$('#main').addEventListener('click',e=>{const p=e.target.closest('path[data-g]');if(!p)return;if(view==='home'){Object.assign(sp,{src:'exp',by:'cat',range:'m',at:today(),pick:null});view='spending';choose(p.dataset.g);return go('spending')}choose(p.dataset.g)});
for(const ev of['pointerdown','pointermove'])$('#main').addEventListener(ev,e=>{const c=e.target.closest('[data-chart]');if(c)point(c.dataset.chart,near(c.dataset.chart,e))});
$('#main').addEventListener('keydown',e=>{
  const c=e.target.closest('[data-chart]'),s=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;
  if(c&&s){e.preventDefault();const h=CH[c.dataset.chart];point(c.dataset.chart,h.at==null?(s>0?0:h.pts.length-1):h.at+s)}
  if(e.target.matches('path[data-g]')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}
});
let wT;document.addEventListener('scroll',e=>{const w=e.target;if(w.id!=='wallet')return;clearTimeout(wT);wT=setTimeout(()=>{if(!w.isConnected||!D)return;
  const mid=w.scrollLeft+w.clientWidth/2,c=[...w.children].reduce((a,b)=>Math.abs(b.offsetLeft+b.clientWidth/2-mid)<Math.abs(a.offsetLeft+a.clientWidth/2-mid)?b:a);
  if(c.dataset.w!==WAL.id){WAL.id=c.dataset.w;$('#cd').innerHTML=cardDetail();wpos()}},90)},true);
let lastW=0;const mainRO=new ResizeObserver(()=>{const w=$('#main').clientWidth;if(w!==lastW){lastW=w;if(D)draw()}});mainRO.observe($('#main'));
const dlg=$('#dlg');
dlg.addEventListener('cancel',e=>{if(saving)e.preventDefault();else F=null});
dlg.addEventListener('input',e=>{const id=e.target.id.slice(2);if(F&&id){F.v[id]=e.target.value;const h=$('#hint');if(h)h.textContent=hint()}});
dlg.addEventListener('change',e=>{if(e.target.id==='f-type')drawForm()});
dlg.addEventListener('submit',e=>{e.preventDefault();submit()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)draw()});
addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(VIEWS.includes(h)&&h!==view){view=h;draw(true)}});

const iPhone=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function boot(){
  sub?.();sub=null;
  // On iPhone the Home Screen app has its own storage, so entries typed in Safari would not move into it.
  if(iPhone&&!installed()&&!recall('browser')){
    $('nav').hidden=true;$('#main').innerHTML=`<div class="in msg"><img src="icons/logo-192.png" alt=""><h1 style="margin-bottom:10px">Install Bills tracker</h1><p>Add it to your Home Screen first, so your entries are kept in the app.</p><ol class="how"><li>Open this page in <b>Safari</b>.</li><li>Tap the three dots or the <b>Share</b> button.</li><li>Tap <b>Add to Home Screen</b>, keep <b>Open as Web App</b> on, then tap <b>Add</b>.</li><li>Open <b>Bills</b> once while you still have internet. After that it works offline.</li></ol><button class="btn q" data-a="browser">Use it in the browser instead</button></div>`;return}
  enter();
}
const cant=()=>{$('nav').hidden=true;screen('Can’t open your data','This browser isn’t letting the app save on this device. Turn off private browsing, then try again.',1)};
async function enter(){
  let g;try{g=await store.guard.status()}catch{return cant()}
  LOCK=g;if(!g.open)return logIn();
  hasFace=await store.guard.canFace();
  PAD=null;$('nav').hidden=false;col=store.col;dl=store;sub?.();
  sub=col.onSnapshot(s=>{if(PAD)return;sure=true;D=build(s.docs);draw();if(tour.open)tourPlace();else if(!held)setTimeout(firstTour,Math.max(0,1300-performance.now()));if(held){F=held;held=null;drawForm()}},e=>e?.code==='locked'?enter():cant());
}
/* ---------- log-in ---------- */
let LOCK={},PAD=null,hasFace=false,away=0;
const FACE=iPhone?'Face ID':'fingerprint or face unlock',LEN=6;
// One passcode screen. done(code) gives back a sentence when something is wrong.
function pad(o){
  PAD={code:'',busy:false,...o};sub?.();sub=null;D=null;$('nav').hidden=true;$('#toast').hidden=true;if(tour.open)tour.close();if(dlg.open)dlg.close();
  const k=n=>`<button data-n="${n}">${n}</button>`;
  $('#main').innerHTML=`<div class="in pad"><img src="icons/logo-192.png" alt=""><h1>${esc(o.title)}</h1><p id="pad-t">${esc(o.text||'')}</p><div class="pin" id="pin" role="img"></div><p class="err" id="pad-e" role="alert"></p>
  <div class="keys">${[1,2,3,4,5,6,7,8,9].map(k).join('')}${o.face?`<button data-a="face" class="sm">${iPhone?'Face ID':'Unlock'}</button>`:'<span></span>'}${k(0)}<button data-n="back" class="sm" aria-label="Delete last number">Delete</button></div>
  ${o.cancel?'<button class="lnk" data-a="pad-x" style="margin:14px auto 0">Cancel</button>':''}${o.forgot?'<button class="lnk" data-a="forgot" style="margin:14px auto 0">Forgot passcode?</button>':''}</div>`;
  $('#main').scrollTop=0;pins();
}
function pins(){const e=$('#pin');if(!e||!PAD)return;e.innerHTML=Array.from({length:LEN},(_,i)=>`<i class="${i<PAD.code.length?'on':''}"></i>`).join('');e.setAttribute('aria-label',`${PAD.code.length} of ${LEN} numbers entered`)}
async function key(n){
  const p=PAD;if(!p||p.busy)return;
  if(n==='back')p.code=p.code.slice(0,-1);else if(p.code.length<LEN)p.code+=n;
  $('#pad-e').textContent='';pins();if(p.code.length<LEN)return;
  p.busy=true;let bad;try{bad=await p.done(p.code)}catch(e){bad=e?.code==='busy'?'Another window changed something. Try again.':'That didn’t work. Try again.'}
  if(PAD!==p)return;p.busy=false;p.code='';pins();if(bad)$('#pad-e').textContent=bad;
}
// Slows down guessing: after five wrong tries, each new one has a longer wait.
const tries=()=>+recall('tries')||0,waitLeft=()=>Math.min(9e5,Math.ceil(((+recall('until')||0)-Date.now())/1000)*1000);
async function good(code){
  if(waitLeft()>0){const s=waitLeft()/1000;return{bad:`Too many tries. Wait ${s>60?Math.ceil(s/60)+' minutes':s+' seconds'}.`}}
  const raw=await store.guard.check(code);
  if(raw){keep('tries','0');return{raw}}
  const n=tries()+1;keep('tries',String(n));if(n>=5)keep('until',String(Date.now()+Math.min(9e5,3e4*2**(n-5))));
  return{bad:n>=5?'Wrong passcode. Wait a little before trying again.':'Wrong passcode. Try again.'};
}
function logIn(){
  pad({title:'Welcome back',text:'Enter your passcode',face:LOCK.face,forgot:1,done:async c=>{const g=await good(c);if(g.bad)return g.bad;await store.guard.enter(g.raw);enter()}});
  if(LOCK.face&&!document.hidden)faceIn(true);
}
let facing=false;
async function faceIn(quiet){
  if(facing||!PAD?.face)return;facing=true;const p=PAD;
  try{await store.guard.enterFace();keep('tries','0');if(PAD===p)enter()}
  catch(e){if(!quiet&&PAD===p)$('#pad-e').textContent=e?.name==='NotAllowedError'?`${iPhone?'Face ID':'That'} was cancelled. Try again or use your passcode.`:`${iPhone?'Face ID':'That'} didn’t work. Use your passcode.`}
  finally{facing=false}
}
const after=t=>{enter().then(()=>toast(t))};
function newCode(title,then){
  pad({title,text:'Choose 6 numbers you’ll remember',cancel:1,done:async a=>{
    if(/^(\d)\1+$/.test(a)||'0123456789 9876543210'.includes(a))return'That’s too easy to guess. Choose another.';
    pad({title:'Enter it again',text:'To make sure it’s right',cancel:1,done:async b=>{if(a!==b){newCode(title,then);$('#pad-e').textContent='Those didn’t match. Start again.';return}return then(a)}})}});
}
const confirmCode=(title,then)=>pad({title,text:'Enter your current passcode',cancel:1,done:async c=>{const g=await good(c);return g.bad||then(g.raw)}});
const sheet=(h,p,btn,a,x='')=>{dlg.innerHTML=`<form><header><h2 id="dlg-h">${h}</h2><button type="button" data-a="close">Cancel</button></header>${p}<button type="button" class="btn ${x}" data-a="${a}">${btn}</button></form>`;if(!dlg.open)dlg.showModal()};
let rawKey=null; // held only between setting a passcode and the Face ID question
const ACT={
  tour(){tourAt(0)},'tour-next'(){tourAt(tourN+1)},'tour-back'(){tourAt(tourN-1)},'tour-end'(){tourEnd()},
  'lock-on'(){sheet('Lock the app',`<p>You’ll choose a 6-number passcode${hasFace?`, then you can add ${FACE}`:''}. Your entries will be encrypted on this phone.</p><p><b>There’s no way to recover a forgotten passcode.</b> You’d have to erase the app and restore a backup, so save a backup first and keep it somewhere private.</p><button type="button" class="btn q" data-a="backup">Save a backup</button>`,'Choose a passcode','lock-go')},
  'lock-go'(){newCode('Choose a passcode',async a=>{const raw=await store.guard.create(a);keep('tries','0');await enter();if(hasFace){rawKey=raw;sheet(`Use ${FACE} too?`,`<p>Open the app with ${FACE} instead of typing your passcode. ${iPhone?'Your iPhone will ask to save a passkey for Bills tracker. That’s how the app uses Face ID.':'Your device will ask to save a passkey for Bills tracker.'}</p>`,`Turn on ${FACE}`,'face-go')}else toast('The app is locked with your passcode')})},
  async 'face-go'(){const raw=rawKey;rawKey=null;if(!raw)return closeForm();
    try{await store.guard.addFace(raw);closeForm();LOCK.face=true;draw();toast(`${iPhone?'Face ID':'Unlocking'} is on`)}
    catch(e){closeForm();toast(e?.code==='unsupported'||e?.name==='NotSupportedError'?`This device can’t use ${FACE} here. Your passcode still works.`:`${iPhone?'Face ID':'That'} wasn’t turned on. You can try again in Set up.`)}},
  'face-on'(){confirmCode(`Turn on ${FACE}`,async raw=>{await enter();rawKey=raw;sheet(`Turn on ${FACE}`,`<p>Your ${iPhone?'iPhone':'device'} will ask to save a passkey for Bills tracker. That’s how the app uses ${FACE}.</p>`,'Continue','face-go')})},
  async 'face-off'(){try{await store.guard.dropFace();LOCK.face=false;draw();toast('Turned off. Use your passcode to open the app.')}catch{toast('That didn’t change. Try again.')}},
  'code-new'(){confirmCode('Change passcode',raw=>{newCode('Choose a new passcode',async a=>{await store.guard.change(raw,a);after('Passcode changed')})})},
  'lock-off'(){confirmCode('Turn off the lock',async()=>{await store.guard.off();after('The lock is off')})},
  'lock-now'(){shut()},
  'lock-later'(){keep('nolock','1');draw()},
  face(){faceIn()},
  'pad-x'(){enter()},
  forgot(){sheet('Forgot your passcode?','<p>Your entries are encrypted, so nobody can open them without it, including whoever shared this app with you.</p><p>You can erase everything on this phone and start again. If you saved a backup, you can restore it afterwards.</p>','Erase and start again','forgot-2','d')},
  'forgot-2'(){sheet('Erase everything?','<p>This removes every entry, card and setting from this phone. It can’t be undone unless you have a backup.</p>','Erase everything','wipe','d')}
};
function shut(){if(!LOCK.on||PAD)return;if(F&&!saving)held=F;F=null;saving=false;rawKey=null;pending=null;store.guard.close();LOCK={...LOCK,open:false};logIn()}
document.addEventListener('visibilitychange',()=>{
  document.documentElement.classList.toggle('cover',document.hidden&&!!LOCK.on);
  if(document.hidden)away=Date.now();else if(LOCK.on&&LOCK.open&&away&&Date.now()-away>6e4)shut();
});
document.addEventListener('keydown',e=>{if(!PAD||dlg.open||e.ctrlKey||e.metaKey||e.altKey)return;if(/^\d$/.test(e.key))key(e.key);else if(e.key==='Backspace')key('back')});
/* ---------- backup ---------- */
const FIELD={exp:{date:'d',amount:'n',type:ETYPE,desc:'s',notes:'s',cat:'s',paid:'s',person:'s',acct:'s',at:'n'},cc:{date:'d',amount:'n',type:CTYPE,desc:'s',notes:'s',cat:'s',card:'s',acct:'s',at:'n'},inc:{date:'d',amount:'n',type:ITYPE,desc:'s',notes:'s',source:'s',acc:'s',client:'s',acct:'s',to:'s',at:'n'},acct:{name:'s',kind:KINDS.map(k=>k[0]),opening:'n',date:'d',since:'n',closed:'i',at:'n'},card:{name:'s',limit:'n',stmt:'m',due:'m',opening:'n',since:'i',at:'n'},note:{card:'s',k:'i',text:'s'},options:{limits:'N',saved:'n',goal:'n',cats:'S',sources:'S'}};
// A restored file could come from anywhere, so keep only known fields of the right kind.
function clean(d){
  const f=FIELD[d?.t],o={t:d?.t};if(!f)return null;
  const num=v=>typeof v==='number'&&isFinite(v)&&Math.abs(v)<1e13;
  for(const k in f){const v=d[k],y=f[k];
    if(v===undefined){if(y==='d'||y==='m'||Array.isArray(y)||k==='amount')return null;continue}
    if(y==='s'?typeof v!=='string':y==='n'?!num(v)||(k!=='at'&&v<0):y==='i'?!Number.isInteger(v)||v<0||v>12e4:y==='m'?!(Number.isInteger(v)&&v>=1&&v<=31):y==='d'?!day(v):Array.isArray(y)?!y.includes(v):!Array.isArray(v)||!v.every(x=>y==='N'?num(x)&&x>=0:typeof x==='string'))return null;
    o[k]=y==='s'?v.slice(0,500):Array.isArray(v)?v.slice(0,40):v}
  return o;
}
async function backup(){
  try{const a=await store.all();
    await store.save({filename:`bills-tracker-backup-${iso(today())}.json`,data:JSON.stringify({app:'bills-tracker',version:1,saved:new Date().toISOString(),docs:Object.fromEntries(a)})});
    keep('backup',iso(today()));toast('Backup ready. Keep it somewhere safe.');const b=dlg.open&&dlg.querySelector('[data-a=backup]');if(b)b.textContent='Backup saved';draw()}catch(e){if(e?.name!=='AbortError')toast('The backup wasn’t saved.')}
}
let pending=null;
async function readBackup(file){
  if(!D)return;
  try{
    if(file.size>5e7)throw 0;
    const j=JSON.parse(await file.text());if(j.app!=='bills-tracker'||typeof j.docs!=='object'||!j.docs)throw 0;
    const all=Object.entries(j.docs),good=all.filter(([id])=>/^[\w-]{1,100}$/.test(id)).map(([id,d])=>[id,clean(d)]).filter(x=>x[1]);
    if(!good.length)throw 0;
    pending=good;const n=good.filter(x=>LOGS.includes(x[1].t)).length,c=good.filter(x=>x[1].t==='card').length,ac=good.filter(x=>x[1].t==='acct').length,bad=all.length-good.length;
    dlg.innerHTML=`<form><header><h2 id="dlg-h">Restore this backup?</h2><button type="button" data-a="close">Cancel</button></header><p>It has ${n} ${n===1?'entry':'entries'}${ac?`, ${ac} ${ac===1?'account':'accounts'}`:''} and ${c} ${c===1?'card':'cards'}. They’ll be added to what’s on this phone. Anything that’s in both will be set to how it is in the backup.</p>${bad?`<p class="soft">${bad} damaged or unknown ${bad===1?'item':'items'} will be left out.</p>`:''}<button type="button" class="btn" data-a="restore">Restore</button></form>`;dlg.showModal();
  }catch{toast('That isn’t a Bills tracker backup file.')}
}
async function restore(){const p=pending;pending=null;closeForm();if(!p)return;try{if(!D)throw 0;await store.putAll(p);toast('Backup restored')}catch{toast('That didn’t restore. Nothing was changed.')}}
function askWipe(){dlg.innerHTML='<form><header><h2 id="dlg-h">Erase everything?</h2><button type="button" data-a="close">Cancel</button></header><p>This removes every entry, card and setting from this device. It can’t be undone unless you have a backup.</p><button type="button" class="btn d" data-a="wipe">Erase everything</button></form>';dlg.showModal()}
async function wipe(){closeForm();held=null;try{await store.clear();keep('tries','0');keep('until','0');keep('backup','');await enter();toast('Everything was erased')}catch{toast('That didn’t erase. Try again.')}}
const stalest=()=>{const n=D.exp.length+D.cc.length+D.inc.length,b=day(recall('backup'));return n>=10&&(!b||days(b)<=-30)};
$('#main').addEventListener('change',e=>{if(e.target.id==='restore-file'){const f=e.target.files[0];e.target.value='';if(f)readBackup(f)}});
let held=null;
{const h=location.hash.slice(1);if(VIEWS.includes(h))view=h}
boot();
if('serviceWorker'in navigator){
  const had=navigator.serviceWorker.controller;navigator.serviceWorker.register('sw.js').catch(()=>{});
  if(had)navigator.serviceWorker.addEventListener('controllerchange',()=>toast('The app was updated.','Show it',()=>location.reload()),{once:true});
}
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>draw());
}
