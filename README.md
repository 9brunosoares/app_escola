# Horários da escola

Aplicativo local para organizar a grade de professores e gerar propostas com menos janelas. Importa as grades de 2026, permite editar professores, disponibilidade, cargas e turmas e preserva a referência e um rascunho independente. As hipóteses estão visíveis em **Regras**.

## Executar

No Windows, abra `iniciar.cmd`. Ele usa o Node.js disponível no ambiente do Codex ou no computador. Não há dependências para instalar.

Também é possível iniciar pelo terminal com Node.js 22 ou superior:

```powershell
node server.mjs
```

Abra [http://127.0.0.1:4173](http://127.0.0.1:4173) no mesmo computador. O servidor precisa permanecer aberto durante o uso. Abrir `index.html` diretamente apresenta uma orientação para usar esse endereço. Para encerrar, pressione Ctrl+C no terminal.

## Preparar o gerador

Instale suas bibliotecas uma vez, com Python 3.12 disponível:

```powershell
node scripts/instalar-gerador.mjs
```

As bibliotecas ficam em `.private/python-lib`, sem alterar o Python global. O gerador usa OR-Tools CP-SAT e não faz chamadas a serviços externos. Depois da instalação, o cálculo funciona sem internet no computador com o servidor local aberto. O modo totalmente offline no navegador do celular ainda é uma etapa futura. O Python do ambiente local do Codex é reconhecido; um interpretador específico pode ser indicado em `APP_ESCOLA_PYTHON`.

Para preparar os documentos fornecidos, execute com Python 3:

```powershell
python scripts/importar_horarios.py --folder "$env:USERPROFILE\Downloads"
```

O importador espera os três nomes originais de arquivo e grava `.private/horarios-iniciais.json`. Os documentos de origem são somente lidos. O servidor entrega esse JSON ao aplicativo local; a pasta `.private/` e os demais arquivos de trabalho não são servidos como arquivos públicos nem versionados. Sem a importação, o app apresenta um exemplo fictício.

## O que funciona

- Grades por professor e por turma, com seleção de turno e consulta diária no celular.
- Ajustes manuais que respeitam disponibilidade, compromissos e ocupação da turma.
- Disponibilidade editável por professor, dia e posição.
- Descrições provisórias de atividades e registro das confirmações pendentes.
- Relógios propostos editáveis, sem converter a simulação em minutos de espera.
- Gerador local em processo separado, com comparação antes de aplicar ao rascunho e cancelamento da busca.
- Cadastro de novos professores, cargas por turma e disciplina e edição das posições obrigatórias de cada turma.
- Fixação de aulas e identificação de resultados desatualizados após mudanças nos inputs.
- Salvamento no navegador, exportação e importação de planejamento JSON, restauração da referência.
- Endereços e histórico de navegação que preservam turno, professor, turma e dia.

## Premissas e limites

Os documentos têm cinco dias e seis posições na manhã, oito na tarde/integral e cinco na noite. Uma posição numerada ainda não representa um horário real confirmado. Em particular, falta confirmar a correspondência entre as posições do regular e do integral.

As linhas dos documentos preservam suas aulas e passam a apontar para um cadastro comum de professor. Espaços indevidos, pontuação, acentos e anotações de função ou carga são normalizados automaticamente. Variações simples de grafia são associadas quando há uma correspondência única entre turnos. As grafias originais ficam preservadas para consulta. Nomes com iniciais diferentes continuam distintos; um nome sem inicial com mais de uma correspondência possível permanece pendente. A matriz de disciplinas e a carga do próximo ano ainda precisam ser fornecidas.

Todos os códigos que não têm formato de turma ficam fixos, incluindo HA, HL, HI, CJ e JEIF. Os significados iniciais da legenda são hipóteses editáveis. Dias com compromissos são presumidos disponíveis em todas as posições; dias inteiramente vazios começam indisponíveis.

Sobreposições já existentes entre professores na mesma turma e posição são tratadas provisoriamente como atuação conjunta. O grupo se move junto. O gerador preserva as cargas cadastradas e a cobertura da turma e impede novas sobreposições, inclusive da mesma pessoa em turnos diferentes. A disponibilidade pode ser alterada mesmo em posições ocupadas; as aulas são recalculadas e atividades fixas incompatíveis são apontadas para revisão.

A busca reorganiza a semana para minimizar a espera estimada, depois a maior espera individual e, por fim, mudanças desnecessárias. Pode preservar a distribuição diária e os blocos consecutivos. A espera entre turnos é opcional. O resultado informa se há ótimo comprovado, solução válida no limite de tempo, incompatibilidade ou busca inconclusiva. Uma proposta nunca substitui automaticamente o rascunho. Restrições pedagógicas específicas, salas especiais e deslocamentos serão incorporados conforme forem informados. O [documento do gerador](docs/gerador.md) registra o modelo e a decisão sobre funcionamento offline.

## Arquitetura

HTML, CSS e módulos JavaScript próprios, sem framework ou build. `src/curriculum.js` separa carga e cobertura da distribuição atual; `src/generation-model.js` prepara as restrições e confere as propostas; `solver/solve.py` executa CP-SAT em processo separado; `solver/jobs.mjs` acompanha e cancela os cálculos. A interface continua responsiva durante a busca. O importador e o servidor local não fazem parte de uma hospedagem pública.

O repositório `9brunosoares/congresso-monogamico`, revisão `ceffd9ed712199ae9893433a63f7cfb8d4992bab`, foi apenas uma referência técnica em modo somente leitura. Foram aproveitados princípios de interface leve, navegação adaptada ao celular, dados reutilizados em memória e carregamento sob demanda do cálculo. Código, dados, identidade e configuração deste app são próprios.

Esta versão não tem autenticação, sincronização entre aparelhos ou publicação. A próxima etapa de infraestrutura deve usar serviços e configuração exclusivos da escola, com a leitura e a edição autorizadas por perfil.

## Verificação

```powershell
node --test tests/*.test.js
```

Os testes cobrem identidade, migração, bloqueios, aulas conjuntas, cobertura, cargas, docentes novos, alteração de disponibilidade, sobreposição entre turnos e o algoritmo. Os testes de CP-SAT são executados após instalar suas bibliotecas. Quando os dados locais estão presentes, também reconciliam os 55 registros dos documentos. Os testes com dados reais são ignorados em cópias sem `.private/`.
