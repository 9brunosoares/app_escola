import {mkdir,cp,copyFile,readFile,writeFile} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
for(const file of ['index.html','icon.svg','manifest.webmanifest','sw.js'])await copyFile(file,'dist/'+file);
await cp('src','dist/src',{recursive:true});
await mkdir('dist/vendor/highs',{recursive:true});
await mkdir('vendor/highs',{recursive:true});
for(const file of ['highs.mjs','highs.wasm']){await copyFile('node_modules/highs/build/'+file,'vendor/highs/'+file);await copyFile('vendor/highs/'+file,'dist/vendor/highs/'+file);}
await copyFile('node_modules/highs/LICENSE','dist/vendor/highs/LICENSE');
await mkdir('data',{recursive:true});await mkdir('dist/data',{recursive:true});
// Public preview uses fictitious data. Real staff data stays on the organizer's device.
const {demoPlan}=await import('../src/demo.js');
const initial=JSON.stringify(demoPlan());await writeFile('data/initial.json',initial);await writeFile('dist/data/initial.json',initial);
console.log('Aplicativo preparado em dist/');
