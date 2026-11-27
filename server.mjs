import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import { validatePlan } from './src/model.js';
import { normalizeIdentities } from './src/identities.js';
import { getJob, startJob, cancelJob, cancelAllJobs } from './solver/jobs.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.argv.find(arg=>arg.startsWith('--port='))?.slice(7)||process.env.PORT||4173);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Porta inválida.');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.mjs':'text/javascript', '.wasm':'application/wasm', '.json':'application/json' };
const publicFiles = new Set(['/index.html', '/icon.svg', '/manifest.webmanifest', '/sw.js']);
export const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if(pathname.startsWith('/api/generator/')){
      const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
      if(req.method==='POST'&&req.headers.origin&&!['http://127.0.0.1:'+port,'http://localhost:'+port].includes(req.headers.origin)){reply(403,{error:'Origem não autorizada.'});return;}
      if(pathname==='/api/generator/jobs'&&req.method==='POST'){
        const chunks=[];let bytes=0;for await(const chunk of req){bytes+=chunk.byteLength;if(bytes>2*1024*1024){reply(413,{error:'Planejamento maior que 2 MB.'});return;}chunks.push(chunk);}
        const payload=JSON.parse(Buffer.concat(chunks).toString('utf8')),plan=normalizeIdentities(validatePlan(payload.plan));
        if(plan.shifts.reduce((n,s)=>n+s.teachers.length*s.slots*5,0)>20000){reply(400,{error:'O planejamento excede o tamanho suportado nesta versão.'});return;}
        reply(202,startJob(plan,payload.options));return;
      }
      const match=pathname.match(/^\/api\/generator\/jobs\/([\da-f-]+)(\/cancel)?$/);
      if(match){
        const result=match[2]&&req.method==='POST'?cancelJob(match[1]):req.method==='GET'&&!match[2]?getJob(match[1]):null;
        reply(result?200:404,result||{error:'Geração não encontrada.'});return;
      }
      reply(405,{error:'Operação não permitida.'});return;
    }
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
    let file;
    if (pathname === '/api/source') {
      file = resolve(root, '.private', 'horarios-iniciais.json');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    } else {
      const route = pathname === '/' ? '/index.html' : pathname;
      file = resolve(root, '.' + route);
      const sourceRoot = resolve(root, 'src') + sep;
      if (!publicFiles.has(route) && !(['src','vendor','data'].some(dir=>file.startsWith(resolve(root,dir)+sep)) && ['.js','.mjs','.wasm','.json','.css'].includes(extname(file)))) { res.writeHead(404).end(); return; }
      res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream');
    }
    const body = await readFile(file);
    res.writeHead(200); res.end(req.method === 'HEAD' ? undefined : body);
  } catch (error) {
    res.writeHead(error.status || (error.code === 'ENOENT' ? 404 : 400),{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify({error:error.message||'Não foi possível concluir a operação.'}));
  }
});
server.listen(port, '127.0.0.1', () => console.log(`Horários da escola: http://127.0.0.1:${port}`));
process.on('SIGINT',()=>{cancelAllJobs();server.close(()=>process.exit(0));});
process.on('SIGTERM',()=>{cancelAllJobs();server.close(()=>process.exit(0));});
