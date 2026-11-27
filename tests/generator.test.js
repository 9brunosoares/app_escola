import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { createWorkspace, validateWorkspace, validatePlan } from '../src/model.js';
import { prepareGeneration, analyzeSchedule, auditGeneration } from '../src/generation-model.js';
import { improveShift } from '../src/optimizer.js';
import { pythonExecutable, solverScript, projectRoot } from '../solver/runtime.mjs';

function fixture(){
  const names=['ALICE','BEATRIZ','CARLA'],cells=[['6A','','6B'],['6B','6A','6A'],['','6B','']];
  return createWorkspace({schemaVersion:1,title:'Teste',sourcePeriod:'Dados fictícios',demo:true,sources:[],legend:[],pending:[],shifts:[{id:'morning',label:'Manhã',slots:3,timing:{start:'07:00',duration:45,breakAfter:0,breakMinutes:0},teachers:names.map((label,i)=>({id:`teacher-${i}`,label,cells:Array.from({length:5},(_,d)=>d===0?cells[i]:Array(3).fill('')),availability:Array.from({length:5},(_,d)=>Array(3).fill(d===0))}))}]}).draft;
}
const installed=existsSync(resolve(projectRoot,'.private','python-lib','ortools'));
function solve(plan,options={}){
  const problem=prepareGeneration(plan,{seconds:2,...options});
  const run=spawnSync(pythonExecutable(),['-X','utf8',solverScript],{input:JSON.stringify(problem),encoding:'utf8',maxBuffer:10000000,timeout:15000});
  assert.equal(run.status,0,run.stderr||run.stdout);
  const result=JSON.parse(run.stdout.trim().split('\n').at(-1)).result;
  return {problem,result,audited:result.assignments?.length?auditGeneration(problem,result.assignments):null};
}
test('mede a espera por pessoa, desconta recreio e separa a opção entre turnos',()=>{
  const plan=fixture();plan.shifts[0].timing.breakAfter=1;plan.shifts[0].timing.breakMinutes=20;
  assert.equal(analyzeSchedule(plan).gapMinutes,45);
  const t=structuredClone(plan.shifts[0].teachers[0]);t.cells=Array.from({length:5},(_,d)=>d===0?['6A','','']:['','','']);
  plan.shifts=[{...plan.shifts[0],teachers:[t]},{...structuredClone(plan.shifts[0]),id:'night',timing:{start:'19:00',duration:45,breakAfter:0,breakMinutes:0},teachers:[{...structuredClone(t),id:'night-alice'}]}];
  // 07:45 to 19:00 is 675 minutes; the configured 20-minute recess is excluded.
  assert.equal(analyzeSchedule(plan).gapMinutes,0);assert.equal(analyzeSchedule(plan,{includeBetweenShifts:true}).gapMinutes,655);
});
test('identifica uma carga que não cobre a grade antes de iniciar o motor',()=>{
  const plan=fixture();plan.teachingLoads[0].lessons++;
  assert.ok(prepareGeneration(plan).issues.some(i=>i.kind==='coverage'));
});
test('permite cadastrar professor e carga no rascunho, preservando a referência',()=>{
  const baseline=fixture(),draft=structuredClone(baseline),shift=draft.shifts[0];
  shift.teachers.push({id:'new-teacher',label:'DANIELA',cells:Array.from({length:5},()=>Array(3).fill('')),availability:Array.from({length:5},()=>Array(3).fill(true))});
  assert.doesNotThrow(()=>validateWorkspace({version:1,baseline,draft}));
  draft.teachingLoads.push({id:'invalid',shiftId:shift.id,className:'6A',teacherIds:['not-a-teacher'],lessons:1});assert.throws(()=>validatePlan(draft));
});
test('reorganiza trocas simultâneas que a busca local não consegue resolver', {skip:!installed},()=>{
  const plan=fixture(),before=structuredClone(plan);assert.equal(improveShift(plan.shifts[0]).after,1);
  const {problem,result,audited}=solve(plan);
  assert.equal(result.status,'optimal');assert.equal(problem.before.gapMinutes,45);assert.equal(audited.after.gapMinutes,0);assert.equal(audited.after.windowCount,0);assert.deepEqual(plan,before);
  assert.throws(()=>auditGeneration(problem,[...result.assignments,result.assignments[0]]),/duplicou/);
});
test('mantém aulas fixadas e encontra o ótimo possível sob esses bloqueios', {skip:!installed},()=>{
  const plan=fixture();plan.shifts[0].teachers[0].locks=Array.from({length:5},(_,d)=>Array.from({length:3},(_,s)=>d===0&&(s===0||s===2)));
  const {result,audited}=solve(plan);assert.equal(result.status,'optimal');assert.equal(audited.after.gapMinutes,45);assert.equal(audited.plan.shifts[0].teachers[0].cells[0][0],'6A');assert.equal(audited.plan.shifts[0].teachers[0].cells[0][2],'6B');
});
test('recalcula quando uma posição antes ocupada fica indisponível', {skip:!installed},()=>{
  const plan=fixture();plan.shifts[0].teachers[0].availability[0][0]=false;
  const {problem,result,audited}=solve(plan);assert.equal(problem.baselineFeasible,false);assert.equal(result.status,'optimal');assert.equal(audited.plan.shifts[0].teachers[0].cells[0][0],'');assert.equal(audited.after.gapMinutes,0);
});
test('inclui professor novo na grade após redistribuição da carga', {skip:!installed},()=>{
  const plan=fixture(),shift=plan.shifts[0];shift.teachers.push({id:'new',label:'DANIELA',personId:'person:daniela',cells:Array.from({length:5},()=>Array(3).fill('')),availability:Array.from({length:5},(_,d)=>Array(3).fill(d===0))});
  plan.teachingLoads.find(l=>l.className==='6A'&&l.teacherIds.includes('teacher-1')).lessons=1;
  plan.teachingLoads.push({id:'new-load',shiftId:shift.id,className:'6A',teacherIds:['new'],lessons:1,subject:'Português'});
  const {result,audited}=solve(plan);assert.ok(['optimal','feasible'].includes(result.status));assert.equal(audited.plan.shifts[0].teachers.find(t=>t.id==='new').cells.flat().filter(v=>v==='6A').length,1);
});
test('não permite que a mesma pessoa dê aulas em turnos que se sobrepõem', {skip:!installed},()=>{
  const plan=fixture(),other=structuredClone(plan.shifts[0]);other.id='overlapping';other.label='Turno simultâneo';other.teachers.forEach(t=>{t.id+='-other';});plan.shifts.push(other);delete plan.teachingLoads;delete plan.classCoverage;
  const normalized=createWorkspace(plan).draft,{result}=solve(normalized);assert.equal(result.status,'infeasible');
});
