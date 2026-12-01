import { Motor } from '../src/engine/motor.js';
import { visao } from '../src/engine/apresentador.js';
import { CULTURAS, CONSTRUCOES, OBRAS, nivelDe } from '../src/engine/conteudo.js';
import { obrasDaVez } from '../src/engine/mundo.js';
import { estaMadura } from '../src/engine/tempo.js';
const H = 3600e3; let relogio = Date.parse('2026-09-15T08:00:00Z');

// ---------------------------------------------------------------------------
// Duas familias, a MESMA semente, o mesmo numero de dias.
// A unica diferenca e como elas se tratam. O motor faz o resto.
// ---------------------------------------------------------------------------

const DIAS = 30;
const FAMILIA = ['Vo Rosa', 'Marcos', 'Lia'];

function candidatos(motor, id, estilo) {
  const mundo = motor.mundo;
  const eu = mundo.jogadores[id];
  const her = mundo.herdades[eu.herdade];
  const v = visao(mundo, id);
  const lista = [];

  her.tiles.forEach((t, i) => {
    if (estaMadura(t)) lista.push({ tipo: 'COLHER', tile: i });
  });

  if (estilo === 'junto') {
    for (const p of v.pedidosDeAjuda.slice(0, 2)) {
      lista.push({ tipo: 'AJUDAR', herdade: p.herdade, tile: p.tile, acao: p.acao });
    }
  }

  her.tiles.forEach((t, i) => {
    if (t && t.problema) lista.push({ tipo: 'CUIDAR', tile: i });
  });

  const cultura = 'trigo';
  her.tiles.forEach((t, i) => { if (!t) lista.push({ tipo: 'PLANTAR', tile: i, cultura }); });

  // Cada estilo constroi o que combina com ele — mas uma so vez. Antes o bot
  // pedia a mesma benfeitoria em toda visita e levava "ja existe uma dessas
  // aqui" 1218 vezes: ruido que escondia as recusas que importam.
  const querConstruir = estilo === 'junto' ? ['composteira', 'poco', 'colmeia'] : ['forja', 'celeiro'];
  for (const c of querConstruir) {
    if (!her.construcoes.includes(CONSTRUCOES[c].efeito)) lista.push({ tipo: 'CONSTRUIR', construcao: c });
  }

  if (estilo === 'sozinho') lista.push({ tipo: 'CORTAR' }, { tipo: 'MINERAR' });
  else if (mundo.comuns.floresta < 80 && eu.inventario.madeira >= 4) lista.push({ tipo: 'PLANTAR_ARVORE' });
  else lista.push({ tipo: 'CORTAR' }, { tipo: 'MINERAR' });

  return lista;
}

// O placar de cada tipo de comando. Antes o `.find(... .ok)` engolia TODA
// recusa, e por isso o "ajudas dadas: 0" ficou vivo tanto tempo sem ninguem
// saber por que: o AJUDAR falhava centenas de vezes em silencio. Tentar e
// errar faz parte (o bot tenta CONSTRUIR o que ja existe), mas um tipo que
// NUNCA acerta e sintoma, e sintoma tem que aparecer no relatorio.
const placar = {};
function anota(tipo, r) {
  const a = (placar[tipo] ??= { ok: 0, nao: 0, motivos: {} });
  if (r.ok) a.ok++;
  else { a.nao++; a.motivos[r.erro] = (a.motivos[r.erro] ?? 0) + 1; }
  return r;
}

// O bot antigo so sabia doar madeira e pedra pra Ponte. Quando a Ponte ficava
// pronta ele seguia batendo na mesma porta (243 recusas de "essa obra ja ficou
// pronta") e a vila do "junto" parava de crescer junto — justamente a vila que
// existe pra mostrar que doar compensa. Agora ele olha o que cada obra ABERTA
// ainda precisa, moedas inclusive: moeda e metade do custo da Praca, do Acude
// e da Escola, e o bot vendia tudo e sentava no ouro.
const GUARDA = { madeira: 4, pedra: 0, moedas: 150 }; // o que ele nao doa: e o troco pra construir e plantar
function doacoes(mundo, id) {
  // Copia do inventario: duas obras nao podem prometer a mesma tabua.
  const sobra = { ...mundo.jogadores[id].inventario };
  const fora = [];
  for (const [chaveObra, o] of obrasDaVez(mundo)) {
    if (mundo.vila.concluidas.includes(o.bonus)) continue;
    const feito = mundo.vila.obras[chaveObra]?.progresso ?? {};
    const recursos = {};
    for (const [rec, alvo] of Object.entries(o.custo)) {
      const falta = alvo - (feito[rec] ?? 0);
      const posso = Math.min(falta, (sobra[rec] ?? 0) - (GUARDA[rec] ?? 0));
      if (falta > 0 && posso > 0) { recursos[rec] = posso; sobra[rec] -= posso; }
    }
    if (Object.keys(recursos).length) fora.push({ obra: chaveObra, recursos });
  }
  return fora;
}

function jogaDia(motor, id, estilo) {
  for (let passo = 0; passo < 14; passo++) {
    const cmd = candidatos(motor, id, estilo).find(
      (c) => motor.executar({ ...c, por: id, id: `${id}:${motor.mundo.seq + 1}`, em: relogio }).ok
    );
    if (!cmd) break;
  }
  // fim de dia: vende o que tem e, se for da turma do junto, ajuda a obra
  const eu = motor.mundo.jogadores[id];
  for (const [cultura, qtd] of Object.entries({ ...eu.colheita })) {
    motor.executar({ tipo: 'VENDER', por: id, cultura, quantidade: qtd, id: `${id}:v${motor.mundo.seq + 1}` });
  }
  if (estilo === 'junto') {
    for (const d of doacoes(motor.mundo, id)) {
      motor.executar({ tipo: 'DOAR', por: id, obra: d.obra, recursos: d.recursos, id: `${id}:d${motor.mundo.seq + 1}` });
    }
  }
}

function roda(estilo) {
  const nome = estilo === 'junto' ? 'Vila Junto' : 'Vila Cada-Um';
  const motor = Motor.criar({ semente: 'natal-2026', nome });
  // O Motor nao guarda log — ele vive fora, na rede. Aqui a gente grava TUDO
  // que foi enviado (aceito ou recusado) pra poder reproduzir depois: o
  // relogio anda antes da validacao, entao o recusado tambem passou por aqui.
  const enviados = [];
  const cru = motor.executar.bind(motor);
  motor.executar = (cmd) => { enviados.push(cmd); return anota(cmd.tipo, cru(cmd)); };
  FAMILIA.forEach((n, i) => motor.executar({
    id: `entra-${i}`, tipo: 'ENTRAR', por: chave(n), nome: n, em: relogio, nomeHerdade: `Sitio d${n.endsWith('a') ? 'a' : 'o'} ${n.split(' ').pop()}`,
  }));
  for (let d = 0; d < DIAS; d++) {
    // Tres visitas por dia: manha, tarde e noite — e o ritmo que o jogo pede.
    for (let visita = 0; visita < 3; visita++) {
      for (const n of FAMILIA) jogaDia(motor, chave(n), estilo);
      relogio += 5 * H;
    }
    relogio += 9 * H;
    motor.executar({ tipo: 'PASSAR_DIA', id: `dia-${d}`, em: relogio });
  }
  return { motor, enviados, nome };
}

const chave = (n) => n.toLowerCase().replace(/\s+/g, '-');
const barra = (v, max = 100, larg = 20) => {
  const n = Math.round((v / max) * larg);
  return '#'.repeat(n) + '.'.repeat(larg - n);
};

function relatorio({ motor, enviados, nome }, titulo) {
  const m = motor.mundo;
  const moedas = Object.values(m.jogadores).reduce((s, p) => s + p.inventario.moedas, 0);
  const ajudas = Object.values(m.jogadores).reduce((s, p) => s + p.feitos.ajudas, 0);
  const colheitas = Object.values(m.jogadores).reduce((s, p) => s + p.feitos.colheitas, 0);

  console.log(`\n=== ${titulo} — ${DIAS} dias, semente natal-2026 ===`);
  for (const [k, v] of Object.entries(m.comuns)) {
    console.log(`  ${k.padEnd(9)} ${String(v).padStart(3)} [${barra(v)}]`);
  }
  console.log(`  ---`);
  console.log(`  moedas da familia .. ${moedas}`);
  console.log(`  colheitas .......... ${colheitas}`);
  console.log(`  ajudas dadas ....... ${ajudas}`);
  console.log(`  obras prontas ...... ${m.vila.concluidas.length ? m.vila.concluidas.map((b) => Object.values(OBRAS).find((o) => o.bonus === b).nome).join(', ') : 'nenhuma'}`);
  console.log(`  energia por dia .... ${Object.values(m.jogadores).map((p) => `${p.nome}: ${p.energiaMax}`).join(' | ')}`);
  const presagios = [...new Set(m.destino.presagios.map((p) => p.chave))];
  console.log(`  o que o mundo mandou ${presagios.length ? presagios.join(', ') : 'nada de mais'}`);
  console.log(`  hash ............... ${motor.hash}`);

  // O que nao pode acontecer de jeito nenhum. Se acontecer, grita aqui e nao
  // num bug que a familia descobre jogando.
  const queixas = [];
  for (const p of Object.values(m.jogadores)) {
    for (const [k, q] of Object.entries(p.inventario)) if (q < 0) queixas.push(`${p.nome} ficou com ${q} de ${k}`);
    for (const [k, q] of Object.entries(p.colheita)) if (q < 0) queixas.push(`${p.nome} ficou com ${q} de ${k}`);
    if (nivelDe(p.xp ?? 0) <= 1) queixas.push(`${p.nome} passou ${DIAS} dias e nao saiu do nivel 1`);
  }
  for (const [k, v] of Object.entries(m.comuns)) if (v < 0 || v > 100) queixas.push(`${k} comum fora da escala: ${v}`);
  // Replay: o mesmo log tem que dar o mesmo mundo, senao nada aqui vale nada.
  const copia = Motor.reproduzir(enviados, { semente: 'natal-2026', nome });
  if (copia.hash !== motor.hash) queixas.push(`o replay do log deu outro mundo (${copia.hash} != ${motor.hash})`);
  if (queixas.length) {
    console.log(`  ⚠ PROBLEMAS`);
    for (const q of queixas) console.log(`      · ${q}`);
  }
}

/** Tipo de comando que o bot tentou muito e nunca conseguiu: sintoma. */
function placarDoMotor() {
  const mudos = Object.entries(placar).filter(([, a]) => a.ok === 0 && a.nao > 0);
  console.log('');
  console.log('--- o motor respondeu ---');
  for (const [tipo, a] of Object.entries(placar).sort((x, y) => y[1].nao - x[1].nao)) {
    const top = Object.entries(a.motivos).sort((x, y) => y[1] - x[1])[0];
    console.log(`  ${tipo.padEnd(14)} ${String(a.ok).padStart(5)} ok  ${String(a.nao).padStart(6)} nao${top ? `  · mais comum: "${top[0]}" (${top[1]}x)` : ''}`);
  }
  if (mudos.length) {
    console.log('');
    console.log('  ⚠ NUNCA FUNCIONOU NENHUMA VEZ:');
    for (const [tipo, a] of mudos) console.log(`      · ${tipo} — ${a.nao} tentativas, todas recusadas`);
  }
}

const sozinho = roda('sozinho');
const junto = roda('junto');

relatorio(sozinho, 'CADA UM POR SI');
relatorio(junto, 'JUNTOS');
placarDoMotor();

console.log('\nUltimas noticias da Vila Junto:');
for (const l of visao(junto.motor.mundo, chave(FAMILIA[0])).feed.slice(0, 8)) console.log(`  - ${l.texto}`);
console.log('');
