// Download classroom extracts once. The course itself only reads local files.
import {writeFile} from 'node:fs/promises';
const out=name=>new URL('./maps/'+name,import.meta.url);
const R=6378137, rad=Math.PI/180;
const extracts={paris:[2.2956,48.8575,1480], city:[2.32,48.863,9800], relief:[6.886,45.981,3500]};
const atlas={};
for(const [name,[lon,lat,r]] of Object.entries(extracts)){
 const x=R*lon*rad,y=R*Math.log(Math.tan(Math.PI/4+lat*rad/2));
 for(const photo of (name==='paris'?[false,true]:[false])){
 const id=photo?'photo':name, bbox=[x-r,y-r,x+r,y+r],layer=photo?'ORTHOIMAGERY.ORTHOPHOTOS':'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2';
 const query=new URLSearchParams({SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetMap',LAYERS:layer,STYLES:'',CRS:'EPSG:3857',BBOX:bbox.join(','),WIDTH:'1024',HEIGHT:'1024',FORMAT:'image/jpeg'});
 const url='https://data.geopf.fr/wms-r?'+query;
 const res=await fetch(url);if(!res.ok||!res.headers.get('content-type')?.includes('image'))throw Error(await res.text());
 await writeFile(out(id+'.jpg'),Buffer.from(await res.arrayBuffer()));
 atlas[id]={bbox,lat,source:layer,url};
 }}
const source='https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_admin_0_countries.geojson';
const response=await fetch(source);if(!response.ok)throw Error(response.status);
const world=await response.json();
const countries=world.features.map(({properties:p,geometry:g})=>({name:p.NAME_FR,id:p.ADM0_A3,pop:p.POP_EST,year:p.POP_YEAR,rings:(g.type==='Polygon'?[g.coordinates]:g.coordinates).map(poly=>poly.map(ring=>ring.map(([x,y])=>[+x.toFixed(2),+y.toFixed(2)])))}));
await writeFile(out('world.json'),JSON.stringify(countries));await writeFile(out('atlas.json'),JSON.stringify({extracts:atlas,worldSource:source,retrieved:new Date().toISOString().slice(0,10)},null,2));
