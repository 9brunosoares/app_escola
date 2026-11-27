const isClass = value => /^\d+[A-Z]+$/.test(value);
export const loadKey = (shiftId,className,teacherIds) => JSON.stringify([shiftId,className,[...teacherIds].sort()]);

export function deriveLoads(plan) {
  const loads=new Map();
  for(const shift of plan.shifts)for(let day=0;day<5;day++)for(let slot=0;slot<shift.slots;slot++){
    const groups=new Map();
    for(const teacher of shift.teachers){const value=teacher.cells[day][slot];if(isClass(value)){if(!groups.has(value))groups.set(value,[]);groups.get(value).push(teacher.id);}}
    for(const [className,teacherIds] of groups){
      teacherIds.sort();const key=loadKey(shift.id,className,teacherIds);
      if(!loads.has(key))loads.set(key,{id:key,shiftId:shift.id,className,teacherIds,lessons:0,subject:''});
      loads.get(key).lessons++;
    }
  }
  return [...loads.values()];
}
export function deriveCoverage(plan){
  const coverage=[];
  for(const shift of plan.shifts){
    const classes=[...new Set(shift.teachers.flatMap(t=>t.cells.flat().filter(isClass)))].sort();
    for(const className of classes)coverage.push({shiftId:shift.id,className,positions:Array.from({length:5},(_,d)=>Array.from({length:shift.slots},(_,s)=>shift.teachers.some(t=>t.cells[d][s]===className)))});
  }
  return coverage;
}
export function initializeCurriculum(input){
  const plan=structuredClone(input);
  plan.teachingLoads??=deriveLoads(plan);plan.classCoverage??=deriveCoverage(plan);
  return plan;
}
export function curriculumIssues(plan){
  const issues=[];
  for(const coverage of plan.classCoverage){
    const demand=plan.teachingLoads.filter(l=>l.shiftId===coverage.shiftId&&l.className===coverage.className).reduce((n,l)=>n+l.lessons,0),required=coverage.positions.flat().filter(Boolean).length;
    if(demand!==required)issues.push({kind:'coverage',shiftId:coverage.shiftId,className:coverage.className,detail:`Turma ${coverage.className}: ${demand} aulas cadastradas para ${required} horários de aula na semana. Ajuste as cargas ou a grade da turma.`});
  }
  return issues;
}
