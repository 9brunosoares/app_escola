import loadHighs from '../vendor/highs/highs.mjs';
import {solveInBrowser} from './browser-solver.js';
self.onmessage=async({data})=>{
  try{
    const load=()=>loadHighs({locateFile:name=>new URL('../vendor/highs/'+name,import.meta.url).href});
    const result=await solveInBrowser(data.plan,data.options,load,minutes=>postMessage({status:'progress',minutes}));
    postMessage({status:'done',result});
  }catch(error){
    postMessage({status:'error',error:error.message});
  }
};
