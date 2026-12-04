import {escapeHtml as esc, DAYS, proposedTime, isClass, timingForClass, activityClockClass} from './model.js';
import {weekSummary, duration, windowImpact} from './week-view.js';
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

function impactMetric(label,before,after) {
  return `<div class="home-metric">
    <dt>${label}</dt>
    <dd><span class="home-metric-before"><span class="sr-only">Antes: </span>${before}</span>
      <span class="home-metric-arrow" aria-hidden="true">→</span>
      <strong><span class="sr-only">Depois: </span>${after}</strong></dd>
  </div>`;
}

export function homePage(workspace) {
  const plan = workspace.draft;
  const count = overview(plan);
  const {metrics, applied} = weekSummary(workspace);
  const published=applied&&workspace.generationReport.source==='published-reference';
  const state = applied ? published?'Proposta de referência':'Proposta aplicada' : workspace.generationReport ? 'Rascunho alterado · recalcule' : 'Sem proposta aplicada';
  const modules = [
    ['teachers', 'people', 'Professores', count.teachers, 'professores e funções', 'Disponibilidade e atividades'],
    ['classes', 'classes', 'Turmas', count.classes, 'turmas', 'Turnos e horários das salas'],
    ['loads', 'book', 'Aulas por turma', count.lessons, 'aulas semanais', 'Matérias e carga semanal'],
    ['rules', 'clock', 'Rotina da escola', plan.shifts.length, 'turnos', 'Aulas, intervalos e regras']
  ];
  const {affected,longest}=windowImpact(metrics);
  const before=applied?windowImpact(workspace.generationReport.before):null;
  const waiting=affected===0?'Sem janelas de mais de 1 hora seguida'
    : affected===1?'1 professor ou função com espera de mais de 1 hora seguida'
    : `${affected} professores ou funções com espera de mais de 1 hora seguida`;
  return `<section class="workspace-section" aria-labelledby="home-title">
    <div class="home-heading ${before?'has-home-impact':''}">
      <div class="home-heading-copy"><h1 id="home-title">Montar a grade</h1>
        <p>${before?`${state}${plan.demo?' · Exemplo fictício':''}`:plan.demo?'Confira os dados do exemplo e gere uma proposta.':'Confira os dados e gere uma proposta.'}</p>
      </div>
      <span class="school-clock" role="img" aria-label="Hora local">
        <span class="clock-dial" aria-hidden="true">
          <span class="clock-numeral clock-12">12</span><span class="clock-numeral clock-3">3</span>
          <span class="clock-numeral clock-6">6</span><span class="clock-numeral clock-9">9</span>
          <span class="clock-hand clock-hour"></span><span class="clock-hand clock-minute"></span>
          <span class="clock-hand clock-second"></span>
        </span>
      </span>
      ${before?`<dl class="home-impact" aria-label="Antes e depois da proposta">
        ${impactMetric('Pessoas com janela de mais de 1h',before.affected,affected)}
        ${impactMetric('Maior intervalo seguido',duration(before.longest),duration(longest))}
      </dl>`:''}
    </div>
    <div class="module-cards">${modules.map(([page, symbol, title, value, unit, description])=>`
      <button class="module-card card-${page}" data-action="page" data-page="${page}">
        <span class="module-icon">${icon(symbol,24)}</span>
        <strong class="module-card-title">${title}</strong>
        <span class="module-description">${description}</span>
        <span class="module-count"><b>${value}</b> ${unit}</span>
      </button>`).join('')}</div>
    <div class="proposal-bar">
      ${published?`<button class="button generate-action" data-action="page" data-page="schedule">${icon('check',20)} Ver melhor proposta</button>
      <button class="text-button" data-action="generate">Gerar outra proposta</button>`: `<button class="button generate-action" data-action="generate">${icon('sparkle',20)} Gerar melhor grade</button>
      <p>Você compara antes de aplicar.</p>`}
    </div>
    <div class="current-grade">
      <div><h2>Horário atual</h2>${before?'':`<p>${waiting}.${longest?' Maior intervalo: '+duration(longest)+'.':''}</p><small>${state}${plan.demo?' · Exemplo fictício':''}</small>`}</div>
      <button class="text-button" data-action="window-details">Ver janelas</button>
    </div>
  </section>`;
}
export function classesPage(plan,shift,selected){
  const classes=plan.classCoverage.filter(c=>c.shiftId===shift.id),chosen=classes.find(c=>c.className===selected)||classes[0];
  return `<section class="class-cards" aria-label="Turmas deste turno">${classes.map(c=>{const n=c.positions.flat().filter(Boolean).length;return `<button class="class-card ${c===chosen?'selected':''}" data-action="select-class" data-class="${esc(c.className)}"><span class="class-code">${esc(c.className)}</span><span>${n} aulas por semana</span><small>${esc(shift.label)}</small></button>`;}).join('')}<button class="class-card add-class" data-action="new-class"><strong>+</strong><span>Adicionar turma</span></button></section>${chosen?`<section class="panel"><div class="panel-heading"><div><h2>Quando a turma ${esc(chosen.className)} precisa de aula?</h2><p>Marque os horários que precisam ser atendidos. As cargas serão conferidas antes da geração.</p></div></div><div class="availability-grid"><div></div>${DAYS.map(d=>`<strong>${d.slice(0,3)}</strong>`).join('')}${Array.from({length:shift.slots},(_,s)=>`<span>${s+1}ª</span>${chosen.positions.map((day,d)=>`<label class="availability-check"><input type="checkbox" data-change="class-coverage" data-class="${esc(chosen.className)}" data-day="${d}" data-slot="${s}" aria-label="${esc(chosen.className)}, ${DAYS[d]}, ${s+1}ª aula" ${day[s]?'checked':''}><span>✓</span></label>`).join('')}`).join('')}</div><div class="panel-actions"><button class="button secondary" data-action="class-loads" data-class="${esc(chosen.className)}">Conferir aulas desta turma ${icon('arrow',18)}</button></div></section>`:''}`;
}
export function teacherDetails(plan,shift,teacher){
  if(!teacher)return '';
  const loads=plan.teachingLoads.filter(l=>l.shiftId===shift.id&&l.teacherIds.includes(teacher.id)),activities=teacher.cells.flatMap((day,d)=>day.flatMap((v,s)=>v&&!isClass(v)?[{code:v,day:d,slot:s}]:[]));
  return `<section class="panel teacher-profile"><div class="panel-heading"><div><h2>Aulas de ${esc(teacher.label)}</h2><p>${loads.reduce((n,l)=>n+l.lessons,0)} aulas por semana neste turno · quantidades extraídas da referência</p></div><button class="button secondary" data-action="new-load" data-teacher="${esc(teacher.id)}">Adicionar aulas</button></div><div class="profile-loads">${loads.map(l=>`<div class="profile-load"><strong>${esc(l.className)}</strong><label>Matéria<input data-change="load-subject" data-id="${esc(l.id)}" aria-label="Matéria de ${esc(teacher.label)} para ${esc(l.className)}" value="${esc(l.subject||'')}" maxlength="80" placeholder="A confirmar"></label><label>Aulas por semana<input type="number" min="0" max="${shift.slots*5}" value="${l.lessons}" data-change="load-count" data-id="${esc(l.id)}" aria-label="Carga de ${esc(teacher.label)} para ${esc(l.className)}"></label></div>`).join('')||'<p class="section-note">Nenhuma aula atribuída neste turno.</p>'}</div><details class="profile-activities"><summary>Atividades e compromissos fixos <span>${activities.length}</span></summary><p>O cálculo respeita as posições cadastradas. HL é hora livre remunerada e fica fora da espera.</p><div class="activity-chips">${activities.map(a=>`<button data-action="edit-activity" data-day="${a.day}" data-slot="${a.slot}"><strong>${esc(a.code)}</strong><span>${DAYS[a.day]} · ${a.slot+1}ª aula</span></button>`).join('')}</div><button class="button secondary" data-action="add-activity">Adicionar compromisso fixo</button></details></section>`;
}
export function schoolBoard(plan,shift,day) {
  const classes=plan.classCoverage.filter(c=>c.shiftId===shift.id);
  const slots=Array.from({length:shift.slots},(_,slot)=>slot);
  const names=(c,s)=>shift.teachers.filter(t=>t.cells[day][s]===c.className).map(t=>t.label);
  const cell=(c,s)=>{
    const staff=names(c,s);
    return staff.length?`<strong>${staff.map(esc).join('<br>')}</strong>`
      :c.positions[day][s]?'<span class="uncovered">Aula sem professor</span>':'<span class="not-required">Sem aula prevista</span>';
  };
  const groups=shift.fundamentalOneTiming
    ? [classes.filter(c=>timingForClass(shift,c.className)===shift.fundamentalOneTiming),
       classes.filter(c=>timingForClass(shift,c.className)===shift.timing)]
    : [classes];
  return `<section class="panel school-board" aria-label="Grade do dia">
    <div class="panel-heading"><div><h2>${DAYS[day]} · ${esc(shift.label)}</h2><p>Escolha um dia para ver as turmas e os horários.</p></div>
    <button type="button" class="button secondary" data-action="print-schedule">Imprimir dia</button></div>
    <div class="school-days" role="group" aria-label="Dia da semana">${DAYS.map((name,d)=>`<button data-action="day" data-day="${d}" aria-label="${name}" aria-pressed="${d===day}" class="${d===day?'active':''}">${name.slice(0,3)}</button>`).join('')}</div>
    <div class="school-table">${groups.map((group,index)=>group.length?`<table>
      ${shift.fundamentalOneTiming?`<caption>Fundamental ${index===0?'I':'II'}</caption>`:''}
      <thead><tr><th scope="col">Turma</th>${slots.map(s=>`<th scope="col">${s+1}ª aula<small>${esc(proposedTime(shift,s,group[0].className))}</small></th>`).join('')}</tr></thead>
      <tbody>${group.map(c=>`<tr><th scope="row"><button data-action="school-class" data-class="${esc(c.className)}">${esc(c.className)}</button></th>${slots.map(s=>`<td>${cell(c,s)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>`:'').join('')}</div>
    <div class="school-mobile">${classes.map(c=>`<article>
      <button class="class-mobile-title" data-action="school-class" data-class="${esc(c.className)}">Turma ${esc(c.className)} ${icon('arrow',18)}</button>
      ${slots.map(s=>`<div><span>${s+1}ª aula<small>${esc(proposedTime(shift,s,c.className))}</small></span><div>${cell(c,s)}</div></div>`).join('')}
    </article>`).join('')}</div>
    <div class="school-table print-teachers"><table>
      <caption>Por professor</caption><thead><tr><th scope="col">Professor</th>${slots.map(s=>`<th scope="col">${s+1}ª posição</th>`).join('')}</tr></thead>
      <tbody>${shift.teachers.filter(t=>t.cells[day].some(Boolean)).map(t=>`<tr><th scope="row">${esc(t.label)}</th>
        ${slots.map(s=>{const value=t.cells[day][s];return `<td>${value?`<strong>${esc(value)}</strong><small>${esc(proposedTime(shift,s,isClass(value)?value:activityClockClass(t)))}</small>`:'—'}</td>`;}).join('')}</tr>`).join('')}</tbody>
    </table></div>
  </section>`;
}
