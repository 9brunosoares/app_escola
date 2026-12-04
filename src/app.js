import { DAYS, STORAGE_KEY, clone, escapeHtml as esc, isClass, stats, classNames, internalEmpty, gapCount, createWorkspace, validateWorkspace, proposedTime, pendingCount, validHours, activityClockClass } from './model.js';
import { groupAt, moveGroup } from './optimizer.js';
import { assertTeacherCanAttend } from './generation-model.js';
import { linkedTeacherRecords, teacherInShift, teacherMatchesQuery } from './identities.js';
import { renderLoadEditor, loadAction, loadChange, loadSubmit } from './load-editor.js';
import { renderGenerationReport } from './generator-ui.js';
import {homePage, classesPage, teacherDetails, icon as mark, schoolBoard} from './experience.js';

import {windowDetails} from './week-view.js';
import {canOpenReferenceProposal,openReferenceProposal} from './reference-proposal.js';

const root = document.querySelector('#app');
let workspace, toastTimer, schoolClockTimer, saveIssue=false;
const ui = { page:'home', shift:'tarde', teacher:null, mode:'teacher', turma:'', day:0, reference:false, query:'' };
const svg = (name, size=20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${{
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18M7 15h3m4 0h3M7 18h3"/>',
  people:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-2a6 6 0 0 1 12 0v2m2-16a3 3 0 0 1 0 6m2 10v-2a6 6 0 0 0-2-4"/>',
  rules:'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor"/><circle cx="15" cy="12" r="2" fill="currentColor"/><circle cx="8" cy="18" r="2" fill="currentColor"/>',
  spark:'<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Z"/>',
  download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  upload:'<path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>'
}[name] || ''}</svg>`;
const label = text => text.toLocaleLowerCase('pt-BR').replace(/(^|\s)\p{L}/gu, s=>s.toLocaleUpperCase('pt-BR'));
const initials = text => text.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('');
const currentPlan = () => ui.reference ? workspace.baseline : workspace.draft;
const currentShift = () => currentPlan().shifts.find(s=>s.id===ui.shift) || currentPlan().shifts[0];
const draftShift = () => workspace.draft.shifts.find(s=>s.id===ui.shift);
const selectedTeacher = () => currentShift().teachers.find(t=>t.id===ui.teacher) || currentShift().teachers[0];
const colour = value => [...value].reduce((sum,c)=>sum+c.charCodeAt(0),0)%5;
const hasChanges = () => JSON.stringify(workspace.baseline)!==JSON.stringify(workspace.draft);
function toast(message) { const box=document.querySelector('#toast');box.textContent=message;box.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.classList.remove('visible'),5000); }
function save() { workspace.updatedAt=new Date().toISOString();try { localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));saveIssue=false; } catch { saveIssue=true;toast('Não foi possível salvar neste navegador. Exporte uma cópia para preservar as alterações.'); } }
function normalizeSelection() {
  if (!currentPlan().shifts.some(s=>s.id===ui.shift)) ui.shift=currentPlan().shifts[0].id;
  const shift=currentShift();
  if (!shift.teachers.some(t=>t.id===ui.teacher)) ui.teacher=shift.teachers.find(t=>t.label==='DIANA')?.id || shift.teachers[0]?.id;
  if (!classNames(shift,currentPlan()).includes(ui.turma)) ui.turma=classNames(shift,currentPlan())[0] || '';
}
function editingContext(){return {plan:workspace.draft,shift:draftShift(),dialog,save,render,toast,replacePlan:plan=>{workspace.draft=plan;},selectTeacher:id=>{ui.teacher=id;},selectClass:name=>{ui.turma=name;}};}
function selectShift(id) {
  const counterpart=teacherInShift(currentPlan(),id,selectedTeacher());
  ui.shift=id;ui.teacher=counterpart?.id||null;ui.query='';
}
function identityLinks(teacher) {
  const records=linkedTeacherRecords(currentPlan(),teacher);
  if(!teacher || (records.length<2 && (!teacher.sourceLabel || teacher.sourceLabel===teacher.label)))return '';
  return `<div class="identity-links">${records.length>1?`<span>Turnos associados</span><div>${records.map(record=>`<button type="button" class="text-button" data-action="identity-shift" data-id="${esc(record.shift.id)}" data-teacher="${esc(record.teacher.id)}" ${record.shift.id===ui.shift?'aria-current="true"':''}>${esc(record.shift.label)}</button>`).join('')}</div>`:''}${teacher.sourceLabel&&teacher.sourceLabel!==teacher.label?`<small>Nome no documento: ${esc(teacher.sourceLabel)}</small>`:''}</div>`;
}
const pages = {home:'inicio',classes:'turmas',schedule:'horarios',teachers:'professores',loads:'cargas',rules:'regras'};
function routeUrl() {
  const parameters=new URLSearchParams({turno:ui.shift,professor:ui.teacher||'',visao:ui.mode,turma:ui.turma,dia:String(ui.day),referencia:ui.reference?'1':'0'});
  return `#${pages[ui.page]}?${parameters}`;
}
function readRoute() {
  const [page,query='']=location.hash.slice(1).split('?');
  ui.page=Object.keys(pages).find(key=>pages[key]===page)||'home';
  const parameters=new URLSearchParams(query);
  ui.shift=parameters.get('turno')||ui.shift;ui.teacher=parameters.get('professor')||ui.teacher;
  ui.mode=['class','school'].includes(parameters.get('visao'))?parameters.get('visao'):'teacher';ui.turma=parameters.get('turma')||'';
  ui.day=Math.max(0,Math.min(4,Number(parameters.get('dia'))||0));ui.reference=parameters.get('referencia')==='1';
}
function navigate(update) { update();normalizeSelection();history.pushState(null,'',routeUrl());render(); }
window.addEventListener('popstate',()=>{if(workspace){readRoute();render();}});
function dialog(content, {wide=false,onClose}={}) {
  document.querySelector('dialog')?.close();
  const d=document.createElement('dialog');d.className=wide?'modal wide':'modal';
  d.innerHTML=`<button class="icon-button modal-close" type="button" data-action="close-modal" aria-label="Fechar">${svg('close')}</button>${content}`;
  document.body.append(d);d.addEventListener('close',()=>{onClose?.();d.remove();},{once:true});d.showModal();return d;
}

function nav() {
  return [['schedule','calendar','Horários'],['teachers','people','Professores'],['loads','grid','Cargas de aula'],['rules','rules','Regras']].map(([page,icon,text])=>`<button type="button" data-action="page" data-page="${page}" class="nav-item ${ui.page===page?'active':''}" ${ui.page===page?'aria-current="page"':''}>${svg(icon)}<span>${text}</span>${page==='rules'?`<span class="nav-count">${pendingCount(workspace.draft)}</span>`:''}</button>`).join('');
}
function header() {
  const names={home:'Início',schedule:'Sua grade escolar',teachers:'Professores',classes:'Turmas',loads:'Aulas por turma',rules:'Rotina da escola'};
  return `<div class="app-shell"><header class="app-header"><button class="brand" data-action="page" data-page="home" aria-label="Entre Aulas, início"><img src="./icon.svg" width="42" height="42" alt=""><span>entre<span class="brand-light">aulas</span></span></button><div class="header-end"><span class="save-indicator"><i></i>${saveIssue?'Faça uma cópia':'Salvo neste aparelho'}</span><button class="button secondary" data-action="page" data-page="schedule">${svg('calendar',18)} Ver grade</button><button class="more-button" data-action="tools" aria-label="Cópias e arquivos">···</button></div></header><main id="main" class="${ui.page==='home'?'home-main':'module-main'}">
  ${ui.page==='home'?'':`<div class="module-heading"><button class="back-home" data-action="page" data-page="home">← Voltar ao início</button><div class="module-title"><div><span class="eyebrow">${ui.page==='schedule'?'RESULTADO E CONSULTA':'SEU PLANEJAMENTO'}</span><h1>${names[ui.page]}</h1><p>${ui.page==='teachers'?'Revise disponibilidade, cargas e compromissos fixos por professor.':ui.page==='classes'?'Defina os turnos e horários em que cada turma precisa de aula.':ui.page==='loads'?'Quem ensina, o que ensina e quantas vezes na semana.':ui.page==='rules'?'Configure horários, intervalos e regras comuns da escola.':'Confira as janelas e consulte a distribuição das aulas.'}</p></div>${ui.page==='teachers'?'<button class="button primary" data-action="new-teacher">+ Adicionar professor</button>':''}</div></div>`}
  ${!['home','rules'].includes(ui.page)?`<div class="shift-bar"><div class="segmented" role="group" aria-label="Turno">${currentPlan().shifts.map(s=>`<button data-action="shift" data-id="${esc(s.id)}" class="${s.id===ui.shift?'active':''}" aria-pressed="${s.id===ui.shift}">${esc(s.label)}</button>`).join('')}</div><span class="source-chip">${workspace.draft.demo?'Exemplo fictício':'Referência importada · a confirmar'}</span></div>`:''}`;
}
function footer(){return `</main><footer class="app-footer"><span><img src="./icon.svg" width="20" height="20" alt=""> Entre Aulas</span><span>${saveIssue?'Exporte uma cópia':'Planejamento neste aparelho'}</span></footer><input type="file" id="import-file" accept="application/json,.json" hidden></div>`;}

function kpis() {
  const shift=currentShift(), value=stats(shift,currentPlan());
  return `<section class="kpis" aria-label="Resumo do turno">${[
    ['people','Professores no turno',value.teachers,'Neste turno'],
    ['grid','Turmas identificadas',value.classes,'Códigos presentes na referência'],
    ['calendar','Aulas por dia',shift.slots,'De segunda a sexta'],
    ['clock','Janelas a revisar',value.gaps,'Ainda não equivalem a minutos de espera']
  ].map(([icon,title,count,detail],i)=>`<article class="kpi"><div class="kpi-top"><span>${title}</span><span class="kpi-icon ${i===3?'amber':''}">${svg(icon,18)}</span></div><strong>${count}</strong><small>${detail}</small></article>`).join('')}</section>`;
}
function teacherOptions() { return currentShift().teachers.map(t=>`<option value="${esc(t.id)}" ${t.id===ui.teacher?'selected':''}>${esc(label(t.label))}</option>`).join(''); }
function selector() {
  return `<div class="board-tools"><div class="segmented compact" role="group" aria-label="Visualização"><button type="button" data-action="mode" data-mode="school">Turno completo</button><button type="button" data-action="mode" data-mode="teacher" class="${ui.mode==='teacher'?'active':''}" aria-pressed="${ui.mode==='teacher'}">Por professor</button><button type="button" data-action="mode" data-mode="class" class="${ui.mode==='class'?'active':''}" aria-pressed="${ui.mode==='class'}">Por turma</button></div><label class="select-label"><span class="sr-only">${ui.mode==='teacher'?'Professor':'Turma'}</span><select data-change="${ui.mode==='teacher'?'teacher':'class'}">${ui.mode==='teacher'?teacherOptions():classNames(currentShift(),currentPlan()).map(t=>`<option ${t===ui.turma?'selected':''}>${esc(t)}</option>`).join('')}</select></label><button type="button" class="text-button reference-toggle" data-action="reference">${svg('calendar',17)}${ui.reference?'Ver horário em edição':'Ver horário original'}</button></div>`;
}
function cell(day,slot) {
  const shift=currentShift();
  if (ui.mode==='class') {
    const teachers=shift.teachers.filter(t=>t.cells[day][slot]===ui.turma);
    return teachers.length?`<div class="lesson class-${colour(ui.turma)}"><strong>${esc(ui.turma)}</strong><span>${teachers.map(t=>esc(label(t.label))).join('<br>')}</span>${teachers.length>1?'<small>Aula compartilhada</small>':''}</div>`:'<div class="empty-cell"><span>Sem registro</span></div>';
  }
  const teacher=selectedTeacher();if(!teacher)return '';
  const value=teacher.cells[day][slot], gap=internalEmpty(teacher.cells).some(p=>p.day===day&&p.slot===slot);
  if (!value) return `<div class="empty-cell ${gap?'gap':''}"><span>${gap?'Vazio interno':teacher.availability[day][slot]?'Disponível':'Sem disponibilidade'}</span>${gap?'<small>A revisar</small>':''}</div>`;
  const entry=currentPlan().legend.find(l=>l.code===value);
  return `<button type="button" class="lesson ${isClass(value)?'class-'+colour(value):'activity'}" data-action="cell" data-day="${day}" data-slot="${slot}" ${ui.reference?'disabled':''} aria-label="${esc(value)}, ${DAYS[day]}, ${slot+1}ª posição"><strong>${esc(value)}</strong>${teacher.locks?.[day]?.[slot]?'<small class="locked-label">Fixada</small>':''}<span>${isClass(value)?'Aula · turma '+esc(value):esc(entry?.label || 'Atividade a confirmar')}</span>${!isClass(value)?`<small>${entry?.confirmed?'Descrição confirmada':'A confirmar · posição fixa'}</small>`:''}</button>`;
}
function schedule() {
  const shift=currentShift(), teacher=selectedTeacher();
  if(ui.mode==='school')return renderGenerationReport(workspace)+schoolBoard(currentPlan(),shift,ui.day)+`<div class="result-navigation"><button class="button secondary" data-action="mode" data-mode="teacher">Consultar por professor</button><button class="button secondary" data-action="mode" data-mode="class">Consultar por turma</button></div>`;
  return `${renderGenerationReport(workspace)}<section class="panel board"><div class="panel-heading"><div><h2>Grade semanal</h2><p>${ui.reference?'Horário original · consulta':ui.mode==='teacher'&&teacher?esc(label(teacher.label)):'Acompanhamento das turmas'}</p></div><span class="pill ${ui.reference?'':'green'}">${ui.reference?'Original':workspace.generationReport?.signature===JSON.stringify(workspace.draft)?'Proposta aplicada':'Horário em edição'}</span></div>${selector()}
    <div class="day-picker" role="group" aria-label="Dia da semana">${DAYS.map((d,i)=>`<button type="button" data-action="day" data-day="${i}" aria-pressed="${ui.day===i}" class="${ui.day===i?'active':''}">${d.slice(0,3)}</button>`).join('')}</div>
    <div class="week-table"><table><caption class="sr-only">Grade de ${ui.mode==='teacher'?esc(teacher?.label||'professor'):esc(ui.turma)}, ${esc(shift.label)}</caption><thead><tr><th scope="col">POSIÇÃO</th>${DAYS.map(d=>`<th scope="col">${d}<small>${shift.slots} posições</small></th>`).join('')}</tr></thead><tbody>${Array.from({length:shift.slots},(_,slot)=>`<tr><th scope="row"><strong>${slot+1}ª</strong><small>posição</small></th>${DAYS.map((_,day)=>`<td>${cell(day,slot)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="mobile-day">${Array.from({length:shift.slots},(_,slot)=>`<div class="mobile-slot"><div><strong>${slot+1}ª</strong><small>posição</small></div>${cell(ui.day,slot)}</div>`).join('')}</div>
    <div class="board-footer"><span><i class="legend-dot teaching"></i>Aula</span><span><i class="legend-dot duty"></i>Atividade</span><span><i class="legend-dot vacant"></i>Vazio interno</span><span class="board-note">Relógios e intervalos a confirmar</span></div></section>
    <div class="below-board"><section class="panel next-step"><span class="soft-icon">${svg('spark',24)}</span><div><h3>Explore um encaixe melhor</h3><p>O gerador reorganiza a semana, mantém as turmas atendidas e busca reduzir a espera dos professores.</p><button type="button" class="text-button" data-action="generate">Gerar nova proposta</button></div></section><section class="panel notes-card"><h3>${svg('info',18)} Um cuidado com a leitura</h3><p>Uma célula vazia pode representar indisponibilidade. HA e HI contam como presença. HL é hora livre remunerada.</p></section></div>
    ${hasChanges()?'<button type="button" class="text-button muted reset-button" data-action="reset">Restaurar o rascunho à referência</button>':''}`;
}
function teachersPage() { return identityLinks(selectedTeacher())+teachersContent()+teacherDetails(currentPlan(),currentShift(),selectedTeacher()); }
function teachersContent() {
  const shift=currentShift(),teacher=selectedTeacher();
  const filtered=shift.teachers.filter(t=>teacherMatchesQuery(t,ui.query));
  return `<div class="teachers-layout"><section class="panel"><div class="panel-heading"><div><h2>Professores</h2><p>${shift.teachers.length} registros neste turno</p></div></div><label class="search-field">${svg('search',18)}<input id="teacher-search" type="search" placeholder="Buscar professor" aria-label="Buscar professor" value="${esc(ui.query)}"></label><div class="teacher-list">${filtered.length?filtered.map(t=>`<button type="button" class="teacher-row ${teacher?.id===t.id?'selected':''}" data-action="select-person" data-id="${esc(t.id)}"><span class="avatar colour-${colour(t.label)}">${esc(initials(t.label))}</span><span><strong>${esc(label(t.label))}</strong><small>${t.cells.flat().filter(isClass).length} registros de aula · ${internalEmpty(t.cells).length} ${internalEmpty(t.cells).length===1?'vazio interno':'vazios internos'}</small></span>${t.id===teacher?.id?svg('check',18):''}</button>`).join(''):'<p class="empty-message">Nenhum professor encontrado.</p>'}</div></section>
    <section class="panel availability-panel">${teacher?`<div class="panel-heading"><div><h2>${esc(label(teacher.label))}</h2><p>Disponibilidade provisória</p></div><span class="pill amber-pill">A confirmar</span></div><div class="availability-intro"><p>Inicialmente, todos os horários dos dias com compromissos foram considerados disponíveis. Dias sem registros ficaram bloqueados.</p><p>Marque onde o professor pode estar na escola. Após alterar a disponibilidade, gere uma nova proposta para reorganizar as aulas.</p></div><div class="availability-grid"><div></div>${DAYS.map(d=>`<strong>${d.slice(0,3)}</strong>`).join('')}${Array.from({length:shift.slots},(_,s)=>`<span>${s+1}ª</span>${DAYS.map((d,day)=>`<label class="availability-check"><input type="checkbox" data-change="availability" data-day="${day}" data-slot="${s}" ${teacher.availability[day][s]?'checked':''}  aria-label="${d}, ${s+1}ª posição, ${teacher.cells[day][s]?'compromisso existente':'disponibilidade'}"><span>${teacher.cells[day][s]?svg('calendar',15):svg('check',15)}</span></label>`).join('')}`).join('')}</div><div class="availability-key"><span>${svg('check',16)} Disponível</span><span>${svg('calendar',16)} Compromisso existente</span></div><button type="button" class="button secondary" data-action="teacher-hours">Editar chegada e saída</button><button type="button" class="button secondary" data-action="person-schedule">Ver grade deste professor</button>`:'<p class="empty-message">Sem professores neste turno.</p>'}</section></div>`;
}
function timingForm(shift,clock,title) {
  const timing=shift[clock];
  return `<form data-form="timing" data-id="${esc(shift.id)}" data-clock="${clock}"><h3>${esc(title)}</h3><div class="timing-fields"><label>Início<input type="time" name="start" value="${esc(timing?.start||'07:00')}" required></label><label>Minutos por aula<input type="number" name="duration" min="10" max="120" value="${esc(timing?.duration||45)}" required></label><label>Intervalo após a posição<input type="number" name="breakAfter" min="0" max="${shift.slots-1}" value="${esc(timing?.breakAfter||0)}" required></label><label>Minutos de intervalo<input type="number" name="breakMinutes" min="0" max="120" value="${esc(timing?.breakMinutes||0)}" required></label></div><p class="time-preview">${Array.from({length:shift.slots},(_,s)=>`<span>${s+1}ª ${esc(proposedTime({...shift,timing},s))}</span>`).join('')}</p><button class="button secondary" type="submit">Salvar horários</button></form>`;
}
function rulesPage() {
  const plan=workspace.draft;
  return `<div class="rules-layout"><section class="panel"><div class="panel-heading"><div><h2>O que ainda precisa ser confirmado</h2><p>Estas hipóteses permitem explorar os dados enquanto reunimos as respostas.</p></div><span class="pill amber-pill">${plan.pending.filter(p=>!p.confirmed).length} pendências</span></div><div class="pending-list">${plan.pending.map(p=>`<article class="pending-item ${p.confirmed?'confirmed':''}"><div><h3>${esc(p.title)}</h3><p>${esc(p.detail)}</p></div><label class="confirmation"><input type="checkbox" data-change="pending" data-id="${esc(p.id)}" ${p.confirmed?'checked':''}><span>${p.confirmed?'Confirmado':'Confirmar'}</span></label></article>`).join('')}</div></section>
    <section class="panel"><div class="panel-heading"><div><h2>Legenda das atividades</h2><p>Confira as descrições e revise as que ainda estão a confirmar.</p></div></div><div class="legend-editor">${plan.legend.map(entry=>`<div class="legend-row"><span class="code-pill">${esc(entry.code)}</span><label><span class="sr-only">Significado de ${esc(entry.code)}</span><input data-change="legend-label" data-code="${esc(entry.code)}" value="${esc(entry.label)}" maxlength="120"></label><label class="confirmation"><input type="checkbox" data-change="legend-confirm" data-code="${esc(entry.code)}" ${entry.confirmed?'checked':''}><span>${entry.confirmed?'Confirmado':'A confirmar'}</span></label></div>`).join('')}</div><p class="section-note">HA e HI contam como presença. O motor preserva a posição de HL e desconta esse tempo da espera.</p></section>
    <section class="panel"><div class="panel-heading"><div><h2>Horários das aulas</h2><p>Confira o início de cada aula e o intervalo. Tarde e noite ainda usam horários provisórios na referência.</p></div></div><div class="timings">${plan.shifts.map(shift=>shift.fundamentalOneTiming
      ?timingForm(shift,'timing',shift.label+' · Fundamental II e atividades')+timingForm(shift,'fundamentalOneTiming',shift.label+' · Fundamental I')
      :timingForm(shift,'timing',shift.label)).join('')}</div></section>
    <section class="panel sources-panel"><div class="panel-heading"><div><h2>Documentos de referência</h2><p>Os originais são preservados. Alterações ficam no rascunho do navegador.</p></div></div>${(plan.sources||[]).map(s=>`<div class="source-row">${svg('calendar',18)}<span>${esc(s.name)}</span><span class="pill">Importado</span></div>`).join('')||'<p class="section-note">Exemplo fictício, sem documentos importados.</p>'}<p class="section-note">Variações claras de nome já estão associadas ao mesmo professor entre turnos; as grafias originais foram preservadas. O horário de 2026 serve como referência; a carga do próximo ano permanece a confirmar.</p></section></div>`;
}
function render() {
  normalizeSelection();
  history.replaceState(null,'',routeUrl());
  root.innerHTML=header()+(ui.page==='home'?homePage(workspace):ui.page==='classes'?classesPage(currentPlan(),currentShift(),ui.turma):ui.page==='schedule'?schedule():ui.page==='teachers'?teachersPage():ui.page==='loads'?renderLoadEditor(currentPlan(),currentShift(),ui.turma):rulesPage())+footer();
  clearInterval(schoolClockTimer);
  const clock=root.querySelector('.school-clock');
  if(clock){
    const update=()=>{
      const now=new Date();
      const seconds=now.getSeconds();
      const minutes=now.getMinutes()+seconds/60;
      clock.style.setProperty('--hour-angle',(now.getHours()%12*30+minutes*.5)+'deg');
      clock.style.setProperty('--minute-angle',minutes*6+'deg');
      clock.style.setProperty('--second-angle',seconds*6+'deg');
      const time=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
      clock.setAttribute('aria-label','Hora local: '+time);
      clock.title='Hora local: '+time;
    };
    update();
    schoolClockTimer=setInterval(update,1000);
  }
}


function editCell(day,slot) {
  const shift=draftShift(),teacher=shift.teachers.find(t=>t.id===ui.teacher),value=teacher.cells[day][slot];
  if(!isClass(value)) { const entry=workspace.draft.legend.find(e=>e.code===value);dialog(`<div class="modal-eyebrow">ATIVIDADE PRESERVADA</div><h2>${esc(value)}</h2><p>${esc(entry?.label||'Atividade a confirmar')} · ${DAYS[day]}, ${slot+1}ª posição.</p><p>Essa atividade permanece fixa nesta etapa. Você pode revisar seu significado em Regras e pendências.</p><button type="button" class="button primary" data-action="close-modal">Entendi</button>`);return; }
  const group=groupAt(shift,teacher.id,day,slot);
  dialog(`<div class="modal-eyebrow">AJUSTE MANUAL DO RASCUNHO</div><h2>Mover aula da turma ${esc(value)}</h2><p>${esc(label(teacher.label))} · ${DAYS[day]}, ${slot+1}ª posição.</p>${group.teachers.length>1?`<p class="simulation-limit">Atuação conjunta presumida. O movimento inclui ${group.teachers.map(id=>esc(label(shift.teachers.find(t=>t.id===id).label))).join(', ')}.</p>`:''}<form data-form="move" data-day="${day}" data-slot="${slot}"><div class="move-fields"><label>Dia de destino<select name="day">${DAYS.map((name,i)=>`<option value="${i}" ${day===i?'selected':''}>${name}</option>`).join('')}</select></label><label>Posição de destino<select name="slot">${Array.from({length:shift.slots},(_,i)=>`<option value="${i}">${i+1}ª posição</option>`).join('')}</select></label></div><p class="form-error" role="alert"></p><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancelar</button><button type="submit" class="button primary">Mover no rascunho</button></div></form>`);
  const pin=document.createElement('label');pin.className='generator-option';pin.innerHTML=`<input type="checkbox" data-change="lesson-lock" data-day="${day}" data-slot="${slot}" ${teacher.locks?.[day]?.[slot]?'checked':''}><span>Fixar esta aula no gerador<small>O gerador manterá esta turma e este professor nesta posição.</small></span>`;document.querySelector('dialog form').prepend(pin);
}
function activityDialog(button){
  const t=selectedTeacher(),day=Number(button.dataset.day||0),slot=Number(button.dataset.slot||0),editing=button.dataset.action==='edit-activity';
  const code=editing?t.cells[day][slot]:'HA';
  dialog(`<span class="modal-eyebrow">ROTINA DE ${esc(t.label)}</span><h2>${editing?'Editar':'Adicionar'} compromisso fixo</h2><p>Use para hora-atividade, reunião ou outro compromisso em que o professor não pode dar aula.</p><form data-form="activity" data-old-day="${editing?day:-1}" data-old-slot="${editing?slot:-1}"><label>Atividade ou sigla<input name="code" maxlength="30" required value="${esc(code)}" placeholder="Ex.: HA ou Reunião"></label><div class="move-fields"><label>Dia<select name="day">${DAYS.map((d,i)=>`<option value="${i}" ${day===i?'selected':''}>${d}</option>`).join('')}</select></label><label>Horário<select name="slot">${Array.from({length:currentShift().slots},(_,i)=>`<option value="${i}" ${slot===i?'selected':''}>${i+1}ª aula · ${esc(proposedTime(currentShift(),i,activityClockClass(t)))}</option>`).join('')}</select></label></div><p class="form-error" role="alert"></p><div class="modal-actions">${editing?'<button type="submit" name="remove" value="yes" class="button secondary">Remover compromisso</button>':''}<button class="button primary" type="submit">Salvar compromisso</button></div></form>`);
}
function saveActivity(form){
  const t=draftShift().teachers.find(t=>t.id===ui.teacher),fields=new FormData(form),day=Number(fields.get('day')),slot=Number(fields.get('slot')),oldDay=Number(form.dataset.oldDay),oldSlot=Number(form.dataset.oldSlot),code=String(fields.get('code')).trim();
  try{
    const removing=form._remove===true;
    if(!removing){
      if(!code||isClass(code))throw Error('Use uma descrição ou sigla de atividade, como HA.');
      if(t.cells[day][slot]&&!(oldDay===day&&oldSlot===slot))throw Error('Já existe um compromisso nesse horário. Escolha um horário livre ou reorganize a grade primeiro.');
      assertTeacherCanAttend(workspace.draft,draftShift(),t,day,slot,code,{day:oldDay,slot:oldSlot});
      if(workspace.draft.legend.length>=100&&!workspace.draft.legend.some(l=>l.code===code))throw Error('A legenda já tem 100 atividades. Use uma sigla cadastrada.');
    }
    if(oldDay>=0)t.cells[oldDay][oldSlot]='';
    if(!removing){t.cells[day][slot]=code;if(!workspace.draft.legend.some(l=>l.code===code))workspace.draft.legend.push({code,label:code,confirmed:false});}
    save();form.closest('dialog').close();render();toast('Compromisso atualizado. Gere uma nova proposta para conferir o encaixe.');
  }catch(error){form.querySelector('.form-error').textContent=error.message;}
}

function exportPlan() {
  const blob=new Blob([JSON.stringify(workspace,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`horarios-escola-${new Date().toISOString().slice(0,10)}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Cópia do planejamento preparada para download.');
}
async function importFile(file) {
  if(!file)return;
  try {
    if(file.size>2*1024*1024)throw Error('Escolha um arquivo de planejamento de até 2 MB.');
    const incoming=validateWorkspace(JSON.parse(await file.text()));
    const count=incoming.draft.shifts.reduce((n,s)=>n+s.teachers.length,0);
    const d=dialog(`<div class="modal-eyebrow">IMPORTAR PLANEJAMENTO</div><h2>Usar o arquivo selecionado?</h2><p>${count} registros de professores em ${incoming.draft.shifts.length} turnos.</p><p>O arquivo substituirá o planejamento deste navegador. Você pode exportar uma cópia do atual antes de continuar.</p><div class="modal-actions"><button type="button" class="button secondary" data-action="export">Exportar o atual</button><button type="button" class="button primary" id="confirm-import">Usar este planejamento</button></div>`);
    d.querySelector('#confirm-import').onclick=()=>{workspace={...clone(incoming),referenceProposalOpened:true};ui.reference=false;ui.teacher=null;save();d.close();render();toast('Planejamento importado.');};
  } catch(error) { toast(error instanceof SyntaxError?'O arquivo selecionado não é um JSON válido.':error.message); }
}

document.addEventListener('click',event=>{
  const button=event.target.closest('[data-action]');if(!button)return;
  const {action}=button.dataset;
  if(loadAction(action,button,editingContext()))return;
  if(action==='window-details'){dialog(windowDetails(workspace));return;}
  if(action==='print-schedule'){window.print();return;}
  if(action==='teacher-hours'){
    const teacher=selectedTeacher();
    if(!teacher)return;
    const shift=currentShift();
    dialog(`<h2>Chegada e saída</h2><p>${esc(label(teacher.label))} · ${esc(currentShift().label)}. Preencha só os limites necessários.</p>
      <form data-form="teacher-hours" class="teacher-hours-form">${shift.fundamentalOneTiming?`<label>Horário da pausa e das atividades sem turma<select name="activityClock"><option value="default">Fundamental II</option><option value="fundamentalOne" ${teacher.activityClock==='fundamentalOne'?'selected':''}>Fundamental I</option></select></label>`:''}${DAYS.map((day,d)=>`<fieldset>
        <legend>${day}</legend><div class="move-fields">
        <label>Chegada mais cedo<input type="time" name="start-${d}" value="${esc(teacher.hours?.[d]?.start||'')}"></label>
        <label>Saída mais tarde<input type="time" name="end-${d}" value="${esc(teacher.hours?.[d]?.end||'')}"></label>
        </div></fieldset>`).join('')}<p class="form-error" role="alert"></p>
        <div class="modal-actions"><button class="button primary" type="submit">Salvar limites</button></div></form>`);
    return;
  }
  if(action==='close-modal'){button.closest('dialog')?.close();return;}
  if(action==='page'){document.querySelector('dialog')?.close();navigate(()=>{ui.page=button.dataset.page;if(ui.page==='schedule')ui.mode='school';ui.reference=false;});window.scrollTo({top:0});return;}
  if(action==='shift'){navigate(()=>selectShift(button.dataset.id));return;}
  if(action==='identity-shift'){navigate(()=>{ui.shift=button.dataset.id;ui.teacher=button.dataset.teacher;ui.query='';});return;}
  if(action==='mode'){navigate(()=>{ui.mode=button.dataset.mode;});return;}
  if(action==='day'){navigate(()=>{ui.day=Number(button.dataset.day);});return;}
  if(action==='reference'){navigate(()=>{ui.reference=!ui.reference;});return;}
  if(action==='select-person'){navigate(()=>{ui.teacher=button.dataset.id;});return;}
  if(action==='person-schedule'){navigate(()=>{ui.page='schedule';ui.mode='teacher';ui.reference=false;});return;}
  if(action==='guided-demo'){
    const d=dialog('<h2>Começar pelo exemplo guiado?</h2><p>Vamos carregar três professores fictícios com uma janela de 45 minutos. Depois, peça uma proposta e compare o resultado. Isso substitui apenas o exemplo deste navegador.</p><div class="modal-actions"><button class="button secondary" data-action="close-modal">Cancelar</button><button class="button primary" id="start-guided">Carregar exemplo</button></div>');
    d.querySelector('#start-guided').onclick=async()=>{const {demoPlan}=await import('./demo.js');workspace=createWorkspace(demoPlan());ui.reference=false;ui.teacher=null;ui.shift='exemplo';save();d.close();render();window.scrollTo({top:0});};return;
  }
  if(action==='generate'){ui.reference=false;void import('./generator-ui.js').then(({openGenerator})=>openGenerator({dialog,toast,getPlan:()=>workspace.draft,apply:(plan,report)=>{workspace.draft=plan;workspace.generationReport=report;ui.page='schedule';ui.mode='school';save();render();window.scrollTo({top:0});}}));return;}
  if(action==='tools'){dialog('<span class="modal-eyebrow">CÓPIAS DO PLANEJAMENTO</span><h2>Cópias e arquivos</h2><p>As alterações ficam neste navegador. Exporte uma cópia para guardar ou continuar em outro aparelho.</p><div class="tool-options"><button class="button primary" data-action="export">Salvar uma cópia</button><button class="button secondary" data-action="import">Abrir planejamento salvo</button></div>');return;}
  if(action==='resolve-issue'){document.querySelector('dialog')?.close();navigate(()=>{ui.page=button.dataset.page;ui.shift=button.dataset.shift||ui.shift;ui.turma=button.dataset.class||ui.turma;ui.reference=false;});window.scrollTo({top:0});return;}
  if(action==='select-class'){navigate(()=>{ui.turma=button.dataset.class;});return;}
  if(action==='class-loads'){navigate(()=>{ui.turma=button.dataset.class;ui.page='loads';});return;}
  if(action==='school-class'){navigate(()=>{ui.turma=button.dataset.class;ui.mode='class';});return;}
  if(action==='add-activity'||action==='edit-activity'){activityDialog(button);return;}
  if(action==='cell'){editCell(Number(button.dataset.day),Number(button.dataset.slot));return;}
  if(action==='export'){exportPlan();return;}
  if(action==='import'){document.querySelector('#import-file').click();return;}
  if(action==='reset'){
    const d=dialog('<h2>Restaurar a referência?</h2><p>Os ajustes de aulas, disponibilidades e premissas deste rascunho serão substituídos pela referência importada. Exporte uma cópia se quiser guardá-los.</p><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancelar</button><button type="button" class="button primary" id="confirm-reset">Restaurar rascunho</button></div>');
    d.querySelector('#confirm-reset').onclick=()=>{workspace.draft=clone(workspace.baseline);workspace.referenceProposalOpened=true;save();d.close();render();toast('Rascunho restaurado.');};
  }
});
document.addEventListener('change',event=>{
  const input=event.target,{change}=input.dataset;
  if(loadChange(input,editingContext()))return;
  if(change==='load-class'){navigate(()=>{ui.turma=input.value;});return;}
  if(change==='lesson-lock'){
    const day=Number(input.dataset.day),slot=Number(input.dataset.slot),group=groupAt(draftShift(),ui.teacher,day,slot);
    for(const id of group.teachers){const t=draftShift().teachers.find(t=>t.id===id);t.locks??=Array.from({length:5},()=>Array(draftShift().slots).fill(false));t.locks[day][slot]=input.checked;}save();render();return;
  }
  if(input.id==='import-file'){void importFile(input.files[0]);input.value='';return;}
  if(change==='teacher'){navigate(()=>{ui.teacher=input.value;});return;}
  if(change==='class'){navigate(()=>{ui.turma=input.value;});return;}
  if(change==='availability'){selectedTeacher().availability[Number(input.dataset.day)][Number(input.dataset.slot)]=input.checked;save();render();return;}
  if(change==='pending'){workspace.draft.pending.find(p=>p.id===input.dataset.id).confirmed=input.checked;save();render();return;}
  if(change==='legend-label'){workspace.draft.legend.find(e=>e.code===input.dataset.code).label=input.value.trim()||'Atividade a confirmar';save();render();return;}
  if(change==='legend-confirm'){workspace.draft.legend.find(e=>e.code===input.dataset.code).confirmed=input.checked;save();render();return;}
});
document.addEventListener('input',event=>{
  if(event.target.dataset.change==='legend-label'){workspace.draft.legend.find(e=>e.code===event.target.dataset.code).label=event.target.value;save();return;}
  if(event.target.id==='teacher-search'){const position=event.target.selectionStart;ui.query=event.target.value;render();const input=document.querySelector('#teacher-search');input.focus();try{input.setSelectionRange(position,position);}catch{}}
});
document.addEventListener('submit',event=>{
  const form=event.target;if(!form.dataset.form)return;event.preventDefault();
  if(loadSubmit(form,editingContext()))return;
  if(form.dataset.form==='activity'){form._remove=event.submitter?.name==='remove';saveActivity(form);return;}
  const fields=new FormData(form);
  if(form.dataset.form==='move'){
    try { moveGroup(draftShift(),ui.teacher,Number(form.dataset.day),Number(form.dataset.slot),Number(fields.get('day')),Number(fields.get('slot')),workspace.draft);save();form.closest('dialog').close();render();toast('Aula movida no rascunho.'); }catch(error){form.querySelector('.form-error').textContent=error.message;}
  }
  if(form.dataset.form==='teacher-hours'){
    const hours=DAYS.map((_,d)=>({start:fields.get('start-'+d),end:fields.get('end-'+d)}));
    const invalid=hours.findIndex(range=>!validHours(range));
    if(invalid>=0){form.querySelector('.form-error').textContent=DAYS[invalid]+': a saída deve ser depois da chegada.';return;}
    const teacher=selectedTeacher();
    teacher.hours=hours.map(range=>range.start||range.end?range:null);
    if(fields.has('activityClock'))teacher.activityClock=fields.get('activityClock');
    save();form.closest('dialog').close();render();toast('Limites de chegada e saída salvos.');
    return;
  }
  if(form.dataset.form==='timing'){
    const shift=workspace.draft.shifts.find(s=>s.id===form.dataset.id),timing={start:fields.get('start'),duration:Number(fields.get('duration')),breakAfter:Number(fields.get('breakAfter')),breakMinutes:Number(fields.get('breakMinutes'))};
    if(!proposedTime({...shift,timing},shift.slots-1)){toast('Revise os horários. As aulas devem caber no mesmo dia.');return;}
    shift[form.dataset.clock==='fundamentalOneTiming'?'fundamentalOneTiming':'timing']=timing;save();render();toast('Horários atualizados. Gere uma nova proposta para considerar a alteração.');
  }
});


async function readLocalAsset(path) {
  const response=await fetch(path,{signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error('Referência indisponível');
  return response.json();
}

async function boot() {
  let notice='',seedWorkspace=null,needsSave=false;
  const readSeed=async()=>createWorkspace(await readLocalAsset(new URL('./school-seed.json',import.meta.url)));
  try { const saved=localStorage.getItem(STORAGE_KEY);if(saved)workspace=validateWorkspace(JSON.parse(saved)); } catch { notice='O planejamento salvo não pôde ser lido. A referência foi carregada; o registro anterior permanece no navegador até você salvar uma alteração.'; }
  if(!workspace||workspace.draft.demo){
    try {
      seedWorkspace=await readSeed();
      if(workspace){try{localStorage.setItem(STORAGE_KEY+':exemplo-anterior',JSON.stringify(workspace));}catch{}notice='Carregamos os horários enviados como ponto de partida. O exemplo anterior foi preservado neste aparelho.';}
      workspace=seedWorkspace;
      needsSave=true;
    }catch{if(!workspace){const {demoPlan}=await import('./demo.js');workspace=createWorkspace(demoPlan());}}
  }
  if(canOpenReferenceProposal(workspace)){
    try {
      seedWorkspace??=await readSeed();
      if(JSON.stringify(seedWorkspace.draft)===JSON.stringify(workspace.draft)){
        const initial=await readLocalAsset(new URL('./school-incumbent.json',import.meta.url));
        const withProposal=openReferenceProposal(workspace,initial);
        if(withProposal!==workspace){workspace=withProposal;needsSave=true;}
      }
    }catch{/* The timetable can still open when the proposal file is unavailable. */}
  }
  if(needsSave)save();
  // Update obsolete explanatory copy without touching saved scheduling inputs.
  const reportWasCurrent=workspace.generationReport?.signature===JSON.stringify(workspace.draft);
  for(const plan of [workspace.baseline,workspace.draft])for(const pending of plan.pending){
    if(pending.id==='tempos'&&pending.detail.includes('não calcula minutos de espera'))pending.detail='Os horários de aula e intervalos são hipóteses editáveis na Rotina da escola. Eles são usados para estimar os minutos de espera. Confirme os horários reais antes de adotar a grade.';
    if(pending.id==='carga'&&pending.detail.includes('A simulação preserva'))pending.detail='As quantidades de aulas vieram dos horários de 2026. Revise as matérias e ajuste as cargas de cada turma para o próximo ano antes de adotar a grade.';
  }
  if(reportWasCurrent)workspace.generationReport.signature=JSON.stringify(workspace.draft);
  readRoute();render();if(notice)toast(notice);
}
void boot();
