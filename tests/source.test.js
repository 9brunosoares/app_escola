import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createWorkspace, validatePlan, workload, isClass } from '../src/model.js';
import { improveShift } from '../src/optimizer.js';

const sourcePath=new URL('../.private/horarios-iniciais.json',import.meta.url);
test('associa as grafias dos documentos e preserva as iniciais que distinguem docentes', {skip:!existsSync(sourcePath)},()=>{
  const plan=createWorkspace(JSON.parse(readFileSync(sourcePath,'utf8'))).draft;
  const teachers=plan.shifts.flatMap(s=>s.teachers),find=raw=>teachers.find(t=>t.sourceLabel===raw);
  for(const [a,b] of [['FERNANDO','FERNAN DO'],['FRANCILENE','FRANCIL ENE / EXPERIÊNCIAS / PEDAGÓGICAS.'],['FELIPE','FELIPE   EXP.PEDAGÓGICAS'],['ANA BEATRIZ','ANA BEATRIZ -11CJ'],['ZULEICA','ZULEIKA'],['EDVALDO','EDVALVO']]){
    assert.ok(find(a),a);assert.ok(find(b),b);assert.equal(find(a).personId,find(b).personId);
  }
  assert.notEqual(find('CASSIA B.').personId,find('CASSIA R.').personId);
  assert.notEqual(find('CASSIA').personId,find('CASSIA B.').personId);
  assert.equal(plan.identityIssues.filter(i=>i.kind==='ambiguous').length,1);
  assert.ok(!plan.pending.find(p=>p.id==='identidades').detail.includes('FERNANDO'));
});
test('a importação local reconcilia os três documentos e a simulação preserva os compromissos', {skip:!existsSync(sourcePath)},()=>{
  const plan=validatePlan(JSON.parse(readFileSync(sourcePath,'utf8')));
  assert.deepEqual(plan.shifts.map(s=>[s.teachers.length,s.slots]),[[17,6],[26,8],[12,5]]);
  for(const shift of plan.shifts){
    const result=improveShift(shift);
    assert.ok(result.after<=result.before);
    for(const original of shift.teachers){
      const teacher=result.shift.teachers.find(t=>t.id===original.id);
      assert.deepEqual(workload(teacher),workload(original));
      for(let day=0;day<5;day++)for(let slot=0;slot<shift.slots;slot++){
        const value=original.cells[day][slot];
        if(value&&!isClass(value))assert.equal(teacher.cells[day][slot],value);
        if(teacher.cells[day][slot])assert.equal(teacher.availability[day][slot],true);
      }
    }
    // Every new simultaneous group must already have existed as that same group.
    const groups = s => {
      const result=[];
      for(let day=0;day<5;day++)for(let slot=0;slot<s.slots;slot++){
        const byClass=new Map();
        for(const t of s.teachers){const v=t.cells[day][slot];if(isClass(v)){if(!byClass.has(v))byClass.set(v,[]);byClass.get(v).push(t.id);}}
        for(const [v,ids] of byClass)if(ids.length>1)result.push(JSON.stringify([v,ids.sort()]));
      }
      return result.sort();
    };
    assert.deepEqual(groups(result.shift),groups(shift));
  }
});
