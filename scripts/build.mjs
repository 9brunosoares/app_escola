import {mkdir,cp,copyFile,readFile,writeFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const versionHash=createHash('sha256');
for(const name of (await readdir('src')).sort())versionHash.update(await readFile('src/'+name));
const release=versionHash.digest('hex').slice(0,12);
await mkdir('dist',{recursive:true});
for(const file of ['index.html','icon.svg','manifest.webmanifest','sw.js'])await copyFile(file,'dist/'+file);
await cp('src','dist/src',{recursive:true});
// A new release must load a consistent module graph, including cached clients.
for(const file of await readdir('dist/src'))if(file.endsWith('.js')){
  const path='dist/src/'+file;
  const source=await readFile(path,'utf8');
  await writeFile(path,source.replace(/(['"])(\.{1,2}\/[^'"?]+\.(?:js|json))\1/g,(_,quote,url)=>quote+url+'?v='+release+quote));
}
const html=await readFile('dist/index.html','utf8');
// A physical release-specific URL also distinguishes builds in mobile HTTP caches.
const cssFile = 'planejamento.' + release + '.css';
const styles = await Promise.all(['src/styles.css','src/premium.css'].map(path=>readFile(path,'utf8')));
await writeFile('dist/src/'+cssFile, styles.join('\n'));
const styleLink = '<link rel="stylesheet" href="./src/'+cssFile+'">';
await writeFile('dist/index.html',html
  .replace(/<link rel="stylesheet" href="\.\/src\/styles\.css">\s*<link rel="stylesheet" href="\.\/src\/premium\.css">/,styleLink)
  .replace('./src/entry.js','./src/entry.js?v='+release));

// An already cached index can start newer modules. Load their matching CSS
// before mounting the interactive UI, even when the old HTML points elsewhere.
const appPath = 'dist/src/app.js';
const styleGuard = `const releaseStyle = new URL('./${cssFile}',import.meta.url).href;
let sheet = [...document.querySelectorAll('link[rel="stylesheet"]')].find(link=>link.href===releaseStyle);
if (!sheet?.sheet) {
  await new Promise((resolve,reject)=>{
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = releaseStyle;
    link.onload = resolve;
    link.onerror = ()=>reject(Error('Não foi possível carregar o visual do aplicativo.'));
    document.head.append(link);
  });
}
`;
await writeFile(appPath, styleGuard + await readFile(appPath,'utf8'));
await mkdir('dist/vendor/highs',{recursive:true});
await mkdir('vendor/highs',{recursive:true});
for(const file of ['highs.mjs','highs.wasm']){await copyFile('node_modules/highs/build/'+file,'vendor/highs/'+file);await copyFile('vendor/highs/'+file,'dist/vendor/highs/'+file);}
await copyFile('node_modules/highs/LICENSE','dist/vendor/highs/LICENSE');
await mkdir('data',{recursive:true});await mkdir('dist/data',{recursive:true});
// Seed used for the school's initial planning workspace.
const initial=await readFile('src/school-seed.json','utf8');await writeFile('data/initial.json',initial);await writeFile('dist/data/initial.json',initial);
console.log('Aplicativo preparado em dist/');
