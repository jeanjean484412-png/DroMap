import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const port = Number(process.argv[2] || 4178);
const files = {
  '/': 'index.html', '/course.js': 'course.js', '/style.css': 'style.css',
  '/atlas.js': 'atlas.js', '/curriculum.js':'curriculum.js', '/logo.png': '../public/dromap-logo-mark-crop.png',
  '/leaflet.js': '../node_modules/leaflet/dist/leaflet.js',
  '/leaflet.css': '../node_modules/leaflet/dist/leaflet.css',
};
for (const file of ['atlas.json','world.json','density.json','paris.jpg','photo.jpg','city.jpg','relief.jpg']) files['/maps/'+file]='maps/'+file;
const types = { jpg:'image/jpeg', json:'application/json', html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png' };
http.createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (!Object.hasOwn(files,path)) { res.writeHead(404).end(); return; }
  const file = files[path];
  try {
    const data = await readFile(fileURLToPath(new URL(file, import.meta.url)));
    res.writeHead(200, {'Content-Type': types[file.split('.').pop()], 'Cache-Control':'no-store'}).end(data);
  } catch {
    res.writeHead(500).end('Ressource locale indisponible');
  }
}).listen(port, '127.0.0.1', () => console.log('Atelier DroMap : http://127.0.0.1:' + port));

