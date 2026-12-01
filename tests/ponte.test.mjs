import { readFileSync } from 'node:fs';

// ---------------------------------------------------------------------------
// A triagem da ponte do Pipo: o que ela responde sozinha e o que TEM que
// acordar gente.
//
// Isto nao e enfeite. Errar pra um lado custa token e um "obrigado" robotico;
// errar pro outro lado ENGOLE um relato de bug — e metade dos acertos do jogo
// veio de relato do Leandro no chat. Ja aconteceu: com o grito (`!!!`) valendo
// como marca de zoacao, "Pipao!!! O moinho sumiu da tela" caia na gaveta da
// brincadeira.
//
// As regras saem DO ARQUIVO, nunca de uma copia aqui: arreio que copia a regra
// na mao testa a copia, e esse teste ja mentiu uma vez por causa disso.
// ---------------------------------------------------------------------------

const src = readFileSync(new URL('../scripts/pipo-ponte.mjs', import.meta.url), 'utf-8');
const linhas = src.split('\n');

const R = {};
for (const n of ['RECLAMACAO', 'IDEIA', 'SAUDACAO', 'ELOGIO', 'AGRADECIMENTO', 'QUEFAZER', 'ENCHIMENTO', 'APELIDO']) {
  const linha = linhas.find((l) => l.startsWith(`const ${n} = /`));
  if (!linha) throw new Error(`nao achei a regex ${n} em pipo-ponte.mjs`);
  R[n] = eval(linha.slice(linha.indexOf('/')).replace(/;\s*$/, ''));
}
const i = linhas.findIndex((l) => l.startsWith('function repetida(t) {'));
const j = linhas.findIndex((l, k) => k > i && l === '}');
if (i < 0 || j < 0) throw new Error('nao achei a funcao repetida em pipo-ponte.mjs');
const repetida = eval(`(${linhas.slice(i, j + 1).join('\n').replace('function repetida', 'function')})`);

/** A mesma ordem de decisao do responder(). Devolve 'ponte' ou 'sobe'. */
function trilha(bruto) {
  const t = bruto.trim();
  if (R.RECLAMACAO.test(t) || R.IDEIA.test(t)) return ['sobe', 'queixa/ideia'];
  if (R.ENCHIMENTO.test(t) || (t.length <= 22 && !t.includes('?'))) return ['ponte', 'enchimento'];
  if (R.QUEFAZER.test(t)) return ['ponte', 'o que fazer'];
  if (R.SAUDACAO.test(t)) return ['ponte', 'saudacao'];
  if (R.AGRADECIMENTO.test(t)) return ['ponte', 'agradecimento'];
  if (R.ELOGIO.test(t)) return ['ponte', 'elogio'];
  if (R.APELIDO.test(t) && !t.includes('?') && repetida(t)) return ['ponte', 'zoacao'];
  return ['sobe', 'nao sei responder'];
}

// Frases de verdade, do chat do Leandro com o Pipo. Nao inventar caso facil:
// o valor deste teste e ele estar cheio de frase que JA confundiu a ponte.
const CASOS = [
  // A ponte resolve: nada aqui precisa de gente.
  ['ponte', 'Cabelo pimpão, cabelo pimpão!!! É você, meu amigo Pipão, pimpão'],
  ['ponte', 'Eae Pipêra!!! Suave na Nave?'],
  ['ponte', 'Valeu Pipão! Você é um baita vizinho'],
  ['ponte', 'Você também'],
  ['ponte', 'Eae Pipão!!!'],
  ['ponte', 'PIPO PIPO PIPO!!!'],
  ['ponte', 'Eae Pipêra!!! Suave na Nave?'],
  ['ponte', 'Valeu Pipão!'],
  ['ponte', 'O que tem pra fazer hoje?'],
  // Tem que subir: pedido de relatorio, relato de bug, tedio, ideia, cobranca.
  ['sobe', 'Pipêra, dá uma olhada no que está rolando no jogo atualmente'],
  ['sobe', 'Eu plantei, meu consagrado... Dá uma olhadainha'],
  ['sobe', 'Fui lá e colhi a bagaça. Agora tou entediado pq não tem muita coisa pra fazer aqui'],
  ['sobe', 'Um bug aqui... Em Desafios de hoje, tem que eu rpeciso vender 3 vezes. Já vendi até minha mué, e não contou'],
  ['sobe', 'Caraca, mas entregar encomendas é vender também...rsrs Não errei em nada'],
  ['sobe', 'Fechei o jogo. Veio a notificação. Ao invés de vir rpa a vila, fui para uma página 404'],
  ['sobe', 'Falou a mesma coisa duas vezes!?'],
  ['sobe', 'Não me deixa esperando sem resposta hein'],
  ['sobe', 'Demorou quase 12s pra responder. Tá certo já?'],
  ['sobe', 'Eu cobro a família e a notificação vermelha continua lá enchendo o saco. Tinha que ficar enchendo o saco do povo, não o meu'],
  ['sobe', 'Uma coisa que é treta... 3 pedidos agora aqui pedindi farinha. eu não consigo produzir em massa. Vou demorar um século pra fazer farinha. Fica chato.'],
  ['sobe', 'Estou tendo que clicar várias vezes pra plantar, parece que tem um delay'],
  // Grito NAO e zoacao: este caso e a razao de a marca ser a repeticao.
  ['sobe', 'Pipão!!! O moinho sumiu da tela'],
  ['sobe', 'Pipão!!! Não dá pra entregar a encomenda da Igreja'],
];

let passou = 0, falhou = 0;
for (const [querido, texto] of CASOS) {
  const [deu, por] = trilha(texto);
  if (deu === querido) { passou++; continue; }
  falhou++;
  const erro = querido === 'sobe'
    ? `ENGOLIU (respondeu como "${por}") uma frase que tinha que chegar na gente`
    : `SUBIU pra gente uma frase que ela sabe responder`;
  console.log(`  FALHA  ${erro}:\n         "${texto}"`);
}
console.log(`\n${passou} passaram, ${falhou} falharam`);
if (falhou) process.exit(1);
