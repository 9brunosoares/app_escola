// Classic script also works when someone opens index.html directly from Explorer.
if(location.protocol==='file:'){
  const root=document.querySelector('#app');
  root.innerHTML='<main class="boot"><h1>Abra o aplicativo pelo endereço local</h1><p>Na pasta APP_ESCOLA, abra o arquivo iniciar.cmd. Depois use o botão abaixo.</p><a class="button primary" href="http://127.0.0.1:4173/">Abrir Horários da escola</a><p>Endereço: http://127.0.0.1:4173</p></main>';
}else{
  if('serviceWorker' in navigator)void navigator.serviceWorker.register(new URL('../sw.js',document.currentScript.src)).catch(()=>{});
  import('./app.js').catch(()=>{document.querySelector('#app').innerHTML='<main class="boot"><h1>Não foi possível abrir o aplicativo</h1><p>Confira sua conexão e atualize a página. Se estiver no endereço local, abra iniciar.cmd.</p><button class="button primary" type="button" id="retry-entry">Tentar novamente</button></main>';document.querySelector('#retry-entry').onclick=()=>location.reload();});
}
