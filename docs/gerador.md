# Decisão sobre o gerador de horários

Usar um modelo próprio de restrições com OR-Tools CP-SAT executado localmente. A aplicação não envia a grade a serviços externos e não depende de uma API paga para calcular os horários. Após instalar as bibliotecas, o computador pode gerar propostas sem internet, mantendo o servidor local aberto.

## Modelo de entrada

`teachingLoads` declara a quantidade semanal de aulas para cada turma e professor ou equipe. Os grupos de atuação conjunta encontrados nos documentos são preservados. `classCoverage` declara cada posição em que a turma deve ter aula. Esses dados são independentes da distribuição atual das aulas.

Disponibilidade e fixações ficam nos registros dos professores. Uma identidade comum associa os registros da mesma pessoa entre turnos. Os relógios propostos permitem detectar sobreposição de compromissos entre turnos. O nome da disciplina já pode ser cadastrado; restrições específicas por disciplina ainda precisam ser modeladas quando forem informadas.

Ao carregar um planejamento antigo, a carga e a grade são inferidas das aulas existentes. A migração preserva as células da referência, as alterações do rascunho e as grafias de origem.

## Restrições obrigatórias

- Cumprir as cargas semanais cadastradas.
- Atender exatamente uma equipe por posição obrigatória de cada turma.
- Respeitar a disponibilidade e impedir sobreposição da mesma pessoa, inclusive entre turnos.
- Manter as atividades sem código de turma nos horários atuais.
- Manter as aulas fixadas pela administração.
- Preservar a equipe das aulas conjuntas.
- Quando selecionado, preservar a distribuição diária e os blocos consecutivos da referência.

As posições sem cobertura na referência continuam sem cobertura na grade alvo até a administração editá-las. O gerador não inventa professores nem aulas para fechar uma carga inconsistente.

## Objetivo e qualidade

O primeiro objetivo é minimizar a soma dos minutos de espera. O segundo reduz a maior espera semanal individual. O terceiro reduz mudanças desnecessárias na grade anterior. A avaliação usa o primeiro e o último compromisso e desconta os intervalos regulares cadastrados.

Por padrão, a espera é medida dentro de cada turno. Contar tempo entre turnos é uma opção separada, pois um professor pode sair da escola entre seus compromissos. Os minutos são estimativas enquanto os relógios não estiverem confirmados. Atividades fixas contam como compromissos e presença no modelo atual.

O motor tem limite de tempo e informa se encontrou uma solução válida, comprovou o ótimo, comprovou incompatibilidade ou terminou sem uma conclusão. Zero espera é o mínimo desse indicador; isso não implica comprovação de todos os critérios de desempate. Uma busca sem solução no tempo escolhido não prova impossibilidade.

O servidor confere as atribuições de forma independente antes de disponibilizar uma proposta: cargas, equipes, cobertura, disponibilidade, recursos compartilhados, fixações e opções de distribuição. Quando a grade anterior ainda é válida para os inputs, a busca é impedida de aumentar a espera total.

## Alterações de inputs

A administração pode cadastrar professor, disponibilidade, turma, posições da turma, disciplina e carga semanal. Carga e cobertura são validadas imediatamente. Ao alterar os inputs após uma geração, o resultado fica sinalizado como desatualizado. Um novo cálculo produz uma proposta; ela só substitui o rascunho após a aplicação pela administração. O horário de referência é preservado.

## Execução e evolução

A interface conversa com `/api/generator/jobs`. O servidor prepara o problema e executa Python em um processo separado, com cancelamento e limite de execução. O processo recebe JSON pelo stdin e devolve progresso e atribuições; não usa internet. O caminho do Python pode ser configurado com `APP_ESCOLA_PYTHON`.

O contrato de entrada e o modelo ficam separados do local de execução. O mesmo modelo pode ser hospedado em infraestrutura própria no futuro para atender diferentes aparelhos. A execução totalmente offline no navegador do celular exige uma etapa adicional: armazenar a aplicação e os dados no dispositivo e portar ou substituir o motor por uma versão compatível com navegador, executada em Worker. A versão atual não promete esse modo.

Referências: [OR-Tools](https://developers.google.com/optimization/introduction), [status do CP-SAT](https://developers.google.com/optimization/cp/cp_solver), [funcionamento offline de PWAs](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation).
