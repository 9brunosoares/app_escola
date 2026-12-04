import { initializeCurriculum, loadKey, curriculumIssues } from './curriculum.js';
import { isClass, isFreePeriod, timingForClass, withinHours, activityClockClass } from './model.js';

export function periodTimes(shift,className){
  const t=timingForClass(shift,className),[h,m]=t.start.split(':').map(Number);
  return Array.from({length:shift.slots},(_,slot)=>{
    const start=h*60+m+slot*t.duration+(t.breakAfter&&slot>=t.breakAfter?t.breakMinutes:0);
    return {start,end:start+t.duration};
  });
}
const overlapsSlice = (period,start,end) => period.start <= start && period.end >= end;
const teacherKey = (shift,teacher) => teacher.personId || `${shift.id}:${teacher.id}`;
export const subjectKey = subject => subject?.trim().normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');

export function assertTeacherCanAttend(plan,shift,teacher,day,slot,value,previous) {
  if (isFreePeriod(value)) return;
  const period=periodTimes(shift,isClass(value)?value:activityClockClass(teacher))[slot];
  if (!teacher.availability[day][slot]||!withinHours(teacher,day,period)) {
    throw Error(`${teacher.label} está indisponível nesse horário.`);
  }
  for (const otherShift of plan.shifts) {
    for (const other of otherShift.teachers) {
      if (teacherKey(otherShift,other)!==teacherKey(shift,teacher)) continue;
      for (const [index,commitment] of other.cells[day].entries()) {
        if(!commitment||isFreePeriod(commitment))continue;
        if(otherShift.id===shift.id&&other.id===teacher.id&&previous?.day===day&&previous.slot===index)continue;
        const occupied=periodTimes(otherShift,isClass(commitment)?commitment:activityClockClass(other))[index];
        if(period.start<occupied.end&&occupied.start<period.end) {
          throw Error(`${teacher.label} já tem um compromisso nesse horário em ${otherShift.label}.`);
        }
      }
    }
  }
}

export function collectBlocks(plan,keepBlocks=true){
  const blocks=[];
  for(const shift of plan.shifts)for(let day=0;day<5;day++){
    const byClass=new Map();
    for(let slot=0;slot<shift.slots;slot++){
      const groups=new Map();
      for(const teacher of shift.teachers){const value=teacher.cells[day][slot];if(isClass(value)){if(!groups.has(value))groups.set(value,[]);groups.get(value).push(teacher.id);}}
      for(const [className,teachers] of groups){teachers.sort();if(!byClass.has(className))byClass.set(className,[]);byClass.get(className).push({shiftId:shift.id,className,teacherIds:teachers,day,start:slot,length:1});}
    }
    for(const cells of byClass.values()){
      let previous;
      for(const cell of cells){
        if(keepBlocks&&previous&&previous.start+previous.length===cell.start&&JSON.stringify(previous.teacherIds)===JSON.stringify(cell.teacherIds))previous.length++;
        else {blocks.push(cell);previous=cell;}
      }
    }
  }
  return blocks;
}
export function buildTimelines(plan,includeBetweenShifts=false){
  const people=new Map();
  for(const shift of plan.shifts)for(const teacher of shift.teachers){
    const id=teacherKey(shift,teacher);
    if(!people.has(id))people.set(id,{id,label:teacher.label,rows:[]});
    const times=periodTimes(shift);
    const alternate=shift.fundamentalOneTiming ? periodTimes(shift,'1A') : times;
    people.get(id).rows.push({shift,teacher,times,alternate});
  }
  const timelines=[],resources=[];
  for(const person of people.values())for(let day=0;day<5;day++){
    const times=person.rows.flatMap(r=>[...r.times,...r.alternate]),bounds=[...new Set(times.flatMap(t=>[t.start,t.end]))].sort((a,b)=>a-b),timeline={personId:person.id,label:person.label,day,resourceIds:[]};
    const entries = person.rows.flatMap(row => row.teacher.cells[day].flatMap((value,slot) => {
      if (!value) return [];
      const clockClass=isClass(value)?value:activityClockClass(row.teacher);
      const clock = timingForClass(row.shift,clockClass) === row.shift.timing ? row.times : row.alternate;
      return [{value,period:clock[slot]}];
    }));
    for(let i=0;i<bounds.length-1;i++){
      const start=bounds[i],end=bounds[i+1];
      const active=entries.filter(entry=>overlapsSlice(entry.period,start,end));
      const fixed=active.filter(({value})=>!isClass(value)&&!isFreePeriod(value)).length;
      const plannedBreak=person.rows.some(r=>{
        const t=timingForClass(r.shift,activityClockClass(r.teacher));
        if(!t.breakAfter||!t.breakMinutes)return false;
        const clock=t===r.shift.timing?r.times:r.alternate;
        return start>=clock[t.breakAfter-1].end&&end<=clock[t.breakAfter].start;
      });
      const resource={id:resources.length,personId:person.id,day,start,end,minutes:end-start,excluded:plannedBreak||active.some(({value})=>isFreePeriod(value)),fixed,busy:active.some(({value})=>!isFreePeriod(value))};
      resources.push(resource);timeline.resourceIds.push(resource.id);
    }
    timelines.push(timeline);
  }
  const scoped=includeBetweenShifts?timelines:timelines.flatMap(timeline=>{
    const person=people.get(timeline.personId),shifts=[...new Map(person.rows.map(row=>[row.shift.id,row])).values()];
    return shifts.map(row=>({...timeline,shiftId:row.shift.id,resourceIds:timeline.resourceIds.filter(id=>resources[id].start>=Math.min(row.times[0].start,row.alternate[0].start)&&resources[id].end<=Math.max(row.times.at(-1).end,row.alternate.at(-1).end))}));
  });
  return {timelines:scoped,resources};
}
export function analyzeSchedule(plan,options={}){
  const {timelines,resources}=buildTimelines(plan,options.includeBetweenShifts===true),byPerson=new Map();
  for(const timeline of timelines){
    const busy=timeline.resourceIds.map(id=>resources[id].busy);
    const first=busy.indexOf(true),last=busy.lastIndexOf(true),windows=[];let current=null;
    if(first>=0)for(let i=first;i<=last;i++){
      const r=resources[timeline.resourceIds[i]];
      if(busy[i]){current=null;continue;}
      if(r.excluded)continue;
      if(!current){current={start:r.start,end:r.end,minutes:0};windows.push(current);}
      current.end=r.end;current.minutes+=r.minutes;
    }
    if(!byPerson.has(timeline.personId))byPerson.set(timeline.personId,{personId:timeline.personId,label:timeline.label,gapMinutes:0,windowCount:0,days:[]});
    const person=byPerson.get(timeline.personId),minutes=windows.reduce((n,w)=>n+w.minutes,0);
    person.gapMinutes+=minutes;person.windowCount+=windows.length;person.days.push({day:timeline.day,shiftId:timeline.shiftId,gapMinutes:minutes,windows});
  }
  const people=[...byPerson.values()];
  return {gapMinutes:people.reduce((n,p)=>n+p.gapMinutes,0),windowCount:people.reduce((n,p)=>n+p.windowCount,0),worstTeacherMinutes:Math.max(0,...people.map(p=>p.gapMinutes)),people};
}

export function prepareGeneration(input,options={}){
  const plan=initializeCurriculum(input),settings={seconds:Math.max(1,Math.min(120,Number(options.seconds)||30)),keepDailyLoads:options.keepDailyLoads===true,keepBlocks:options.keepBlocks===true,includeBetweenShifts:options.includeBetweenShifts===true,protectTeachers:options.protectTeachers===true};
  const issues=curriculumIssues(plan),original=collectBlocks(plan,settings.keepBlocks),buckets=[];
  const coverage=new Map(plan.classCoverage.map(c=>[`${c.shiftId}:${c.className}`,c.positions]));
  const {timelines,resources}=buildTimelines(plan,settings.includeBetweenShifts);
  const clocks=plan.shifts.flatMap(shift=>[...periodTimes(shift),...periodTimes(shift,'1A')]);
  const bounds=[...new Set(clocks.flatMap(({start,end})=>[start,end]))].sort((a,b)=>a-b);
  const resourceIndex=new Map();
  for(const r of resources){const key=`${r.personId}:${r.day}`;if(!resourceIndex.has(key))resourceIndex.set(key,[]);resourceIndex.get(key).push(r);if(r.fixed>1)issues.push({kind:'conflict',detail:`Atividades fixas de um mesmo professor se sobrepõem no dia ${r.day+1}. Revise os horários dos turnos.`});}
  let movableLessons=0;
  for(const load of plan.teachingLoads){
    if(!load.lessons)continue;
    const shift=plan.shifts.find(s=>s.id===load.shiftId),team=load.teacherIds.map(id=>shift.teachers.find(t=>t.id===id)),times=periodTimes(shift,load.className);
    const subject=subjectKey(load.subject);
    const prior=original.filter(b=>loadKey(b.shiftId,b.className,b.teacherIds)===loadKey(load.shiftId,load.className,load.teacherIds));
    const pieces=[];let remaining=load.lessons;
    for(const block of prior){if(!remaining)break;const length=Math.min(remaining,block.length);pieces.push({...block,length});remaining-=length;}
    while(remaining-->0)pieces.push({shiftId:load.shiftId,className:load.className,teacherIds:load.teacherIds,day:null,start:null,length:1});
    const lengths=[...new Set(pieces.map(b=>b.length))];
    const dailyTargets=Array(5).fill(0);for(const block of pieces)if(block.day!==null)dailyTargets[block.day]+=block.length;
    const extra=pieces.filter(b=>b.day===null).length;
    for(let n=0;n<extra;n++){
      const eligible=Array.from({length:5},(_,d)=>d).filter(d=>team.every(t=>t.availability[d].some(Boolean)));
      eligible.sort((a,b)=>dailyTargets[a]-dailyTargets[b]||a-b);
      if(eligible.length)dailyTargets[eligible[0]]++;
    }
    for(const length of lengths){
      const origins=pieces.filter(b=>b.length===length&&b.day!==null).map(b=>({day:b.day,start:b.start}));
      const bucket={id:buckets.length,loadId:load.id,shiftId:shift.id,className:load.className,teacherIds:[...load.teacherIds].sort(),length,count:pieces.filter(b=>b.length===length).length,origins,placements:[]};
      for(let day=0;day<5;day++)for(let start=0;start+length<=shift.slots;start++){
        const slots=Array.from({length},(_,i)=>start+i);
        if(!slots.every(slot=>coverage.get(`${shift.id}:${load.className}`)?.[day][slot]&&team.every(t=>t.availability[day][slot]&&withinHours(t,day,times[slot])&&(!t.cells[day][slot]||isClass(t.cells[day][slot])))))continue;
        const people=[...new Set(team.map(t=>teacherKey(shift,t)))];
        const resourceIds=[...new Set(people.flatMap(id=>(resourceIndex.get(`${id}:${day}`)||[]).filter(r=>slots.some(s=>times[s].start<=r.start&&times[s].end>=r.end)).map(r=>r.id)))];
        if(resourceIds.some(id=>resources[id].fixed))continue;
        const exclusiveSlots=shift.fundamentalOneTiming ? team.flatMap(t=>slots.map(s=>JSON.stringify(['teacher',shift.id,t.id,day,s]))) : [];
        if(load.space)for(const minute of bounds){
          if(slots.some(s=>times[s].start<=minute&&minute<times[s].end))exclusiveSlots.push(JSON.stringify(['space',load.space,day,minute]));
        }
        const subjectDay=subject ? JSON.stringify([shift.id,load.className,day,subject]) : null;
        bucket.placements.push({day,start,resourceIds,exclusiveSlots,subjectDay,classSlots:slots.map(s=>`${shift.id}:${load.className}:${day}:${s}`),original:origins.some(o=>o.day===day&&o.start===start)});
      }
      if(bucket.placements.length<bucket.count)issues.push({kind:'availability',detail:`${team.map(t=>t.label).join(' + ')}: não há posições suficientes para ${load.className}. Revise disponibilidade, atividades ou blocos consecutivos.`});
      buckets.push(bucket);movableLessons+=length*bucket.count*team.length;
    }
    load.dailyTargets=dailyTargets;
  }
  const locks=[];
  for(const shift of plan.shifts)for(const teacher of shift.teachers)for(let day=0;day<5;day++)for(let slot=0;slot<shift.slots;slot++){
    const value=teacher.cells[day][slot];
    if(teacher.locks?.[day]?.[slot]&&isClass(value))locks.push({shiftId:shift.id,teacherId:teacher.id,day,slot,className:value});
    if(value&&!isFreePeriod(value)&&(!isClass(value)||teacher.locks?.[day]?.[slot])&&
      (!teacher.availability[day][slot]||!withinHours(teacher,day,periodTimes(shift,isClass(value)?value:activityClockClass(teacher))[slot])))issues.push({kind:'fixed_unavailable',detail:`${teacher.label}: ${value} está fixado no dia ${day+1}, posição ${slot+1}, fora da disponibilidade cadastrada.`});
  }
  const classSlots=plan.classCoverage.flatMap(c=>c.positions.flatMap((day,d)=>day.flatMap((required,s)=>required?[`${c.shiftId}:${c.className}:${d}:${s}`]:[])));
  const problem={version:1,settings,plan,buckets,resources,timelines,locks,classSlots,movableLessons,issues,before:analyzeSchedule(plan,settings),baselineFeasible:false};
  try{auditGeneration(problem,buckets.flatMap(b=>b.placements.flatMap((p,i)=>p.original?[{bucket:b.id,placement:i}]:[])));problem.baselineFeasible=true;}catch{/* Changed inputs can make the previous timetable invalid. */}
  return problem;
}

export function materializeGeneration(problem,assignments){
  const plan=structuredClone(problem.plan);
  for(const shift of plan.shifts)for(const teacher of shift.teachers)teacher.cells=teacher.cells.map(day=>day.map(value=>isClass(value)?'':value));
  for(const assignment of assignments){
    const bucket=problem.buckets[assignment.bucket],placement=bucket?.placements[assignment.placement];
    if(!placement)throw Error('O gerador retornou uma posição inválida.');
    const shift=plan.shifts.find(s=>s.id===bucket.shiftId);
    for(const id of bucket.teacherIds)for(let offset=0;offset<bucket.length;offset++){
      const teacher=shift.teachers.find(t=>t.id===id),slot=placement.start+offset;
      if(teacher.cells[placement.day][slot])throw Error('A proposta contém dois compromissos na mesma posição.');
      teacher.cells[placement.day][slot]=bucket.className;
    }
  }
  return plan;
}

export function assignmentsFromReference(problem,placements){
  const shiftSlots=new Map(problem.plan.shifts.map(shift=>[shift.id,shift.slots]));
  return problem.buckets.flatMap(bucket=>{
    const positions=placements[JSON.stringify([bucket.loadId,bucket.length])];
    if(!Array.isArray(positions))return [];
    const slots=shiftSlots.get(bucket.shiftId);
    return bucket.placements.flatMap((place,index)=>positions.includes(place.day*slots+place.start)
      ?[{bucket:bucket.id,placement:index}]:[]);
  });
}

export function auditGeneration(problem,assignments){
  const seen=new Set(),counts=new Map(),classSlots=new Map(),occupied=new Set(),exclusiveSlots=new Set(),subjectDays=new Map();
  for(const assignment of assignments){
    const key=`${assignment.bucket}:${assignment.placement}`;if(seen.has(key))throw Error('A proposta duplicou uma aula.');seen.add(key);
    const b=problem.buckets[assignment.bucket],p=b?.placements[assignment.placement];if(!p)throw Error('Posição de aula inválida.');
    counts.set(b.id,(counts.get(b.id)||0)+1);
    for(const id of p.resourceIds){if(occupied.has(id)||problem.resources[id].fixed)throw Error('A proposta sobrepôs um professor.');occupied.add(id);}
    for(const id of p.classSlots){if(classSlots.has(id))throw Error('A proposta sobrepôs uma turma.');classSlots.set(id,true);}
    for(const id of p.exclusiveSlots){if(exclusiveSlots.has(id))throw Error('A proposta sobrepôs um professor ou espaço reservado.');exclusiveSlots.add(id);}
    if(p.subjectDay){
      const count=(subjectDays.get(p.subjectDay)||0)+b.length;
      if(count>2)throw Error('A proposta excedeu duas aulas da mesma matéria em um dia.');
      subjectDays.set(p.subjectDay,count);
    }
  }
  for(const b of problem.buckets)if(counts.get(b.id)!==b.count)throw Error('A proposta não atende à carga cadastrada.');
  if(classSlots.size!==problem.classSlots.length||problem.classSlots.some(id=>!classSlots.has(id)))throw Error('A proposta deixou uma turma descoberta.');
  const plan=materializeGeneration(problem,assignments);
  for(const lock of problem.locks){const t=plan.shifts.find(s=>s.id===lock.shiftId).teachers.find(t=>t.id===lock.teacherId);if(t.cells[lock.day][lock.slot]!==lock.className)throw Error('A proposta moveu uma aula fixada.');}
  if(problem.settings.keepDailyLoads)for(const load of problem.plan.teachingLoads){
    if(!load.lessons)continue;
    const daily=Array(5).fill(0);for(const a of assignments){const b=problem.buckets[a.bucket];if(b.loadId===load.id)daily[b.placements[a.placement].day]+=b.length;}
    if(daily.some((v,i)=>v!==load.dailyTargets[i]))throw Error('A proposta alterou a distribuição diária protegida.');
  }
  const after=analyzeSchedule(plan,problem.settings);
  if(problem.settings.protectTeachers){
    const before=new Map(problem.before.people.map(p=>[p.personId,p.gapMinutes]));
    if(after.people.some(p=>p.gapMinutes>(before.get(p.personId)??0)))throw Error('A proposta aumentou a espera de um professor.');
  }
  return {plan,after};
}
