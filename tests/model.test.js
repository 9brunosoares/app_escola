import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace, validateWorkspace, validatePlan, proposedTime } from '../src/model.js';
import { demoPlan } from '../src/demo.js';

test('valida formato, dimensões e IDs antes de importar',()=>{
  const plan=demoPlan(); assert.equal(validatePlan(plan),plan);
  plan.shifts[0].teachers[0].cells[0].pop(); assert.throws(()=>validatePlan(plan));
  const duplicate=demoPlan(); duplicate.shifts[0].teachers[1].id='alice'; assert.throws(()=>validatePlan(duplicate));
});
test('a referência e o rascunho são independentes e persistem em JSON',()=>{
  const workspace=createWorkspace(demoPlan());workspace.draft.shifts[0].teachers[0].cells[0][0]='9A';
  assert.equal(workspace.baseline.shifts[0].teachers[0].cells[0][0],'6A');
  assert.doesNotThrow(()=>validateWorkspace(JSON.parse(JSON.stringify(workspace))));
  workspace.draft.shifts[0].slots=7; assert.throws(()=>validateWorkspace(workspace));
});
test('horário proposto respeita duração e pausa e recusa valores impossíveis',()=>{
  const shift=demoPlan().shifts[0]; assert.equal(proposedTime(shift,0),'07:00–07:45');assert.equal(proposedTime(shift,3),'09:35–10:20');
  shift.timing.start='99:00';assert.equal(proposedTime(shift,0),'');
});

test('cópia com comparação incompleta recupera a grade sem quebrar a abertura',()=>{
  const workspace=createWorkspace(demoPlan());
  workspace.generationReport={signature:JSON.stringify(workspace.draft),before:{gapMinutes:45}};
  const imported=validateWorkspace(JSON.parse(JSON.stringify(workspace)));
  assert.deepEqual(imported.draft,workspace.draft);
  assert.equal(imported.generationReport,undefined);
});
