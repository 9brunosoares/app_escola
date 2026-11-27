import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeIdentities, linkedTeacherRecords, teacherInShift, teacherMatchesQuery } from '../src/identities.js';
import { createWorkspace, validateWorkspace } from '../src/model.js';
import { demoPlan } from '../src/demo.js';

function planWithNames(namesByShift) {
  const template=demoPlan();
  template.pending.push({id:'identidades',title:'Pendência antiga',detail:'Verificar todas as grafias',confirmed:false});
  template.shifts=namesByShift.map((names,i)=>({ ...structuredClone(template.shifts[0]),id:`turno-${i}`,label:`Turno ${i}`,
    teachers:names.map((name,j)=>({...structuredClone(template.shifts[0].teachers[0]),id:`registro-${i}-${j}`,label:name})) }));
  return template;
}
test('associa espaços, pontuação, funções e carga sem perder os registros originais',()=>{
  const input=planWithNames([
    ['FERNANDO','FRANCILENE','FELIPE','ANA BEATRIZ','CASSIA B.'],
    ['FERNAN DO','FRANCIL ENE / EXPERIÊNCIAS / PEDAGÓGICAS.','FELIPE   EXP.PEDAGÓGICAS','ANA BEATRIZ -11CJ','CASSIA B']
  ]);
  const original=structuredClone(input),result=normalizeIdentities(input);
  assert.equal(result.people.length,5);assert.deepEqual(input,original);
  for(let i=0;i<5;i++){
    const a=result.shifts[0].teachers[i],b=result.shifts[1].teachers[i];
    assert.equal(a.personId,b.personId);assert.equal(a.label,b.label);
    assert.equal(b.sourceLabel,original.shifts[1].teachers[i].label);
    assert.deepEqual(b.cells,original.shifts[1].teachers[i].cells);
    assert.deepEqual(b.availability,original.shifts[1].teachers[i].availability);
  }
  assert.equal(result.shifts[1].teachers[0].label,'FERNANDO');
  assert.equal(result.shifts[1].teachers[1].label,'FRANCILENE');
  assert.equal(result.shifts[1].teachers[2].label,'FELIPE');
  assert.equal(result.shifts[1].teachers[3].label,'ANA BEATRIZ');
  assert.ok(!result.pending.some(p=>p.id==='identidades'));
});
test('associa variações únicas de grafia entre turnos sem unir nomes diferentes',()=>{
  const result=normalizeIdentities(planWithNames([
    ['ZULEICA','EDVALDO','ADRIANA','MARIA','CASSIA B.'],
    ['ZULEIKA','EDVALVO','ADRIANO','MARTA','CASSIA R.']
  ]));
  assert.equal(result.people.length,8);
  for(const index of [0,1])assert.equal(result.shifts[0].teachers[index].personId,result.shifts[1].teachers[index].personId);
  for(const index of [2,3,4])assert.notEqual(result.shifts[0].teachers[index].personId,result.shifts[1].teachers[index].personId);
});
test('mantém nomes ambíguos e funções sem docente entre as pendências',()=>{
  const result=normalizeIdentities(planWithNames([['CASSIA B.','CASSIA R.'],['CASSIA','POED']]));
  assert.equal(new Set(result.shifts.flatMap(s=>s.teachers).filter(t=>t.label.startsWith('CASSIA')).map(t=>t.personId)).size,3);
  assert.equal(result.identityIssues.length,2);
  assert.match(result.pending.find(p=>p.id==='identidades').detail,/CASSIA B\. ou CASSIA R\./);
  assert.equal(result.people.find(p=>p.label==='POED').kind,'role');
});
test('recusa associação por grafia entre colegas do mesmo turno e quando há duas candidatas',()=>{
  const sameShift=normalizeIdentities(planWithNames([['ZULEICA','ZULEIKA']]));assert.equal(sameShift.people.length,2);
  const ambiguous=normalizeIdentities(planWithNames([['EDVADDO'],['EDVAVDO'],['EDVADVO']]));assert.equal(ambiguous.people.length,3);
});
test('migra o planejamento salvo sem perder os ajustes e mantém associação ao trocar de turno',()=>{
  const plan=planWithNames([['FERNANDO'],['FERNAN DO']]);
  const saved={version:1,baseline:structuredClone(plan),draft:structuredClone(plan),updatedAt:'2026-11-27T12:00:00Z'};
  saved.draft.shifts[1].teachers[0].cells[0][0]='9A';
  const migrated=validateWorkspace(saved),a=migrated.draft.shifts[0].teachers[0];
  assert.equal(migrated.draft.shifts[1].teachers[0].cells[0][0],'9A');
  assert.equal(migrated.baseline.shifts[1].teachers[0].cells[0][0],'6A');
  assert.equal(migrated.updatedAt,saved.updatedAt);
  assert.equal(linkedTeacherRecords(migrated.draft,a).length,2);
  assert.equal(teacherInShift(migrated.draft,'turno-1',a).id,'registro-1-0');
  assert.deepEqual(normalizeIdentities(migrated.draft),migrated.draft);
  assert.equal(createWorkspace(plan).draft.people.length,1);
  assert.equal(teacherMatchesQuery(a,'fernan do'),true);
  assert.equal(teacherMatchesQuery(a,'Monica'),false);
});
