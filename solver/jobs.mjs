import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';
import { pythonExecutable, solverScript, projectRoot } from './runtime.mjs';
import { prepareGeneration, auditGeneration } from '../src/generation-model.js';

const jobs=new Map();
export function getJob(id){return jobs.get(id)?.public;}
export function cancelJob(id){const job=jobs.get(id);if(job?.public.status==='running'){job.public.status='cancelled';job.child?.kill();clearTimeout(job.timer);}return job?.public;}
export function cancelAllJobs(){for(const id of jobs.keys())cancelJob(id);}
export function startJob(plan,options){
  if([...jobs.values()].some(j=>j.public.status==='running'))throw Object.assign(Error('Já há uma geração em andamento. Aguarde ou cancele a busca atual.'),{status:409});
  for(const [id,job] of jobs)if(job.public.status!=='running')jobs.delete(id);
  const problem=prepareGeneration(plan,options),id=randomUUID();
  const job={public:{id,status:'running',before:problem.before,settings:problem.settings,startedAt:Date.now()},child:null};jobs.set(id,job);
  if(problem.issues.length){job.public.status='done';job.public.result={status:'input_issues',issues:problem.issues,before:problem.before};return job.public;}
  const child=spawn(pythonExecutable(),['-X','utf8',solverScript],{cwd:projectRoot,windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,PYTHONIOENCODING:'utf-8'}});job.child=child;
  const decoder=new StringDecoder('utf8');let buffer='',errors='';
  function finishError(message){if(job.public.status!=='running')return;job.public.status='error';job.public.error=message;clearTimeout(job.timer);child.kill();}
  child.on('error',()=>finishError('O motor local não iniciou. Execute node scripts/instalar-gerador.mjs e tente novamente.'));
  child.stdin.on('error',()=>{});
  child.stderr.on('data',chunk=>{if(errors.length<3000)errors+=chunk.toString();});
  child.stdout.on('data',chunk=>{
    buffer+=decoder.write(chunk);
    let index;
    while((index=buffer.indexOf('\n'))>=0){
      const line=buffer.slice(0,index);buffer=buffer.slice(index+1);if(!line.trim())continue;
      try{
        const message=JSON.parse(line);
        if(job.public.status!=='running')continue;
        if(message.type==='progress')job.public.progress=message;
        if(message.type==='error')finishError('O motor não concluiu o cálculo: '+message.error);
        if(message.type==='result'){
          const result=message.result;
          if(['optimal','feasible'].includes(result.status)){
            const audited=auditGeneration(problem,result.assignments);
            if(audited.after.gapMinutes!==result.gapMinutes)throw Error('A espera calculada não passou na conferência independente.');
            result.plan=audited.plan;result.after=audited.after;
            delete result.assignments;
          }
          result.before=problem.before;result.settings=problem.settings;job.public.result=result;job.public.status='done';clearTimeout(job.timer);
        }
      }catch(error){finishError(error.message||'A resposta do motor não pôde ser validada.');}
    }
  });
  child.on('close',()=>{if(job.public.status==='running')finishError(errors.includes('ModuleNotFoundError')?'O motor ainda não está instalado. Execute node scripts/instalar-gerador.mjs.':'O processo de geração foi interrompido antes de produzir uma proposta.');});
  job.timer=setTimeout(()=>finishError('O motor excedeu o limite de execução. O rascunho atual foi preservado.'),(problem.settings.seconds+25)*1000);job.timer.unref();
  child.stdin.end(JSON.stringify(problem));
  return job.public;
}
