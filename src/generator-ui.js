import { escapeHtml as esc } from './model.js';
import {overview,icon} from './experience.js';
import {prepareGeneration} from './generation-model.js';
import {duration as time, longWindowComparison, windowImpact} from './week-view.js';
export {renderPlanningStatus as renderGenerationReport} from './planning-status.js';
export function openGenerator(context){
  const plan=context.getPlan(),o=overview(plan);
  const d=context.dialog(`<div class="wizard-steps"><span class="active">1. Conferir</span><span>2. Montar</span><span>3. Comparar</span></div><span class="modal-eyebrow">CONFERÊNCIA DOS DADOS</span><h2>Revise antes de gerar</h2><p>Estas são as informações que vamos usar. Você poderá comparar a proposta antes de mudar o horário.</p><div class="review-counts"><div>${icon('people')}<strong>${o.teachers}</strong><span>professores e funções</span></div><div>${icon('classes')}<strong>${o.classes}</strong><span>turmas</span></div><div>${icon('book')}<strong>${o.lessons}</strong><span>aulas por semana</span></div></div><div class="review-summary"><p><strong>O que o cálculo vai respeitar</strong><br>Disponibilidade dos professores, carga de cada turma, atividades fixas e aulas que você fixou.</p><p><strong>O que vamos tentar melhorar</strong><br>Reduzir a espera entre compromissos, mantendo todas as aulas atendidas.</p></div><div class="review-caveat">${plan.demo?'Você está usando um exemplo fictício.':`${o.unknownSubjects?'As matérias de algumas aulas ainda precisam ser informadas. ':''}As cargas vieram da referência de 2026. Disponibilidades e relógios são premissas a confirmar; a proposta será provisória.`}</div><div class="form-error" role="alert"></div><div class="modal-actions"><button class="button secondary" data-action="close-modal">Voltar e revisar</button><button class="button primary" id="review-continue">Continuar ${icon('arrow',18)}</button></div>`,{wide:true});
  d.querySelector('#review-continue').onclick=()=>{
    const p=prepareGeneration(context.getPlan());
    if(p.issues.length){d.querySelector('.form-error').innerHTML=`<strong>Precisamos ajustar antes de calcular:</strong><ul>${p.issues.slice(0,10).map(i=>`<li>${esc(i.detail)}<button class="text-button" data-action="resolve-issue" data-page="${i.kind==='coverage'?'loads':'teachers'}" data-shift="${esc(i.shiftId||'')}" data-class="${esc(i.className||'')}">${i.kind==='coverage'?'Ajustar aulas desta turma':'Revisar professores'} →</button></li>`).join('')}</ul><p>Volte aos cards para corrigir as informações.</p>`;return;}
    d.close();startSearch(context);
  };
}
function startSearch(context){
  const d=context.dialog(`<div class="wizard-steps"><span>1. Conferir</span><span class="active">2. Montar</span><span>3. Comparar</span></div><div class="modal-eyebrow">OPÇÕES DE GERAÇÃO</div><h2>Iniciar cálculo da grade</h2><p>O cálculo usa as cargas cadastradas, cobre os horários das turmas e respeita a disponibilidade e as aulas fixadas. Todas as atividades permanecem nos horários atuais.</p><form id="generator-settings"><label class="generator-option"><input type="checkbox" name="protectTeachers" checked><span>Evitar que qualquer professor fique com mais espera na semana</span></label><details class="generator-details"><summary>Opções de busca (opcional)</summary><label>Tempo de busca<select name="seconds"><option value="10">Até 10 segundos · rápida</option><option value="30" selected>Até 30 segundos · equilibrada</option><option value="60">Até 1 minuto · mais completa</option><option value="120">Até 2 minutos · busca mais longa</option></select></label><label class="generator-option"><input type="checkbox" name="keepDailyLoads"><span>Preservar a quantidade de aulas por professor e turma em cada dia<small>Desmarcado: permite redistribuir as aulas ao longo da semana.</small></span></label><label class="generator-option"><input type="checkbox" name="keepBlocks"><span>Preservar os blocos consecutivos da referência<small>Marque quando as aulas agrupadas precisarem continuar juntas.</small></span></label><label class="generator-option"><input type="checkbox" name="includeBetweenShifts"><span>Contar também a espera entre turnos<small>Use quando o professor precisar permanecer na escola entre os turnos.</small></span></label></details><p class="simulation-limit">Os minutos usam os relógios propostos na Rotina da escola. O gerador testa combinações e confere as regras antes de mostrar uma proposta.</p><p class="form-error" role="alert"></p><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancelar</button><button type="submit" class="button primary">Gerar proposta</button></div></form>`,{wide:true});
  let jobId=null,timer=null,finished=false,closed=false,worker=null;
  const cancel=()=>{closed=true;worker?.terminate();clearTimeout(timer);if(jobId&&!finished)void fetch(`/api/generator/jobs/${jobId}/cancel`,{method:'POST'}).catch(()=>{});};d.addEventListener('close',cancel,{once:true});
  d.querySelector('form').onsubmit=async event=>{
    event.preventDefault();
    const form=event.target,fields=new FormData(form),options={seconds:Number(fields.get('seconds')),keepDailyLoads:fields.has('keepDailyLoads'),keepBlocks:fields.has('keepBlocks'),includeBetweenShifts:fields.has('includeBetweenShifts'),protectTeachers:fields.has('protectTeachers')};
    const original=context.getPlan(),signature=JSON.stringify(original);
    d.innerHTML='<button class="icon-button modal-close" data-action="close-modal" aria-label="Cancelar busca">×</button><div class="wizard-steps"><span>1. Conferir</span><span class="active">2. Montar</span><span>3. Comparar</span></div><div class="modal-eyebrow">CÁLCULO EM ANDAMENTO</div><h2>Buscando uma proposta com menos espera.</h2><p>Testando combinações e conferindo as aulas de todas as turmas. A tela continua disponível enquanto o cálculo trabalha.</p><div class="working"><span class="assembly-motion" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span id="generation-progress" role="status">Buscando uma proposta com menos espera…</span></div><p class="section-note">Você pode cancelar. Seu horário atual permanece guardado.</p><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancelar busca</button></div>';
    const fail=message=>{finished=true;d.innerHTML=`<button class="icon-button modal-close" data-action="close-modal" aria-label="Fechar">×</button><h2>O rascunho foi preservado</h2><p>${esc(message)}</p><button type="button" class="button secondary" data-action="close-modal">Fechar</button>`;};
    try{
      const complete=result=>{
        finished=true;
        if(result.status==='input_issues'){fail(result.issues.map(i=>i.detail).join(' '));return;}
        if(!result.plan){fail(result.status==='infeasible'?'As restrições selecionadas não permitem uma grade. Revise a disponibilidade, as cargas, os espaços e as opções de geração.':'A busca não encontrou uma grade no tempo escolhido. Isso não prova que seja impossível; tente mais tempo ou revise as restrições.');return;}
        const before=result.before,after=result.after,people=after.people.map(person=>({...person,before:before.people.find(p=>p.personId===person.personId)?.gapMinutes||0})).filter(p=>p.before!==p.gapMinutes).sort((a,b)=>(b.before-b.gapMinutes)-(a.before-a.gapMinutes));
        const affectedAfter=windowImpact(after).affected;
        const affectedBefore=windowImpact(before).affected;
        const worsened=people.filter(p=>p.gapMinutes>p.before).length;
        d.innerHTML=`<button class="icon-button modal-close" data-action="close-modal" aria-label="Fechar">×</button><div class="wizard-steps"><span>1. Conferir</span><span>2. Montar</span><span class="active">3. Comparar</span></div><div class="modal-eyebrow">PROPOSTA CONFERIDA · AINDA NÃO APLICADA</div><h2>${affectedAfter===0?'Proposta sem janelas longas':affectedAfter<affectedBefore?'Menos professores com janelas longas':after.gapMinutes<before.gapMinutes?'A proposta reduziu a espera':'Resultado da busca'}</h2><p>${result.status==='optimal'?'O motor comprovou o menor total de minutos entre compromissos para as regras escolhidas.':result.primaryLowerBound>0?`A busca encontrou ${time(after.gapMinutes)}. Com as regras escolhidas, sobram pelo menos ${time(result.primaryLowerBound)} de espera.`:'Esta foi a melhor proposta encontrada dentro do tempo de busca.'}</p>${longWindowComparison(before,after)}<div class="comparison"><div><small>Antes da busca</small><strong>${time(before.gapMinutes)}</strong><span>entre compromissos</span></div><div><small>Depois, se você aplicar</small><strong>${time(after.gapMinutes)}</strong><span>entre compromissos</span></div><div><small>Intervalos na proposta</small><strong>${after.windowCount}</strong><span>${options.includeBetweenShifts?'incluindo espera entre turnos':'dentro de cada turno'}</span></div></div>${worsened?`<p class="simulation-limit">${worsened} professor(es) passaram a ter mais espera. Confira os efeitos individuais abaixo antes de aplicar.</p>`:''}<p class="simulation-limit">Todas as aulas previstas estão atendidas. Disponibilidade e compromissos fixos foram conferidos. Os minutos são estimados e dependem dos relógios propostos. ${options.keepDailyLoads?'A distribuição diária foi preservada.':'As aulas puderam mudar de dia.'} ${options.keepBlocks?'Os blocos consecutivos foram preservados.':'Os blocos consecutivos puderam ser reorganizados.'}</p><div class="change-list">${people.map(p=>`<article><strong>${esc(p.label)}</strong><span>${time(p.before)} antes · ${time(p.gapMinutes)} na proposta</span></article>`).join('')||'<p class="section-note">A espera permaneceu igual. A grade continua atendendo às restrições.</p>'}</div><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Manter grade atual</button><button type="button" class="button primary" id="apply-generated">Aplicar e ver grade completa</button></div>`;
        d.querySelector('#apply-generated').onclick=()=>{
          if(JSON.stringify(context.getPlan())!==signature){context.toast('As informações mudaram durante a busca. Gere uma nova proposta.');d.close();return;}
          context.apply(result.plan,{before,after,status:result.status,settings:options,createdAt:new Date().toISOString(),signature:JSON.stringify(result.plan)});d.close();context.toast('Proposta aplicada. Confira o resultado no início da página.');
        };
      };
      const progress=minutes=>{
        if(closed)return;
        const status=d.querySelector('#generation-progress');
        if(status)status.textContent='Melhor tempo de espera encontrado até agora: '+time(minutes)+'.';
      };
      function startBrowserSearch(){
        if(closed)return;
        worker=new Worker(new URL('./browser-solver.worker.js',import.meta.url),{type:'module'});
        worker.onmessage=({data})=>{
          if(closed)return;
          if(data.status==='progress'){progress(data.minutes);return;}
          worker.terminate();
          if(data.status==='done')complete(data.result);
          else fail(data.error||'Não foi possível calcular.');
        };
        worker.onerror=()=>{worker.terminate();fail('Não foi possível preparar o cálculo. Confira a conexão e tente novamente.');};
        worker.postMessage({plan:original,options});
      }
      async function pollLocal(job){
        if(closed)return;
        try{
          if(job.status==='done'){complete(job.result);return;}
          if(job.status!=='running'){startBrowserSearch();return;}
          if(Number.isFinite(job.progress?.gapMinutes))progress(job.progress.gapMinutes);
          timer=setTimeout(async()=>{
            try{
              const response=await fetch('/api/generator/jobs/'+jobId,{signal:AbortSignal.timeout(5000)});
              if(!response.ok)throw Error('Busca local indisponível.');
              await pollLocal(await response.json());
            }catch{if(!closed){void fetch('/api/generator/jobs/'+jobId+'/cancel',{method:'POST'}).catch(()=>{});startBrowserSearch();}}
          },650);
        }catch(error){if(!closed)fail(error.message||'Não foi possível concluir o cálculo.');}
      }
      if(['127.0.0.1','localhost'].includes(location.hostname)){
        try{
          const response=await fetch('/api/generator/jobs',{
            method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(5000),
            body:JSON.stringify({plan:original,options})
          });
          if(!response.ok)throw Error('Busca local indisponível.');
          const job=await response.json();
          jobId=job.id;
          if(closed){void fetch('/api/generator/jobs/'+jobId+'/cancel',{method:'POST'}).catch(()=>{});return;}
          await pollLocal(job);
        }catch{startBrowserSearch();}
      }else startBrowserSearch();
    }catch(error){if(!closed)fail(error.message||'Não foi possível iniciar o motor local.');}
  };
}
