import { clone, gapCount, internalEmpty, isClass, workload, withinHours } from './model.js';
import { assertTeacherCanAttend, collectBlocks, periodTimes, subjectKey } from './generation-model.js';
import { loadKey } from './curriculum.js';

export function groupAt(shift, teacherId, day, slot) {
  const person = shift.teachers.find(t => t.id === teacherId);
  const value = person?.cells[day]?.[slot];
  if (!isClass(value || '')) throw Error('Nesta simulação, somente aulas com código de turma podem ser movidas. As demais atividades ficam fixas.');
  return { value, teachers: shift.teachers.filter(t => t.cells[day][slot] === value).map(t => t.id) };
}

export function moveGroup(shift, teacherId, fromDay, fromSlot, toDay, toSlot, plan) {
  if (![fromDay,toDay].every(d => Number.isInteger(d) && d >= 0 && d < 5) || ![fromSlot,toSlot].every(s => Number.isInteger(s) && s >= 0 && s < shift.slots)) throw Error('Escolha uma posição válida.');
  if (fromDay === toDay && fromSlot === toSlot) throw Error('Escolha uma posição diferente.');
  const group = groupAt(shift, teacherId, fromDay, fromSlot);
  const period = periodTimes(shift,group.value)[toSlot];
  for (const id of group.teachers) {
    const teacher = shift.teachers.find(t => t.id === id);
    if(teacher.locks?.[fromDay]?.[fromSlot])throw Error('Esta aula está fixada. Desmarque a fixação antes de movê-la.');
    if (!teacher.availability[toDay][toSlot] || !withinHours(teacher,toDay,period)) throw Error(`${teacher.label} está indisponível nessa posição.`);
    if (teacher.cells[toDay][toSlot]) throw Error(`${teacher.label} já tem um compromisso nessa posição.`);
    if(plan)assertTeacherCanAttend(plan,shift,teacher,toDay,toSlot,group.value,{day:fromDay,slot:fromSlot});
  }
  if (shift.teachers.some(t => t.cells[toDay][toSlot] === group.value)) throw Error(`A turma ${group.value} já está ocupada nessa posição.`);
  if(plan)checkLessonRules(plan,shift,group,{day:fromDay,slot:fromSlot},{day:toDay,period});
  const coverage=plan?.classCoverage.find(c=>c.shiftId===shift.id&&c.className===group.value);
  if(coverage?.positions[fromDay][fromSlot]&&!coverage.positions[toDay][toSlot]){
    coverage.positions[fromDay][fromSlot]=false;
    coverage.positions[toDay][toSlot]=true;
  }
  for (const id of group.teachers) {
    const teacher = shift.teachers.find(t => t.id === id);
    teacher.cells[fromDay][fromSlot] = '';
    teacher.cells[toDay][toSlot] = group.value;
  }
  return { ...group, fromDay, fromSlot, toDay, toSlot };
}

function checkLessonRules(plan,shift,group,origin,destination) {
  const loads=new Map(plan.teachingLoads.map(load=>[loadKey(load.shiftId,load.className,load.teacherIds),load]));
  const load=loads.get(loadKey(shift.id,group.value,group.teachers));
  const subject=subjectKey(load?.subject);
  const space=load?.space;
  if(!subject&&!space)return;
  let sameSubject=0;
  for(const block of collectBlocks(plan,false)){
    if(block.day!==destination.day)continue;
    if(block.shiftId===shift.id&&block.className===group.value&&block.day===origin.day&&block.start===origin.slot)continue;
    const sameClass=block.shiftId===shift.id&&block.className===group.value;
    const existing=loads.get(loadKey(block.shiftId,block.className,block.teacherIds));
    if(subject&&sameClass&&subjectKey(existing?.subject)===subject)sameSubject++;
    if(space&&existing?.space===space){
      const otherShift=plan.shifts.find(s=>s.id===block.shiftId);
      const occupied=periodTimes(otherShift,block.className)[block.start];
      if(destination.period.start<occupied.end&&occupied.start<destination.period.end)throw Error(`${space} já está reservada nesse horário.`);
    }
  }
  if(sameSubject>=2)throw Error('A turma já tem duas aulas dessa matéria nesse dia.');
}

// Busca local de melhorias por posições. Não é um otimizador completo da grade escolar.
// Mantém quantidades, atividades fixas e grupos que já aparecem juntos no documento.
export function improveShift(input, { maxMoves = 40 } = {}) {
  const shift = clone(input), before = gapCount(shift.teachers), changes = [];
  const originalWorkloads = new Map(input.teachers.map(t => [t.id, workload(t)]));
  for (let round = 0; round < maxMoves; round++) {
    let best = null;
    const seen = new Set();
    for (const teacher of shift.teachers) for (let day = 0; day < 5; day++) for (let slot = 0; slot < shift.slots; slot++) {
      const value = teacher.cells[day][slot], key = `${day}:${slot}:${value}`;
      if (!isClass(value) || seen.has(key)) continue;
      seen.add(key);
      const group = groupAt(shift, teacher.id, day, slot);
      const members = group.teachers.map(id => shift.teachers.find(t => t.id === id));
      const prior = gapCount(members);
      if (!prior) continue;
      const targets = new Map(members.flatMap(t => internalEmpty(t.cells)).map(p => [`${p.day}:${p.slot}`, p]));
      for (const target of targets.values()) {
        // Evaluate on a small copy so rejected candidates never mutate the plan.
        const candidate = { ...shift, teachers: shift.teachers.map(t => group.teachers.includes(t.id) ? clone(t) : t) };
        try {
          const change = moveGroup(candidate, teacher.id, day, slot, target.day, target.slot);
          const after = gapCount(candidate.teachers.filter(t => group.teachers.includes(t.id)));
          const gain = prior - after;
          if (gain > 0 && (!best || gain > best.gain)) best = { gain, candidate, change };
        } catch { /* Candidate violates one of the provisional constraints. */ }
      }
    }
    if (!best) break;
    shift.teachers = best.candidate.teachers;
    changes.push(best.change);
  }
  for (const teacher of shift.teachers) {
    const beforeLoad = originalWorkloads.get(teacher.id), afterLoad = workload(teacher);
    if (Object.keys(beforeLoad).some(k => beforeLoad[k] !== afterLoad[k]) || Object.keys(afterLoad).some(k => beforeLoad[k] !== afterLoad[k])) throw Error('A simulação alterou a quantidade de compromissos.');
  }
  return { shift, before, after:gapCount(shift.teachers), changes, status:changes.length ? 'improved' : 'no_improvement' };
}
