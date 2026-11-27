# Motor publicado

A interface publicada usa src/browser-solver.worker.js e HiGHS 1.16.0. O modelo inteiro linear está em src/browser-solver.js; o objetivo é reduzir minutos de janela, com pequeno desempate favorecendo a grade existente. O limite de tempo não garante o ótimo. Todo resultado passa por auditGeneration antes de aparecer na tela. Alterar informações exige uma nova geração; nada troca a grade automaticamente.

A alternativa local CP-SAT permanece em solver/ e possui objetivo adicional de reduzir a pior espera individual. O navegador e o CP-SAT compartilham preparação de restrições e auditoria, mas são motores distintos. Firebase não participa do cálculo e sua integração continua pendente.

O cache do service worker permite reabrir recursos já carregados sem internet. O primeiro download do motor precisa de conexão.
