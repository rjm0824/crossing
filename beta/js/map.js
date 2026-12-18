// ---------- Map ----------
let map,routeLine,radarLayer=null,radarOn=true;
function initMap(){
  // Touch screens: one finger scrolls the page past the map, two fingers move
  // and pinch it (F13). Full screen gives one-finger moving back. No + and −.
  const touch=window.matchMedia&&matchMedia('(pointer: coarse)').matches;
  map=L.map('map',{zoomControl:false,attributionControl:true,dragging:!touch});
  const chart=addChartLayers(map);   // tripmap.js (row 239: satellite up close; Satellite button)
  const whole=()=>map.fitBounds(routeLine.getBounds(),{padding:[20,20]});
  chart.addButton('Whole route',whole);
  if(touch){
    const hint=L.DomUtil.create('div','tm-hint',map.getContainer());
    hint.textContent='Use two fingers to move the map';
    let hintT=null;
    map.getContainer().addEventListener('touchmove',e=>{
      if(e.touches.length!==1||map.dragging.enabled())return;
      hint.classList.add('show');clearTimeout(hintT);hintT=setTimeout(()=>hint.classList.remove('show'),1200);
    },{passive:true});
  }
  routeLine=L.polyline(RT.track.map(p=>[p.lat,p.lon]),   // RT: active-route.js (row 9)
   {color:'#5cc8ff',weight:3,dashArray:'6 6'}).addTo(map);
  legGroup=L.layerGroup().addTo(map);
  if(LEG_PICK)drawLegs(LEG_PICK);
  RT.wp.forEach((p,i)=>L.circleMarker([p.lat,p.lon],{radius:5,color:'#fff',weight:1,fillColor:p.ocean?'#f2b33d':'#5cc8ff',fillOpacity:1}).addTo(map).bindPopup(`<b>${esc(p.name)}</b><br>${Math.round(RT.cum[i])} nm from ${RT.abaco?'the inlet':'the start'}`));
  map.fitBounds(routeLine.getBounds(),{padding:[20,20]});
  $('fullBtn').onclick=()=>{const on=document.body.classList.toggle('mapfull');$('fullBtn').textContent=on?'✕ Close':'⛶ Full screen';
    if(touch)on?map.dragging.enable():map.dragging.disable();
    setTimeout(()=>{map.invalidateSize();if(on)whole();},150);};
  $('radarBtn').onclick=()=>{radarOn=!radarOn;$('radarBtn').textContent=radarOn?'Radar on':'Radar off';if(radarLayer){radarOn?radarLayer.addTo(map):map.removeLayer(radarLayer);}};
  loadRadar();setInterval(loadRadar,10*60e3);
}
// ---------- The route coloured by leg (Batch 7) ----------
// Each leg between two route points takes the colour of the picked departure's forecast at the
// hours the boat passes its ends, against the captain's limits (TripMath.legLevels: the GO call's
// own rules). Light and Dark: green within the limits, amber crossable not comfortable, red (also
// dashed) over a limit. Night: all red, told apart by the line (solid, dotted, dashed); see the
// .leg rules in css/app.css and css/look.css. With no departure or no forecast: the plain route.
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
  const lv=o&&o.rows?TripMath.legLevels(o.rows):[];
  const show=lv.some(l=>l!=='none');
  if(show&&map.hasLayer(routeLine))map.removeLayer(routeLine);
  if(!show){if(!map.hasLayer(routeLine))routeLine.addTo(map);$('mapCard').classList.remove('legs');return;}
  const idx=legTrackIdx(),T=RT.track;
  lv.forEach((l,i)=>{
    const pts=T.slice(idx[i],idx[i+1]+1).map(p=>[p.lat,p.lon]);
    if(pts.length<2)pts.push([RT.wp[i+1].lat,RT.wp[i+1].lon]);
    L.polyline(pts,{className:'leg leg-'+l,interactive:false,weight:5,lineCap:'round'}).addTo(legGroup);
  });
  $('mapCard').classList.add('legs');
}
let radarFrames=[],radarIdx=0,radarTimer=null,radarLayers=[];
async function loadRadar(){
  try{const j=await getJSON('https://api.rainviewer.com/public/weather-maps.json');
    const frames=(j.radar&&j.radar.past||[]).slice(-6);if(!frames.length)throw 0;
    radarLayers.forEach(l=>map.removeLayer(l));
    radarLayers=frames.map(f=>L.tileLayer(`${j.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`,{opacity:0,maxNativeZoom:7,maxZoom:15,attribution:'Radar ©\uFE0E RainViewer'}));
    radarLayers.forEach(l=>l.addTo(map));radarFrames=frames;radarIdx=frames.length-1;
    clearInterval(radarTimer);
    const show=()=>{radarLayers.forEach((l,i)=>l.setOpacity(radarOn&&i===radarIdx?0.6:0));radarLayer=radarLayers[radarIdx];$('radarTime').textContent='Radar '+fmtT(new Date(radarFrames[radarIdx].time*1000))+(radarIdx===radarFrames.length-1?' (latest)':'');};
    show();radarTimer=setInterval(()=>{radarIdx=(radarIdx+1)%radarFrames.length;show();},900);
  }catch(e){$('radarTime').textContent='Radar unavailable right now';}
}

// ---------- GPX ----------
function gpx(){
  const pts=RT.track.map((p,i)=>`  <rtept lat="${p.lat}" lon="${p.lon}"><name>GNO${String(i+1).padStart(3,'0')}</name></rtept>`).join('\n');
  const wps=RT.wp.map(p=>`<wpt lat="${p.lat}" lon="${p.lon}"><name>${esc(p.name)}</name></wpt>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Crossing" xmlns="http://www.topografix.com/GPX/1/1">\n${wps}\n<rte><name>${esc(RT.orig)} to ${esc(RT.dest)}</name>\n${pts}\n</rte>\n</gpx>\n`;
}
$('gpxBtn').onclick=()=>{const b=new Blob([gpx()],{type:'application/gpx+xml'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=RT.abaco?'PBI-to-Green-Turtle.gpx':'my-route.gpx';document.body.appendChild(a);a.click();a.remove();};

