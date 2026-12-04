import {prepareGeneration,auditGeneration} from './generation-model.js';

function buildModel(problem) {
  const integers=[], rows=[], cost=[], assignments=[];
  const byResource=new Map(), byClass=new Map(), byDay=new Map();
  const byExclusiveSlot=new Map(), bySubject=new Map();
  let nextVariable=0;
  function variable(prefix,integer=false) {
    const name=prefix+nextVariable++;
    if(integer)integers.push(name);
    return name;
  }
  function add(map,key,term) {
    if(!map.has(key))map.set(key,[]);
    map.get(key).push(term);
  }
  const expr=terms=>terms.length?terms.map(([v,c])=>''+(c<0?'-':'+')+' '+Math.abs(c)+' '+v).join(' '):'0 anchor';
  const row=(terms,op,rhs)=>rows.push('r'+rows.length+': '+expr(terms)+' '+op+' '+rhs);
  rows.push('r0: anchor = 0');
  const original=[];
  for(const bucket of problem.buckets){
    const terms=[];
    for(const [i,place] of bucket.placements.entries()){
      const name=variable('x',true);
      const index=assignments.length;
      assignments.push({name,bucket:bucket.id,placement:i});
      terms.push([name,1]);
      if(place.original)original.push(index);
      else cost.push([name,bucket.length*bucket.teacherIds.length]);
      place.resourceIds.forEach(id=>add(byResource,id,[name,1]));
      place.classSlots.forEach(id=>add(byClass,id,[name,1]));
      place.exclusiveSlots.forEach(id=>add(byExclusiveSlot,id,[name,1]));
      if(place.subjectDay)add(bySubject,place.subjectDay,[name,bucket.length]);
      add(byDay,JSON.stringify([bucket.loadId,place.day]),[name,bucket.length]);
    }
    row(terms,'=',bucket.count);
  }
  for(const id of problem.classSlots)row(byClass.get(id)||[],'=',1);
  for(const terms of byExclusiveSlot.values())if(terms.length>1)row(terms,'<=',1);
  for(const terms of bySubject.values())row(terms,'<=',2);
  for(const lock of problem.locks){
    const matches=assignments.filter(a=>{
      const bucket=problem.buckets[a.bucket], place=bucket.placements[a.placement];
      return bucket.shiftId===lock.shiftId&&bucket.className===lock.className&&
        bucket.teacherIds.includes(lock.teacherId)&&place.day===lock.day&&
        place.start<=lock.slot&&place.start+bucket.length>lock.slot;
    });
    row(matches.map(a=>[a.name,1]),'=',1);
  }
  if(problem.settings.keepDailyLoads)for(const load of problem.plan.teachingLoads){
    load.dailyTargets?.forEach((n,day)=>row(byDay.get(JSON.stringify([load.id,day]))||[],'=',n));
  }

  const occupied=problem.resources.map(resource=>{
    const terms=byResource.get(resource.id);
    if(!terms?.length&&!resource.fixed)return null;
    const name=variable('o');
    row([[name,1],...(terms||[]).map(([v,c])=>[v,-c])],'=',resource.fixed);
    row([[name,1]],'<=',1);
    return name;
  });
  const waits=new Map(),previous=new Map(problem.before.people.map(p=>[p.personId,p.gapMinutes]));
  for(const timeline of problem.timelines){
    const ids=timeline.resourceIds;
    const possible=ids.map((id,i)=>occupied[id]?i:-1).filter(i=>i>=0);
    if(possible.length<2)continue;
    const spans=[],cover=ids.map(()=>[]);
    const waiting=[];
    const minuteLimit=problem.settings.protectTeachers?previous.get(timeline.personId):undefined;
    const zero=minuteLimit===0;

    // A single interval contains all occupied slices. With integer lessons any
    // interval used in the relaxation must contain the first and last commitment.
    for(const [index,start] of possible.entries()){
      for(const end of possible.slice(index)){
        const name=variable('s');
        spans.push([name,1]);
        let minutes=0;
        for(let i=start;i<=end;i++){
          cover[i].push([name,1]);
          const resource=problem.resources[ids[i]];
          if(!resource.excluded)minutes+=resource.minutes;
        }
        if(minutes&&!zero)waiting.push([name,minutes]);
      }
    }
    row(spans,'<=',1);
    for(const [i,id] of ids.entries()){
      if(!cover[i].length)continue;
      const resource=problem.resources[id];
      const name=occupied[id];
      const terms=cover[i];
      if(name)terms.push([name,-1]);
      if(zero&&!resource.excluded)row(terms,'=',0);
      else if(name)row(terms,'>=',0);
      if(name&&!resource.excluded&&!zero)waiting.push([name,-resource.minutes]);
    }
    for(const term of waiting)add(waits,timeline.personId,term);
  }

  const total=variable('t'),worst=variable('w');
  const persons=[];
  for(const [id,terms] of waits){
    const person=variable('p');
    row([[person,1],...terms.map(([v,c])=>[v,-c])],'=',0);
    row([[worst,1],[person,-1]],'>=',0);
    if(problem.settings.protectTeachers)row([[person,1]],'<=',previous.get(id));
    persons.push([person,-1]);
  }
  row([[total,1],...persons],'=',0);
  if(problem.baselineFeasible)row([[total,1]],'<=',problem.before.gapMinutes);
  // Integer minutes have priority over the worst individual wait and movements.
  const moveScale=problem.movableLessons+1;
  cost.push([total,7201*moveScale],[worst,moveScale]);
  const lp='Minimize\n obj: '+expr(cost)+'\nSubject To\n'+rows.join('\n')+
    (integers.length?'\nBinary\n'+integers.join(' '):'')+'\nEnd';
  return {lp,assignments,original,total,moveScale};
}

export async function solveInBrowser(plan,options,loadHighs,onProgress=()=>{}){
  const problem=prepareGeneration(plan,options);
  if(problem.issues.length)return {status:'input_issues',issues:problem.issues};
  const built=buildModel(problem);
  const highs=await loadHighs(),model=highs.createModel();
  let best=null, bestIndices=[];
  const consider=indices=>{
    const selected=indices.map(i=>{
      const {bucket,placement}=built.assignments[i];
      return {bucket,placement};
    });
    try{
      const candidate=auditGeneration(problem,selected);
      if(!best||candidate.after.gapMinutes<best.after.gapMinutes||
        candidate.after.gapMinutes===best.after.gapMinutes&&(
          candidate.after.worstTeacherMinutes<best.after.worstTeacherMinutes||
          candidate.after.worstTeacherMinutes===best.after.worstTeacherMinutes&&candidate.after.windowCount<best.after.windowCount)){
        best=candidate;
        bestIndices=indices;
        onProgress(candidate.after.gapMinutes);
      }
    }catch{/* A solver output is offered only after the independent audit. */}
  };
  if(problem.baselineFeasible)consider(built.original);
  if(options.initialPlacements){
    const shiftSlots=new Map(problem.plan.shifts.map(shift=>[shift.id,shift.slots]));
    const initial=built.assignments.flatMap((assignment,index)=>{
      const bucket=problem.buckets[assignment.bucket],place=bucket.placements[assignment.placement];
      const positions=options.initialPlacements[JSON.stringify([bucket.loadId,bucket.length])];
      const code=place.day*shiftSlots.get(bucket.shiftId)+place.start;
      return positions?.includes(code)?[index]:[];
    });
    consider(initial);
  }
  try{
    model.options.set({output_flag:false,mip_rel_gap:0});
    model.readModel({format:'lp',data:built.lp});
    const cols=built.assignments.map(a=>model.getColByName(a.name));
    const ordered=cols.map((col,index)=>({col,index,bucket:problem.buckets[built.assignments[index].bucket]})).sort((a,b)=>a.col-b.col);
    const changeBounds=(entries,lower,upper)=>{
      if(entries.length)model.changeColsBounds({kind:'set',indices:entries.map(e=>e.col)},lower,upper);
    };
    function run(seconds,canMove){
      const current=new Set(bestIndices);
      const fixed=canMove?ordered.filter(entry=>!canMove(entry.bucket)):[];
      const pinned=fixed.map(entry=>Number(current.has(entry.index)));
      changeBounds(fixed,pinned,pinned);
      if(best&&ordered.length){
        model.setSolution({indices:ordered.map(e=>e.col),values:ordered.map(e=>Number(current.has(e.index)))});
      }else if(built.original.length){
        // After an edit, the old grid can be invalid. Its remaining legal
        // positions are still useful hints, with every other choice left open.
        const original=new Set(built.original);
        const hint=ordered.filter(entry=>original.has(entry.index));
        model.setSolution({indices:hint.map(entry=>entry.col),values:hint.map(()=>1)});
      }
      model.zeroAllClocks();
      model.options.set('time_limit',seconds);
      model.run();
      const status=model.getModelStatus();
      if(model.info.get('primal_solution_status')===highs.constants.solutionStatus.feasible){
        const values=model.getSolution().colValue;
        consider(cols.flatMap((col,i)=>values[col]>.5?[i]:[]));
      }
      changeBounds(fixed,fixed.map(()=>0),fixed.map(()=>1));
      return {status,bound:canMove?null:model.info.get('mip_dual_bound')};
    }
    const seconds=problem.settings.seconds;
    const deadline=performance.now()+seconds*1000;
    if(best&&best.after.gapMinutes&&seconds>=8&&problem.plan.shifts.length>1){
      const shiftWait=new Map();
      for(const person of best.after.people)for(const day of person.days){
        shiftWait.set(day.shiftId,(shiftWait.get(day.shiftId)||0)+day.gapMinutes);
      }
      const prioritized=[...shiftWait].filter(([shift,minutes])=>shift&&minutes).sort((a,b)=>b[1]-a[1]);
      for(const [shift] of prioritized){
        const remaining=(deadline-performance.now())/1000;
        if(!best.after.gapMinutes||remaining<seconds*.5)break;
        run(Math.min(5,seconds*.34/prioritized.length),bucket=>bucket.shiftId===shift);
      }
    }
    if(best?.after.gapMinutes===0)return {status:'optimal',primaryLowerBound:0,before:problem.before,...best};
    const {status,bound}=run(Math.max(.1,(deadline-performance.now())/1000));
    if(best){
      const bestWait=best.after.gapMinutes;
      const gapScale=7201*built.moveScale;
      // The secondary objective is strictly less than one minute's weight.
      const primaryLowerBound=Number.isFinite(bound)?Math.max(0,Math.floor((bound-1e-5)/gapScale)):0;
      const primaryOptimal=bestWait===0||primaryLowerBound===bestWait||
        status===highs.constants.modelStatus.optimal&&
        Math.abs(model.getSolution().colValue[model.getColByName(built.total)]-bestWait)<1e-5;
      return {status:primaryOptimal?'optimal':'feasible',primaryLowerBound:primaryOptimal?bestWait:primaryLowerBound,before:problem.before,...best};
    }
    return {status:status===highs.constants.modelStatus.infeasible?'infeasible':'unknown'};
  }finally{
    model.dispose();
  }
}
