const NS='http://www.w3.org/2000/svg';
export function svg(tag,attrs={},text=''){
 const node=document.createElementNS(NS,tag);
 for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
 node.textContent=text;return node;
}
const files=await Promise.all(['atlas','world','density'].map(async name=>{
 const response=await fetch('/maps/'+name+'.json');if(!response.ok)throw Error('Atlas indisponible');return response.json();
}));
export const [atlas,countries,density]=files;
export const names={paris:'Paris · Champ-de-Mars',photo:'Paris · Vue aérienne',city:'Paris et sa proche banlieue',relief:'Haute-Savoie · Aiguilles Rouges',world:'Planisphère',density:'Monde · Densité en 2022'};
export const colors=['#d8eee5','#74b4a4','#165d5a','#c7c7c7'], other=['#ca87aa','#83b45c','#f1be60','#c7c7c7'];
export function isWorld(id){return id==='world'||id==='density';}
export function project(x,y,projection){
 const rad=Math.PI/180, lat=Math.max(-84,Math.min(84,y));
 if(projection==='mercator')return [(x+180)*1.5,135-54*Math.log(Math.tan(Math.PI/4+lat*rad/2))];
 if(projection==='equal')return [(x+180)*1.5,135-135*Math.sin(y*rad)];
 return [(x+180)*1.5,(90-y)*1.5];
}
const paths=new Map();
function countryPath(c,projection){
 const key=c.id+c.name+projection;
 if(!paths.has(key))paths.set(key,c.rings.map(poly=>poly.map(ring=>ring.map(([x,y],i)=>(i?'L':'M')+project(x,y,projection).map(v=>v.toFixed(1)).join(' ')).join('')+'Z').join('')).join(''));
 return paths.get(key);
}
export function textAt(parent,p,text,size=12){
 parent.append(svg('text',{x:p[0],y:p[1],fill:'#173a48','font-size':size,'font-family':'system-ui','font-weight':650,stroke:'white','stroke-width':2.7,'paint-order':'stroke'},text));
}
export function pathMark(root,points,{area=false,dash=false,color='#c34028',anchors=true}={}){
 if(points.length>1)root.append(svg(area?'polygon':'polyline',{points:points.join(' '),fill:area?'#20a58155':'none',stroke:color,'stroke-width':4,'stroke-linejoin':'round','stroke-dasharray':dash?'6 4':''}));
 if(anchors)points.forEach(([cx,cy])=>root.append(svg('circle',{cx,cy,r:5.5,fill:color,stroke:'white','stroke-width':2})));
}
export function groundWidth(id){const m=atlas.extracts[id];return (m.bbox[2]-m.bbox[0])*Math.cos(m.lat*Math.PI/180);}
export function baseMap(id,{projection='plain',palette=colors,selected,grid=false}={}){
 const world=isWorld(id), height=world?270:540;
 const root=svg('svg',{viewBox:'0 0 540 '+height,width:540,height,role:'img','aria-label':names[id]});
 if(!world){root.append(svg('image',{href:'/maps/'+id+'.jpg',width:540,height:540}));return root;}
 root.append(svg('rect',{width:540,height,fill:'#e1eff1'}));
 for(const c of countries){
 const value=density[c.id],bin=value==null?3:value<25?0:value<100?1:2;
 root.append(svg('path',{d:countryPath(c,projection),'data-country':c.id,'fill-rule':'evenodd',fill:selected===c.id?'#e5a44b':id==='density'?palette[bin]:'#ebebdb',stroke:'#7d9290','stroke-width':.48}));
 }
 if(grid){
 for(let x=-150;x<=150;x+=30){const px=project(x,0)[0];root.append(svg('line',{x1:px,x2:px,y1:0,y2:270,stroke:'#496c7a','stroke-width':.65}));textAt(root,[px+1,119],x===0?'0°':Math.abs(x)+'°'+(x>0?'E':'O'),7.5);}
 for(let y=-60;y<=60;y+=30){const py=project(0,y)[1];root.append(svg('line',{x1:0,x2:540,y1:py,y2:py,stroke:'#496c7a','stroke-width':.65}));textAt(root,[2,py-2],y===0?'Équateur':Math.abs(y)+'°'+(y>0?'N':'S'),9);}
 }return root;
}
export function credit(id){return isWorld(id)?'Contours : Natural Earth 1:110 M, v5.1.2'+(id==='density'?' · Densité : Banque mondiale, 2022':''):'© IGN · '+(id==='photo'?'Photographies aériennes':'Plan IGN')+' · Extrait du '+atlas.retrieved.split('-').reverse().join('/');}

