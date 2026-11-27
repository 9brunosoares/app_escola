# Horários da escola

Prévia publicada: https://9brunosoares.github.io/app_escola/

O aplicativo usa JavaScript e um solucionador HiGHS em WebAssembly, executado em Worker para manter a interface responsiva. O motor confere cobertura das turmas, cargas, disponibilidade, atividades fixas e aulas fixadas. Uma proposta só pode ser aplicada após auditoria independente. A busca tem tempo limitado; nem sempre prova o ótimo. As hipóteses da escola precisam ser confirmadas.

A publicação começa com dados fictícios. Os documentos e dados reais em `.private/` não são publicados. O planejamento fica salvo no navegador; importar/exportar permite transportar uma cópia.

Decisão de produto: uma organizadora com acesso Google; professores apenas consultam o horário aprovado por link. Firebase foi escolhido para sincronização e compartilhamento, mas **a integração ainda não está implementada nem ativada**. O ambiente oficial Firebase apresentou timeout na configuração. Não há login ou sincronização em nuvem nesta versão.

Após carregar o aplicativo e usar o gerador uma vez conectado, os recursos visitados ficam em cache para uso sem internet. Recursos ainda não carregados precisam de conexão. O cache não substitui a exportação de uma cópia.

## Desenvolvimento

Node 24 ou superior. Execute `npm install --ignore-scripts`, `node scripts/build.mjs` e `node server.mjs`; abra http://127.0.0.1:4173/. No Windows também é possível abrir iniciar.cmd. Abrir index.html diretamente não executa módulos e Worker corretamente.

`node --test tests/*.test.js` executa os testes. Os testes CP-SAT são opcionais quando OR-Tools não está instalado; o motor WebAssembly é testado sem Python. O servidor também mantém uma alternativa CP-SAT local em solver/.

A publicação usa GitHub Actions e GitHub Pages. A referência congresso-monogamico foi consultada em modo somente leitura; este aplicativo possui código, dados e publicação próprios.

Perguntas pendentes em docs/perguntas-professora.txt.
