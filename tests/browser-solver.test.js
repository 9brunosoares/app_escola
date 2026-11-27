import test from 'node:test';
import assert from 'node:assert/strict';
import load from 'highs';
import {createWorkspace} from '../src/model.js';
import {solveInBrowser} from '../src/browser-solver.js';
function fixture(){
  const names=['ALICE','BEATRIZ','CARLA'],cells=[['6A','','6B'],['6B','6A','6A'],['','6B','']];
  return createWorkspace({schemaVersion:1,title:'Teste',sourcePeriod:'Dados fictícios',demo:true,sources:[],legend:[],pending:[],shifts:[{id:'morning',label:'Manhã',slots:3,timing:{start:'07:00',duration:45,breakAfter:0,breakMinutes:0},teachers:names.map((label,i)=>({id:`teacher-${i}`,label,cells:Array.from({length:5},(_,d)=>d===0?cells[i]:Array(3).fill('')),availability:Array.from({length:5},(_,d)=>Array(3).fill(d===0))}))}]}).draft;
}

test('motor WebAssembly reduz janelas e respeita indisponibilidade',async()=>{const p=fixture();const r=await solveInBrowser(p,{seconds:2},load);assert.equal(r.after.gapMinutes,0);p.shifts[0].teachers[0].availability[0][0]=false;const s=await solveInBrowser(p,{seconds:2},load);assert.ok(s.plan);assert.equal(s.plan.shifts[0].teachers[0].cells[0][0],'');});
