// Identity and document rows are separate: one person can have a row in each shift.
// Keep the source label and every cell so normalization is traceable and lossless.
const fold = text => text.normalize('NFD').replace(/\p{M}/gu,'').toUpperCase();
const keyOf = text => fold(text).replace(/[^A-Z]/g,'');

export function cleanTeacherName(text) {
  return text
    .replace(/\s*\/\s*EXPERI[ÊE]NCIAS[\s\S]*$/iu,'')
    .replace(/\s+EXP\.?\s*PEDAG[ÓO]GICAS\.?\s*$/iu,'')
    .replace(/\s*-\s*\d+\s*CJ\s*$/iu,'')
    .replace(/\s+/g,' ').trim().replace(/\s+([A-Z])\.?$/u,' $1.');
}

function spellingVariant(a,b) {
  // Do not use generic edit distance: names such as MARIA/MARTA and
  // ADRIANA/ADRIANO or different surname initials must stay distinct.
  if (a.key.length < 6 || a.key.length !== b.key.length || a.role || b.role) return false;
  if ([...a.rows,...b.rows].some(row => /\s[A-Z]\.\s*$/u.test(row.cleaned))) return false;
  if ([...a.shifts].some(id=>b.shifts.has(id))) return false;
  const differences=[...a.key].flatMap((letter,i)=>letter===b.key[i]?[]:[i]);
  if (differences.length!==1) return false;
  const i=differences[0], pair=[a.key[i],b.key[i]].sort().join('');
  return (pair==='CK' && /[AOU]/.test(a.key[i+1]||'')) ||
    (pair==='DV' && i>=3 && i<a.key.length-1 && a.key.slice(0,3)===b.key.slice(0,3));
}

function canonicalLabel(group) {
  const canonicalKey=[...group.keys].sort()[0];
  const candidates=group.rows.filter(row=>keyOf(row.cleaned)===canonicalKey);
  const counts=new Map();
  for (const row of candidates) counts.set(row.cleaned,(counts.get(row.cleaned)||0)+1);
  return [...counts].sort((a,b)=>b[1]-a[1] || a[0].split(' ').length-b[0].split(' ').length || a[0].localeCompare(b[0],'pt-BR'))[0][0];
}

export function normalizeIdentities(input) {
  const plan=structuredClone(input), indexed=new Map();
  for (const shift of plan.shifts) for (const teacher of shift.teachers) {
    const source=typeof teacher.sourceLabel==='string'?teacher.sourceLabel:teacher.label, cleaned=cleanTeacherName(source);
    const key=keyOf(cleaned) || teacher.id;
    if (!indexed.has(key)) indexed.set(key,{key,keys:new Set([key]),role:key==='POED',shifts:new Set(),rows:[]});
    const group=indexed.get(key);group.shifts.add(shift.id);
    group.rows.push({teacher,shiftId:shift.id,source,cleaned});
  }
  const groups=[...indexed.values()];
  const candidates=new Map(groups.map(group=>[group,groups.filter(other=>other!==group&&spellingVariant(group,other))]));
  const consumed=new Set(), unified=[];
  for (const group of groups) {
    if(consumed.has(group))continue;
    const options=candidates.get(group), counterpart=options.length===1?options[0]:null;
    if(counterpart && candidates.get(counterpart).length===1 && !consumed.has(counterpart)) {
      unified.push({...group,keys:new Set([...group.keys,...counterpart.keys]),rows:[...group.rows,...counterpart.rows],shifts:new Set([...group.shifts,...counterpart.shifts])});
      consumed.add(counterpart);
    } else unified.push(group);
    consumed.add(group);
  }
  plan.people=unified.map(group=>{
    const name=canonicalLabel(group),id=`${group.role?'role':'person'}:${[...group.keys].sort()[0].toLowerCase()}`;
    for(const row of group.rows){
      row.teacher.sourceLabel=row.source;row.teacher.label=name;row.teacher.personId=id;
      row.teacher.identityRule=group.keys.size>1?'spelling':'normalized';
    }
    return {id,label:name,kind:group.role?'role':'person',aliases:[...new Set(group.rows.map(row=>row.source))].sort(),records:group.rows.map(row=>({shiftId:row.shiftId,teacherId:row.teacher.id}))};
  });
  plan.identityIssues=[];
  for (const person of plan.people) {
    if(person.kind==='role') {
      const knownSchoolRole=person.label==='POED'&&['school-2026-v1','school-2026-v2'].includes(plan.seedVersion);
      plan.identityIssues.push({personId:person.id,kind:'role',detail:knownSchoolRole
        ? 'Edvaldo exerce a função POED na referência. Os dois vínculos ainda são tratados como registros separados no cálculo.'
        : `Identificar quem exerce a função ${person.label}.`});continue;
    }
    if(person.label.trim().includes(' '))continue;
    const prefix=fold(person.label)+' ';
    const alternatives=plan.people.filter(other=>other.id!==person.id&&fold(other.label).startsWith(prefix)&&/^[A-Z]\.$/.test(fold(other.label).slice(prefix.length)));
    if(alternatives.length>1) plan.identityIssues.push({personId:person.id,kind:'ambiguous',detail:`${person.label} sem inicial pode corresponder a ${alternatives.map(p=>p.label).join(' ou ').replace(/\.$/,'')}.`,candidates:alternatives.map(p=>p.id)});
  }
  const pending=plan.pending.find(p=>p.id==='identidades');
  if(plan.identityIssues.length) {
    const detail=plan.identityIssues.map(issue=>issue.detail).join(' ');
    if(pending){pending.title='Identificar os registros realmente ambíguos';pending.detail=detail;}
    else plan.pending.push({id:'identidades',title:'Identificar os registros realmente ambíguos',detail,confirmed:false});
  } else plan.pending=plan.pending.filter(p=>p.id!=='identidades');
  return plan;
}

export function linkedTeacherRecords(plan,teacher) {
  if(!teacher?.personId)return [];
  return plan.shifts.flatMap(shift=>shift.teachers.filter(t=>t.personId===teacher.personId).map(t=>({shift,teacher:t})));
}

export function teacherInShift(plan,shiftId,teacher) {
  return linkedTeacherRecords(plan,teacher).find(record=>record.shift.id===shiftId)?.teacher;
}

export function teacherMatchesQuery(teacher,query) {
  const key=keyOf(query);
  return [teacher.label,teacher.sourceLabel||''].some(name=>keyOf(name).includes(key));
}
