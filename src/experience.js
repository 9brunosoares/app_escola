import {escapeHtml as esc, DAYS, proposedTime, isClass} from './model.js';
import {weekSummary, weekChart, duration} from './week-view.js';
import {curriculumIssues} from './curriculum.js';

export const icons={
  people:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m2-16a3 3 0 0 1 0 6m2 10v-3a6 6 0 0 0-2-4"/>',
  classes:'<path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6M9 9h.01M15 9h.01"/>',
  book:'<path d="M12 6v15M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2Z"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  sparkle:'<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  leaf:'<path d="M19 4C8 2 2 10 8 16s14-1 11-12ZM5 21l9-10"/>'
};
export const icon=(name,size=24)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||icons.arrow}</svg>`;
export function overview(plan){
  return {teachers:new Set(plan.shifts.flatMap(s=>s.teachers.map(t=>t.personId||`${s.id}:${t.id}`))).size,classes:plan.classCoverage.length,lessons:plan.teachingLoads.reduce((n,l)=>n+l.lessons,0),subjects:new Set(plan.teachingLoads.map(l=>l.subject?.trim()).filter(Boolean)).size,unknownSubjects:plan.teachingLoads.filter(l=>l.lessons&&!l.subject?.trim()).length,issues:curriculumIssues(plan)};
}
export function homePage(workspace) {
  const plan = workspace.draft;
  const count = overview(plan);
  const {metrics, daily, applied} = weekSummary(workspace);
  const state = applied ? 'Proposta aplicada' : workspace.generationReport ? 'Rascunho alterado · recalcule' : 'Sem proposta aplicada';
  const modules = [
    ['teachers', 'people', 'Professores', count.teachers, 'professores e funções', 'Disponibilidade e compromissos fixos.'],
    ['classes', 'classes', 'Turmas', count.classes, 'turmas', 'Turno e horários de cada sala.'],
    ['loads', 'book', 'Aulas por turma', count.lessons, 'aulas semanais', 'Matérias, professores e carga semanal.'],
    ['rules', 'clock', 'Rotina da escola', plan.shifts.length, 'turnos', 'Horários das aulas, intervalos e regras.']
  ];
  return `<section class="week-console" aria-labelledby="week-title">
    <div class="console-copy">
      <span class="console-state"><i aria-hidden="true"></i>${plan.demo?'Exemplo fictício · ':''}${state}</span>
      <h1 id="week-title">Grade semanal</h1>
      <div class="week-measures">
        <div><strong>${metrics.windowCount}</strong><span>${metrics.windowCount===1?'janela':'janelas'} na escola</span></div>
        <div><strong>${duration(metrics.gapMinutes)}</strong><span>de espera estimada</span></div>
      </div>
      <div class="console-actions"><button class="button generate-action" data-action="generate">${icon('sparkle',20)} Gerar melhor grade</button>
      <button class="window-action" data-action="window-details">Ver janelas</button></div>
      <p>Compare a proposta antes de aplicá-la.</p>
    </div>
    ${weekChart(daily)}
  </section>
  <section class="workspace-section" aria-labelledby="modules-title">
    <div class="workspace-heading"><h2 id="modules-title">Dados da escola</h2><p>Escolha o que deseja revisar.</p></div>
    <div class="module-cards">${modules.map(([page, symbol, title, value, unit, description])=>`
      <button class="module-card card-${page}" data-action="page" data-page="${page}">
        <span class="module-icon">${icon(symbol,24)}</span>
        <strong class="module-card-title">${title}</strong>
        <span class="module-description">${description}</span>
        <span class="module-count"><b>${value}</b> ${unit}</span>
      </button>`).join('')}</div>
    <p class="source-line">${icon('clock',16)}${plan.demo?'Dados fictícios para experimentar o planejamento.':'Base importada. Disponibilidades e horários de aula ainda precisam de confirmação.'}</p>
  </section>`;
}
export function classesPage(plan,shift,selected){
  const classes=plan.classCoverage.filter(c=>c.shiftId===shift.id),chosen=classes.find(c=>c.className===selected)||classes[0];
  return `<section class="class-cards" aria-label="Turmas deste turno">${classes.map(c=>{const n=c.positions.flat().filter(Boolean).length;return `<button class="class-card ${c===chosen?'selected':''}" data-action="select-class" data-class="${esc(c.className)}"><span class="class-code">${esc(c.className)}</span><span>${n} aulas por semana</span><small>${esc(shift.label)}</small></button>`;}).join('')}<button class="class-card add-class" data-action="new-class"><strong>+</strong><span>Adicionar turma</span></button></section>${chosen?`<section class="panel"><div class="panel-heading"><div><h2>Quando a turma ${esc(chosen.className)} precisa de aula?</h2><p>Marque os horários que precisam ser atendidos. As cargas serão conferidas antes da geração.</p></div></div><div class="availability-grid"><div></div>${DAYS.map(d=>`<strong>${d.slice(0,3)}</strong>`).join('')}${Array.from({length:shift.slots},(_,s)=>`<span>${s+1}ª</span>${chosen.positions.map((day,d)=>`<label class="availability-check"><input type="checkbox" data-change="class-coverage" data-class="${esc(chosen.className)}" data-day="${d}" data-slot="${s}" aria-label="${esc(chosen.className)}, ${DAYS[d]}, ${s+1}ª aula" ${day[s]?'checked':''}><span>✓</span></label>`).join('')}`).join('')}</div><div class="panel-actions"><button class="button secondary" data-action="class-loads" data-class="${esc(chosen.className)}">Conferir aulas desta turma ${icon('arrow',18)}</button></div></section>`:''}`;
}
export function teacherDetails(plan,shift,teacher){
  if(!teacher)return '';
  const loads=plan.teachingLoads.filter(l=>l.shiftId===shift.id&&l.teacherIds.includes(teacher.id)),activities=teacher.cells.flatMap((day,d)=>day.flatMap((v,s)=>v&&!isClass(v)?[{code:v,day:d,slot:s}]:[]));
  return `<section class="panel teacher-profile"><div class="panel-heading"><div><h2>Aulas de ${esc(teacher.label)}</h2><p>${loads.reduce((n,l)=>n+l.lessons,0)} aulas por semana neste turno · quantidades extraídas da referência</p></div><button class="button secondary" data-action="new-load" data-teacher="${esc(teacher.id)}">Adicionar aulas</button></div><div class="profile-loads">${loads.map(l=>`<div class="profile-load"><strong>${esc(l.className)}</strong><label>Matéria<input data-change="load-subject" data-id="${esc(l.id)}" aria-label="Matéria de ${esc(teacher.label)} para ${esc(l.className)}" value="${esc(l.subject||'')}" maxlength="80" placeholder="A confirmar"></label><label>Aulas por semana<input type="number" min="0" max="${shift.slots*5}" value="${l.lessons}" data-change="load-count" data-id="${esc(l.id)}" aria-label="Carga de ${esc(teacher.label)} para ${esc(l.className)}"></label></div>`).join('')||'<p class="section-note">Nenhuma aula atribuída neste turno.</p>'}</div><details class="profile-activities"><summary>Atividades e compromissos fixos <span>${activities.length}</span></summary><p>Esses compromissos ocupam o horário do professor e são respeitados no cálculo. As siglas ainda precisam de confirmação.</p><div class="activity-chips">${activities.map(a=>`<button data-action="edit-activity" data-day="${a.day}" data-slot="${a.slot}"><strong>${esc(a.code)}</strong><span>${DAYS[a.day]} · ${a.slot+1}ª aula</span></button>`).join('')}</div><button class="button secondary" data-action="add-activity">Adicionar compromisso fixo</button></details></section>`;
}
export function schoolBoard(plan,shift,day){
  const classes=plan.classCoverage.filter(c=>c.shiftId===shift.id);
  const names=(c,s)=>shift.teachers.filter(t=>t.cells[day][s]===c.className).map(t=>t.label);
  const slot=(c,s)=>{const staff=names(c,s);return staff.length?`<strong>${staff.map(n=>esc(n)).join('<br>')}</strong>`:c.positions[day][s]?'<span class="uncovered">Aula sem professor</span>':'<span class="not-required">Sem aula prevista</span>';};
  return `<section class="panel school-board"><div class="panel-heading"><div><h2>A distribuição de ${esc(shift.label.toLocaleLowerCase('pt-BR'))}</h2><p>Escolha um dia. Cada linha é uma turma; cada coluna é uma aula.</p></div></div><div class="school-days" role="group" aria-label="Dia da semana">${DAYS.map((name,d)=>`<button data-action="day" data-day="${d}" aria-label="${name}" aria-pressed="${d===day}" class="${d===day?'active':''}">${name.slice(0,3)}</button>`).join('')}</div><div class="school-table"><table><thead><tr><th>Turma</th>${Array.from({length:shift.slots},(_,s)=>`<th>${s+1}ª aula<small>${esc(proposedTime(shift,s))}</small></th>`).join('')}</tr></thead><tbody>${classes.map(c=>`<tr><th><button data-action="school-class" data-class="${esc(c.className)}">${esc(c.className)}</button></th>${Array.from({length:shift.slots},(_,s)=>`<td>${slot(c,s)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="school-mobile">${classes.map(c=>`<article><button class="class-mobile-title" data-action="school-class" data-class="${esc(c.className)}">Turma ${esc(c.className)} ${icon('arrow',18)}</button>${Array.from({length:shift.slots},(_,s)=>`<div><span>${s+1}ª aula<small>${esc(proposedTime(shift,s))}</small></span><div>${slot(c,s)}</div></div>`).join('')}</article>`).join('')}</div></section>`;
}
