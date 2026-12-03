// ---------------------------------------------------------------------------
// O mutirão: a vila levanta na terra de quem sumiu o que serve a todo mundo, e
// a pessoa fica devendo pra vila.
//
// Duas coisas aqui não são detalhe, são o motivo da regra existir:
//
//  1. A dívida NÃO PODE TRANCAR quem volta. Plantar exige `moedas >= semente`.
//     Se a dívida virasse saldo negativo, a Jéssica voltaria depois de semanas
//     para um jogo onde não consegue plantar — a cobrança teria conseguido o
//     oposto do que queria. O teste de plantar no dia da volta é o que segura
//     isso, e ele falha se alguém trocar a dívida por saldo negativo.
//
//  2. O mutirão é PRA TERRA DE QUEM SUMIU. Sem essa trava ele vira ferramenta
//     de mexer na horta dos outros à vontade, e aí deixa de ser mutirão.
// ---------------------------------------------------------------------------
import { Motor } from '../src/engine/motor.js';
import { MUTIRAO, CONSTRUCOES, CULTURAS } from '../src/engine/conteudo.js';

let passou = 0, falhou = 0;
const teste = (nome, fn) => {
  try { fn(); passou++; console.log(`  ok   ${nome}`); }
  catch (e) { falhou++; console.log(`  FALHA ${nome}\n        ${e.message}`); }
};
const ok = (cond, msg) => { if (!cond) throw new Error(msg ?? 'esperado verdadeiro'); };
const igual = (a, b, msg) => { if (a !== b) throw new Error(`${msg ?? ''} esperado ${b}, veio ${a}`); };

const DEPOIS = MUTIRAO.desde;                                  // dia em que a regra passa a valer
const T0 = Date.parse(`${DEPOIS}T08:00:00Z`);
const diaMais = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Vila com Pipo e Jéssica, calendário já em DEPOIS, e a Jéssica sumida há `sumida` dias. */
function vila({ sumida = 5, data = DEPOIS } = {}) {
  const m = Motor.criar({ semente: 'mutirao', nome: 'Vila de Teste' });
  m.relogio = T0;
  // Entram num dia bem anterior: é a última vez que a Jéssica deu as caras.
  const entrada = diaMais(data, -sumida);
  for (const [i, n] of ['Pipo', 'Jessica'].entries()) {
    m.executar({ id: `entra-${i}`, tipo: 'ENTRAR', por: n.toLowerCase(), nome: n, nomeHerdade: `Sitio ${n}`, em: T0, data: entrada });
  }
  // O calendário anda até `data`. O Pipo age no caminho, então ele NÃO está sumido.
  for (let d = entrada; d < data; d = diaMais(d, 1)) {
    m.executar({ tipo: 'PASSAR_DIA', id: `dia:${diaMais(d, 1)}`, data: diaMais(d, 1), em: T0 });
    m.executar({ tipo: 'ACORDAR', por: 'pipo', id: `acorda:${d}`, em: T0, data: diaMais(d, 1) });
  }
  // Material pro mutirão no bolso do Pipo, e nível pra Composteira nos dois.
  m.mundo.jogadores.pipo.inventario.madeira = 50;
  m.mundo.jogadores.pipo.xp = 9999;
  m.mundo.jogadores.jessica.xp = 9999;
  return m;
}
const manda = (m, cmd) => m.executar({ em: m.relogio, data: m.mundo.dataDoDia, ...cmd });
const herDe = (m, id) => m.mundo.herdades[m.mundo.jogadores[id].herdade];
const mutirao = (m, extra = {}) => manda(m, { tipo: 'MUTIRAO', por: 'pipo', herdade: herDe(m, 'jessica').id, construcao: 'composteira', ...extra });

console.log('\nMutirão: a vila anda sem quem sumiu\n');

teste('o Pipo levanta a Composteira na terra de quem sumiu', () => {
  const m = vila();
  const r = mutirao(m);
  ok(r.ok, `recusou: ${r.erro}`);
  ok(herDe(m, 'jessica').construcoes.includes('solo'), 'a Composteira não ficou de pé');
});

teste('quem faz o mutirão põe a madeira do próprio bolso', () => {
  const m = vila();
  const antes = m.mundo.jogadores.pipo.inventario.madeira;
  mutirao(m);
  igual(m.mundo.jogadores.pipo.inventario.madeira, antes - CONSTRUCOES.composteira.custo.madeira, 'madeira do Pipo:');
});

teste('quem tinha o dinheiro paga, e a vila recebe', () => {
  const m = vila();
  const custo = CONSTRUCOES.composteira.custo.moedas;
  m.mundo.jogadores.jessica.inventario.moedas = 100;
  const caixaAntes = m.mundo.vila.fundo ?? 0;
  mutirao(m);
  igual(m.mundo.jogadores.jessica.inventario.moedas, 100 - custo, 'moedas da Jessica:');
  igual(m.mundo.jogadores.jessica.divida ?? 0, 0, 'divida:');
  igual((m.mundo.vila.fundo ?? 0) - caixaAntes, custo, 'entrou no caixa da vila:');
});

teste('quem não tinha fica devendo pra vila, e o saldo NÃO fica negativo', () => {
  const m = vila();
  const custo = CONSTRUCOES.composteira.custo.moedas;
  m.mundo.jogadores.jessica.inventario.moedas = 4;        // menos que o custo
  mutirao(m);
  igual(m.mundo.jogadores.jessica.inventario.moedas, 0, 'moedas da Jessica:');
  igual(m.mundo.jogadores.jessica.divida, custo - 4, 'divida:');
  ok(m.mundo.jogadores.jessica.inventario.moedas >= 0, 'saldo ficou negativo — isso tranca quem volta');
});

teste('quem volta devendo consegue plantar no mesmo dia', () => {
  const m = vila();
  m.mundo.jogadores.jessica.inventario.moedas = 0;
  mutirao(m);
  ok(m.mundo.jogadores.jessica.divida > 0, 'o teste não vale nada se ela não ficou devendo');
  // Ganha o troco de uma semente e tenta plantar: é o primeiro ato de quem
  // volta. SOMA ao saldo, nunca atribui: com `=` este teste apagava o saldo
  // negativo que ele existe pra detectar, e passava mesmo com a dívida virando
  // número negativo em moedas — exatamente o bug que ele deveria pegar.
  m.mundo.jogadores.jessica.inventario.moedas += CULTURAS.trigo.semente;
  const r = manda(m, { tipo: 'PLANTAR', por: 'jessica', tile: 0, cultura: 'trigo' });
  ok(r.ok, `a dívida trancou quem voltou: ${r.erro}`);
});

teste('a vila desconta a dívida aos poucos, nunca deixando a pessoa sem troco', () => {
  const m = vila();
  m.mundo.jogadores.jessica.inventario.moedas = 0;
  mutirao(m);
  const devia = m.mundo.jogadores.jessica.divida;
  m.mundo.jogadores.jessica.inventario.moedas = 100;
  manda(m, { tipo: 'PASSAR_DIA', id: 'dia:cobranca', data: diaMais(m.mundo.dataDoDia, 1) });
  const pagou = devia - m.mundo.jogadores.jessica.divida;
  ok(pagou > 0, 'a vila não cobrou nada');
  ok(pagou <= MUTIRAO.cobraPorDia, `cobrou ${pagou} de uma vez, mais que o teto ${MUTIRAO.cobraPorDia}`);
  ok(m.mundo.jogadores.jessica.inventario.moedas >= MUTIRAO.cobraPorDia, 'deixou a pessoa sem troco nenhum');
});

teste('quem está duro não é cobrado (a dívida espera, não vira buraco)', () => {
  const m = vila();
  m.mundo.jogadores.jessica.inventario.moedas = 0;
  mutirao(m);
  const devia = m.mundo.jogadores.jessica.divida;
  m.mundo.jogadores.jessica.inventario.moedas = 2;       // menos que o teto diário
  manda(m, { tipo: 'PASSAR_DIA', id: 'dia:duro', data: diaMais(m.mundo.dataDoDia, 1) });
  igual(m.mundo.jogadores.jessica.divida, devia, 'divida:');
  igual(m.mundo.jogadores.jessica.inventario.moedas, 2, 'moedas:');
});

console.log('');

teste('na terra de quem ESTÁ jogando, o mutirão é recusado', () => {
  const m = vila({ sumida: 0 });
  // A Jéssica age hoje: deixou de estar sumida.
  manda(m, { tipo: 'ACORDAR', por: 'jessica', id: 'ela-aparece' });
  const r = mutirao(m);
  ok(!r.ok, 'deixou mexer na horta de quem está presente');
  ok(/sumiu|dá as caras/.test(r.erro), `erro estranho: ${r.erro}`);
});

teste('o mutirão não vale pra benfeitoria que só enriquece o dono', () => {
  const m = vila();
  const r = mutirao(m, { construcao: 'forja' });
  ok(!r.ok, 'deixou levantar Forja na terra dos outros');
});

teste('na própria terra, manda construir direto', () => {
  const m = vila();
  const r = manda(m, { tipo: 'MUTIRAO', por: 'pipo', herdade: herDe(m, 'pipo').id, construcao: 'composteira' });
  ok(!r.ok, 'aceitou mutirão na própria herdade');
});

teste('sem madeira no bolso, não levanta nada', () => {
  const m = vila();
  m.mundo.jogadores.pipo.inventario.madeira = 0;
  const r = mutirao(m);
  ok(!r.ok, 'levantou Composteira sem material');
});

teste('não levanta a segunda Composteira na mesma terra', () => {
  const m = vila();
  ok(mutirao(m).ok, 'a primeira tinha que passar');
  const r = m.executar({ em: m.relogio, data: m.mundo.dataDoDia, tipo: 'MUTIRAO', por: 'pipo', herdade: herDe(m, 'jessica').id, construcao: 'composteira', id: 'segunda' });
  ok(!r.ok, 'levantou duas Composteiras na mesma herdade');
});

teste('antes da data da regra, o mutirão não existe', () => {
  const m = vila({ data: diaMais(MUTIRAO.desde, -1), sumida: 9 });
  const r = mutirao(m);
  ok(!r.ok, 'o mutirão julgou um dia anterior à própria regra — isso reescreve o passado da vila');
});

console.log(`\n${passou} passaram, ${falhou} falharam\n`);
process.exit(falhou ? 1 : 0);
