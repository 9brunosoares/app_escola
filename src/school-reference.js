const oldMorning = {start:'07:00',duration:45,breakAfter:3,breakMinutes:20};
const activities = new Map(Object.entries({
  HA:'Hora-atividade na escola',
  HI:'Horário individual na escola',
  HL:'Hora livre remunerada, sem presença na escola',
  CJ:'Complementação de jornada como substituto',
  CCH:'Complementação de carga horária em aula fixa',
  JEIF:'Jornada Especial Integral de Formação',
  ORG:'Organização da sala de leitura ou informática'
}));

export function updateSchoolReference(plan) {
  if (plan.seedVersion !== 'school-2026-v1') return plan;
  const morning = plan.shifts.find(shift => shift.id === 'manha' && shift.slots === 6);
  if (morning && !morning.fundamentalOneTiming && Object.keys(oldMorning).every(key=>morning.timing[key]===oldMorning[key])) {
    morning.timing = {start:'07:10',duration:45,breakAfter:5,breakMinutes:20};
    morning.fundamentalOneTiming = {...morning.timing,breakAfter:4};
    for (const teacher of morning.teachers) {
      const classes=teacher.cells.flat().filter(value=>/^\d+[A-Z]+$/.test(value));
      if(classes.length&&classes.every(value=>/^[1-5][A-Z]/.test(value)))teacher.activityClock='fundamentalOne';
    }
  }
  for (const entry of plan.legend) {
    if (activities.has(entry.code) && !entry.confirmed) {
      entry.label = activities.get(entry.code);
      entry.confirmed = true;
    }
  }
  const details = new Map(Object.entries({
    tempos:'Manhã: a folha de 27/11/2026 confirma café das 07:00 às 07:10 e seis aulas de 45 minutos. As pausas são às 10:10 no Fundamental I e às 10:55 no Fundamental II. Para a pausa pessoal e atividades sem turma, o cadastro usa o Fundamental I para quem só leciona nesse grupo e o Fundamental II nos demais casos. Ajuste em Professores se necessário.',
    'eixo-tarde':'Integral: almoço 12:00–12:30 e lanches 14:45–15:05 e 18:05–18:15. Tarde regular: entrada e lanche 14:00–14:10, lanche de 2º e 3º anos 16:25–16:45 e Fund. II 17:10–17:30. Noite: jantar começa às 19:45. A correspondência com as posições importadas e os horários de aula da tarde e noite continuam provisórios.',
    disponibilidade:'A disponibilidade real vem das fichas dos professores no primeiro dia de aula. Até lá, a referência é um ponto de partida. Cadastre os limites de chegada e saída em Professores.',
    siglas:'HA, HI, HL, CJ, CCH, JEIF e ORG têm significados confirmados. HL é descontada da espera. CJ ainda é preservada na posição da referência até cadastrar sua carga flexível. Faltam M1 a M5, ME2, os asteriscos e a confirmação de ING.',
    conjunta:'A professora confirmou as aulas compartilhadas. Os dois professores ocupam o mesmo horário e a aula conta uma vez para a turma.',
    carga:'As cargas de 2026 servem como referência. Cadastre as atribuições de fevereiro quando forem conhecidas. O limite de duas aulas por matéria e dia vale para as matérias preenchidas.',
    regras:'Falta definir quais atividades podem mudar de horário, quem acompanha as turmas durante as pausas e como considerar a espera entre turnos. Edvaldo é o POED da referência e tem dois vínculos. Confira as sobreposições entre os registros até que os vínculos possam ser associados.'
  }));
  for (const pending of plan.pending) {
    if (details.has(pending.id)) pending.detail=details.get(pending.id);
    if (pending.id==='conjunta') pending.confirmed=true;
  }
  plan.seedVersion='school-2026-v2';
  return plan;
}
