# Motor de planejamento

O aplicativo publicado usa HiGHS em WebAssembly. O modelo em `src/browser-solver.js` minimiza os minutos de espera, depois a maior espera individual e a quantidade de posições alteradas. Quando a grade de partida é válida, o motor a usa como ponto de partida, melhora primeiro os turnos com espera e depois libera a busca na semana toda. A proteção individual do formulário também limita a espera semanal de cada professor.

Ao abrir o aplicativo pelo servidor local, a mesma tela usa CP-SAT se o motor estiver instalado. Se o serviço local estiver indisponível, o navegador executa a busca com HiGHS. Ambos compartilham as regras e a conferência independente em `src/generation-model.js`.

A comparação distingue a melhor solução encontrada do menor tempo que o motor consegue comprovar. A busca tem limite de tempo, e a grade só muda depois que a proposta é aplicada.
