// ---------- Map ----------
let map,routeLine;
function initMap(){
  // Touch screens: one finger scrolls the page past the map, two fingers move
  // and pinch it (F13). Full screen gives one-finger moving back. No + and −.
  const touch=window.matchMedia&&matchMedia('(pointer: coarse)').matches;
  map=L.map('map',{zoomControl:false,attributionControl:true,dragging:!touch});
  const chart=addChartLayers(map);   // tripmap.js (row 239: satellite up close; Chart | Satellite switch)
  const whole=()=>map.fitBounds(routeLine.getBounds(),{padding:[20,20]});
  chart.addButton('Whole route',whole);
  mapGestures(touch);
  routeLine=L.polyline(RT.track.map(p=>[p.lat,p.lon]),   // RT: active-route.js (row 9)
   {color:'#5cc8ff',weight:3,dashArray:'6 6'}).addTo(map);
  legGroup=L.layerGroup().addTo(map);
  if(LEG_PICK)drawLegs(LEG_PICK);
  // Route points: never a leg colour (green, amber, red), so a dot never reads as a forecast level.
  // Gulf Stream (ocean) points dark with a white edge; the others white with a dark edge.
  // Routes step 4b: the start is a bigger round mark and the finish a square, as on the Where to preview.
  RT.wp.forEach((p,i)=>{const pop=`<b>${esc(p.name)}</b><br>${Math.round(RT.cum[i])} nm from ${RT.abaco?'the inlet':'the start'}`;
    if(i===RT.wp.length-1&&i>0)return L.marker([p.lat,p.lon],{keyboard:false,icon:L.divIcon({className:'rd-finish',iconSize:[16,16]})}).addTo(map).bindPopup(pop);
    L.circleMarker([p.lat,p.lon],i===0?{radius:8,className:'rd-start'}:{radius:5,color:p.ocean?'#fff':'#0B1D2C',weight:2,fillColor:p.ocean?'#0B1D2C':'#fff',fillOpacity:1}).addTo(map).bindPopup(pop);});
  map.fitBounds(routeLine.getBounds(),{padding:[20,20]});
  // Radar (Batch 10): off until its button is tapped; a time slider under the map (js/radar.js).
  // A radar fault never stops the Plan page from starting.
  // Rain ahead (Batch 11, js/rainahead.js): the slider goes on past now with forecast rain around the
  // route; the route points' rain comes from the forecast this page already loaded (rainKnown).
  if(window.CXRadar){try{CXRadar.attach(map,{rain:{line:()=>RT.track,save:true,known:rainKnown}});}catch(e){if(window.console)console.warn('radar',e);}}
}
// The route points' forecast rain (mm) and rain chance (%) for the hour from t to t + 1 hour (t in
// seconds), from FC; null without it. Open-Meteo's hourly rain is for the hour before each time, so the
// values sit at t + 1 hour. A forecast saved from an earlier visit (FC_SAVED_AT, no signal) is not
// used: the route points are then asked for fresh with the rest.
function rainKnown(t){
  if(typeof FC==='undefined'||!FC||!FC.route)return null;
  if(typeof FC_SAVED_AT!=='undefined'&&FC_SAVED_AT)return null;
  const k=hourKey(new Date((t+3600)*1000));
  const out=FC.route.filter(pt=>pt.wi[k]!=null).map(pt=>{const v=at(pt,k);return{lat:pt.p.lat,lon:pt.p.lon,mm:v.mm,pp:v.rain};}).filter(v=>v.mm!=null||v.pp!=null);
  return out.length?out:null;
}
// ---------- Map gestures like Google Maps (RJ, Dec 18) ----------
// As Google's "cooperative" maps: one finger on the map scrolls the page; while it drags, a dim
// cover over the map says "Use two fingers to move the map" and fades about 1 s after the finger
// lifts. Two fingers move and pinch the map, with no cover. A mouse wheel scrolls the page and says
// "Use ctrl + scroll to zoom the map" (⌘ on a Mac); ctrl + wheel zooms. Nothing shows otherwise.
// The square button in the map's top-right corner opens full screen, where one finger (and a
// plain wheel) moves the map, as on Google; the same button (or Esc) closes it.
let mapFull=false;
function mapGestures(touch){
  const box=map.getContainer();
  const cover=L.DomUtil.create('div','mapgest',box);
  const TWO='Use two fingers to move the map';
  const WHEEL='Use '+(/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent)?'\u2318':'ctrl')+' + scroll to zoom the map';
  cover.textContent=TWO;
  cover.setAttribute('aria-hidden','true');   // purely visual: a screen reader has nothing to say here
  // Quiet period (RJ, Dec 18): after the cover hides it stays away for 3 s while the page is being
  // scrolled. It comes back sooner only for what looks like trying to move the map: a mostly sideways
  // drag, or one finger kept down and moving for over a second. (An ordinary up/down page scroll lasts
  // 200-600 ms, so a short hold time would let every scroll through.)
  const QUIET=3000,HOLD=1000;
  let hideT=null,start=null,lastHid=-1e9;
  const show=words=>{clearTimeout(hideT);if(cover.textContent!==words)cover.textContent=words;if(!cover.classList.contains('show'))cover.classList.add('show');};
  const hideNow=()=>{clearTimeout(hideT);if(cover.classList.contains('show')){cover.classList.remove('show');if(cover.textContent===TWO)lastHid=Date.now();}};
  const hideSoon=()=>{clearTimeout(hideT);hideT=setTimeout(hideNow,1000);};
  box.addEventListener('touchstart',e=>{
    if(e.touches.length===1){const t=e.touches[0];start={x:t.clientX,y:t.clientY,t0:0};}
    else{start=null;hideNow();}           // two fingers: they move the map; no cover
  },{passive:true});
  box.addEventListener('touchmove',e=>{
    if(mapFull||!start||e.touches.length!==1||map.dragging.enabled())return;
    const t=e.touches[0];
    if(Math.hypot(t.clientX-start.x,t.clientY-start.y)<=8)return;   // a tap, not a drag
    const now=Date.now();
    if(!start.t0)start.t0=now;                                        // the drag began
    const side=Math.abs(t.clientX-start.x)>Math.abs(t.clientY-start.y);
    if(now-lastHid>=QUIET||side||now-start.t0>HOLD)show(TWO);
  },{passive:true});
  const lifted=e=>{if(!e.touches.length){start=null;if(cover.classList.contains('show'))hideSoon();}};
  box.addEventListener('touchend',lifted,{passive:true});
  box.addEventListener('touchcancel',lifted,{passive:true});
  // A plain wheel goes to the page, not the map (caught before Leaflet's own wheel zoom).
  box.addEventListener('wheel',e=>{
    if(mapFull||e.ctrlKey||e.metaKey){if(cover.textContent===WHEEL)hideNow();return;}
    if(e.target===box)e.stopImmediatePropagation();else e.stopPropagation();   // on the container itself, Leaflet's own listener is on the same node
    show(WHEEL);hideSoon();
  },{capture:true,passive:true});
  // The full-screen button: Google's corners-out icon; corners-in to close.
  const OUT='<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5"/></svg>';
  const IN='<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M8 3v5H3M17 8h-5V3M12 17v-5h5M3 12h5v5"/></svg>';
  const fs=L.DomUtil.create('button','mapfs',box);
  fs.type='button';
  box.classList.add('has-mapfs');
  L.DomEvent.disableClickPropagation(fs);
  // While full screen is open, nothing behind it can be reached (Tab, a screen reader, a stray tap):
  // every sibling along the way from the map up to <body> is made inert, and put back on close.
  // The tab bar is already hidden in full screen (frame.css); a bottom thumb bar, if the page has one,
  // is inert too, so Exit full screen (or Esc) is the only way out.
  let inerted=[];
  const lock=on=>{
    inerted.forEach(el=>el.removeAttribute('inert'));inerted=[];
    if(!on)return;
    for(let n=document.getElementById('mapwrap');n&&n!==document.body;n=n.parentElement){
      Array.prototype.forEach.call(n.parentElement.children,sib=>{
        if(sib!==n&&!sib.hasAttribute('inert')&&!/^(SCRIPT|STYLE|LINK)$/.test(sib.tagName)){sib.setAttribute('inert','');inerted.push(sib);}
      });
    }
  };
  const setFs=on=>{
    mapFull=on;document.body.classList.toggle('mapfull',on);
    lock(on);fs.setAttribute('aria-pressed',on?'true':'false');
    fs.innerHTML=on?IN:OUT;
    const words=on?'Exit full screen':'View full screen';
    fs.setAttribute('aria-label',words);fs.title=words;
    if(touch)on?map.dragging.enable():map.dragging.disable();
    hideNow();
    setTimeout(()=>map.invalidateSize(),150);   // keeps the middle of the map where it was, as Google does
  };
  setFs(false);
  L.DomEvent.on(fs,'click',e=>{L.DomEvent.stop(e);setFs(!mapFull);});
  document.addEventListener('keydown',e=>{if(mapFull&&e.key==='Escape')setFs(false);});
}
// ---------- The route coloured by leg (Batch 7) ----------
// Each leg between two route points takes the colour of the picked departure's forecast at the
// hours the boat passes its ends, against the captain's limits (TripMath.legLevels: the GO call's
// own rules). Light and Dark (RJ, Dec 18): solid green within the limits, solid amber crossable not
// comfortable, solid red over a limit; dotted white where there is no forecast. Night: all red, told
// apart by the line (thin, dashed, thick, dotted); see the .leg rules in css/app.css and css/look.css.
// A departure the forecast does not fully cover (the call says No data), or none at all (Past, or
// the forecast doesn't reach the day): the whole route dotted, never part coloured. Each leg sits on
// a dark casing (.leg-case, a little wider) so the amber and the white dots show on the pale chart.
// Until the first call is made the plain route shows.
// The colours describe the forecast against the captain's limits, nothing more. The captain decides.
let legGroup=null,LEG_PICK=null;
function legTrackIdx(){   // where each route point sits on the drawn line
  const T=RT.track,n=RT.wp.length;
  let from=0;
  return RT.wp.map((p,i)=>{
    if(i===0)return 0;
    if(i===n-1)return T.length-1;
    let b=from,bd=1e9;
    for(let j=from;j<T.length;j++){const d=nm(p,T[j]);if(d<bd){bd=d;b=j;}}
    return from=b;
  });
}
function drawLegs(o){
  LEG_PICK=o||null;
  if(!legGroup)return;   // the map is not up yet: drawn when it is
  legGroup.clearLayers();
  const lv=o&&o.rows&&o.level>=0?TripMath.legLevels(o.rows):RT.wp.slice(1).map(()=>'none');
  if(map.hasLayer(routeLine))map.removeLayer(routeLine);
  const idx=legTrackIdx(),T=RT.track;
  const lines=lv.map((l,i)=>{
    const pts=T.slice(idx[i],idx[i+1]+1).map(p=>[p.lat,p.lon]);
    if(pts.length<2)pts.push([RT.wp[i+1].lat,RT.wp[i+1].lon]);
    return pts;
  });
  // All the casings first, then the legs on top, so no casing covers the end of the leg before it.
  lines.forEach((pts,i)=>L.polyline(pts,{className:'leg-case leg-case-'+lv[i],interactive:false,weight:7,lineCap:'round'}).addTo(legGroup));
  lines.forEach((pts,i)=>L.polyline(pts,{className:'leg leg-'+lv[i],interactive:false,weight:5,lineCap:'round'}).addTo(legGroup));
  $('mapCard').classList.add('legs');
}
// ---------- GPX ----------
function gpx(){
  const pts=RT.track.map((p,i)=>`  <rtept lat="${p.lat}" lon="${p.lon}"><name>GNO${String(i+1).padStart(3,'0')}</name></rtept>`).join('\n');
  const wps=RT.wp.map(p=>`<wpt lat="${p.lat}" lon="${p.lon}"><name>${esc(p.name)}</name></wpt>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Crossing" xmlns="http://www.topografix.com/GPX/1/1">\n${wps}\n<rte><name>${esc(RT.orig)} to ${esc(RT.dest)}</name>\n${pts}\n</rte>\n</gpx>\n`;
}
$('gpxBtn').onclick=()=>{const b=new Blob([gpx()],{type:'application/gpx+xml'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=RT.abaco?'PBI-to-Green-Turtle.gpx':'my-route.gpx';document.body.appendChild(a);a.click();a.remove();};

