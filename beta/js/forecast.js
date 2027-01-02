// ---------- Data ----------
let FC = null; // {points:[{marine,wind}], inside, whale, daily}
async function getJSON(u){const r=await fetch(u);if(!r.ok)throw new Error(r.status+' '+u.split('?')[0]);return r.json();}
async function loadForecast(){
  const pts=[...RT.wp,...(RT.abaco?[INSIDE,WHALE]:[])];   // RT: active-route.js (row 9)
  const lat=pts.map(p=>p.lat).join(','), lon=pts.map(p=>p.lon).join(',');
  const marineU=`https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}&hourly=wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_direction,sea_level_height_msl,sea_surface_temperature&length_unit=imperial&timezone=${encodeURIComponent(TZ)}&forecast_days=5&cell_selection=sea`;
  const windU=`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation_probability,precipitation,weather_code,temperature_2m&daily=sunrise,sunset&wind_speed_unit=kn&temperature_unit=fahrenheit&timezone=${encodeURIComponent(TZ)}&forecast_days=5`;
  // Row 17 (RJ chose B): the last forecast is kept on the device. With no
  // signal, a saved one for the same route and direction, under 36 hours old,
  // is used instead, and FC_SAVED_AT says when it was saved so the page can
  // mark it. Only where the page allows it (FC_USE_SAVED; the Plan page).
  const fcKey=(RT.id||'abaco')+(HOME?':home:':':over:')+lat+'/'+lon;
  let m,w;FC_SAVED_AT=null;
  try{[m,w]=await Promise.all([getJSON(marineU),getJSON(windU)]);saveForecast(fcKey,m,w);}
  catch(e){const sv=FC_USE_SAVED?savedForecast(fcKey):null;if(!sv)throw e;m=sv.m;w=sv.w;FC_SAVED_AT=sv.at;}
  const mA=Array.isArray(m)?m:[m], wA=Array.isArray(w)?w:[w];
  const idx=a=>{const map={};a.hourly.time.forEach((t,i)=>map[t]=i);return map;};
  const all=pts.map((p,i)=>({p,m:mA[i],w:wA[i],mi:idx(mA[i]),wi:idx(wA[i])}));
  const n=RT.wp.length;
  FC={route:all.slice(0,n),inside:RT.abaco?all[n]:null,whale:RT.abaco?all[n+1]:null,daily:wA[0].daily};
}
// ---------- The saved forecast (row 17) ----------
var FC_SAVED_AT=null, FC_USE_SAVED=false;
const FC_SAVE_KEY='cx:beta:lastfc', FC_MAX_SAVED_MS=36*3600e3;
function saveForecast(key,m,w){
  try{const all=JSON.parse(localStorage.getItem(FC_SAVE_KEY)||'{}')||{};
    all[key]={at:Date.now(),m,w};
    // Keep the three newest (trip over, trip home, one more route).
    Object.keys(all).sort((a,b)=>all[b].at-all[a].at).slice(3).forEach(k=>delete all[k]);
    localStorage.setItem(FC_SAVE_KEY,JSON.stringify(all));}catch(e){}
}
function savedForecast(key){
  try{const sv=(JSON.parse(localStorage.getItem(FC_SAVE_KEY)||'{}')||{})[key];
    if(sv&&sv.at&&Date.now()-sv.at<=FC_MAX_SAVED_MS&&sv.m&&sv.w)return sv;}catch(e){}
  return null;
}
function at(pt,key){ // forecast values at an hour key "YYYY-MM-DDTHH:00"
  const i=pt.mi[key], j=pt.wi[key];
  const g=(o,k,ix)=>ix==null||!o.hourly[k]?null:o.hourly[k][ix];
  // Row 12: water and air temperature in °F (RJ, Nov 26: °F only). The marine
  // service may answer in °C; convert when its units say so.
  const sstC=pt.m.hourly_units&&/C/.test(pt.m.hourly_units.sea_surface_temperature||'');
  const sst=g(pt.m,'sea_surface_temperature',i);
  return {sst:sst==null?null:sstC?sst*9/5+32:sst,air:g(pt.w,'temperature_2m',j),
          wave:g(pt.m,'wave_height',i),per:g(pt.m,'wave_period',i),wdir:g(pt.m,'wave_direction',i),swell:g(pt.m,'swell_wave_height',i),sdir:g(pt.m,'swell_wave_direction',i),sea:g(pt.m,'sea_level_height_msl',i),
          wind:g(pt.w,'wind_speed_10m',j),dir:g(pt.w,'wind_direction_10m',j),gust:g(pt.w,'wind_gusts_10m',j),rain:g(pt.w,'precipitation_probability',j),mm:g(pt.w,'precipitation',j),code:g(pt.w,'weather_code',j)};
}
const hourKey = d => etKey(new Date(Math.round(d.getTime()/3600e3)*3600e3));

// ---------- Scoring ----------
function scoreRun(dep){
  const rows=[],flags=[];let worstWave=0,level=0,base=0,periodWhy='',periodN=0; // 0 go,1 maybe,2 no
  // Batch 8: wave period option (period.js), off unless switched on in Settings.
  const pOpts={on:typeof WavePeriod!=='undefined'&&WavePeriod.isOn()};
  FC.route.forEach((pt,i)=>{
    // Limits come from the saved setup (mysetup.js); with none they are today's 4 ft and 15 kt.
    // The rules for one point live in trip-math.js (pointLevel), shared with the route colours (Batch 7).
    const t=new Date(dep.getTime()+RT.cum[i]/MY.cruiseKt*3600e3);
    const v=at(pt,hourKey(t)),w=RT.wp[i],at_=` at ${w.name}`;
    const inStream=(w.ocean||w.id==='inlet')&&isNorthish(v.dir);
    const p=TripMath.pointLevel(v,MY,inStream);
    if(v.wave!=null)worstWave=Math.max(worstWave,v.wave);
    // ---- Batch 8: wave period (off = no change). Lowers this point one step; the leg colours follow. ----
    let lvl=p.level,pWhy='';base=Math.max(base,lvl);
    if(pOpts.on&&v.wave!=null&&lvl>=0){const ps=WavePeriod.step({wave:v.wave,per:v.per,name:w.name},pOpts);
      if(ps.step){const nl=Math.min(2,lvl+ps.step);periodN++;pWhy=ps.why;if(nl>lvl&&nl>level&&nl>base)periodWhy=ps.why;lvl=nl;}}
    rows.push({wp:w,t,v,level:lvl});
    level=Math.max(level,lvl);
    p.why.forEach(k=>{
      if(k==='seas'){if(MY.windRule)flags.push(`Seas ${v.wave.toFixed(1)} ft${at_}, over your ${MY.seasFt} ft limit`);}
      else if(k==='north')flags.push(`North wind ${Math.round(v.wind)} kt against the Gulf Stream${at_}`);
      else if(k==='northNear')flags.push(`${dirName(v.dir)} ${Math.round(v.wind)} kt in the Stream${at_}: short, steep seas likely`);
      else if(k==='wind')flags.push(`Wind ${Math.round(v.wind)} kt ${dirName(v.dir)}${at_}, over your ${MY.windKt} kt limit`);
      else if(k==='storm')flags.push(`Thunderstorms possible near ${w.name} around ${fmtT(t)}`);
      else if(k==='rain')flags.push(`Rain likely (${v.rain}%) near ${w.name}`);
      else if(k==='gust')flags.push(`Gusts to ${Math.round(v.gust)} kt${at_}`);
    });
    if(pWhy)flags.push(pWhy);   // Batch 8: the period flag comes after this point's other flags
  });
  // A missing forecast is never a GO (RJ, Jan 2, 2027): one point with a gap makes the run No data, unless
  // what is known is already over a limit, which stays NO-GO. A point with nothing at all is always No data.
  // gap: what is missing, for the words: 'seas', 'wind' or 'seas and wind' (at different points).
  const gaps=rows.map(r=>TripMath.missingPart(r.v)),none=gaps.includes('both'),seasGap=gaps.includes('seas'),windGap=gaps.includes('wind');
  const out={dep,rows,flags:[...new Set(flags)],worstWave,level:none||((seasGap||windGap)&&level<2)?-1:level};
  if(!none&&(seasGap||windGap))out.gap=seasGap&&windGap?'seas and wind':seasGap?'seas':'wind';
  out.noSeas=rows.every(r=>r.v.wave==null);   // no seas number anywhere: the page shows a dash, never 0.0 ft
  if(pOpts.on&&level>base&&periodWhy){out.periodWhy=periodWhy;out.periodMore=periodN-1;}   // Batch 8: the period rule lowered the call; periodMore = other points with short seas
  return out;
}
const LV=['go','maybe','no'], LVTXT=['GO','CROSS-<br>ABLE','NO-GO'];

