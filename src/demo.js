export function demoPlan() {
  const empty = () => Array.from({ length:5 }, () => Array(6).fill(''));
  const teacher = (id,label,first) => { const cells=empty(); cells[0]=first; return { id,label,cells,availability:Array.from({length:5},(_,day)=>Array(6).fill(day===0)) }; };
  return { schemaVersion:1, title:'Horários da escola', sourcePeriod:'Exemplo fictício', demo:true,
    sources:[], shifts:[{ id:'exemplo',label:'Demonstração',slots:6,timing:{start:'07:00',duration:45,breakAfter:3,breakMinutes:20},teachers:[
      teacher('alice','Alice · exemplo',['6A','','6B','','','']),
      teacher('beatriz','Beatriz · exemplo',['','7A','','7B','','']),
      teacher('carlos','Carlos · exemplo',['8A','8A','HA','','',''])
    ]}], legend:[{code:'HA',label:'Hora-atividade',confirmed:false}],pending:[{id:'demo',title:'Importar os horários da escola',detail:'Este exemplo usa pessoas e turmas fictícias. Importe um planejamento exportado pelo aplicativo ou prepare os documentos no servidor local.',confirmed:false}]
  };
}
