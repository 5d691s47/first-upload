import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(fileURLToPath(new URL('../public/',import.meta.url)));
const html=fileURLToPath(new URL('../app/studio.html',import.meta.url));
const types={'.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
http.createServer(async(req,res)=>{
 try{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(pathname.startsWith('/api/')){res.writeHead(503,{'Content-Type':'application/json'}).end(JSON.stringify({error:'화면 미리보기에서는 친구 저장소를 연결하지 않아요. 배포된 사이트에서 확인해 주세요.'}));return;}
  const file=pathname==='/'?html:path.resolve(root,'.'+pathname);
  if(file!==html&&!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  res.writeHead(200,{'Content-Type':file===html?'text/html; charset=utf-8':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(await readFile(file));
 }catch{res.writeHead(404).end();}
}).listen(4176,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:4176'));
