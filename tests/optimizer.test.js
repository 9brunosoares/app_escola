import test from 'node:test';
import assert from 'node:assert/strict';
import { demoPlan as currentDemo } from '../src/demo.js';
// Dedicated fixture for manual moves and the legacy local search.
function demoPlan(){const plan=currentDemo();const rows=[['6A','','6B','','',''],['','7A','','7B','',''],['8A','8A','HA','','','']];plan.shifts[0].teachers.forEach((t,i)=>t.cells[0]=rows[i]);return plan;}
import { clone, createWorkspace, internalEmpty, workload } from '../src/model.js';
import { improveShift, moveGroup } from '../src/optimizer.js';

test('ajuste manual recusa compromisso sobreposto em outro turno da mesma pessoa',()=>{
  const plan=demoPlan(), first=plan.shifts[0], other=clone(first);
  other.id='segundo-turno';other.label='Segundo turno';
  other.teachers=other.teachers.filter(t=>t.id==='alice');
  other.teachers[0].cells[0]=['','HA','','','',''];
  plan.shifts.push(other);
  const {draft}=createWorkspace(plan), shift=draft.shifts[0];
  const before=clone(draft);
  assert.throws(()=>moveGroup(shift,'alice',0,0,0,1,draft),/Segundo turno/);
  assert.deepEqual(draft,before);
});

test('ajuste manual leva a posição prevista da turma quando move uma aula',()=>{
  const {draft}=createWorkspace(demoPlan()),shift=draft.shifts[0];
  const coverage=draft.classCoverage.find(c=>c.className==='6A');
  moveGroup(shift,'alice',0,0,0,1,draft);
  assert.equal(coverage.positions[0][0],false);
  assert.equal(coverage.positions[0][1],true);
});

test('ajuste manual recusa espaço reservado sem alterar a grade',()=>{
  const plan=demoPlan();
  plan.shifts[0].teachers[2].cells[0][1]='7C';
  const {draft}=createWorkspace(plan),shift=draft.shifts[0];
  for(const load of draft.teachingLoads.filter(l=>['6A','7C'].includes(l.className)))load.space='Quadra';
  const original=clone(draft);
  assert.throws(()=>moveGroup(shift,'alice',0,0,0,1,draft),/Quadra já está reservada/);
  assert.deepEqual(draft,original);
});

test('reduz espaços internos sem mudar a referência nem a carga', () => {
  const shift=demoPlan().shifts[0], original=clone(shift), result=improveShift(shift);
  assert.equal(result.before,2); assert.equal(result.after,0); assert.ok(result.changes.length);
  assert.deepEqual(shift,original);
  for (const teacher of result.shift.teachers) assert.deepEqual(workload(teacher),workload(original.teachers.find(t=>t.id===teacher.id)));
  assert.equal(result.shift.teachers[2].cells[0][2],'HA');
});
test('recusa indisponibilidade, compromisso existente e turma ocupada', () => {
  const shift=demoPlan().shifts[0];
  assert.throws(()=>moveGroup(shift,'alice',0,0,1,0),/indisponível/);
  assert.throws(()=>moveGroup(shift,'alice',0,0,0,2),/compromisso/);
  shift.teachers[1].cells[0][4]='6A';
  assert.throws(()=>moveGroup(shift,'alice',0,0,0,4),/turma 6A/);
  assert.throws(()=>moveGroup(shift,'carlos',0,2,0,5),/somente aulas/);
});
test('move a atuação conjunta de forma atômica e preserva todos ao recusar', () => {
  const shift=demoPlan().shifts[0]; shift.teachers[1].cells[0][0]='6A';
  const before=clone(shift); shift.teachers[1].availability[0][4]=false;
  assert.throws(()=>moveGroup(shift,'alice',0,0,0,4),/indisponível/);
  assert.deepEqual(shift.teachers.map(t=>t.cells),before.teachers.map(t=>t.cells));
  shift.teachers[1].availability[0][4]=true;
  const result=moveGroup(shift,'alice',0,0,0,4);
  assert.equal(result.teachers.length,2);
  assert.equal(shift.teachers[0].cells[0][4],'6A'); assert.equal(shift.teachers[1].cells[0][4],'6A');
});
test('conta somente vazios internos e não confunde atividades com vazios', () => {
  assert.deepEqual(internalEmpty([['','6A','HA','','6B','']]),[{day:0,slot:3}]);
  assert.deepEqual(internalEmpty([['','','','','','']]),[]);
});
