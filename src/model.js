import { normalizeIdentities } from './identities.js';
import { initializeCurriculum, loadKey } from './curriculum.js';
import { updateSchoolReference } from './school-reference.js';

export const DAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'];
export const STORAGE_KEY = 'app-escola:planejamento:v1';
export const clone = value => structuredClone(value);
export const isClass = value => /^\d+[A-Z]+$/.test(value);
export const isFreePeriod = value => value.trim().toUpperCase() === 'HL';
export const SCHOOL_SPACES = ['Quadra', 'Sala de informática', 'Sala de leitura'];

export function timingForClass(shift, className) {
  const grade = Number(className?.match(/^\d+/)?.[0]);
  return shift.fundamentalOneTiming && grade >= 1 && grade <= 5
    ? shift.fundamentalOneTiming : shift.timing;
}

export const activityClockClass = teacher => teacher.activityClock === 'fundamentalOne' ? '1A' : undefined;

export function clockMinute(value) {
  if (typeof value !== 'string' || !/^\d{2}:\d{2}$/.test(value)) return null;
  const [h,m] = value.split(':').map(Number);
  return h <= 23 && m <= 59 ? h * 60 + m : null;
}
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);

export function internalEmpty(cells) {
  return cells.flatMap((day, dayIndex) => {
    const used = day.map((value, i) => value && !isFreePeriod(value) ? i : -1).filter(i => i >= 0);
    if (!used.length) return [];
    return day.flatMap((value, slot) => !value && slot > used[0] && slot < used.at(-1) ? [{ day: dayIndex, slot }] : []);
  });
}
export const gapCount = teachers => teachers.reduce((sum, teacher) => sum + internalEmpty(teacher.cells).length, 0);
export function stats(shift,plan) {
  return { teachers: shift.teachers.length, classes: classNames(shift,plan).length, gaps: gapCount(shift.teachers) };
}
export function classNames(shift,plan) { return [...new Set([...shift.teachers.flatMap(t => t.cells.flat().filter(isClass)),...(plan?.classCoverage||[]).filter(c=>c.shiftId===shift.id).map(c=>c.className)])].sort((a,b) => a.localeCompare(b, 'pt-BR', { numeric:true })); }

export function validatePlan(plan) {
  const fail = () => { throw Error('O arquivo não contém um planejamento válido do aplicativo.'); };
  if (!plan || plan.schemaVersion !== 1 || !Array.isArray(plan.shifts) || plan.shifts.length < 1 || plan.shifts.length > 8) fail();
  if (typeof plan.sourcePeriod !== 'string' || plan.sourcePeriod.length > 150 || typeof plan.demo !== 'boolean' || !Array.isArray(plan.sources) || plan.sources.length > 30 || plan.sources.some(source => typeof source.name !== 'string' || source.name.length > 250)) fail();
  const ids = new Set();
  for (const shift of plan.shifts) {
    if (typeof shift.id !== 'string' || ids.has(shift.id) || typeof shift.label !== 'string' || shift.label.length > 80) fail();
    ids.add(shift.id);
    if (!Number.isInteger(shift.slots) || shift.slots < 1 || shift.slots > 16 || !Array.isArray(shift.teachers) || shift.teachers.length > 300) fail();
    if (!proposedTime(shift,shift.slots-1)) fail();
    if (shift.fundamentalOneTiming !== undefined && !proposedTime({...shift,timing:shift.fundamentalOneTiming},shift.slots-1)) fail();
    const people = new Set();
    for (const teacher of shift.teachers) {
      if (typeof teacher.id !== 'string' || people.has(teacher.id) || typeof teacher.label !== 'string' || teacher.label.length > 120) fail();
      people.add(teacher.id);
      if(teacher.activityClock!==undefined&&!['default','fundamentalOne'].includes(teacher.activityClock))fail();
      for (const field of ['cells', 'availability']) {
        if (!Array.isArray(teacher[field]) || teacher[field].length !== 5) fail();
        for (const day of teacher[field]) {
          if (!Array.isArray(day) || day.length !== shift.slots) fail();
          if (day.some(value => field === 'cells' ? typeof value !== 'string' || value.length > 60 : typeof value !== 'boolean')) fail();
        }
      }
      if(teacher.locks!==undefined&&(!Array.isArray(teacher.locks)||teacher.locks.length!==5||teacher.locks.some(day=>!Array.isArray(day)||day.length!==shift.slots||day.some(v=>typeof v!=='boolean'))))fail();
      if (teacher.hours !== undefined && (!Array.isArray(teacher.hours) || teacher.hours.length !== 5 ||
        teacher.hours.some(range => range !== null && !validHours(range)))) fail();
    }
  }
  if (!Array.isArray(plan.legend) || plan.legend.length > 100 || plan.legend.some(x => typeof x.code !== 'string' || typeof x.label !== 'string' || x.code.length > 30 || x.label.length > 120 || typeof x.confirmed !== 'boolean')) fail();
  if (!Array.isArray(plan.pending) || plan.pending.length > 30 || plan.pending.some(x => typeof x.id !== 'string' || typeof x.title !== 'string' || typeof x.detail !== 'string' || typeof x.confirmed !== 'boolean' || x.title.length > 200 || x.detail.length > 1200)) fail();
  if (new Set(plan.legend.map(x=>x.code)).size !== plan.legend.length || new Set(plan.pending.map(x=>x.id)).size !== plan.pending.length) fail();
  if(plan.teachingLoads!==undefined){
    if(!Array.isArray(plan.teachingLoads)||plan.teachingLoads.length>3000)fail();
    const loadIds=new Set(),keys=new Set();
    for(const load of plan.teachingLoads){
      const shift=plan.shifts.find(s=>s.id===load.shiftId);
      if(!shift||typeof load.id!=='string'||load.id.length>800||loadIds.has(load.id)||!isClass(load.className)||!Array.isArray(load.teacherIds)||!load.teacherIds.length||new Set(load.teacherIds).size!==load.teacherIds.length||load.teacherIds.some(id=>!shift.teachers.some(t=>t.id===id))||!Number.isInteger(load.lessons)||load.lessons<0||load.lessons>5*shift.slots||(load.subject!==undefined&&(typeof load.subject!=='string'||load.subject.length>80)))fail();
      const key=loadKey(load.shiftId,load.className,load.teacherIds);if(keys.has(key))fail();keys.add(key);loadIds.add(load.id);
      if(load.space!==undefined&&load.space!==''&&!SCHOOL_SPACES.includes(load.space))fail();
    }
  }
  if(plan.classCoverage!==undefined){
    if(!Array.isArray(plan.classCoverage)||plan.classCoverage.length>500)fail();
    const classes=new Set();for(const coverage of plan.classCoverage){
      const shift=plan.shifts.find(s=>s.id===coverage.shiftId),key=JSON.stringify([coverage.shiftId,coverage.className]);
      if(!shift||!isClass(coverage.className)||classes.has(key)||!Array.isArray(coverage.positions)||coverage.positions.length!==5||coverage.positions.some(day=>!Array.isArray(day)||day.length!==shift.slots||day.some(v=>typeof v!=='boolean')))fail();classes.add(key);
    }
    if(plan.teachingLoads?.some(load=>!classes.has(JSON.stringify([load.shiftId,load.className]))))fail();
  }
  return plan;
}

export function createWorkspace(plan) { validatePlan(plan); const normalized=initializeCurriculum(updateSchoolReference(normalizeIdentities(plan))); return { version:1, baseline:clone(normalized), draft:clone(normalized), updatedAt:null }; }
export function validateWorkspace(value) {
  if (value?.version !== 1) throw Error('Versão do planejamento não reconhecida.');
  validatePlan(value.baseline); validatePlan(value.draft);
  if (JSON.stringify(value.baseline.shifts.map(s => [s.id, s.slots])) !== JSON.stringify(value.draft.shifts.map(s => [s.id, s.slots]))) throw Error('Os turnos do rascunho diferem da referência.');
  const baseline=initializeCurriculum(updateSchoolReference(normalizeIdentities(value.baseline))),draft=updateSchoolReference(normalizeIdentities(value.draft));draft.classCoverage??=clone(baseline.classCoverage);
  const workspace={...value,baseline,draft:initializeCurriculum(draft)};
  const report=workspace.generationReport;
  if(report&&(!validReportMetrics(report.before)||!validReportMetrics(report.after)||typeof report.signature!=='string'))delete workspace.generationReport;
  return workspace;
}

function validReportMetrics(metrics) {
  const nonnegative=value=>Number.isInteger(value)&&value>=0;
  return nonnegative(metrics?.gapMinutes)&&nonnegative(metrics.windowCount)&&
    Array.isArray(metrics.people)&&metrics.people.every(person=>typeof person?.personId==='string'&&
      typeof person.label==='string'&&nonnegative(person.gapMinutes)&&Array.isArray(person.days)&&
      person.days.every(day=>Array.isArray(day?.windows)&&day.windows.every(window=>nonnegative(window?.minutes))));
}

export function validHours(range) {
  if (!range || typeof range !== 'object') return false;
  const start = range.start === '' ? 0 : clockMinute(range.start);
  const end = range.end === '' ? 1440 : clockMinute(range.end);
  return start !== null && end !== null && start < end;
}

export function withinHours(teacher, day, {start,end}) {
  const range = teacher.hours?.[day];
  return !range || (start >= (clockMinute(range.start) ?? 0) && end <= (clockMinute(range.end) ?? 1440));
}

export function proposedTime(shift, slot, className) {
  const timings = timingForClass(shift,className);
  if (!timings || !/^\d{2}:\d{2}$/.test(timings.start)) return '';
  const [h,m] = timings.start.split(':').map(Number);
  if (h > 23 || m > 59 || !Number.isInteger(timings.duration) || timings.duration < 10 || timings.duration > 120 || !Number.isInteger(timings.breakAfter) || timings.breakAfter < 0 || timings.breakAfter >= shift.slots || !Number.isInteger(timings.breakMinutes) || timings.breakMinutes < 0 || timings.breakMinutes > 120) return '';
  const start = h * 60 + m + slot * timings.duration + (timings.breakAfter && slot >= timings.breakAfter ? timings.breakMinutes : 0);
  if (start + timings.duration > 1440) return '';
  const format = total => `${String(Math.floor(total / 60)).padStart(2,'0')}:${String(total % 60).padStart(2,'0')}`;
  return `${format(start)}–${format(start + timings.duration)}`;
}

export function pendingCount(plan) { return plan.pending.filter(x => !x.confirmed).length + plan.legend.filter(x => !x.confirmed).length; }
export function workload(teacher) { const counts = {}; for (const value of teacher.cells.flat()) if (value) counts[value] = (counts[value] || 0) + 1; return counts; }
