import { escapeHtml as esc, clone, validatePlan, SCHOOL_SPACES, validHours } from './model.js';
import { loadKey, curriculumIssues } from './curriculum.js';
import { normalizeIdentities } from './identities.js';

function spaceOptions(selected) {
  return '<option value="">Sala habitual</option>'+SCHOOL_SPACES.map(space=>`<option ${space===selected?'selected':''}>${esc(space)}</option>`).join('');
}
export function renderLoadEditor(plan,shift,selectedClass){
  const classes=plan.classCoverage.filter(c=>c.shiftId===shift.id),coverage=classes.find(c=>c.className===selectedClass)||classes[0];
  const rows=plan.teachingLoads.filter(l=>l.shiftId===shift.id&&l.className===coverage?.className);
  const issue=curriculumIssues(plan).find(i=>i.shiftId===shift.id&&i.className===coverage?.className);
  return `<section class="panel load-panel"><div class="panel-heading"><div><h2>Cargas de aula e grade das turmas</h2><p>Revise as aulas aqui e gere uma nova proposta. O horário de referência permanece guardado.</p></div><button type="button" class="button secondary" data-action="new-class">Nova turma</button></div><div class="load-toolbar"><label>Turma<select data-change="load-class">${classes.map(c=>`<option value="${esc(c.className)}" ${c===coverage?'selected':''}>${esc(c.className)}</option>`).join('')}</select></label><button type="button" class="button secondary" data-action="new-load" data-class="${esc(coverage?.className||'')}">Adicionar aulas</button><button type="button" class="button secondary" data-action="new-teacher">Novo professor</button></div>
    ${coverage?`<div class="load-balance ${issue?'unbalanced':''}"><strong>${rows.reduce((n,l)=>n+l.lessons,0)} aulas cadastradas · ${coverage.positions.flat().filter(Boolean).length} posições na semana</strong><span>${issue?esc(issue.detail):'Carga e grade da turma estão equilibradas.'}</span></div><div class="load-table-scroll"><table class="load-table"><thead><tr><th>Professor ou equipe</th><th>Matéria</th><th>Aulas por semana</th><th>Espaço</th></tr></thead><tbody>${rows.map(load=>`<tr><td>${load.teacherIds.map(id=>esc(shift.teachers.find(t=>t.id===id)?.label||id)).join(' + ')}${load.teacherIds.length>1?'<small>Aula conjunta · contada uma vez para a turma</small>':''}</td><td><input aria-label="Matéria de ${esc(load.teacherIds.map(id=>shift.teachers.find(t=>t.id===id)?.label||id).join(' + '))}, turma ${esc(load.className)}" data-change="load-subject" data-id="${esc(load.id)}" value="${esc(load.subject||'')}" maxlength="80" placeholder="A confirmar"></td><td><input type="number" min="0" max="${5*shift.slots}" step="1" aria-label="Aulas de ${esc(load.teacherIds.map(id=>shift.teachers.find(t=>t.id===id)?.label||id).join(' + '))}, turma ${esc(load.className)}" data-change="load-count" data-id="${esc(load.id)}" value="${load.lessons}"></td><td><select data-change="load-space" data-id="${esc(load.id)}" aria-label="Espaço para as aulas de ${esc(load.teacherIds.map(id=>shift.teachers.find(t=>t.id===id)?.label||id).join(' + '))}">${spaceOptions(load.space)}</select></td></tr>`).join('')}</tbody></table></div><details class="coverage-editor"><summary>Editar as posições de ${esc(coverage.className)} na semana</summary><p>Marque as posições em que a turma precisa de aula. A cobertura é obrigatória no gerador.</p><div class="availability-grid"><div></div>${['Seg','Ter','Qua','Qui','Sex'].map(d=>`<strong>${d}</strong>`).join('')}${Array.from({length:shift.slots},(_,slot)=>`<span>${slot+1}ª</span>${coverage.positions.map((day,d)=>`<label class="availability-check"><input type="checkbox" data-change="class-coverage" data-class="${esc(coverage.className)}" data-day="${d}" data-slot="${slot}" aria-label="Turma ${esc(coverage.className)}, dia ${d+1}, posição ${slot+1}" ${day[slot]?'checked':''}><span>✓</span></label>`).join('')}`).join('')}</div></details>`:'<p class="section-note">Adicione uma turma e as respectivas cargas.</p>'}</section>`;
}

export function loadAction(action,button,context){
  if(!['new-teacher','new-class','new-load'].includes(action))return false;
  const {shift,plan,dialog}=context;
  if(action==='new-teacher')dialog(`<h2>Novo professor</h2><form data-form="new-teacher"><label>Nome<input name="name" maxlength="100" required autocomplete="off"></label><fieldset><legend>Dias disponíveis neste turno</legend>${['Segunda','Terça','Quarta','Quinta','Sexta'].map((d,i)=>`<label class="confirmation"><input type="checkbox" name="day" value="${i}" checked>${d}</label>`).join('')}</fieldset><div class="move-fields"><label>Chegada mais cedo <input type="time" name="start"></label><label>Saída mais tarde <input type="time" name="end"></label></div><p class="section-note">Os limites são opcionais. Você pode ajustar por dia na tela de professores.</p><p class="form-error" role="alert"></p><div class="modal-actions"><button type="submit" class="button primary">Adicionar professor</button></div></form>`);
  if(action==='new-class')dialog(`<h2>Nova turma</h2><form data-form="new-class"><label>Código da turma<input name="className" placeholder="Ex.: 6C" pattern="[0-9]+[A-Za-z]+" maxlength="12" required></label><label>Aulas por dia<input type="number" name="slots" min="1" max="${shift.slots}" value="${shift.slots}" required></label><p class="section-note">A turma começa com aula nos cinco dias da semana. Depois, ajuste as posições na grade da turma.</p><p class="form-error" role="alert"></p><div class="modal-actions"><button type="submit" class="button primary">Adicionar turma</button></div></form>`);
  if(action==='new-load')dialog(`<h2>Adicionar aulas à turma</h2><form data-form="new-load"><label>Turma<select name="className" required>${plan.classCoverage.filter(c=>c.shiftId===shift.id).map(c=>`<option ${c.className===button.dataset.class?'selected':''}>${esc(c.className)}</option>`).join('')}</select></label><label>Professor<select name="teacherId" required>${shift.teachers.map(t=>`<option value="${esc(t.id)}" ${t.id===button.dataset.teacher?'selected':''}>${esc(t.label)}</option>`).join('')}</select></label><label>Espaço<select name="space">${spaceOptions()}</select></label><label>Matéria<input name="subject" maxlength="80" placeholder="Ex.: Português"></label><label>Aulas por semana<input type="number" name="lessons" min="1" max="${shift.slots*5}" value="2" required></label><p class="form-error" role="alert"></p><div class="modal-actions"><button type="submit" class="button primary">Adicionar aulas</button></div></form>`);
  return true;
}
export function loadChange(input,context){
  const kind=input.dataset.change,{plan,shift,save,render,toast}=context;
  if(!['load-count','load-subject','load-space','class-coverage'].includes(kind))return false;
  if(kind==='class-coverage')plan.classCoverage.find(c=>c.shiftId===shift.id&&c.className===input.dataset.class).positions[Number(input.dataset.day)][Number(input.dataset.slot)]=input.checked;
  else{
    const load=plan.teachingLoads.find(l=>l.id===input.dataset.id);
    if(kind==='load-count'){
      const n=Number(input.value);if(!Number.isInteger(n)||n<0||n>5*shift.slots){toast('Use uma quantidade inteira de aulas dentro da semana.');render();return true;}load.lessons=n;
    }else if(kind==='load-space')load.space=input.value;
    else load.subject=input.value.trim();
  }
  save();render();return true;
}
export function loadSubmit(form,context){
  const action=form.dataset.form;if(!['new-teacher','new-class','new-load'].includes(action))return false;
  const fields=new FormData(form),candidate=clone(context.plan),shift=candidate.shifts.find(s=>s.id===context.shift.id);
  try{
    if(action==='new-teacher'){
      const name=String(fields.get('name')).trim();if(!name)throw Error('Informe o nome do professor.');
      const days=fields.getAll('day').map(Number);if(!days.length)throw Error('Selecione ao menos um dia disponível.');
      const range={start:String(fields.get('start')||''),end:String(fields.get('end')||'')};
      if(!validHours(range))throw Error('A saída deve ser depois da chegada.');
      const id=crypto.randomUUID();shift.teachers.push({id,label:name,hours:Array.from({length:5},(_,day)=>days.includes(day)?range:null),cells:Array.from({length:5},()=>Array(shift.slots).fill('')),availability:Array.from({length:5},(_,d)=>Array(shift.slots).fill(days.includes(d)))});
      const normalized=normalizeIdentities(candidate),person=normalized.shifts.find(s=>s.id===shift.id).teachers.find(t=>t.id===id);
      if(normalized.shifts.find(s=>s.id===shift.id).teachers.filter(t=>t.personId===person.personId).length>1)throw Error('Este professor já está cadastrado neste turno.');
      validatePlan(normalized);context.replacePlan(normalized);context.selectTeacher(id);
    }
    if(action==='new-class'){
      const name=String(fields.get('className')).trim().toUpperCase(),slots=Number(fields.get('slots'));
      if(!/^\d+[A-Z]+$/.test(name)||!Number.isInteger(slots)||slots<1||slots>shift.slots)throw Error('Informe um código e uma quantidade de posições válidos.');
      if(candidate.classCoverage.some(c=>c.shiftId===shift.id&&c.className===name))throw Error('Esta turma já está cadastrada no turno.');
      candidate.classCoverage.push({shiftId:shift.id,className:name,positions:Array.from({length:5},()=>Array.from({length:shift.slots},(_,s)=>s<slots))});validatePlan(candidate);context.replacePlan(candidate);context.selectClass(name);
    }
    if(action==='new-load'){
      const className=String(fields.get('className')),teacherIds=[String(fields.get('teacherId'))],id=loadKey(shift.id,className,teacherIds),lessons=Number(fields.get('lessons'));
      if(candidate.teachingLoads.some(l=>loadKey(l.shiftId,l.className,l.teacherIds)===id))throw Error('Este vínculo já existe. Altere a quantidade na tabela.');
      candidate.teachingLoads.push({id,shiftId:shift.id,className,teacherIds,lessons,subject:String(fields.get('subject')||'').trim(),space:String(fields.get('space')||'')});validatePlan(candidate);context.replacePlan(candidate);
    }
    context.save();form.closest('dialog').close();context.render();context.toast('Cadastro atualizado. Gere uma nova proposta para recalcular os horários.');
  }catch(error){form.querySelector('.form-error').textContent=error.message;}
  return true;
}
