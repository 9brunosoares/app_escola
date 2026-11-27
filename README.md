# Entre Aulas

Prévia publicada: https://9brunosoares.github.io/app_escola/

O aplicativo usa JavaScript e um solucionador HiGHS em WebAssembly, executado em Worker para manter a interface responsiva. O motor confere cobertura das turmas, cargas, disponibilidade, atividades fixas e aulas fixadas. Uma proposta só pode ser aplicada após auditoria independente. A busca tem tempo limitado; nem sempre prova o ótimo. As hipóteses da escola precisam ser confirmadas.

A publicação inclui os dados de planejamento extraídos dos horários enviados, conforme solicitado para preencher a ferramenta. O arquivo src/school-seed.json contém somente a referência normalizada; os documentos originais, análises privadas e credenciais de `.private/` não são publicados. As disponibilidades e os relógios são provisórios e as matérias ainda precisam ser informadas. O início tem quatro cards: Professores, Turmas, Aulas por turma e Rotina da escola. A geração passa por conferência, busca e comparação antes de aplicar. O resultado mostra janelas restantes, minutos de espera, aulas previstas e efeitos individuais. O planejamento fica salvo no navegador; importar/exportar permite transportar uma cópia.

Decisão de produto: uma organizadora com acesso Google; professores apenas consultam o horário aprovado por link. Firebase foi escolhido para sincronização e compartilhamento, mas **a integração ainda não está implementada nem ativada**. O ambiente oficial Firebase apresentou timeout na configuração. Não há login ou sincronização em nuvem nesta versão.

Após carregar o aplicativo e usar o gerador uma vez conectado, os recursos visitados ficam em cache para uso sem internet. Recursos ainda não carregados precisam de conexão. O cache não substitui a exportação de uma cópia.

## Desenvolvimento

Node 24 ou superior. Execute `npm install --ignore-scripts`, `node scripts/build.mjs` e `node server.mjs`; abra http://127.0.0.1:4173/. No Windows também é possível abrir iniciar.cmd. Abrir index.html diretamente não executa módulos e Worker corretamente.

`node --test tests/*.test.js` executa os testes. Os testes CP-SAT são opcionais quando OR-Tools não está instalado; o motor WebAssembly é testado sem Python. O servidor também mantém uma alternativa CP-SAT local em solver/.

A publicação usa GitHub Actions e GitHub Pages. A referência congresso-monogamico foi consultada em modo somente leitura; este aplicativo possui código, dados e publicação próprios.

Perguntas pendentes em docs/perguntas-professora.txt.
