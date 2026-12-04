import {prepareGeneration,auditGeneration} from './generation-model.js';

// Linear integer formulation. Every returned candidate is audited separately.
export async function solveInBrowser(plan,options,loadHighs){
  const p=prepareGeneration(plan,options);
  if(p.issues.length)return {status:'input_issues',issues:p.issues};
  const vars=[],rows=[],cost=[],resources=new Map(),classes=new Map(),daily=new Map(),assignments=[];
  const exclusiveSlots=new Map(), subjectDays=new Map(), teacherGaps=new Map();
  const add=(map,key,term)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(term);};
  const variable=(prefix='v',objective=0)=>{const n=prefix+vars.length;vars.push(n);if(objective)cost.push([n,objective]);return n;};
  const expr=terms=>terms.length?terms.map(([v,c])=>`${c<0?'-':'+'} ${Math.abs(c)} ${v}`).join(' '):'0 z0';
  const row=(terms,op,rhs)=>rows.push(`r${rows.length}: ${expr(terms)} ${op} ${rhs}`);
  variable('z'); row([['z0',1]],'=',0);
  for(const b of p.buckets){const terms=[];for(const [i,place] of b.placements.entries()){
    const v=variable('x',place.original?0:0.00001*b.length*b.teacherIds.length);assignments.push({v,bucket:b.id,placement:i});terms.push([v,1]);
    place.resourceIds.forEach(id=>add(resources,id,[v,1]));place.classSlots.forEach(id=>add(classes,id,[v,1]));add(daily,`${b.loadId}:${place.day}`,[v,b.length]);
    place.exclusiveSlots.forEach(id=>add(exclusiveSlots,id,[v,1]));
    if(place.subjectDay)add(subjectDays,place.subjectDay,[v,b.length]);
  }row(terms,'=',b.count);}
  p.classSlots.forEach(id=>row(classes.get(id)||[],'=',1));
  for(const terms of exclusiveSlots.values())if(terms.length>1)row(terms,'<=',1);
  for(const terms of subjectDays.values())row(terms,'<=',2);
  for(const lock of p.locks)row(assignments.filter(a=>{const b=p.buckets[a.bucket],q=b.placements[a.placement];return b.shiftId===lock.shiftId&&b.className===lock.className&&b.teacherIds.includes(lock.teacherId)&&q.day===lock.day&&q.start<=lock.slot&&q.start+b.length>lock.slot;}).map(a=>[a.v,1]),'=',1);
  if(p.settings.keepDailyLoads)for(const l of p.plan.teachingLoads)l.dailyTargets.forEach((n,d)=>row(daily.get(`${l.id}:${d}`)||[],'=',n));
  const occupied=p.resources.map(r=>{const v=variable('o');row([[v,1],...(resources.get(r.id)||[]).map(([x,c])=>[x,-c])],'=',r.fixed);return v;});
  const gaps=[];
  for(const t of p.timelines){const ids=t.resourceIds,pre=[],suf=[];
    const or=(a,b)=>{const v=variable('b');row([[v,1],[a,-1]],'>=',0);if(b){row([[v,1],[b,-1]],'>=',0);row([[v,1],[a,-1],[b,-1]],'<=',0);}else row([[v,1],[a,-1]],'=',0);return v;};
    ids.forEach((id,i)=>pre.push(or(occupied[id],pre[i-1])));
    for(let i=ids.length-1;i>=0;i--)suf[i]=or(occupied[ids[i]],suf[i+1]);
    for(let i=1;i<ids.length-1;i++){const r=p.resources[ids[i]];if(r.excluded)continue;const g=variable('g',r.minutes);gaps.push([g,r.minutes]);add(teacherGaps,t.personId,[g,r.minutes]);row([[g,1],[pre[i-1],-1]],'<=',0);row([[g,1],[suf[i+1],-1]],'<=',0);row([[g,1],[occupied[r.id],1]],'<=',1);row([[g,1],[pre[i-1],-1],[suf[i+1],-1],[occupied[r.id],1]],'>=',-1);}
  }
  if(p.settings.protectTeachers)for(const person of p.before.people){
    const terms=teacherGaps.get(person.personId);
    if(terms?.length)row(terms,'<=',person.gapMinutes);
  }
  if(p.baselineFeasible)row(gaps,'<=',p.before.gapMinutes);
  const lp=`Minimize\n obj: ${expr(cost)}\nSubject To\n${rows.join('\n')}\nBinary\n${vars.join(' ')}\nEnd`;
  const highs=await loadHighs(),result=highs.solve(lp,{time_limit:p.settings.seconds,output_flag:false,mip_rel_gap:0});
  const selected=assignments.filter(a=>result.Columns?.[a.v]?.Primal>0.5).map(({bucket,placement})=>({bucket,placement}));
  try{const audited=auditGeneration(p,selected);return {status:result.Status==='Optimal'?'optimal':'feasible',before:p.before,...audited};}
  catch{if(p.baselineFeasible){const original=assignments.filter(a=>p.buckets[a.bucket].placements[a.placement].original);return {status:'feasible',before:p.before,...auditGeneration(p,original)};}return {status:result.Status==='Infeasible'?'infeasible':'unknown'};}
}
