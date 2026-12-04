import loadHighs from '../vendor/highs/highs.mjs';
import {solveInBrowser} from './browser-solver.js';
self.onmessage=async({data})=>{
  try{
    const load=()=>loadHighs({locateFile:name=>new URL('../vendor/highs/'+name,import.meta.url).href});
    const options={...data.options};
    if(data.plan.seedVersion==='school-2026-v2'){
      try{
        const response=await fetch(new URL('./school-incumbent.json',import.meta.url),{signal:AbortSignal.timeout(3000)});
        if(response.ok){
          const initial=await response.json();
          if(initial.version===1)options.initialPlacements=initial.placements;
        }
      }catch{/* The reference start is optional. */}
    }
    const result=await solveInBrowser(data.plan,options,load,minutes=>postMessage({status:'progress',minutes}));
    postMessage({status:'done',result});
  }catch(error){
    postMessage({status:'error',error:error.message});
  }
};
