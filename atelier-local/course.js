import {lessons,modules,tower,bridge,northBank,southBank} from './curriculum.js';
import {atlas,countries,density,names,colors,other,isWorld,baseMap,groundWidth,credit,svg,textAt,pathMark} from './atlas.js';
const $=id=>document.getElementById(id), key='dromap-atlas-2026-v2';
const fresh=()=>({points:[],answer:null,country:'',done:false,stage:0,texts:['','','']});
let saved={};try{saved=JSON.parse(localStorage.getItem(key))||{};}catch{}
let index=Number.isInteger(saved.index)&&lessons[saved.index]?saved.index:0;
const records=lessons.map((_,i)=>({...fresh(),...saved.records?.[i]}));
const current=()=>lessons[index], record=()=>records[index], exercise=()=>current().exercise;
function persist(){try{localStorage.setItem(key,JSON.stringify({index,records}));}catch{}}
const projectSteps=[
 {mode:'point',targets:[tower],tolerance:18,task:'Place le monument que ton visiteur doit retrouver.'},
 {mode:'line',targets:[northBank,southBank],tolerance:14,task:'Trace la traversée du pont depuis le Trocadéro vers la tour Eiffel.'},
 {mode:'compose',task:'Donne un titre à ta carte et rédige un libellé pour chacun de tes deux signes. Relis le résultat avant de terminer.'}
];
const step=()=>exercise().mode==='project'?projectSteps[record().stage]:exercise();
const tools={point:'Placer un point',line:'Tracer une ligne',measure:'Mesurer un segment',area:'Dessiner un polygone',inspect:'Interroger un pays',compose:'Composer la feuille',layers:'Afficher un calque',projection:'Projeter le monde',palette:'Appliquer une palette',legend:'Nommer la légende',title:'Titrer la carte',circles:'Régler les symboles',base:'Choisir un fond',imagery:'Comparer les fonds',extent:'Cadrer la carte',generalise:'Changer d’échelle',vectors:'Sélectionner un objet'};
const map=L.map('map',{crs:L.CRS.Simple,attributionControl:false,zoomControl:false,dragging:false,touchZoom:false,doubleClickZoom:false,scrollWheelZoom:false,keyboard:false,boxZoom:false,zoomSnap:0,minZoom:-8,maxZoom:4});
let overlay, sheet, sheetId, sheetHeight, cursor=null;
function fit(){map.invalidateSize();map.fitBounds([[0,0],[sheetHeight||540,540]],{animate:false});}
new ResizeObserver(fit).observe($('map'));
function displayId(){
 const a=record().answer,m=step().mode;
 if(m==='base')return a===1?'paris':'photo';
 if(m==='imagery')return a===0?'paris':'photo';
 if(m==='extent')return a===1?'paris':'city';
 if(m==='generalise')return a===1?'city':'paris';
 return current().map;
}
function ring(root,[cx,cy],r=10){root.append(svg('circle',{cx,cy,r,fill:'none',stroke:'#923e22','stroke-width':2,'stroke-dasharray':'4 2'}));}
function annotate(root,id){
 const l=current(),e=step(),r=record(),v=l.visual,m=e.mode,a=r.answer;
 if(v==='grid'){
  for(const z of [180,360])root.append(svg('path',{d:'M'+z+' 0v540 M0 '+z+'h540',stroke:'#485a78','stroke-width':2}));
  ['A','B','C'].forEach((s,i)=>{textAt(root,[90+i*180,28],s,23);textAt(root,[8,90+i*180],String(i+1),23);});
 }
 if(v==='frame')ring(root,l.focus,24);
 if(v==='orientation'){ring(root,tower);ring(root,[98,100]);}
 if(v==='distance'){pathMark(root,[tower,bridge],{dash:true});}
 if(v==='anchors')e.targets.forEach(p=>ring(root,p,9));
 if(m==='layers'||m==='vectors'){
  if(m==='vectors'||a!==0)pathMark(root,[northBank,southBank],{anchors:m==='vectors'&&a===1});
  if(m==='layers'&&a!==1)pathMark(root,[tower]);
 }
 if(m==='circles'){
  [[153,150,5],[460,168,[10,20,5][a]||5]].forEach(([cx,cy,rad],i)=>{root.append(svg('circle',{cx,cy,r:rad,fill:'#bc613caa',stroke:'#903813'}));textAt(root,[cx+4,cy+25],i?'4 relevés':'1 relevé',10);});
 }
 if(exercise().mode==='project'){
  if(r.pin)pathMark(root,[r.pin]);
  if(r.route)pathMark(root,r.route);
 }
 if(r.points.length)pathMark(root,r.points,{area:m==='area',anchors:true});
 if(cursor)ring(root,cursor,7);
 if(!isWorld(id)){
  const metres=id==='city'?2000:id==='relief'?500:200,len=540*metres/groundWidth(id);
  root.append(svg('rect',{x:8,y:501,width:len+16,height:32,fill:'#fffc'}));
  root.append(svg('path',{d:'M16 521v5h'+len+'v-5',fill:'none',stroke:'#193e4b','stroke-width':2}));
  textAt(root,[17,519],metres===2000?'2 km':metres+' m',13);
  textAt(root,[508,27],'↑ N',14);
 }
}
function makeSheet(){
 const r=record(),m=step().mode,id=displayId();
 const root=baseMap(id,{projection:m==='projection'?(r.answer===1?'equal':'mercator'):'plain',palette:m==='palette'&&r.answer!==1?other:colors,selected:m==='inspect'?r.country:null,grid:current().visual==='graticule'});
 annotate(root,id);return root;
}
function legend(){
 const r=record(),m=step().mode,box=$('mapLegend');box.replaceChildren();
 if(sheetId==='density'){
 const title=document.createElement('b');title.textContent=m==='legend'&&r.answer!==null?step().choices[r.answer]:'Densité · hab./km² · 2022';box.append(title);
 ['< 25','25 à < 100','≥ 100','Indisponible'].forEach((label,i)=>{const item=document.createElement('span'),swatch=document.createElement('i');swatch.style.background=(m==='palette'&&r.answer!==1?other:colors)[i];item.append(swatch,label);box.append(item);});
 }else if(m==='title'&&r.answer!==null)box.textContent=step().choices[r.answer];
 if(m==='measure'&&r.points.length===2){const [a,b]=r.points;box.textContent='Segment mesuré : '+Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])*groundWidth(sheetId)/540)+' m';}
 if(m==='inspect'&&r.country){const c=countries.find(c=>c.id===r.country);box.append(document.createElement('br'),c.name+' · '+(density[c.id]==null?'Valeur indisponible':density[c.id].toLocaleString('fr-FR')+' hab./km² en 2022'));}
 if(m==='compose'){const [title,point,line]=r.texts;box.textContent=[title,point&&'● '+point,line&&'━ '+line].filter(Boolean).join(' · ');}
}
function paint(){
 sheetId=displayId();sheetHeight=isWorld(sheetId)?270:540;
 document.querySelector('.mapwrap').classList.toggle('wide',isWorld(sheetId));
 if(overlay)overlay.remove();sheet=makeSheet();
 overlay=L.svgOverlay(sheet,[[0,0],[sheetHeight,540]],{interactive:true}).addTo(map);
 sheet.style.pointerEvents='auto';sheet.addEventListener('click',e=>{
 if(step().mode!=='inspect'||record().done)return;
 const iso=e.target.closest('[data-country]')?.dataset.country;if(iso)inspect(iso);
 });
 fit();legend();$('mapName').textContent=names[sheetId];$('credit').textContent=credit(sheetId);
}
function inspect(iso){record().country=iso;const select=$('countries');if(select)select.value=iso;changed();}
function pick(p){
 const e=step(),r=record();if(r.done||!e.targets)return;
 if(e.targets.length===1)r.points=[p];else if(r.points.length<e.targets.length)r.points.push(p);
 else{$('feedback').textContent='Annule le dernier sommet pour le déplacer, ou vérifie ton tracé.';return;}
 changed();
}
map.on('click',ev=>pick([ev.latlng.lng,sheetHeight-ev.latlng.lat]));
$('map').onkeydown=ev=>{
 if(!step().targets||record().done)return;
 const deltas={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
 if(ev.key==='Enter'){ev.preventDefault();pick(cursor||[270,sheetHeight/2]);return;}
 if(!deltas[ev.key])return;ev.preventDefault();cursor||=[270,sheetHeight/2];
 const d=deltas[ev.key],speed=ev.shiftKey?16:4;cursor=[Math.max(0,Math.min(540,cursor[0]+d[0]*speed)),Math.max(0,Math.min(sheetHeight,cursor[1]+d[1]*speed))];paint();
};
function changed(){persist();$('feedback').textContent='';paint();buttons();}
function setControls(){
 const box=$('controls'),e=step(),r=record();box.replaceChildren();
 if(e.choices){
 const group=document.createElement('div');group.className='choices';group.setAttribute('role','group');group.setAttribute('aria-label',e.task);
 e.choices.forEach((label,i)=>{const b=document.createElement('button');b.textContent=label;b.setAttribute('aria-pressed',String(r.answer===i));b.disabled=r.done;b.onclick=()=>{r.answer=i;for(const el of group.children)el.setAttribute('aria-pressed',String(el===b));changed();};group.append(b);});box.append(group);
 }
 if(e.mode==='inspect'){
 const select=document.createElement('select');select.id='countries';select.setAttribute('aria-label','Pays à inspecter');select.add(new Option('Choisir un pays sur la carte ou dans la liste',''));
 [...countries].sort((a,b)=>a.name.localeCompare(b.name,'fr')).forEach(c=>select.add(new Option(c.name,c.id)));
 select.value=r.country;select.disabled=r.done;select.onchange=()=>{if(select.value)inspect(select.value);};box.append(select);
 }
 if(e.mode==='compose'){
 ['Titre de la carte','Légende du point','Légende de la ligne'].forEach((name,i)=>{const label=document.createElement('label');label.textContent=name;const input=document.createElement('input');input.maxLength=90;input.value=r.texts[i];input.disabled=r.done;input.oninput=()=>{r.texts[i]=input.value;persist();legend();$('feedback').textContent='';buttons();};label.append(input);box.append(label);});
 }
 if(e.targets){const desc=document.createElement('small');desc.textContent='Clic sur la carte, ou flèches puis Entrée au clavier.';box.append(desc);}
}
function sample(){
 const l=current(),id=l.map,root=baseMap(id,{grid:l.visual==='graticule'});
 if(l.focus&&!isWorld(id)){
 const width= l.visual==='orientation'?300:200;const [x,y]=l.focus;root.setAttribute('viewBox',[Math.max(0,Math.min(540-width,x-width/2)),Math.max(0,Math.min(540-width,y-width/2)),width,width].join(' '));
 }
 if(l.visual==='distance')pathMark(root,[tower,bridge],{dash:true});
 if(l.visual==='anchors')l.exercise.targets.forEach(p=>ring(root,p,6));
 if(l.visual==='frame')ring(root,l.focus,24);
 $('sample').replaceChildren(root);$('caption').textContent=l.example;
}
function navigation(){
 const nav=$('lessons');nav.replaceChildren();const group=Math.floor(index/4);
 modules.forEach((title,g)=>{const fold=document.createElement('details');fold.open=g===group;
 const summary=document.createElement('summary');summary.textContent=(g+1)+'. '+title;fold.append(summary);
 lessons.slice(g*4,g*4+4).forEach((l,k)=>{const i=g*4+k,b=document.createElement('button');b.className='navbtn';b.textContent=(records[i].done?'✓  ':'')+l.title;if(index===i)b.setAttribute('aria-current','step');b.onclick=()=>go(i);fold.append(b);});nav.append(fold);});
 const done=records.filter(r=>r.done).length;$('count').textContent=done+' / '+lessons.length;$('bar').style.width=done/lessons.length*100+'%';
}
function buttons(){
 const r=record();$('check').textContent=r.done?(index===lessons.length-1?'Revenir au début':'Leçon suivante'):'Vérifier';
 $('undo').textContent=r.done?'Refaire':'Annuler';
 $('undo').disabled=!r.done&&!r.points.length&&r.answer===null&&!r.country&&!r.texts.some(Boolean)&&!r.stage;
 $('download').hidden=!(r.done&&exercise().mode==='project');
}
function render(){
 const l=current(),r=record(),e=step();cursor=null;navigation();
 $('chapter').textContent='CHAPITRE '+(Math.floor(index/4)+1)+' · LEÇON '+(index+1)+' / '+lessons.length;
 $('title').textContent=l.title;$('explanation').textContent=l.paper;$('hint').open=false;$('hint').querySelector('p').textContent=l.exercise.help;
 $('tool').textContent=tools[e.mode]||'Interpréter la carte';$('instruction').textContent=e.task;
 $('feedback').textContent=r.done?'À retenir · '+l.keep:'';
 sample();setControls();paint();buttons();
}
function go(i){index=i;persist();render();$('title').focus({preventScroll:true});$('parcours').scrollIntoView({block:'start'});}
function matches(p,t,r){return p&&Math.hypot(p[0]-t[0],p[1]-t[1])<=r;}
function valid(){
 const e=step(),r=record(),p=r.points;if(e.choices)return r.answer===e.correct;
 if(e.mode==='inspect')return r.country===e.country;
 if(e.mode==='compose')return r.texts.every(t=>t.trim().length>=3)&&new Set(r.texts.map(t=>t.trim().toLowerCase())).size===3;
 if(p.length!==e.targets.length)return false;
 if(e.mode==='area')return e.targets.some((_,s)=>[1,-1].some(d=>p.every((v,i)=>matches(v,e.targets[(s+i*d+4)%4],e.tolerance))));
 return e.targets.every((t,i)=>matches(p[i],t,e.tolerance));
}
$('check').onclick=()=>{
 const r=record();if(r.done){go((index+1)%lessons.length);return;}
 if(!valid()){$('feedback').textContent=step().mode==='compose'?'Renseigne trois textes distincts pour le titre et les deux signes.':exercise().help;return;}
 if(exercise().mode==='project'&&r.stage<2){if(r.stage===0)r.pin=r.points[0];else r.route=r.points.slice();r.points=[];r.stage++;}
 else r.done=true;
 persist();render();
};
$('undo').onclick=()=>{
 const r=record();if(r.done)records[index]=fresh();
 else if(r.points.length)r.points.pop();else if(r.answer!==null)r.answer=null;else if(r.country)r.country='';
 else if(r.texts.some(Boolean))r.texts[r.texts.findLastIndex(Boolean)]='';
 else if(r.stage){r.stage--;if(r.stage===1){r.points=r.route;r.route=null;}else{r.points=[r.pin];r.pin=null;}}
 persist();render();
};
$('expand').onclick=()=>{$('largeMap').replaceChildren(sheet.cloneNode(true));$('largeTitle').textContent=names[sheetId];$('largeCredit').textContent=credit(sheetId);$('large').showModal();};$('close').onclick=()=>$('large').close();
$('download').onclick=async()=>{
 try{
 const r=record(),root=svg('svg',{viewBox:'0 0 620 780',width:620,height:780});
 root.append(svg('rect',{width:620,height:780,fill:'white'}));
 const image=await(await fetch('/maps/paris.jpg')).blob(),reader=new FileReader();
 const href=await new Promise((res,rej)=>{reader.onload=()=>res(reader.result);reader.onerror=rej;reader.readAsDataURL(image);});
 const drawing=sheet.cloneNode(true);drawing.setAttribute('x',40);drawing.setAttribute('y',75);drawing.querySelector('image').setAttribute('href',href);root.append(drawing);
 function writeLine(y,value,size){const node=svg('text',{x:40,y,'font-size':size,'font-family':'sans-serif',fill:'#123a59'},value);if(value.length*size*.55>535){node.setAttribute('textLength',535);node.setAttribute('lengthAdjust','spacingAndGlyphs');}root.append(node);}
 writeLine(42,r.texts[0],24);writeLine(653,'●  '+r.texts[1],18);writeLine(686,'━  '+r.texts[2],18);writeLine(740,credit('paris'),14);
 const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)],{type:'image/svg+xml'}));const link=document.createElement('a');link.href=url;link.download='Ma-carte-de-Paris.svg';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch{$('feedback').textContent='L’enregistrement a échoué. Réessaie depuis ce navigateur.';}
};
render();

