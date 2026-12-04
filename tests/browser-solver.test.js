import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import load from 'highs';
import {createWorkspace, validateWorkspace} from '../src/model.js';
import {solveInBrowser} from '../src/browser-solver.js';
import {analyzeSchedule, prepareGeneration} from '../src/generation-model.js';
import {windowImpact} from '../src/week-view.js';
import {openReferenceProposal} from '../src/reference-proposal.js';
import {homePage} from '../src/experience.js';
function fixture(){
  const names=['ALICE','BEATRIZ','CARLA'],cells=[['6A','','6B'],['6B','6A','6A'],['','6B','']];
  return createWorkspace({schemaVersion:1,title:'Teste',sourcePeriod:'Dados fictícios',demo:true,sources:[],legend:[],pending:[],shifts:[{id:'morning',label:'Manhã',slots:3,timing:{start:'07:00',duration:45,breakAfter:0,breakMinutes:0},teachers:names.map((label,i)=>({id:`teacher-${i}`,label,cells:Array.from({length:5},(_,d)=>d===0?cells[i]:Array(3).fill('')),availability:Array.from({length:5},(_,d)=>Array(3).fill(d===0))}))}]}).draft;
}

test('motor WebAssembly reduz janelas e respeita indisponibilidade',async()=>{const p=fixture();const r=await solveInBrowser(p,{seconds:2},load);assert.equal(r.after.gapMinutes,0);p.shifts[0].teachers[0].availability[0][0]=false;const s=await solveInBrowser(p,{seconds:2},load);assert.ok(s.plan);assert.equal(s.plan.shifts[0].teachers[0].cells[0][0],'');});

test('HL mantém a posição reservada e fica fora da presença e da espera',()=>{
  const plan=fixture();
  const teacher=plan.shifts[0].teachers[0];
  teacher.cells[0]=['6A','','HL'];
  assert.equal(analyzeSchedule(plan).people.find(p=>p.personId===teacher.personId).gapMinutes,0);
  teacher.cells[0]=['HA','HL','6B'];
  assert.equal(analyzeSchedule(plan).people.find(p=>p.personId===teacher.personId).gapMinutes,0);
});

test('limites de chegada respeitam o início real de cada turma',()=>{
  const plan=fixture();
  const shift=plan.shifts[0],teacher=shift.teachers[0];
  teacher.cells[0][0]='4A';
  plan.teachingLoads=undefined;
  plan.classCoverage=undefined;
  shift.fundamentalOneTiming={...shift.timing,start:'07:20'};
  teacher.hours=[{start:'07:10',end:''},null,null,null,null];
  const problem=prepareGeneration(plan);
  const bucket=problem.buckets.find(b=>b.className==='4A'&&b.teacherIds.includes(teacher.id));
  assert.ok(bucket.placements.find(p=>p.day===0&&p.start===0));
  assert.equal(problem.baselineFeasible,true);
});

test('motor impede três aulas da mesma matéria no mesmo dia',async()=>{
  const plan=fixture();
  for(const row of plan.teachingLoads.filter(row=>row.className==='6A'))row.subject='Matemática';
  assert.equal((await solveInBrowser(plan,{seconds:2},load)).status,'infeasible');
});

test('motor não reserva a quadra para duas turmas ao mesmo tempo',async()=>{
  const plan=fixture();
  for(const row of plan.teachingLoads)row.space='Quadra';
  assert.equal((await solveInBrowser(plan,{seconds:2},load)).status,'infeasible');
});

test('proteção individual limita a espera de cada professor',async()=>{
  const plan=fixture();
  const result=await solveInBrowser(plan,{seconds:2,protectTeachers:true},load);
  assert.ok(result.plan);
  for(const person of result.after.people){
    assert.ok(person.gapMinutes<=result.before.people.find(p=>p.personId===person.personId).gapMinutes);
  }
});

test('referência aproveita uma solução inicial auditada e melhora a espera',async()=>{
  const read=name=>JSON.parse(readFileSync(new URL('../src/'+name,import.meta.url),'utf8'));
  const {draft}=createWorkspace(read('school-seed.json'));
  const {placements}=read('school-incumbent.json');
  const result=await solveInBrowser(draft,{seconds:1,protectTeachers:true,initialPlacements:placements},load);
  assert.equal(result.before.gapMinutes,730);
  assert.ok(result.after.gapMinutes<=60);
  assert.deepEqual(windowImpact(result.before),{affected:4,longWindows:4,longest:200});
  assert.deepEqual(windowImpact(result.after),{affected:0,longWindows:0,longest:20});
});

test('abertura apresenta a proposta conferida e preserva rascunhos editados',()=>{
  const read=name=>JSON.parse(readFileSync(new URL('../src/'+name,import.meta.url),'utf8'));
  const workspace=createWorkspace(read('school-seed.json'));
  const initial=read('school-incumbent.json');
  const published=openReferenceProposal(workspace,initial);
  assert.equal(published.generationReport.source,'published-reference');
  assert.equal(published.generationReport.after.gapMinutes,60);
  assert.match(homePage(published),/Janelas de espera<\/dt>\s*<dd><strong>0<\/strong>/);
  assert.match(homePage(workspace),/Janelas de espera<\/dt>\s*<dd><strong>4<\/strong>/);
  assert.match(homePage(workspace),/Maior período de espera<\/dt>\s*<dd><strong>3h20<\/strong>/);
  assert.equal(published.baseline,workspace.baseline);
  const reopened=validateWorkspace(JSON.parse(JSON.stringify(published)));
  assert.equal(reopened.generationReport.signature,JSON.stringify(reopened.draft));
  const edited=structuredClone(workspace);
  edited.draft.shifts[0].teachers[0].availability[0][0]=!edited.draft.shifts[0].teachers[0].availability[0][0];
  assert.equal(openReferenceProposal(edited,initial),edited);
  const restored={...published,draft:published.baseline,generationReport:undefined};
  assert.equal(openReferenceProposal(restored,initial),restored);
  assert.equal(openReferenceProposal(workspace,{version:1,placements:{}}),workspace);
});

test('a janela longa passa de 60 minutos consecutivos e conta cada pessoa uma vez',()=>{
  const day=(...minutes)=>({windows:minutes.map(value=>({minutes:value}))});
  const metrics={people:[
    {days:[day(60)]},
    {days:[day(40,40)]},
    {days:[day(61),day(90)]}
  ]};
  assert.deepEqual(windowImpact(metrics),{affected:1,longWindows:2,longest:90});
});
