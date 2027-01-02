// ---------- Render ----------
let DAY=null;
function dayList(){const out=[];const now=new Date();for(let i=0;i<4;i++){out.push(etDate(new Date(now.getTime()+i*86400e3)));}return out;}
function renderDays(){
  const box=$('days');box.innerHTML='';
  // "Today" and "Tomorrow" in place of the weekday (Batch 13).
  dayList().forEach((d,i)=>{const b=document.createElement('button');b.type='button';b.textContent=dayChip(d,i);if(d===DAY)b.className='on';b.setAttribute('aria-pressed',d===DAY?'true':'false');b.onclick=()=>{DAY=d;try{localStorage.setItem('cx:beta:crossDay',d)}catch(e){};render();};box.appendChild(b);});
}
function dayChip(d,i){const f=fmtDay(etTime(d,12));return i===0?f.replace(/^\w+/,'Today'):i===1?f.replace(/^\w+/,'Tomorrow'):f;}
// Batch 13: in the evening, when today has no departure times left, Plan opens
// on the next day that has some (not on a "Past" today). A day picked on purpose stays.
function firstDayWithDeps(){
  if(!FC)return;
  const days=dayList();
  if(DAY!==days[0]||dayOptions(DAY).opts.length)return;
  const next=days.slice(1).find(d=>dayOptions(d).opts.length);
  if(next)DAY=next;
}
// The chosen departure: saved on this device for its date.
let LASTSEL=null, FUELNOW=null;
const DEPKEY='cx:beta:crossDep';
function savedDep(){try{const v=JSON.parse(localStorage.getItem(DEPKEY)||'null');if(v&&v.day&&v.ms&&!!v.home===HOME)return v;}catch(e){}return null;}
function saveDep(ms,actual){const v={day:etDate(new Date(ms)),ms,home:HOME,actual:!!actual};try{localStorage.setItem(DEPKEY,JSON.stringify(v));}catch(e){}}
function chosenDep(){
  const v=savedDep();return v&&v.day===DAY?{ms:v.ms,actual:!!v.actual}:null;
}
// Sunset on a day at a route point (0 = the departure point), from the forecast's daily figures.
function sunsetAt(day,i){
  const pt=FC&&FC.route&&FC.route[i],d=pt&&pt.w&&pt.w.daily||(i===0?FC&&FC.daily:null);
  const k=d&&d.time?d.time.indexOf(day):-1;
  return k>=0&&d.sunset&&d.sunset[k]?etMs(d.sunset[k]):null;
}
// "arrives after dark": the run's arrival at the last point is after sunset at the
// destination (or at the departure point when the destination has none). Information, not a No-go.
function markDark(o,sunMs){
  o.sunsetMs=sunMs;
  o.dark=o.level>=0&&TripMath.afterDark(o.rows[o.rows.length-1].t.getTime(),sunMs);
  return o;
}
// The departure times to score on a day (F7: today's afternoon too, up to an hour before sunset).
function dayOptions(day){
  const now=Date.now(),d0=etTime(day,0).getTime(),sunDep=sunsetAt(day,0);
  const sunArr=sunsetAt(day,FC.route.length-1)||sunDep;
  const hrs=TripMath.depHours(day===etDate(new Date(now)),(now-d0)/3600e3,sunDep==null?null:(sunDep-d0)/3600e3);
  return {sunArr,opts:hrs.map(h=>markDark(scoreRun(etTime(day,h)),sunArr))};
}
// "Show all" (F5): both lists start short on each day; the choice isn't saved.
let DEPS_ALL=false,LEGS_ALL=false,LISTDAY=null;
function showAllBtn(id,all,n,word,onTap){
  const b=$(id);if(!b)return;
  b.hidden=n==null;if(n==null)return;
  b.textContent=all?'Show fewer '+word:'Show all '+n+' '+word;
  b.setAttribute('aria-expanded',all?'true':'false');
  b.onclick=onTap;
}
function render(){
  renderDays();
  if(!FC)return;
  if(LISTDAY!==DAY){DEPS_ALL=false;LEGS_ALL=false;LISTDAY=DAY;}
  renderBest();
  const dd=dayOptions(DAY),opts=dd.opts;
  const deps=$('deps');deps.innerHTML='';showAllBtn('depsAll',false,null);
  const ch=chosenDep();let chosen=null;
  if(ch){chosen=opts.find(o=>o.dep.getTime()===ch.ms);if(!chosen){chosen=markDark(scoreRun(new Date(ch.ms)),dd.sunArr);chosen.extra=true;opts.unshift(chosen);}chosen.actual=ch.actual;chosen.captain=ch.captain;}
  const fromCaptain=!!(chosen&&chosen.captain);
  deps.style.display=fromCaptain?'none':'';
  $('depHow').textContent=fromCaptain?(chosen.actual?'This is the time the captain left.':'This is the departure time the captain picked.'):'Tap a time to see it; your pick is saved on this device. ★ marks the best departure that arrives before dark. The 3 best show first; "Show all" lists every time.';
  if(!opts.length){clearTiles();$('call').innerHTML='<div class="badge na">Past</div><div class="why">No departure windows left for this day. Pick another day.</div>';$('flags').innerHTML='';renderLegs(null);drawLegs(null);renderInside(null);renderTFF(null);return;}
  // ★ Best: lowest level, then lowest worst wave, then earliest; never one that arrives after dark.
  const best=TripMath.bestDep(opts);
  let cur=null;
  // Tapping a time saves it, unless the boat has already left (then a tap only previews).
  const select=(o,tap)=>{cur=o;
    deps.querySelectorAll('.dep').forEach(x=>{const on=x._o===o;x.classList.toggle('sel',on);x.setAttribute('aria-pressed',on?'true':'false');});
    if(tap&&!(chosen&&chosen.actual))saveDep(o.dep.getTime(),false);
    showCall(o,o===best);renderLegs(o.level<0?null:o);drawLegs(o);   // map.js: No data dots the whole route
renderInside(o);renderTFF(o);};
  const draw=()=>{
    const keep=[chosen,cur].filter(Boolean).map(o=>o.dep.getTime());
    const sv=savedDep();if(sv&&sv.day===DAY)keep.push(sv.ms);
    const short=TripMath.shortDeps(opts,keep);
    const list=DEPS_ALL?opts.slice().sort((a,b)=>a.dep-b.dep):short;
    deps.innerHTML='';
    list.forEach(o=>{const d=document.createElement('button');d.type='button';d._o=o;
      d.className='dep '+(o.level<0?'':LV[o.level])+(o===cur?' sel':'');d.setAttribute('aria-pressed',o===cur?'true':'false');
      const tag=o.extra?(o.actual?'LEFT':'YOUR TIME'):o===best?'★ BEST':'';
      d.innerHTML=`<b>${fmtT(o.dep)}</b>${o.level<0?'no data':seasTxt(o)+' max'}${tag?'<span class="star">'+tag+'</span>':''}${o.dark?'<span class="darktag">arrives after dark</span>':''}`;
      d.onclick=()=>select(o,true);deps.appendChild(d);});
    showAllBtn('depsAll',DEPS_ALL,opts.length>short.length?opts.length:null,'times',()=>{DEPS_ALL=!DEPS_ALL;draw();});
  };
  // Shown first: the captain's saved or LEFT time, else ★ Best, else (every time arrives after dark) the best of those.
  const first=chosen||best||TripMath.bestDep(opts,true);
  cur=first;draw();
  if(first)select(first);
  else{clearTiles();const g=opts.find(o=>o.gap);$('call').innerHTML=`<div class="badge na">No data</div><div class="why">${g?`The ${g.gap} forecast is missing for part of this day's runs.`:`The forecast doesn't reach this day yet.`}</div>`;$('flags').innerHTML='';renderLegs(null);drawLegs(null);renderInside(null);renderTFF(null);}
}
const seasTxt=o=>o.noSeas?'– ft':o.worstWave.toFixed(1)+' ft';   // no seas forecast: a dash, never 0.0 ft
const gapTxt=o=>`The ${o.gap} forecast is missing for part of this run.`;
function showCall(o,isBest){
  const t=o.rows,arr=t[t.length-1].t;
  const lead=o.actual?'Left at':o.captain?'Captain\'s departure':isBest?'Best departure':'Departure';
  if(o.level<0){clearTiles();$('call').innerHTML=`<div class="badge na">No data</div><div class="why"><b>${lead} ${fmtT(o.dep)}</b>${o.gap?gapTxt(o):`The forecast doesn't cover this time.`}</div>`;$('flags').innerHTML='';return;}
  const txt=o.level===0?(o.dark?'Go, but arrives after dark':'Looks like a go'):o.level===1?'Crossable, not comfortable':'Not today';
  $('call').innerHTML=`<div class="badge ${LV[o.level]}">${LVTXT[o.level]}</div><div class="why"><b>${txt}</b>${lead} <b style="display:inline;font-size:inherit">${fmtT(o.dep)}</b> · worst seas ${seasTxt(o)} · ${esc(RT.dest)} about ${fmtT(arr)}${o.dark?`<span class="afterdark">Arrives after dark (sunset ${fmtT(new Date(o.sunsetMs))}).</span>`:''}${o.periodWhy?`<span class="pwhy">Lowered one step: ${esc(WavePeriod.callLine(o.periodWhy,o.periodMore))}.</span>`:''}${o.gap?`<span class="pwhy">${gapTxt(o)}</span>`:''}</div>`;
  $('flags').innerHTML=o.flags.map(f=>`<li>${esc(f)}</li>`).join('')||'<li>No wind-against-Stream, storm or gust flags.</li>';
  renderTiles(o,arr);
}
// Seas · Wind · Arrive for the chosen departure (Plan page part A, row 11): the
// worst seas and the strongest wind along the route, and the arrival time.
function clearTiles(){$('tiles').innerHTML='';$('brief').textContent='';$('modelsDiffer').textContent='';if(typeof renderAlerts==='function')renderAlerts(null);if($('models'))$('models').textContent='';}
function renderTiles(o,arr){
  const has=k=>o.rows.filter(r=>r.v[k]!=null);
  const ws=has('wave'),wd=has('wind');
  const sea=ws.length?ws.reduce((a,b)=>b.v.wave>a.v.wave?b:a):null;
  const win=wd.length?wd.reduce((a,b)=>b.v.wind>a.v.wind?b:a):null;
  const tile=(l,v,sub)=>`<div><span>${l}</span><b>${v}</b><small>${sub}</small></div>`;
  $('tiles').innerHTML=
    tile('Seas',sea?sea.v.wave.toFixed(1)+' ft':'–',sea?'worst, at '+esc(sea.wp.name):'')+
    tile('Wind',win?Math.round(win.v.wind)+' kt '+dirName(win.v.dir):'–',win?'strongest, at '+esc(win.wp.name):'')+
    tile('Arrive',fmtT(arr),esc(RT.dest));
  $('brief').textContent=briefText(o);
  // Row 13 part 2 (warnings.js): US marine warnings and the forecast models for this run.
  if(typeof renderAlerts==='function'){renderAlerts(o);renderModels(o);}
  // F5: when the wave models differ by more than 1 ft, one short line under the call says so.
  const md=typeof modelsDiffer==='function'?modelsDiffer(o):null;
  $('modelsDiffer').textContent=md?'Forecast models differ by '+md.spread.toFixed(1)+' ft on this run (worst seas '+md.lo.toFixed(1)+' to '+md.hi.toFixed(1)+' ft).':'';
}
// Low to high along the run, rounded: "79°F" or "75–81°F".
function range(rows,k,unit){
  const v=rows.map(r=>r.v[k]).filter(x=>x!=null).map(Math.round);
  if(!v.length)return '–';
  const lo=Math.min(...v),hi=Math.max(...v);
  return lo===hi?lo+unit:lo+'–'+hi+unit;
}
// ---------- The written summary (row 12) ----------
// Fixed rules from the forecast numbers; no AI. It only describes conditions:
// never advice and none of the wording CLAUDE.md rules out. The answer card and the
// captain make the call.
const DIRWORD=d=>['north','northeast','east','southeast','south','southwest','west','northwest'][Math.round(d/45)%8];
function briefText(o){
  const R=o.rows,has=k=>R.filter(r=>r.v[k]!=null),out=[];
  const between=(a,b,u)=>a===b?'about '+b+u:a+' to '+b+u;
  const W=has('wave');
  if(W.length){
    const top=W.reduce((a,b)=>b.v.wave>a.v.wave?b:a);
    const lo=Math.round(Math.min(...W.map(r=>r.v.wave))),hi=Math.round(top.v.wave);
    out.push('Seas '+between(lo,hi,' ft')+(hi>lo?', highest near '+top.wp.name+' around '+fmtT(top.t):'')+'.');
  }
  const D=has('wind');
  if(D.length){
    const top=D.reduce((a,b)=>b.v.wind>a.v.wind?b:a);
    const lo=Math.round(Math.min(...D.map(r=>r.v.wind))),hi=Math.round(top.v.wind);
    const g=has('gust').map(r=>r.v.gust),gust=g.length?Math.round(Math.max(...g)):null;
    const dir=top.v.dir==null?'':DIRWORD(top.v.dir)+' ';
    const w=dir+'wind '+between(lo,hi,' kt')+(gust!=null&&gust>=hi+5?', gusts to '+gust:'');
    out.push(w.charAt(0).toUpperCase()+w.slice(1)+'.');
  }
  const wt=range(R,'sst','°F'),at=range(R,'air','°F');
  if(wt!=='–'||at!=='–')out.push([wt!=='–'?'Water '+wt.replace('–',' to '):'',at!=='–'?'air '+at.replace('–',' to '):''].filter(Boolean).join(', ').replace(/^air/,'Air')+'.');
  const rain=has('rain').map(r=>r.v.rain),storm=R.some(r=>r.v.code!=null&&r.v.code>=95);
  if(storm)out.push('Thunderstorms possible.');
  else if(rain.length){const m=Math.max(...rain);out.push(m>=50?'Rain likely.':m>=20?'A chance of rain.':'Rain unlikely.');}
  return out.join(' ');
}
// ---------- Best day this week (row 12) ----------
// The same scoring as the answer card, run for each day's departure times.
function bestOfDay(d){
  // Today: the times still ahead, afternoon included (F7); other days the mornings. Never one that arrives after dark.
  return TripMath.bestDep(dayOptions(d).opts);
}
// Why a day has no best time.
function dayNote(d){
  const g=dayOptions(d).opts;
  if(g.some(x=>x.gap)&&!g.some(x=>x.level>=0))return 'No data: part of the forecast is missing';
  if(d!==etDate(new Date()))return 'No forecast for that day yet';
  const o=dayOptions(d).opts;
  return !o.length?'Today\u2019s departures have passed':o.some(x=>x.dark)?'Today\u2019s times left all arrive after dark':'No forecast for today\u2019s times';
}
function renderBest(){
  const box=$('bestDays');if(!FC){box.innerHTML='';return;}
  const days=dayList().map(d=>({d,o:bestOfDay(d)}));
  const ok=days.filter(x=>x.o);
  const top=ok.length?ok.reduce((a,b)=>(b.o.level<a.o.level||(b.o.level===a.o.level&&b.o.worstWave<a.o.worstWave))?b:a):null;
  const WORD=['GO','CROSSABLE','NO-GO'];
  box.innerHTML='';
  days.forEach(x=>{
    const b=document.createElement('button');b.type='button';
    b.className='bestday'+(x.d===DAY?' on':'');b.setAttribute('aria-pressed',x.d===DAY?'true':'false');
    b.innerHTML=`<b>${fmtDay(etTime(x.d,12))}</b>`+(x.o
      ?`<span class="lv ${LV[x.o.level]}">${WORD[x.o.level]}</span><small>${fmtT(x.o.dep)} · ${seasTxt(x.o)} max${top===x?'<em>★ Best day</em>':''}</small>`
      :`<small>${dayNote(x.d)}</small>`);
    b.onclick=()=>{DAY=x.d;try{localStorage.setItem('cx:beta:crossDay',x.d)}catch(e){};render();const sc=document.getElementById('scroller');if(sc)sc.scrollTop=0;window.scrollTo(0,0);};
    box.appendChild(b);
  });
}
function cls(v,lo,hi){return v==null?'':v>hi?'n':v>=lo?'m':'g';}
// Narrow phones (320 px): the table can still be wider than the card; then say so above it.
function legsCue(){const t=$('legs'),c=$('legsCue');if(!t||!c)return;const b=t.parentElement;c.hidden=!t.rows.length||b.scrollWidth<=b.clientWidth+1;}
if(typeof window!=='undefined')window.addEventListener('resize',legsCue);
// Batch 8: wave period shown the same way as the call (5.96 s reads 5.9, not 6).
function perTxt(p){return typeof WavePeriod!=='undefined'?WavePeriod.secs(p):p.toFixed(0);}
// Seas cell colour; with the wave period switch on, a point the rule lowers shows one step worse (g to m, m to n), as the call does.
function seasCls(v,wp,on){const c=cls(v.wave,MY.seasFt-1,MY.seasFt);
  if(!on||!c||!WavePeriod.step({wave:v.wave,per:v.per,name:wp.name},{on:true}).step)return c;return c==='g'?'m':'n';}
function renderLegs(o){
  const t=$('legs');
  const pOn=typeof WavePeriod!=='undefined'&&WavePeriod.isOn();
  if(!o){t.innerHTML='';showAllBtn('legsAll',false,null);legsCue();return;}
  // F5: the first 3 points, with "Show all N points".
  const rows=LEGS_ALL?o.rows:o.rows.slice(0,3);
  showAllBtn('legsAll',LEGS_ALL,o.rows.length>3?o.rows.length:null,'points',()=>{LEGS_ALL=!LEGS_ALL;renderLegs(o);});
  t.innerHTML='<caption class="sronly">Hour by hour along the route: seas, wind and rain at each point when you pass it</caption><tr><th scope="col">Point</th><th scope="col">Pass</th><th scope="col">Seas</th><th scope="col">Wind</th><th scope="col">Rain</th></tr>'+rows.map(r=>{const v=r.v;
    const windCls=(MY.noNorth&&isNorthish(v.dir)&&(r.wp.ocean||r.wp.id==='inlet'))?cls(v.wind,MY.windKt-5,MY.windKt-0.1):cls(v.wind,MY.windKt,MY.windKt+5);
    return `<tr><td>${esc(r.wp.name)}<br><small style="color:var(--soft)">${Math.round(RT.cum[RT.wp.indexOf(r.wp)])} nm${v.sst!=null||v.air!=null?'<br>Water '+(v.sst==null?'–':Math.round(v.sst)+'°')+' · Air '+(v.air==null?'–':Math.round(v.air)+'°'):''}</small></td><td>${fmtT(r.t)}</td><td class="${seasCls(v,r.wp,pOn)}">${v.wave==null?'–':v.wave.toFixed(1)+' ft'}<br><small>${v.per==null?'':perTxt(v.per)+'s '+dirName(v.wdir)}</small></td><td class="${windCls}">${v.wind==null?'–':Math.round(v.wind)+' kt '+dirName(v.dir)}<br><small>${v.gust==null?'':'gusts '+Math.round(v.gust)}</small></td><td>${v.rain==null?'–':v.rain+'%'}</td></tr>`;}).join('');
  legsCue();
}
function chop(w){if(w==null)return '–';if(w<10)return 'under 1 ft';if(w<15)return '1–2 ft';if(w<20)return '2–3 ft';return '3+ ft, sloppy';}
// A possible rage at Whale Cay: big seas, or a big swell from the north to east-southeast.
// A missing forecast never reads as passable (RJ, Jan 2, 2027). state: 'rage', 'ok', or 'none' (No data) with
// what is missing. A rage that shows in what is known stays a rage; 0.0 ft is a real forecast. The swell's
// direction only matters from 4 ft up.
function whaleCall(wv){
  if(wv.wave>=5||(wv.swell>=4&&wv.sdir!=null&&wv.sdir>=0&&wv.sdir<=110))return {state:'rage',missing:''};
  const gone=wv.wave==null&&wv.swell==null?'seas and swell':wv.wave==null?'seas forecast':wv.swell==null?'swell forecast':wv.swell>=4&&wv.sdir==null?'swell direction':'';
  return {state:gone?'none':'ok',missing:gone};
}
// The hour for the Inside water lines: when this run passes Whale Cay. Crossing home that is its own point near
// the start, not the arrival at Palm Beach hours later (RJ, Jan 2, 2027). Crossing over ends at Green Turtle, just
// before the passage, so the arrival there. 2 PM with no run.
function insideTime(o){
  if(!o||!o.rows)return etTime(DAY,14);
  return (o.rows.find(r=>r.wp&&r.wp.id==='whale')||o.rows[o.rows.length-1]).t;
}
function renderInside(o){
  if(!RT.abaco)return;   // Sea of Abaco and Whale Cay: the Abaco route only
  const when=insideTime(o);
  const k=hourKey(when), iv=at(FC.inside,k), wv=at(FC.whale,k);
  const wc=whaleCall(wv),rage=wc.state==='rage';
  $('inside').innerHTML=`
    <div><span>Wind inside at ${fmtT(when)}</span><b>${iv.wind==null?'–':Math.round(iv.wind)+' kt '+dirName(iv.dir)}</b></div>
    <div><span>Estimated chop inside</span><b>${chop(iv.wind)}</b></div>
    <div><span>Whale Cay passage (outside)</span><b style="color:${rage?'var(--no)':'inherit'}">${wv.wave==null?'–':wv.wave.toFixed(1)+' ft'}${wv.swell!=null?' · swell '+wv.swell.toFixed(1)+' ft'+(wv.sdir==null?'':' '+dirName(wv.sdir)):wv.wave!=null?' · swell –':''}</b></div>
    <div><span>Whale Cay call</span><b style="color:${rage?'var(--no)':wc.state==='ok'?'var(--go)':'inherit'}">${rage?'Possible rage: wait or go inside':wc.state==='ok'?'Looks passable':`No data: ${wc.missing} missing`}</b></div>`;
}
async function renderTFF(o){
  LASTSEL=o;
  const arr=o?o.rows[o.rows.length-1].t:null;
  const dist=RT.totalNm, hrs=dist/MY.cruiseKt;
  // Row 13: a fixed allowance for the worst forecast seas on this run (RJ, Nov 26):
  // under 2 ft 0%, 2 to 3 ft +5%, 3 to 4 ft +10%, over 4 ft +15%. Planning numbers.
  const fu=fuelFor(o,MY,dist), tank=fu.tank, seaPct=fu.seaPct, fuelLo=fu.lo, fuelHi=fu.hi;
  FUELNOW={lo:fuelLo,hi:fuelHi};
  renderSummaries(o);
  const di=FC.daily.time.indexOf(DAY);
  const sunrise=di>=0?new Date(etMs(FC.daily.sunrise[di])):null;
  let tideTxt='–',tideNote='',nowPB='';
  const dep=o?o.dep.getTime():null,arrMs=arr?arr.getTime():null,nowMs=Date.now(),isToday=etDate(new Date())===DAY,nowMark=isToday?{ms:nowMs,cls:'now',dash:true}:null;
  const nowTxt=(level,ft)=>{if(!isToday)return '';const a=level(nowMs),b=level(nowMs+10*60e3);if(a==null)return '';return 'Now '+fmtT(new Date(nowMs))+(ft?' · '+a.toFixed(1)+' ft':'')+(b==null?'':b>a?' · rising':' · falling');};
  // Palm Beach (NOAA Lake Worth Pier): the Abaco route. Other routes (routes step 4b): the start's tide from
  // the nearest NOAA station within 10 nm, else the ocean model at the start, else it says so.
  let startLine='';
  if(!RT.abaco){
    const s0=RT.wp[0],sev=[nowMark,dep&&{ms:dep,cls:'lv',label:'leave'}];
    const st=typeof TideStations!=='undefined'?TideStations.nearest(s0.lat,s0.lon):null;
    const hiLo=ev=>{const d0=etTime(DAY,0).getTime(),d1=etTime(DAY,24).getTime();return ev.filter(e=>e.ms>=d0&&e.ms<d1).map(x=>`${x.type==='H'?'High':'Low'} ${fmtT(new Date(x.ms))}`).join(' · ');};
    $('tidePB').style.display='';
    let done=false;
    if(st){try{const ev=await noaaTides(DAY,st.id);const w=TideStations.startText(s0.name,{station:st}),lv=cosLevel(ev);
      if(drawTideCurve($('tidePB'),w.title,lv,ev,DAY,sev)){const t=hiLo(ev);startLine=w.line+(t?': '+t:'');nowPB=nowTxt(lv,true);
        tideNote='Start tide: NOAA '+st.name+' ('+st.id+'). ';done=true;}}catch(e){}}
    if(!done){const mpt=FC.route[0],mlv=mpt?modelLevel(mpt):()=>null,w=TideStations.startText(s0.name,{model:true});
      if(mpt&&drawTideCurve($('tidePB'),w.title,mlv,modelEvents(mpt,DAY),DAY,sev)){const t=tideAt(mpt,DAY);startLine=w.line+(t&&t!=='–'?': '+t:'');nowPB=nowTxt(mlv,false);done=true;}}
    if(!done){$('tidePB').innerHTML='';startLine=TideStations.startText(s0.name,{}).line;}
    $('tidePB').setAttribute('aria-label',done?s0.name+' tide curve':startLine);
  }
  else try{const ev=await noaaTides(DAY);const d0=etTime(DAY,0).getTime(),d1=etTime(DAY,24).getTime();
    tideTxt=ev.filter(e=>e.ms>=d0&&e.ms<d1).map(x=>`${x.type==='H'?'High':'Low'} ${fmtT(new Date(x.ms))}`).join(' · ');
    tideNote='Palm Beach tides: NOAA Lake Worth Pier (8722670). ';
    const lv=cosLevel(ev);drawTideCurve($('tidePB'),'PALM BEACH INLET TIDE',lv,ev,DAY,[nowMark,HOME?(arrMs&&{ms:arrMs,cls:'arr',label:'arrive'}):(dep&&{ms:dep,cls:'lv',label:'leave'})]);nowPB=nowTxt(lv,true);}
  catch(e){tideTxt='Tide service didn\'t load';$('tidePB').innerHTML='';}
  // The "now" reading (today only) goes on its own line under the chart, so it never sits on the chart's title.
  tideLine($('tidePBTxt'),RT.abaco?(tideTxt&&tideTxt!=='–'?'Palm Beach: '+tideTxt:''):startLine,nowPB);
  const gpt=FC.route[RT.abaco?GTI:FC.route.length-1];
  const glv=modelLevel(gpt);
  if(!drawTideCurve($('tideGT'),RT.abaco?'GREEN TURTLE TIDE (MODEL)':RT.dest.toUpperCase()+' TIDE (MODEL)',glv,modelEvents(gpt,DAY),DAY,[nowMark,HOME&&RT.abaco?(dep&&{ms:dep,cls:'lv',label:'leave'}):(arrMs&&{ms:arrMs,cls:'arr',label:'arrive'})]))$('tideGT').innerHTML='';
  const gt=tideAt(gpt,DAY);
  // F5: the highs and lows in words under each chart.
  tideLine($('tideGTTxt'),$('tideGT').childNodes.length&&gt&&gt!=='–'?(RT.abaco?'Green Turtle':RT.dest)+' (model): '+gt:'',$('tideGT').childNodes.length?nowTxt(glv,false):'');
  $('tff').innerHTML=`
    <div><span>Distance (${esc(RT.orig)} → ${esc(RT.dest)})</span><b>${Math.round(dist)} nm</b></div>
    <div><span>Run time at ${MY.cruiseKt} kt</span><b>${runTime(hrs)}</b></div>
    <div><span>Arrive ${esc(RT.dest)}</span><b>${arr?fmtT(arr):'–'}</b></div>
    <div style="grid-column:1/-1"><span>Fuel needed (${tank} gal tank${fu.estimate?', estimated burn':''})</span><b>${fuelLo}–${fuelHi} gal of ${tank} · ${tank-fuelHi<0?'more than your tank':'reserve left '+(tank-fuelHi)+'–'+(tank-fuelLo)+' gal'}</b><span style="margin-top:2px">${seaPct?'Includes +'+seaPct+'% for the forecast seas (worst '+o.worstWave.toFixed(1)+' ft)':o&&o.level>=0&&!o.gap?'No allowance added: forecast seas under 2 ft':'Before any allowance for the seas'}</span></div>
    <div><span>Sunrise / first light</span><b>${sunrise?fmtT(sunrise)+' / ~'+fmtT(new Date(sunrise.getTime()-25*60e3)):'–'}</b></div>
    ${RT.abaco&&tideTxt?`<div><span>Palm Beach tides</span><b style="font-size:14px">${tideTxt}</b></div>`:''}
    <div style="grid-column:1/-1"><span>${RT.abaco?'Green Turtle':esc(RT.dest)} tide (model, rough)</span><b style="font-size:14px">${gt}</b></div>`;
  $('tideNote').textContent=RT.abaco?tideNote+'Green Turtle tide is from an ocean model, fine for timing but not for depth. Check your tide tables for skinny water.'
    :tideNote+RT.dest+' tide is from an ocean model, fine for timing but not for depth. Check your tide tables, especially at the inlets and in skinny water.';
}

// Link to the float plan page (row 13) with the chosen departure, arrival and fuel.
function floatPlanHref(){
  const p=new URLSearchParams();
  if(HOME)p.set('trip','home');
  if(TRIP_PLAN)p.set('t',TRIP_PLAN.id);   // a saved trip's route and followers (row 14a)
  const o=LASTSEL;
  if(o&&o.dep){p.set('dep',o.dep.getTime());if(o.level>=0)p.set('arr',o.rows[o.rows.length-1].t.getTime());}
  if(FUELNOW)p.set('fuel',FUELNOW.lo+'-'+FUELNOW.hi);
  const q=p.toString();
  return 'float-plan.html'+(q?'?'+q:'');
}

// ---------- More detail (F5): the one-line summaries ----------
// Run time as "5 h 53 min".
function runTime(hrs){const m=Math.round(hrs*60);return Math.floor(m/60)+' h '+(m%60)+' min';}
// Fuel for the run (row 13): the boat's figures, plus a fixed allowance for the worst
// forecast seas (RJ, Nov 26): under 2 ft 0%, 2 to 3 ft +5%, 3 to 4 ft +10%, over 4 ft +15%.
function fuelFor(o,my,dist){
  const ww=o&&(o.level>=0||o.gap)?Math.round(o.worstWave*10)/10:null;   // the band follows the number shown (one decimal)
  const seaPct=ww==null?0:ww<2?0:ww<3?5:ww<=4?10:15;
  const fu=my.fuel(dist);
  return {lo:Math.round(fu.lo*(1+seaPct/100)),hi:Math.round(fu.hi*(1+seaPct/100)),seaPct,estimate:!!fu.estimate,tank:my.tankGal};
}
// planSummaries(o, my, x): o = the chosen run (or null), my = readMySetup(), x = plain facts
// from the page: {nm, ready:{done,total}, inside:{wind, dir, whale}} (whale: whaleCall's state). Pure: no page reads.
function planSummaries(o,my,x){
  x=x||{};
  const out={getReady:'',inside:'Forecast not loaded',fuel:'Forecast not loaded',sources:'NWS, NHC, Windy, buoys \u00b7 route file (GPX)'};
  if(x.ready&&x.ready.total)out.getReady=x.ready.done+' of '+x.ready.total+' done';
  const iv=x.inside;
  const wcay=iv&&{rage:'Whale Cay: possible rage',ok:'Whale Cay looks passable',none:'Whale Cay: no data'}[iv.whale];
  if(iv&&(iv.wind!=null||iv.whale==='rage'||iv.whale==='ok')){
    const parts=iv.wind==null?['No wind data']:[Math.round(iv.wind)+' kt'+(iv.dir?' '+iv.dir:''),'chop '+chop(iv.wind)];
    if(wcay)parts.push(wcay);
    out.inside=parts.join(' \u00b7 ');
  }
  if(x.nm&&my&&my.fuel&&my.cruiseKt){
    const f=fuelFor(o,my,x.nm);
    out.fuel=Math.round(x.nm)+' nm \u00b7 '+runTime(x.nm/my.cruiseKt)+' \u00b7 '+(f.tank-f.hi<0?'more than your tank':'reserve '+(f.tank-f.hi)+'\u2013'+(f.tank-f.lo)+' gal');
  }
  return out;
}
// The checklist count, set by the Get ready list in boot.js (captain mode).
let GODAY=null;
// The page's facts for planSummaries.
function planFacts(o){
  const x={nm:FC?RT.totalNm:null,ready:GODAY,inside:null};   // the Fuel and arrival table needs the forecast too
  if(FC&&RT.abaco&&FC.inside&&FC.whale){
    const k=hourKey(insideTime(o)),iv=at(FC.inside,k),wv=at(FC.whale,k);
    x.inside={wind:iv.wind,dir:iv.dir==null?'':dirName(iv.dir),whale:whaleCall(wv).state};
  }
  return x;
}
function renderSummaries(o){
  const s=planSummaries(o,MY,planFacts(o));
  $('sumReady').textContent=s.getReady;$('sumInside').textContent=s.inside;$('sumFuel').textContent=s.fuel;$('sumSources').textContent=s.sources;
}
if(typeof module!=='undefined'&&module.exports)module.exports={planSummaries,fuelFor,runTime,whaleCall};
