import { Motor } from '../src/engine/motor.js';
import { visao, acoesPossiveis } from '../src/engine/apresentador.js';
import { novaChave, lerChave, extrairChave } from '../src/engine/convite.js';
import { TransporteLocal, Sessao } from '../src/net/transporte.js';
import { CULTURAS, PRODUTOS, TEMPO, xpParaNivel, nivelDe, FEIRA, ADUBO, FESTA, ENFEITES, ENFEITE_HARMONIA, CONFIG } from '../src/engine/conteudo.js';
import { estaMadura, velocidade } from '../src/engine/tempo.js';
import { gerarEncomenda, missoesDoDia } from '../src/engine/regras.js';

let passou = 0, falhou = 0;
const teste = async (nome, fn) => {
  try { await fn(); passou++; console.log(`  ok   ${nome}`); }
  catch (e) { falhou++; console.log(`  FALHA ${nome}\n        ${e.message}`); }
};
const ok = (cond, msg) => { if (!cond) throw new Error(msg ?? 'esperado verdadeiro'); };
const igual = (a, b, msg) => { if (a !== b) throw new Error(`${msg ?? ''} esperado ${b}, veio ${a}`); };

const OPC = { semente: 'familia-2026', nome: 'Vila do Riacho' };
const T0 = Date.parse('2026-09-15T08:00:00Z');
const MIN = 60e3, H = 60 * MIN;

// O relogio do mundo anda pelo `em` dos comandos. Nos testes, cada motor
// carrega um relogio proprio e `espera()` manda um comando mudo com a hora nova.
function vilaCom(...nomes) {
  const m = Motor.criar(OPC);
  m.relogio = T0;
  nomes.forEach((n, i) => m.executar({ id: `entrar-${i}`, tipo: 'ENTRAR', por: n.toLowerCase(), nome: n, nomeHerdade: `Sitio ${n}`, em: T0 }));
  return m;
}
function espera(m, ms) {
  m.relogio += ms;
  return m.executar({ tipo: 'ACORDAR', por: Object.keys(m.mundo.jogadores)[0], id: `t${m.relogio}`, em: m.relogio });
}
const agora = (m, cmd) => ({ ...cmd, em: m.relogio });
const manda = (m, cmd) => m.executar(agora(m, cmd));
const daXp = (m, id, xp) => { m.mundo.jogadores[id].xp = xp; };

/** Deixa a planta madura, atendendo os pedidos dela pelo caminho. */
function amadurece(m, por, tile) {
  const her = m.mundo.herdades[m.mundo.jogadores[por].herdade];
  for (let guarda = 0; guarda < 12 && !estaMadura(her.tiles[tile]); guarda++) {
    espera(m, CULTURAS[her.tiles[tile].cultura].minutos * MIN);
    if (her.tiles[tile].problema) manda(m, { tipo: 'CUIDAR', por, tile });
  }
}

console.log('\nMotor da Vila\n');

await teste('entrar reserva uma herdade, aquece a harmonia e abre 3 encomendas', () => {
  const m = vilaCom('Ana');
  const j = m.mundo.jogadores.ana;
  igual(j.herdade, 'h00');
  igual(m.mundo.herdades.h00.dono, 'ana');
  igual(m.mundo.comuns.harmonia, 53);
  igual(j.encomendas.length, 3);
  ok(j.encomendas.every((e) => Object.keys(e.itens).every((k) => CULTURAS[k]?.nivel === 1)), 'nivel 1 so pede trigo');
});

await teste('a vila lota e recusa o proximo', () => {
  const m = Motor.criar({ ...OPC, grade: { l: 1, a: 1 } });
  m.executar({ tipo: 'ENTRAR', por: 'a', nome: 'Ana' });
  const r = m.executar({ tipo: 'ENTRAR', por: 'b', nome: 'Bia' });
  ok(!r.ok && /lotada/.test(r.erro), r.erro);
});

await teste('trigo: 1 G, 2 minutos, rende 2 — o loop de Hay Day', () => {
  const m = vilaCom('Ana');
  m.mundo.comuns.harmonia = 50; // velocidade neutra
  ok(manda(m, { tipo: 'PLANTAR', por: 'ana', tile: 0, cultura: 'trigo' }).ok);
  igual(m.mundo.jogadores.ana.inventario.moedas, 29);
  igual(m.mundo.jogadores.ana.xp, 1, 'plantar da 1 xp');
  ok(!manda(m, { tipo: 'PLANTAR', por: 'ana', tile: 0, cultura: 'milho' }).ok, 'ocupado');
  espera(m, 1 * MIN);
  ok(!manda(m, { tipo: 'COLHER', por: 'ana', tile: 0 }).ok, 'com 1 min ainda nao');
  igual(visao(m.mundo, 'ana').minhaHerdade.canteiros[0].progresso, 50);
  ok(/pronta em 1 min/.test(visao(m.mundo, 'ana').minhaHerdade.canteiros[0].rotulo));
  espera(m, 1 * MIN);
  const r = manda(m, { tipo: 'COLHER', por: 'ana', tile: 0 });
  ok(r.ok, r.erro);
  igual(m.mundo.jogadores.ana.colheita.trigo, 2, 'rende 2 por 1');
  igual(m.mundo.jogadores.ana.xp, 2);
  ok(manda(m, { tipo: 'VENDER', por: 'ana', cultura: 'trigo', quantidade: 2 }).ok);
  igual(m.mundo.jogadores.ana.inventario.moedas, 33, '1 G de semente virou 4 G');
});

await teste('nao tem energia: planta os 9 canteiros de uma vez', () => {
  const m = vilaCom('Ana');
  for (let i = 0; i < 9; i++) ok(manda(m, { tipo: 'PLANTAR', por: 'ana', tile: i, cultura: 'trigo' }).ok, `canteiro ${i}`);
  igual(m.mundo.jogadores.ana.inventario.moedas, 21);
});

await teste('cultura fechada abre por nivel', () => {
  const m = vilaCom('Ana');
  let r = manda(m, { tipo: 'PLANTAR', por: 'ana', tile: 0, cultura: 'milho' });
  ok(!r.ok && /n[ií]vel 3/.test(r.erro), r.erro);
  daXp(m, 'ana', xpParaNivel(3));
  igual(nivelDe(m.mundo.jogadores.ana.xp), 3);
  ok(manda(m, { tipo: 'PLANTAR', por: 'ana', tile: 0, cultura: 'milho' }).ok);
  igual(visao(m.mundo, 'ana').hud.nivel, 3);
  ok(visao(m.mundo, 'ana').catalogo.culturas.find((c) => c.chave === 'cafe').liberada === false);
});

await teste('planta de 10 min pede ajuda no caminho e PARA ate alguem cuidar', () => {
  const m = vilaCom('Ana');
  daXp(m, 'ana', xpParaNivel(4));
  manda(m, { tipo: 'PLANTAR', por: 'ana', tile: 0, cultura: 'cenoura' });
  const t = m.mundo.herdades.h00.tiles[0];
  ok(t.pedidos.length >= 1 && t.pedidos[0].em === 0.4, 'primeiro pedido aos 40%');
  espera(m, 6 * MIN); // passou dos 40%
  ok(t.problema, 'deveria estar pedindo algo');
  igual(t.progresso, 0.4 * 10 * MIN, 'parou exatamente nos 40%');
  const v = visao(m.mundo, 'ana').minhaHerdade.canteiros[0];
  ok(/pede/.test(v.rotulo), v.rotulo);
  espera(m, 10 * MIN);
  igual(t.progresso, 0.4 * 10 * MIN, 'parada nao cresce');
  ok(manda(m, { tipo: 'CUIDAR', por: 'ana', tile: 0 }).ok);
  igual(t.problema, null);
  ok(!manda(m, { tipo: 'CUIDAR', por: 'ana', tile: 0 }).ok, 'nada a cuidar');
  amadurece(m, 'ana', 0);
  ok(estaMadura(t));
});

await teste('harmonia muda a velocidade de tudo — para todo mundo', () => {
  const m = vilaCom('Ana');
  m.mundo.comuns.harmonia = 100; // +20%
  manda(m, { tipo: 'PLANTAR', por: 'ana', tile: 0, cultura: 'trigo' });
  espera(m, 100 * 1000); // 100s a 1.2x = 120s = pronto
  ok(estaMadura(m.mundo.herdades.h00.tiles[0]), 'com harmonia alta o trigo fica pronto antes');
  const m2 = vilaCom('Beto');
  m2.mundo.comuns.harmonia = 0; // -20%
  manda(m2, { tipo: 'PLANTAR', por: 'beto', tile: 0, cultura: 'trigo' });
  espera(m2, 2 * MIN);
  ok(!estaMadura(m2.mundo.herdades.h00.tiles[0]), 'com harmonia baixa, 2 min nao bastam');
  ok(/devagar/.test(visao(m2.mundo, 'beto').sinergia.bonus));
});

await teste('ajudar o vizinho: a colheita e dele, o xp e o laco sao de quem ajudou', () => {
  const m = vilaCom('Ana', 'Beto');
  daXp(m, 'beto', xpParaNivel(4));
  manda(m, { tipo: 'PLANTAR', por: 'beto', tile: 0, cultura: 'cenoura' });
  espera(m, 6 * MIN);
  ok(m.mundo.herdades.h10.tiles[0].problema, 'a cenoura do Beto pediu');
  const v = visao(m.mundo, 'ana');
  ok(v.pedidosDeAjuda.some((p) => p.herdade === 'h10' && p.acao === 'CUIDAR'), 'Ana ve o pedido');
  const xpAntes = m.mundo.jogadores.ana.xp;
  const harmoniaAntes = m.mundo.comuns.harmonia;
  const r = manda(m, { tipo: 'AJUDAR', por: 'ana', herdade: 'h10', tile: 0, acao: 'CUIDAR' });
  ok(r.ok, r.erro);
  igual(m.mundo.herdades.h10.tiles[0].problema, null);
  igual(m.mundo.jogadores.ana.xp, xpAntes + 5 + 1, 'ajudar (5) + cuidar (1)');
  igual(m.mundo.jogadores.ana.reputacao.beto, 2);
  ok(m.mundo.comuns.harmonia > harmoniaAntes);
  amadurece(m, 'beto', 0);
  ok(manda(m, { tipo: 'AJUDAR', por: 'ana', herdade: 'h10', tile: 0, acao: 'COLHER' }).ok);
  ok((m.mundo.jogadores.beto.colheita.cenoura ?? 0) > 0, 'a colheita e do dono');
  igual(m.mundo.jogadores.ana.colheita.cenoura, undefined);
});

await teste('nao da para ajudar na propria terra nem mexer na do outro sem ser convidado', () => {
  const m = vilaCom('Ana', 'Beto');
  manda(m, { tipo: 'PLANTAR', por: 'beto', tile: 0, cultura: 'trigo' });
  ok(!manda(m, { tipo: 'AJUDAR', por: 'beto', herdade: 'h10', tile: 0, acao: 'COLHER' }).ok);
  const r = manda(m, { tipo: 'COLHER', por: 'ana', herdade: 'h10', tile: 0 });
  ok(!r.ok && /não é sua/.test(r.erro), r.erro);
});

await teste('machado derruba a mata e descansa 3 min; replantar devolve', () => {
  const m = vilaCom('Ana');
  ok(manda(m, { tipo: 'CORTAR', por: 'ana' }).ok);
  igual(m.mundo.comuns.floresta, 97);
  ok(m.mundo.jogadores.ana.inventario.madeira > 5);
  const r = manda(m, { tipo: 'CORTAR', por: 'ana' });
  ok(!r.ok && /descansa/.test(r.erro), r.erro);
  ok(visao(m.mundo, 'ana').hud.machadoEm > 0);
  espera(m, TEMPO.descansoMachado);
  ok(manda(m, { tipo: 'CORTAR', por: 'ana' }).ok, 'descansou, pode de novo');
  manda(m, { tipo: 'PLANTAR_ARVORE', por: 'ana' });
  igual(m.mundo.comuns.floresta, 98);
});

await teste('moinho e forno: trigo vira farinha vira pao, com fila e tempo', () => {
  const m = vilaCom('Ana');
  daXp(m, 'ana', xpParaNivel(5));
  m.mundo.jogadores.ana.inventario = { madeira: 40, pedra: 10, moedas: 200 };
  m.mundo.jogadores.ana.colheita = { trigo: 4 };
  ok(!manda(m, { tipo: 'PRODUZIR', por: 'ana', produto: 'farinha' }).ok, 'sem moinho nao');
  ok(manda(m, { tipo: 'CONSTRUIR', por: 'ana', construcao: 'moinho' }).ok);
  ok(manda(m, { tipo: 'PRODUZIR', por: 'ana', produto: 'farinha' }).ok);
  igual(m.mundo.jogadores.ana.colheita.trigo, 2, 'gastou 2 trigo');
  // A fila: o segundo serviço não é mais recusado, entra atrás do primeiro.
  ok(manda(m, { tipo: 'PRODUZIR', por: 'ana', produto: 'farinha' }).ok, 'o segundo entra na fila');
  igual(m.mundo.jogadores.ana.colheita.trigo ?? 0, 0, 'ja pagou o trigo dos dois');
  let r = manda(m, { tipo: 'RECOLHER', por: 'ana', maquina: 'moinho' });
  ok(!r.ok && /pronto em/.test(r.erro), r.erro);
  ok(/Farinha em/.test(visao(m.mundo, 'ana').minhaHerdade.maquinas[0].rotulo));
  espera(m, 3 * MIN);
  // O segundo só começou quando o primeiro acabou: aos 3 min sai um só.
  ok(manda(m, { tipo: 'RECOLHER', por: 'ana', maquina: 'moinho' }).ok);
  igual(m.mundo.jogadores.ana.colheita.farinha, 1, 'o de tras ainda esta no forno');
  espera(m, 3 * MIN);
  ok(manda(m, { tipo: 'RECOLHER', por: 'ana', maquina: 'moinho' }).ok, 'o segundo saiu sozinho, sem precisar reiniciar');
  igual(m.mundo.jogadores.ana.colheita.farinha, 2);
  ok(manda(m, { tipo: 'CONSTRUIR', por: 'ana', construcao: 'forno' }).ok);
  ok(manda(m, { tipo: 'PRODUZIR', por: 'ana', produto: 'pao' }).ok);
  espera(m, 5 * MIN);
  ok(manda(m, { tipo: 'RECOLHER', por: 'ana', maquina: 'forno' }).ok);
  igual(m.mundo.jogadores.ana.colheita.pao, 1);
  const moedas = m.mundo.jogadores.ana.inventario.moedas;
  manda(m, { tipo: 'VENDER', por: 'ana', cultura: 'pao', quantidade: 1 });
  igual(m.mundo.jogadores.ana.inventario.moedas, moedas + PRODUTOS.pao.preco);
});

await teste('encomenda: entrega paga 50% acima do balcao, da xp, e entra outra no lugar', () => {
  const m = vilaCom('Ana');
  const p = m.mundo.jogadores.ana;
  const enc = p.encomendas[0];
  ok(!manda(m, { tipo: 'CUMPRIR_ENCOMENDA', por: 'ana', indice: 0 }).ok, 'celeiro vazio');
  p.colheita = { ...enc.itens };
  const moedas = p.inventario.moedas, xp = p.xp;
  const r = manda(m, { tipo: 'CUMPRIR_ENCOMENDA', por: 'ana', indice: 0 });
  ok(r.ok, r.erro);
  igual(p.inventario.moedas, moedas + enc.moedas);
  igual(p.xp, xp + enc.xp);
  ok(Object.values(p.colheita).every((q) => q >= 0));
  ok(p.encomendas[0] && p.encomendas[0].id !== enc.id, 'nova encomenda no lugar');
  igual(p.encomendas.length, 3);
  const v = visao(m.mundo, 'ana');
  igual(v.encomendas.length, 3);
  ok(v.encomendas[0].itens.every((i) => 'tenho' in i));
});

await teste('colmeia do vizinho aumenta a colheita da herdade ao lado', () => {
  const colhe = (m, por) => {
    daXp(m, por, xpParaNivel(5));
    manda(m, { tipo: 'PLANTAR', por, tile: 0, cultura: 'abobora' });
    amadurece(m, por, 0);
    return manda(m, { tipo: 'COLHER', por, tile: 0 }).eventos.find((e) => e.tipo === 'COLHEU').dados.quantidade;
  };
  const sem = colhe(vilaCom('Ana', 'Beto'), 'ana');
  const m = vilaCom('Ana', 'Beto');
  daXp(m, 'beto', xpParaNivel(4));
  m.mundo.jogadores.beto.inventario.madeira = 20; m.mundo.jogadores.beto.inventario.moedas = 100;
  m.mundo.herdades.h00.fertilidade = 100;
  ok(manda(m, { tipo: 'CONSTRUIR', por: 'beto', construcao: 'colmeia' }).ok);
  ok(colhe(m, 'ana') >= sem, 'com colmeia rende pelo menos igual');
});

await teste('obra coletiva concluida acelera a vila inteira', () => {
  const m = vilaCom('Ana', 'Beto');
  m.mundo.jogadores.ana.inventario.madeira = 40;
  m.mundo.jogadores.beto.inventario.pedra = 20;
  ok(manda(m, { tipo: 'DOAR', por: 'ana', obra: 'ponte', recursos: { madeira: 40 } }).ok);
  const antes = visao(m.mundo, 'ana').vila.velocidade;
  const r = manda(m, { tipo: 'DOAR', por: 'beto', obra: 'ponte', recursos: { pedra: 20 } });
  ok(r.eventos.some((e) => e.tipo === 'OBRA_CONCLUIDA'), 'a ponte deveria ficar pronta');
  ok(visao(m.mundo, 'ana').vila.velocidade > antes, 'velocidade subiu para todos');
});

await teste('rio seco vira presagio e freia o crescimento', () => {
  const m = vilaCom('Ana');
  m.mundo.comuns.agua = 10;
  const r = m.executar({ tipo: 'PASSAR_DIA', id: 'd1', em: m.relogio });
  ok(r.eventos.some((e) => e.tipo === 'DESTINO' && e.dados.chave === 'seca'), 'esperava presagio de seca');
  ok(visao(m.mundo, 'ana').vila.velocidade < 100);
});

await teste('presente move recurso e aproxima', () => {
  const m = vilaCom('Ana', 'Beto');
  const r = manda(m, { tipo: 'PRESENTEAR', por: 'ana', para: 'beto', recurso: 'madeira', quantidade: 3 });
  ok(r.ok, r.erro);
  igual(m.mundo.jogadores.ana.inventario.madeira, 2);
  igual(m.mundo.jogadores.beto.inventario.madeira, 8);
  igual(m.mundo.jogadores.beto.reputacao.ana, 1);
  ok(!manda(m, { tipo: 'PRESENTEAR', por: 'ana', para: 'beto', recurso: 'madeira', quantidade: 99 }).ok);
});

await teste('mesmo log = mesmo mundo (determinismo, com relogio)', () => {
  const log = [
    { id: '1', tipo: 'ENTRAR', por: 'ana', nome: 'Ana', em: T0 },
    { id: '2', tipo: 'ENTRAR', por: 'beto', nome: 'Beto', em: T0 + 1000 },
    { id: '3', tipo: 'PLANTAR', por: 'ana', tile: 0, cultura: 'trigo', em: T0 + 2000 },
    { id: '5', tipo: 'CORTAR', por: 'beto', em: T0 + 3000 },
    { id: '6', tipo: 'COLHER', por: 'ana', tile: 0, em: T0 + 3 * MIN },
    { id: 'd1', tipo: 'PASSAR_DIA', em: T0 + 24 * H },
  ];
  const a = Motor.reproduzir(log, OPC);
  const b = Motor.reproduzir(log, OPC);
  igual(a.hash, b.hash, 'hashes deveriam bater');
  igual(a.mundo.jogadores.ana.colheita.trigo, 2);
  const c = Motor.reproduzir(log, { ...OPC, semente: 'outra' });
  ok(a.hash !== c.hash, 'sementes diferentes deveriam divergir');
});

await teste('comando repetido nao conta duas vezes', () => {
  const m = vilaCom('Ana');
  const cmd = { id: 'unico', tipo: 'CORTAR', por: 'ana', em: T0 };
  m.executar(cmd);
  const madeira = m.mundo.jogadores.ana.inventario.madeira;
  const r = m.executar(cmd);
  ok(r.repetido, 'deveria marcar como repetido');
  igual(m.mundo.jogadores.ana.inventario.madeira, madeira);
});

await teste('chave de convite: sorteia, le com erro de digitacao e barra chave errada', () => {
  const chave = novaChave();
  ok(/^VILA-[0-9A-Z]{5}-[0-9A-Z]{5}$/.test(chave), chave);
  igual(lerChave(chave).chave, chave);
  const bagunçada = chave.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o');
  igual(lerChave(bagunçada).chave, chave, 'deveria normalizar');
  ok(!lerChave(chave.slice(0, -1) + (chave.endsWith('A') ? 'B' : 'A')).valida, 'digito errado tem que barrar');
  ok(!lerChave('VILA-1234').valida);
  igual(novaChave(() => 0.5), novaChave(() => 0.5), 'com o mesmo gerador, a mesma chave');
});

await teste('chave sobrevive ao WhatsApp: travessao, aspas, texto em volta, link', () => {
  const chave = novaChave();
  igual(lerChave(chave.replace(/-/g, '–')).chave, chave, 'travessao do iOS');
  igual(lerChave(`"${chave}"`).chave, chave, 'aspas');
  igual(extrairChave(`oi mae, entra na vila com ${chave.toLowerCase()} beijo`), chave, 'no meio da mensagem');
  igual(extrairChave(`https://x.github.io/vila/web/?chave=${chave}`), chave, 'dentro do link');
  igual(extrairChave('Vila do Riacho'), null, 'nome de vila nao e chave');
});

await teste('acoesPossiveis: botao valido vem habilitado, invalido vem com motivo', () => {
  const m = vilaCom('Ana');
  const [cortar, colher, xis] = acoesPossiveis(m.mundo, 'ana', [{ tipo: 'CORTAR' }, { tipo: 'COLHER', tile: 0 }, { tipo: 'XIS' }]);
  ok(cortar.habilitado && cortar.motivo === null, `cortar deveria estar liberado: ${cortar.motivo}`);
  ok(!colher.habilitado && /nada plantado/.test(colher.motivo), colher.motivo);
  ok(!xis.habilitado && /desconhecido/.test(xis.motivo));
});

await teste('a visao entrega tudo mastigado para a tela', () => {
  const m = vilaCom('Ana', 'Beto');
  manda(m, { tipo: 'PLANTAR', por: 'beto', tile: 2, cultura: 'trigo' });
  const v = visao(m.mundo, 'ana');
  igual(v.hud.nome, 'Ana');
  igual(v.hud.nivel, 1);
  igual(v.mapa.length, 9);
  igual(v.minhaHerdade.canteiros.length, 9);
  igual(v.comuns.length, 4);
  igual(v.encomendas.length, 3);
  igual(v.missoesDoDia.length, 3);
  ok(v.catalogo.culturas.length === 7 && v.catalogo.produtos.length === 3);
  ok(v.familia.find((f) => f.id === 'beto').laco === 'distantes');
  ok(v.feed.length > 0);
});

await teste('a visao traduz o impacto de cada atitude para a tela', () => {
  const m = vilaCom('Ana', 'Beto');
  manda(m, { tipo: 'CORTAR', por: 'ana' });
  const v = visao(m.mundo, 'ana');
  const corte = v.feed.find((l) => l.tipo === 'CORTOU_ARVORE');
  igual(corte.impacto, '−3 mata', 'o feed precisa dizer o que a acao tirou do comum');
  igual(corte.autor, 'Ana');
  igual(corte.quando, 'hoje');
  igual(v.sinergia.valor, m.mundo.comuns.harmonia);
  igual(v.missao.chave, 'ponte');
  ok(v.hud.terra > 0);
});

await teste('sessao em rede: dois clientes chegam ao mesmo mundo', async () => {
  const rede = new TransporteLocal();
  const anaM = Motor.criar(OPC), betoM = Motor.criar(OPC);
  const ana = new Sessao({ motor: anaM, transporte: rede, jogadorId: 'ana' });
  const beto = new Sessao({ motor: betoM, transporte: rede, jogadorId: 'beto' });
  await ana.sincronizar(); await beto.sincronizar();
  await ana.executar({ tipo: 'ENTRAR', nome: 'Ana' });
  await beto.executar({ tipo: 'ENTRAR', nome: 'Beto' });
  await ana.executar({ tipo: 'PLANTAR', tile: 0, cultura: 'trigo' });
  await beto.executar({ tipo: 'PASSAR_DIA', id: 'dia-1' });
  igual(anaM.hash, betoM.hash, 'os dois clientes divergiram');
  igual(anaM.mundo.tick, 1);
});

await teste('recem-chegado reproduz o log e alcanca a vila', async () => {
  const rede = new TransporteLocal();
  const m1 = Motor.criar(OPC);
  const s1 = new Sessao({ motor: m1, transporte: rede, jogadorId: 'ana' });
  await s1.sincronizar();
  await s1.executar({ tipo: 'ENTRAR', nome: 'Ana' });
  await s1.executar({ tipo: 'CORTAR' });
  await s1.executar({ tipo: 'PASSAR_DIA', id: 'dia-1' });
  const m2 = Motor.criar(OPC);
  const s2 = new Sessao({ motor: m2, transporte: rede, jogadorId: 'vo' });
  await s2.sincronizar();
  igual(m1.hash, m2.hash, 'quem chegou depois deveria ver a mesma vila');
});

await teste('abraco e recado: os gestos baratos que seguram a familia', () => {
  const m = vilaCom('Ana', 'Beto');
  const antes = m.mundo.comuns.harmonia;
  ok(manda(m, { tipo: 'ABRACAR', por: 'ana', para: 'beto' }).ok);
  igual(m.mundo.comuns.harmonia, antes + 1);
  igual(m.mundo.jogadores.beto.reputacao.ana, 1);
  const r = manda(m, { tipo: 'ABRACAR', por: 'ana', para: 'beto' });
  ok(!r.ok && /hoje/.test(r.erro), r.erro);
  m.executar({ tipo: 'PASSAR_DIA', id: 'd1', em: m.relogio });
  ok(manda(m, { tipo: 'ABRACAR', por: 'ana', para: 'beto' }).ok, 'amanha pode de novo');
  ok(manda(m, { tipo: 'RECADO', por: 'beto', texto: 'quem cuida da minha horta?' }).ok);
  ok(m.mundo.feed.at(-1).texto.includes('quem cuida'), 'recado deveria entrar no feed');
  ok(!manda(m, { tipo: 'RECADO', por: 'beto', texto: '   ' }).ok);
  ok(!manda(m, { tipo: 'RECADO', por: 'beto', texto: 'x'.repeat(400) }).ok);
});

await teste('missoes do dia: 3 iguais para todos, premio uma vez, zera a meia-noite', () => {
  const m = vilaCom('Ana', 'Beto');
  const v = visao(m.mundo, 'ana');
  igual(v.missoesDoDia.length, 3);
  // A missao de plantar e a mais facil de fabricar; se nao veio hoje, ache outra que der.
  const alvo = v.missoesDoDia.find((x) => /Plante/.test(x.texto)) ?? v.missoesDoDia.find((x) => /lenha/.test(x.texto)) ?? v.missoesDoDia.find((x) => /Colha/.test(x.texto));
  ok(alvo, 'esperava plantar/lenha/colher: ' + v.missoesDoDia.map((x) => x.texto).join(' / '));
  ok(!manda(m, { tipo: 'CUMPRIR_MISSAO', por: 'ana', indice: alvo.indice }).ok, 'ainda nao cumpriu');
  for (let i = 0; i < alvo.meta; i++) {
    if (/Plante/.test(alvo.texto)) manda(m, { tipo: 'PLANTAR', por: 'ana', tile: i, cultura: 'trigo' });
    else if (/lenha/.test(alvo.texto)) { manda(m, { tipo: 'CORTAR', por: 'ana' }); espera(m, TEMPO.descansoMachado); }
    else { manda(m, { tipo: 'PLANTAR', por: 'ana', tile: i, cultura: 'trigo' }); espera(m, 2 * MIN); manda(m, { tipo: 'COLHER', por: 'ana', tile: i }); }
  }
  ok(visao(m.mundo, 'ana').missoesDoDia[alvo.indice].cumprida);
  const moedas = m.mundo.jogadores.ana.inventario.moedas;
  ok(manda(m, { tipo: 'CUMPRIR_MISSAO', por: 'ana', indice: alvo.indice }).ok);
  igual(m.mundo.jogadores.ana.inventario.moedas, moedas + alvo.premio.moedas);
  ok(!manda(m, { tipo: 'CUMPRIR_MISSAO', por: 'ana', indice: alvo.indice }).ok, 'nao recebe duas vezes');
  ok(!manda(m, { tipo: 'CUMPRIR_MISSAO', por: 'beto', indice: alvo.indice }).ok, 'Beto nao fez nada');
  m.executar({ tipo: 'PASSAR_DIA', id: 'd1', em: m.relogio });
  igual(m.mundo.jogadores.ana.missoesFeitas.length, 0, 'novo dia, novas missoes');
});

await teste('comprar canteiro: a herdade cresce ate 12, o preco sobe', () => {
  const m = vilaCom('Ana');
  m.mundo.jogadores.ana.inventario.moedas = 50;
  let r = manda(m, { tipo: 'COMPRAR_CANTEIRO', por: 'ana' });
  ok(!r.ok && /60 moedas/.test(r.erro), r.erro);
  m.mundo.jogadores.ana.inventario.moedas = 300;
  ok(manda(m, { tipo: 'COMPRAR_CANTEIRO', por: 'ana' }).ok);
  igual(m.mundo.herdades.h00.tiles.length, 10);
  ok(manda(m, { tipo: 'PLANTAR', por: 'ana', tile: 9, cultura: 'trigo' }).ok, 'planta no canteiro novo');
  ok(manda(m, { tipo: 'COMPRAR_CANTEIRO', por: 'ana' }).ok);
  ok(manda(m, { tipo: 'COMPRAR_CANTEIRO', por: 'ana' }).ok);
  igual(m.mundo.jogadores.ana.inventario.moedas, 300 - 60 - 1 - 90 - 120);
  r = manda(m, { tipo: 'COMPRAR_CANTEIRO', por: 'ana' });
  ok(!r.ok && /m[aá]ximo/.test(r.erro), r.erro);
});

await teste('a composteira cuida do bem comum: nao ocupa vaga', () => {
  const m = vilaCom('Ana');
  daXp(m, 'ana', xpParaNivel(4));
  m.mundo.jogadores.ana.inventario = { madeira: 40, pedra: 0, moedas: 200 };
  for (const c of ['poco', 'colmeia', 'moinho']) ok(manda(m, { tipo: 'CONSTRUIR', por: 'ana', construcao: c }).ok, c);
  ok(!manda(m, { tipo: 'CONSTRUIR', por: 'ana', construcao: 'celeiro' }).ok, 'as 3 vagas estao tomadas');
  ok(manda(m, { tipo: 'CONSTRUIR', por: 'ana', construcao: 'composteira' }).ok, 'mas a composteira entra do mesmo jeito');
  igual(m.mundo.herdades.h00.construcoes.length, 4);
  igual(visao(m.mundo, 'ana').minhaHerdade.vagas, 0, 'e nao mente dizendo que sobrou vaga');
});

await teste('demolir libera a vaga e devolve metade do material', () => {
  const m = vilaCom('Ana');
  daXp(m, 'ana', xpParaNivel(6));
  m.mundo.jogadores.ana.inventario = { madeira: 80, pedra: 0, moedas: 300 };
  for (const c of ['poco', 'colmeia', 'composteira']) ok(manda(m, { tipo: 'CONSTRUIR', por: 'ana', construcao: c }).ok, c);
  ok(manda(m, { tipo: 'CONSTRUIR', por: 'ana', construcao: 'moinho' }).ok, 'moinho cabe: a composteira nao ocupa');
  ok(!manda(m, { tipo: 'CONSTRUIR', por: 'ana', construcao: 'celeiro' }).ok, 'cheia');
  const madeira = m.mundo.jogadores.ana.inventario.madeira;
  ok(manda(m, { tipo: 'DEMOLIR', por: 'ana', construcao: 'colmeia' }).ok);
  igual(m.mundo.jogadores.ana.inventario.madeira, madeira + 3, 'colmeia custa 6 de madeira, volta 3');
  ok(manda(m, { tipo: 'CONSTRUIR', por: 'ana', construcao: 'celeiro' }).ok, 'abriu vaga');
});

await teste('vila antiga (sem xp, sem encomendas) ganha os campos novos ao mexer', () => {
  const m = vilaCom('Ana');
  const p = m.mundo.jogadores.ana;
  delete p.xp; delete p.encomendas; delete p.descanso; delete p.hoje;
  p.feitos.colheitas = 10;
  ok(manda(m, { tipo: 'CORTAR', por: 'ana' }).ok);
  igual(p.encomendas.length, 3);
  ok(p.xp >= 20, 'o que ja fez virou xp');
});

await teste('o calendario vem do log: primeira data funda, PASSAR_DIA avanca', async () => {
  const { diasPendentes, comandoDoDia } = await import('../src/engine/calendario.js');
  const m = Motor.criar(OPC);
  m.executar({ tipo: 'ENTRAR', por: 'ana', nome: 'Ana', data: '2026-09-10', em: T0 });
  igual(m.mundo.dataDoDia, '2026-09-10', 'fundacao');
  igual(diasPendentes('2026-09-10', '2026-09-12').join(','), '2026-09-11,2026-09-12');
  igual(diasPendentes('2026-08-01', '2026-09-12', 7).length, 7, 'no maximo 7 dias de uma vez');
  for (const d of diasPendentes(m.mundo.dataDoDia, '2026-09-12')) m.executar({ ...comandoDoDia(d), em: T0 + 1 });
  igual(m.mundo.tick, 2);
  igual(m.executar({ ...comandoDoDia('2026-09-12'), em: T0 + 2 }).repetido, true, 'mesmo dia duas vezes = ignorado');
});

await teste('vendinha: anuncia dentro da faixa, o parente compra, dinheiro e item trocam de mao', () => {
  const m = vilaCom('Ana', 'Bia');
  const ana = m.mundo.jogadores.ana, bia = m.mundo.jogadores.bia;
  ana.colheita.trigo = 10;
  ok(!manda(m, { tipo: 'ANUNCIAR', por: 'ana', item: 'trigo', quantidade: 4, preco: 30 }).ok, 'acima do dobro da feira nao vale');
  ok(!manda(m, { tipo: 'ANUNCIAR', por: 'ana', item: 'trigo', quantidade: 4, preco: 5 }).ok, 'abaixo da feira nao vale');
  ok(!manda(m, { tipo: 'ANUNCIAR', por: 'ana', item: 'trigo', quantidade: 11, preco: 22 }).ok, 'nao tem 11');
  ok(manda(m, { tipo: 'ANUNCIAR', por: 'ana', item: 'trigo', quantidade: 4, preco: 12 }).ok, 'anuncia 4 trigos por 12 (1,5x)');
  igual(ana.colheita.trigo, 6, 'saiu do celeiro');
  igual(ana.vendinha.length, 1);
  const v = visao(m.mundo, 'bia');
  igual(v.vendinha.length, 1);
  igual(v.vendinha[0].vendedor, 'Ana');
  ok(!manda(m, { tipo: 'COMPRAR', por: 'ana', de: 'ana', lote: 0 }).ok, 'nao compra de si mesma');
  const moedasBia = bia.inventario.moedas, moedasAna = ana.inventario.moedas, harm = m.mundo.comuns.harmonia;
  ok(manda(m, { tipo: 'COMPRAR', por: 'bia', de: 'ana', lote: 0 }).ok, 'bia compra');
  igual(bia.inventario.moedas, moedasBia - 12);
  igual(ana.inventario.moedas, moedasAna + 12);
  igual(bia.colheita.trigo, 4);
  igual(ana.vendinha.length, 0);
  igual(m.mundo.comuns.harmonia, harm + 1, 'comprar do parente aquece a vila');
  igual(bia.reputacao.ana, 1, 'e cria laco');
  ok(!manda(m, { tipo: 'COMPRAR', por: 'bia', de: 'ana', lote: 0 }).ok, 'lote ja vendido');
});

await teste('vendinha: 3 lotes gratis, retirar devolve ao celeiro, sem dinheiro nao compra, log reproduz igual', () => {
  const log = [];
  const m = vilaCom('Ana', 'Bia');
  log.push(...[['entrar-0', 'ana', 'Ana'], ['entrar-1', 'bia', 'Bia']].map(([id, por, nome]) => ({ id, tipo: 'ENTRAR', por, nome, nomeHerdade: `Sitio ${nome}`, em: T0 })));
  const exec = (cmd) => { const c = agora(m, { ...cmd, id: `v${log.length}` }); const r = m.executar(c); if (r.ok) log.push(c); return r; };
  const ana = m.mundo.jogadores.ana, bia = m.mundo.jogadores.bia;
  for (let i = 0; i < 10; i++) { exec({ tipo: 'PLANTAR', por: 'ana', tile: i % 9, cultura: 'trigo' }); m.relogio += 3 * MIN; exec({ tipo: 'COLHER', por: 'ana', tile: i % 9 }); }
  ok(ana.colheita.trigo >= 8, 'tem trigo');
  for (let i = 0; i < 3; i++) ok(exec({ tipo: 'ANUNCIAR', por: 'ana', item: 'trigo', quantidade: 2, preco: 4 }).ok);
  ok(!exec({ tipo: 'ANUNCIAR', por: 'ana', item: 'trigo', quantidade: 2, preco: 4 }).ok, 'quarto lote nao cabe');
  const antes = ana.colheita.trigo;
  ok(exec({ tipo: 'RETIRAR', por: 'ana', lote: 1 }).ok);
  igual(ana.colheita.trigo, antes + 2, 'retirou 2 de volta');
  igual(ana.vendinha.map((l) => l.id).join(','), '0,2');
  bia.inventario.moedas = 3;
  const r = exec({ tipo: 'COMPRAR', por: 'bia', de: 'ana', lote: 0 });
  ok(!r.ok && /faltam 1 G/.test(r.erro), r.erro);
  ok(exec({ tipo: 'VENDER', por: 'bia', cultura: 'trigo', quantidade: 1 }).ok === false, 'bia nao tem trigo');
  const m2 = Motor.reproduzir(log, OPC);
  m2.mundo.jogadores.bia.inventario.moedas = 3; // mesmo ajuste manual
  igual(m2.mundo.jogadores.ana.vendinha.length, 2, 'vendinha reproduzida');
  igual(m2.hash, m.hash, 'hash igual nas duas maquinas');
});

await teste('planta madura ha pouco nao vira pedido de ajuda; depois de 10 min vira', () => {
  const m = vilaCom('Ana', 'Bia');
  manda(m, { tipo: 'PLANTAR', por: 'ana', tile: 0, cultura: 'trigo' });
  espera(m, 3 * MIN);
  ok(estaMadura(m.mundo.herdades.h00.tiles[0]), 'madura');
  igual(visao(m.mundo, 'bia').pedidosDeAjuda.length, 0, 'acabou de ficar pronta: e da Ana');
  espera(m, 10 * MIN);
  igual(visao(m.mundo, 'bia').pedidosDeAjuda.length, 1, 'passou do ponto: pede');
});

await teste('o caixa da familia: um guarda, o outro pega, com teto por dia', () => {
  const m = vilaCom('Ana', 'Bia');
  const ana = m.mundo.jogadores.ana, bia = m.mundo.jogadores.bia;
  ana.inventario.moedas = 500; bia.inventario.moedas = 10;

  ok(!manda(m, { tipo: 'PEGAR', por: 'bia', moedas: 10 }).ok, 'caixa vazio nao da nada');
  ok(manda(m, { tipo: 'GUARDAR', por: 'ana', moedas: 300 }).ok);
  igual(ana.inventario.moedas, 200, 'saiu do bolso da Ana');
  igual(m.mundo.vila.fundo, 300, 'entrou no caixa');
  ok(!manda(m, { tipo: 'GUARDAR', por: 'ana', moedas: 9999 }).ok, 'nao guarda o que nao tem');

  ok(manda(m, { tipo: 'PEGAR', por: 'bia', moedas: 100 }).ok);
  igual(bia.inventario.moedas, 110, 'Bia recebeu');
  igual(m.mundo.vila.fundo, 200, 'o caixa diminuiu o mesmo tanto');
  const r = manda(m, { tipo: 'PEGAR', por: 'bia', moedas: 1 });
  ok(!r.ok && /do dia/.test(r.erro), r.erro);

  // vira o dia: o teto volta
  m.passarDia('dia:2026-09-16');
  ok(manda(m, { tipo: 'PEGAR', por: 'bia', moedas: 50 }).ok, 'amanha tem mais');
  igual(m.mundo.vila.fundo, 150);
  igual(visao(m.mundo, 'bia').fundo.podeHoje, 50, 'a tela mostra o que ainda cabe hoje');
});

await teste('as obras grandes so abrem depois que a familia termina as quatro primeiras', () => {
  const m = vilaCom('Ana');
  igual(visao(m.mundo, 'ana').fase, 1);
  igual(visao(m.mundo, 'ana').obras.length, 4, 'fase 1: so as quatro baratas aparecem');
  const r = manda(m, { tipo: 'DOAR', por: 'ana', obra: 'mercado', recursos: { madeira: 1 } });
  ok(!r.ok && /abre quando/.test(r.erro), r.erro);

  m.mundo.vila.concluidas.push('velocidade', 'harmonia', 'agua', 'sabedoria');
  const v = visao(m.mundo, 'ana');
  igual(v.fase, 2);
  igual(v.obras.length, 7, 'fase 2: as tres grandes entram na lista');
  igual(v.missao.chave, 'mercado', 'a vila ganha um objetivo novo');
  m.mundo.jogadores.ana.inventario.madeira = 60;
  ok(manda(m, { tipo: 'DOAR', por: 'ana', obra: 'mercado', recursos: { madeira: 60 } }).ok);
});

await teste('Mercado paga mais pela encomenda, Biblioteca rende mais XP, Festa dobra no fim de semana', () => {
  const m = vilaCom('Ana');
  const semNada = gerarEncomenda(m.mundo, m.mundo.jogadores.ana, 7);
  m.mundo.vila.concluidas.push('comercio');
  const comMercado = gerarEncomenda(m.mundo, m.mundo.jogadores.ana, 7);
  igual(comMercado.moedas, Math.round(semNada.moedas * 1.2), 'mesma encomenda, 20% a mais');

  const colhe = (estudo) => {
    const x = vilaCom('Ana');
    if (estudo) x.mundo.vila.concluidas.push('estudo');
    for (let i = 0; i < 6; i++) {
      manda(x, { tipo: 'PLANTAR', por: 'ana', tile: 0, cultura: 'trigo' });
      amadurece(x, 'ana', 0);
      manda(x, { tipo: 'COLHER', por: 'ana', tile: 0 });
    }
    return x.mundo.jogadores.ana.xp;
  };
  const base = colhe(false), comEstudo = colhe(true);
  // 30% a mais no total, com o troco de cada acao somado em vez de perdido.
  igual(comEstudo, Math.floor(base * 1.3), `biblioteca: ${comEstudo} contra ${base}`);

  // 2026-09-19 e um sabado; 2026-09-15 (T0) e uma terca.
  const f = vilaCom('Ana');
  const diaDeSemana = velocidade(f.mundo);
  f.mundo.vila.concluidas.push('festa');
  igual(velocidade(f.mundo), diaDeSemana, 'terca segue normal');
  f.mundo.dataDoDia = '2026-09-19';
  igual(velocidade(f.mundo), diaDeSemana * 2, 'sabado cresce em dobro');
});

await teste('missao impossivel nao e sorteada: sem obra aberta, ninguem pede doacao', () => {
  const m = vilaCom('Ana');
  m.executar({ id: 'd0', tipo: 'PASSAR_DIA', data: '2026-11-09' });
  const com = missoesDoDia(m.mundo);
  ok(Array.isArray(com) && com.length === 3, 'com obra aberta o sorteio roda normal');
  m.mundo.vila.concluidas.push('velocidade', 'harmonia', 'agua', 'sabedoria', 'comercio', 'festa', 'estudo');
  const sem = missoesDoDia(m.mundo);
  ok(!sem.some((x) => x.chave === 'doacoes'), 'sorteou o impossivel: ' + sem.map((x) => x.texto).join(' | '));
  igual(sem.length, 3, 'continua sorteando 3');
  // e o jogo recusa a doacao mesmo: era por isso que a missao ficava intransponivel
  const r = manda(m, { tipo: 'DOAR', por: 'ana', obra: 'ponte', recursos: { madeira: 1 } });
  ok(!r.ok, 'DOAR recusado com tudo pronto');
});

await teste('a Feira da Vila: um sozinho nao fecha, por mais que trabalhe; duas pessoas fecham', () => {
  const m = vilaCom('Ana', 'Bia');
  m.executar({ id: 'd1', tipo: 'PASSAR_DIA', data: '2026-11-09' });
  const meta = m.mundo.vila.meta;
  ok(meta, 'a semana abriu com uma meta');
  igual(meta.concluida, false);

  // a Ana faz muito mais que a cota, sozinha: nao fecha nada.
  m.mundo.vila.meta.feito.ana = meta.cota + 50;
  manda(m, { tipo: 'ABRACAR', por: 'ana', para: 'bia' });
  igual(m.mundo.vila.meta.concluida, false, 'falta gente, nao falta trabalho');

  const antes = m.mundo.jogadores.ana.inventario.moedas;
  m.mundo.vila.meta.feito.bia = meta.cota;
  manda(m, { tipo: 'ABRACAR', por: 'bia', para: 'ana' });
  igual(m.mundo.vila.meta.concluida, true, 'duas pessoas fecharam a feira');
  igual(m.mundo.jogadores.ana.inventario.moedas, antes + FEIRA.premio, 'a Ana recebeu o premio');
  ok(m.mundo.vila.festaAte > m.mundo.agora, 'a vila entrou em festa');
  ok(velocidade(m.mundo) > 1, 'a festa acelera todo mundo');
  ok(m.mundo.feed.some((l) => l.tipo === 'FEIRA_FECHOU'), 'a vila ficou sabendo');
});

await teste('a Feira recomeca na segunda seguinte, e o log reproduz igual', () => {
  const log = [];
  const m = vilaCom('Ana', 'Bia');
  log.push(...[['entrar-0', 'ana', 'Ana'], ['entrar-1', 'bia', 'Bia']].map(([id, por, nome]) => ({ id, tipo: 'ENTRAR', por, nome, nomeHerdade: 'Sitio ' + nome, em: T0 })));
  const exec = (cmd) => { const c = { ...cmd, em: m.relogio }; const r = m.executar(c); if (r.ok) log.push(c); return r; };

  exec({ id: 's1', tipo: 'PASSAR_DIA', data: '2026-11-09' });
  const semana1 = m.mundo.vila.meta.semana;
  exec({ id: 'a1', tipo: 'ABRACAR', por: 'ana', para: 'bia', data: '2026-11-09' });
  igual(m.mundo.vila.meta.semana, semana1, 'mesma semana, mesma meta');
  ok(Object.keys(m.mundo.vila.meta.feito).length >= 0);

  m.relogio += 7 * 24 * 3600e3;
  exec({ id: 's2', tipo: 'PASSAR_DIA', data: '2026-11-16' });
  ok(m.mundo.vila.meta.semana > semana1, 'virou a semana');
  igual(Object.keys(m.mundo.vila.meta.feito).length, 0, 'o placar zerou');

  const m2 = Motor.reproduzir(log, OPC);
  igual(m2.hash, m.hash, 'outra maquina chega no mesmo mundo');
});

await teste('no domingo a Feira acontece mesmo com uma pessoa so; nos outros dias, nao', () => {
  // quarta-feira: uma pessoa so nao fecha
  const m = vilaCom('Ana', 'Bia');
  m.executar({ id: 'q1', tipo: 'PASSAR_DIA', data: '2026-11-25' });
  m.mundo.vila.meta.feito.ana = m.mundo.vila.meta.cota;
  manda(m, { tipo: 'ABRACAR', por: 'ana', para: 'bia' });
  igual(m.mundo.vila.meta.concluida, false, 'quarta: a feira espera gente');

  // domingo da mesma semana: a vila nao passa em branco
  const d = vilaCom('Ana', 'Bia');
  d.executar({ id: 'd1', tipo: 'PASSAR_DIA', data: '2026-11-29' }); // domingo
  d.mundo.vila.meta.feito.ana = d.mundo.vila.meta.cota;
  const antes = d.mundo.jogadores.ana.inventario.moedas;
  manda(d, { tipo: 'ABRACAR', por: 'ana', para: 'bia' });
  igual(d.mundo.vila.meta.concluida, true, 'domingo: fecha sozinha');
  igual(d.mundo.jogadores.ana.inventario.moedas, antes + FEIRA.premio, 'quem cumpriu leva');
  igual(d.mundo.jogadores.bia.inventario.moedas, 30, 'quem nao cumpriu nao leva');
  ok(d.mundo.feed.some((l) => l.tipo === 'FEIRA_FECHOU' && /segurou sozinho/.test(l.texto)), 'o mural conta que foi sozinho');
});

await teste('a fila da maquina: empilha varios e pega tudo de uma vez', () => {
  const m = vilaCom('Ana');
  daXp(m, 'ana', xpParaNivel(5));
  m.mundo.jogadores.ana.inventario = { madeira: 40, pedra: 10, moedas: 200 };
  m.mundo.jogadores.ana.colheita = { trigo: 40 };
  manda(m, { tipo: 'CONSTRUIR', por: 'ana', construcao: 'moinho' });

  for (let i = 0; i < 5; i++) ok(manda(m, { tipo: 'PRODUZIR', por: 'ana', produto: 'farinha' }).ok, `cabe o ${i + 1}o`);
  const cheia = manda(m, { tipo: 'PRODUZIR', por: 'ana', produto: 'farinha' });
  ok(!cheia.ok && /fila do moinho está cheia/.test(cheia.erro), cheia.erro);
  igual(m.mundo.jogadores.ana.colheita.trigo, 30, 'pagou o trigo dos cinco na hora');

  // 15 minutos depois (5 x 3 min) os cinco estao prontos — sem um toque sequer
  // no meio do caminho, que era exatamente a reclamacao.
  espera(m, 15 * MIN);
  const r = manda(m, { tipo: 'RECOLHER', por: 'ana', maquina: 'moinho' });
  ok(r.ok);
  igual(m.mundo.jogadores.ana.colheita.farinha, 5, 'as cinco de uma vez');
  ok(/5x farinha/.test(r.eventos[0].texto), r.eventos[0].texto);
  igual(m.mundo.jogadores.ana.hoje.producoes, 5, 'conta as cinco pras missoes');
  ok(!m.mundo.herdades.h00.producao.moinho, 'moinho vazio de novo');
});

await teste('maduraEm guarda quando a planta ficou madura, nao quando o relogio pulou', () => {
  const m = vilaCom('Ana', 'Bia');
  const her = m.mundo.herdades[m.mundo.jogadores.ana.herdade];
  manda(m, { tipo: 'PLANTAR', por: 'ana', tile: 0, cultura: 'trigo' });
  const plantadoEm = m.relogio;
  const leva = CULTURAS.trigo.minutos * MIN / velocidade(m.mundo);

  // Um pulo de cinco horas: ninguem jogou a noite inteira. A planta levou
  // dois minutos, e e ESSA hora que tem que ficar registrada.
  espera(m, 5 * H);
  ok(estaMadura(her.tiles[0]), 'tinha que estar madura');
  const erro = Math.abs(her.tiles[0].maduraEm - (plantadoEm + leva));
  ok(erro <= 1, `maduraEm fora do lugar por ${Math.round(erro / 1000)}s`);
  ok(her.tiles[0].maduraEm < m.mundo.agora - 10 * MIN, 'tinha que estar velha o bastante pra pedir socorro');

  // E por isso a Bia ve o pedido: antes, maduraEm virava a hora do pulo e
  // "passando do ponto" nunca chegava — a simulacao dava 0 ajudas inclusive
  // na vila JUNTOS, e no jogo o socorro morria depois de uma ausencia longa.
  const pedido = visao(m.mundo, 'bia').pedidosDeAjuda.find((x) => x.herdade === her.id && x.acao === 'COLHER');
  ok(pedido, 'a Bia tinha que ver o trigo passando do ponto');
  ok(manda(m, { tipo: 'AJUDAR', por: 'bia', herdade: her.id, tile: 0, acao: 'COLHER' }).ok, 'e poder ajudar');
});

// A tela escondia o botao de produzir sem dizer por que, e sumir calado
// parece defeito: "sumiu o botao de fazer pao ou bolo... acho que crashou
// alguma coisa" (Leandro, 07/12). Nao tinha crashado — o forno dele estava
// com 5 na fila e a farinha tinha zerado, e o jogo nao disse nenhuma das
// duas coisas. faltaTexto e o que a tela mostra no lugar do silencio, entao
// ele precisa dizer QUANTO falta, nao so que falta.
await teste('a visao diz quanto falta pra fazer o produto, nao so que nao da', () => {
  const m = vilaCom('Ana');
  daXp(m, 'ana', xpParaNivel(5));
  m.mundo.jogadores.ana.inventario = { madeira: 40, pedra: 10, moedas: 200 };
  ok(manda(m, { tipo: 'CONSTRUIR', por: 'ana', construcao: 'moinho' }).ok);
  const receita = () => visao(m.mundo, 'ana').minhaHerdade.maquinas[0].receitas[0];

  // Celeiro vazio: faltam os 2 trigos inteiros.
  m.mundo.jogadores.ana.colheita.trigo = 0;
  igual(receita().podeFazer, false, 'sem trigo nenhum nao da');
  igual(receita().faltaTexto, '2 trigo');

  // Um trigo no celeiro: falta UM, nao dois. Esse era o numero que a tela
  // nao tinha como mostrar, porque so existia o booleano podeFazer.
  m.mundo.jogadores.ana.colheita.trigo = 1;
  igual(receita().faltaTexto, '1 trigo', 'tem que descontar o que ja esta no celeiro');

  // Com o que precisa, nao falta nada e o motivo some da tela.
  m.mundo.jogadores.ana.colheita.trigo = 2;
  igual(receita().podeFazer, true);
  igual(receita().faltaTexto, '', 'sem falta, sem motivo escrito');
});
await teste('o adubo troca dinheiro por terra da vila, um saco por pessoa por dia', () => {
  const m = vilaCom('Ana', 'Bia');
  m.mundo.comuns.solo = 20;
  m.mundo.jogadores.ana.inventario.moedas = ADUBO.preco * 3;
  m.mundo.jogadores.bia.inventario.moedas = ADUBO.preco - 1;

  igual(visao(m.mundo, 'ana').adubo.pode, true);
  ok(manda(m, { tipo: 'ADUBAR', por: 'ana' }).ok);
  igual(m.mundo.comuns.solo, 20 + ADUBO.pontos, 'a terra da vila sobe');
  igual(m.mundo.jogadores.ana.inventario.moedas, ADUBO.preco * 2, 'e o dinheiro sai');

  const r = manda(m, { tipo: 'ADUBAR', por: 'ana' });
  igual(r.ok, false, 'o segundo saco do dia nao sai');
  igual(visao(m.mundo, 'ana').adubo.pode, false);
  igual(visao(m.mundo, 'ana').adubo.motivo, 'você já espalhou o seu saco hoje');

  igual(manda(m, { tipo: 'ADUBAR', por: 'bia' }).ok, false, 'sem a moeda inteira nao leva');
  igual(visao(m.mundo, 'bia').adubo.motivo, 'faltam 1 🪙', 'e a tela diz quanto falta');

  // Virou o dia: o saco volta.
  manda(m, { tipo: 'PASSAR_DIA', data: '2030-01-02' });
  igual(visao(m.mundo, 'ana').adubo.pode, true, 'amanha pode de novo');
});

await teste('com a terra cheia o adubo nao vende, e a tela diz por que', () => {
  const m = vilaCom('Ana');
  m.mundo.comuns.solo = 100;
  m.mundo.jogadores.ana.inventario.moedas = ADUBO.preco;
  igual(manda(m, { tipo: 'ADUBAR', por: 'ana' }).ok, false);
  igual(visao(m.mundo, 'ana').adubo.pode, false);
  igual(visao(m.mundo, 'ana').adubo.motivo, 'a terra da vila já está no ponto');
  igual(m.mundo.jogadores.ana.inventario.moedas, ADUBO.preco, 'e ninguem paga por nada');
});


const tamanho = (chave) => FESTA.tamanhos.find((t) => t.chave === chave);

await teste('patrocinar festa: paga, acelera a vila e fica o nome de quem deu', () => {
  const m = vilaCom('Ana', 'Bia');
  const festa = tamanho('festa');
  m.mundo.jogadores.ana.inventario.moedas = festa.preco;
  m.mundo.jogadores.bia.inventario.moedas = 0;

  igual(visao(m.mundo, 'ana').festa.rolando, false, 'sem festa no comeco');
  const antes = velocidade(m.mundo);
  ok(manda(m, { tipo: 'PATROCINAR_FESTA', por: 'ana', tamanho: 'festa' }).ok);

  const vf = visao(m.mundo, 'ana').festa;
  igual(vf.rolando, true);
  igual(vf.diasRestantes, festa.dias);
  igual(vf.por.join(), 'Ana', 'o nome de quem pagou fica na festa');
  igual(vf.daVila, false, 'essa tem dono');
  igual(m.mundo.jogadores.ana.inventario.moedas, 0, 'e o dinheiro saiu');
  ok(velocidade(m.mundo) > antes, 'a vila inteira anda mais rapido');

  const r = manda(m, { tipo: 'PATROCINAR_FESTA', por: 'bia', tamanho: 'festinha' });
  igual(r.ok, false, 'sem dinheiro nao paga festa');
  igual(visao(m.mundo, 'bia').festa.tamanhos[0].motivo, `faltam ${tamanho('festinha').preco} 🪙`);
});

await teste('festa em cima de festa soma os dias, e assina os dois', () => {
  const m = vilaCom('Ana', 'Bia');
  m.mundo.jogadores.ana.inventario.moedas = tamanho('festinha').preco;
  m.mundo.jogadores.bia.inventario.moedas = tamanho('festa').preco;

  ok(manda(m, { tipo: 'PATROCINAR_FESTA', por: 'ana', tamanho: 'festinha' }).ok);
  const ate1 = m.mundo.vila.festaAte;
  ok(manda(m, { tipo: 'PATROCINAR_FESTA', por: 'bia', tamanho: 'festa' }).ok);

  igual(m.mundo.vila.festaAte, ate1 + tamanho('festa').dias * 86400e3, 'emendou, nao sobrescreveu');
  igual(visao(m.mundo, 'ana').festa.por.join(', '), 'Ana, Bia', 'os dois assinam');
  igual(visao(m.mundo, 'ana').festa.diasRestantes, tamanho('festinha').dias + tamanho('festa').dias);
});

await teste('acabada a festa, a proxima comeca com a lista de donos limpa', () => {
  const m = vilaCom('Ana', 'Bia');
  m.mundo.jogadores.ana.inventario.moedas = tamanho('festinha').preco;
  m.mundo.jogadores.bia.inventario.moedas = tamanho('festinha').preco;
  ok(manda(m, { tipo: 'PATROCINAR_FESTA', por: 'ana', tamanho: 'festinha' }).ok);

  // o tempo passa alem do fim da festa
  m.mundo.agora = m.mundo.vila.festaAte + 1000;
  igual(visao(m.mundo, 'ana').festa.rolando, false, 'a festa da Ana acabou');

  ok(manda(m, { tipo: 'PATROCINAR_FESTA', por: 'bia', tamanho: 'festinha' }).ok);
  igual(visao(m.mundo, 'bia').festa.por.join(), 'Bia', 'a festa nova e so da Bia');
});



await teste('enfeitar: paga, fica na herdade pra todo mundo ver, e um de cada', () => {
  const m = vilaCom('Ana', 'Bia');
  const flor = ENFEITES[0];
  m.mundo.jogadores.ana.inventario.moedas = flor.preco;
  m.mundo.comuns.harmonia = 50;

  const antes = visao(m.mundo, 'ana').enfeites;
  igual(antes.meus, 0);
  igual(antes.lista[0].posso, true);
  igual(antes.custoDoResto, ENFEITES.reduce((a, e) => a + e.preco, 0), 'a conta do que falta e a lista inteira');

  ok(manda(m, { tipo: 'ENFEITAR', por: 'ana', enfeite: flor.chave }).ok);
  const her = m.mundo.herdades[m.mundo.jogadores.ana.herdade];
  igual(her.enfeites.join(), flor.chave, 'o enfeite fica na herdade, nao no bolso');
  igual(m.mundo.jogadores.ana.inventario.moedas, 0, 'e o dinheiro sai');
  igual(m.mundo.comuns.harmonia, 50 + ENFEITE_HARMONIA, 'a vila sente');

  // A Bia ve o enfeite da Ana no mapa dela? Ve pelo mundo, que e de todos.
  igual(m.mundo.herdades[m.mundo.jogadores.ana.herdade].enfeites.length, 1);
  igual(visao(m.mundo, 'bia').enfeites.meus, 0, 'mas na vitrine da Bia ainda falta o dela');

  m.mundo.jogadores.ana.inventario.moedas = flor.preco;
  const r = manda(m, { tipo: 'ENFEITAR', por: 'ana', enfeite: flor.chave });
  igual(r.ok, false, 'dois iguais na mesma herdade, nao');
  igual(visao(m.mundo, 'ana').enfeites.lista[0].tenho, true);
  igual(visao(m.mundo, 'ana').enfeites.lista[0].motivo, 'já está na sua herdade');
});

await teste('sem a moeda inteira o enfeite nao sai, e a tela diz quanto falta', () => {
  const m = vilaCom('Ana');
  const estatua = ENFEITES.at(-1);
  m.mundo.jogadores.ana.inventario.moedas = estatua.preco - 10;

  igual(manda(m, { tipo: 'ENFEITAR', por: 'ana', enfeite: estatua.chave }).ok, false);
  const vista = visao(m.mundo, 'ana').enfeites.lista.at(-1);
  igual(vista.posso, false);
  igual(vista.motivo, 'faltam 10 🪙');
  igual(m.mundo.jogadores.ana.inventario.moedas, estatua.preco - 10, 'e nada foi cobrado');
});

await teste('enfeite nao muda nada do jogo: so o cenario e a harmonia', () => {
  const m = vilaCom('Ana');
  const her = m.mundo.herdades[m.mundo.jogadores.ana.herdade];
  m.mundo.jogadores.ana.inventario.moedas = 99999;
  const fert = her.fertilidade, solo = m.mundo.comuns.solo, vagas = her.construcoes.length;

  for (const e of ENFEITES) ok(manda(m, { tipo: 'ENFEITAR', por: 'ana', enfeite: e.chave }).ok);
  igual(her.enfeites.length, ENFEITES.length, 'cabem os cinco');
  igual(her.fertilidade, fert, 'a terra da herdade nao muda');
  igual(m.mundo.comuns.solo, solo, 'a terra da vila nao muda');
  igual(her.construcoes.length, vagas, 'e nao ocupa vaga de benfeitoria');
  igual(visao(m.mundo, 'ana').enfeites.custoDoResto, 0);
});


// ---------------------------------------------------------------------------
// O pao que vinha pedido demais e pago de menos (14/12/2026)
// ---------------------------------------------------------------------------

await teste('o pedido conta a cadeia inteira, nao so a ultima maquina', async () => {
  // Pao = 5 min de forno + 2 farinha (3 min cada) + 4 trigo (1 min cada) = 15.
  // Antes a conta parava nos 5 min do forno, e o cliente pedia 3x demais.
  const m = Motor.criar(OPC);
  m.executar({ tipo: 'ENTRAR', por: 'leo', nome: 'Leo', data: '2026-12-20' });
  const p = m.mundo.jogadores['leo'];
  p.xp = 99999;                                   // nivel alto libera tudo
  m.mundo.herdades[p.herdade].construcoes.push('moinho', 'forno');

  // 40 encomendas pra ver o padrao, nao uma sorte so.
  let paes = 0, maiorPao = 0;
  for (let i = 0; i < 40; i++) {
    const e = gerarEncomenda(m.mundo, p, i);
    const q = e.itens.pao ?? 0;
    paes += q;
    if (q > maiorPao) maiorPao = q;
  }
  ok(maiorPao <= 2, `nenhum pedido devia passar de 2 paes, veio um de ${maiorPao}`);

  // E o mesmo relogio paga: quem espera a cadeia toda recebe por ela.
  const sopao = { ...p, encomendas: [] };
  let achouPao = null;
  for (let i = 0; i < 200 && !achouPao; i++) {
    const e = gerarEncomenda(m.mundo, p, i);
    if (e.itens.pao && Object.keys(e.itens).length === 1) achouPao = e;
  }
  if (achouPao) {
    const porPao = achouPao.moedas / achouPao.itens.pao;
    ok(porPao >= 30, `um pao devia pagar bem mais que os 16 de feira, veio ${porPao}`);
  }
});

await teste('vila velha nao tem a historia reescrita pela conta nova', async () => {
  // A conta nova so vale desde CONFIG.encomendaCadeia. Mesma semente e mesmo
  // indice, antes e depois da data, tem que dar encomendas DIFERENTES -- prova
  // de que a data esta sendo olhada de verdade.
  const velha = Motor.criar(OPC);
  velha.executar({ tipo: 'ENTRAR', por: 'leo', nome: 'Leo', data: '2026-12-01' });
  const pv = velha.mundo.jogadores['leo'];
  pv.xp = 99999;
  velha.mundo.herdades[pv.herdade].construcoes.push('moinho', 'forno');

  const nova = Motor.criar(OPC);
  nova.executar({ tipo: 'ENTRAR', por: 'leo', nome: 'Leo', data: '2026-12-20' });
  const pn = nova.mundo.jogadores['leo'];
  pn.xp = 99999;
  nova.mundo.herdades[pn.herdade].construcoes.push('moinho', 'forno');

  ok(velha.mundo.dataDoDia < CONFIG.encomendaCadeia, 'a vila velha tem que estar antes da data');
  ok(nova.mundo.dataDoDia >= CONFIG.encomendaCadeia, 'a vila nova tem que estar depois da data');

  // Procura um indice em que pao apareça nas duas e compara a quantidade.
  let provou = false;
  for (let i = 0; i < 200 && !provou; i++) {
    const a = gerarEncomenda(velha.mundo, pv, i).itens.pao ?? 0;
    const b = gerarEncomenda(nova.mundo, pn, i).itens.pao ?? 0;
    if (a > 2 && b <= 2) provou = true;
  }
  ok(provou, 'devia existir pedido que era de 3+ paes antes da data e cai depois');
});

await teste('a fila da maquina so cresce depois da data, pro replay nao mudar', async () => {
  ok(CONFIG.filaMaquina === 5, 'o teto velho tem que continuar 5 pro passado');
  ok(CONFIG.filaMaquinaNova === 10, 'o teto novo e 10');

  // Vila velha: para no 5. Vila nova: aceita o 6.
  for (const [data, esperado] of [["2026-12-01", 5], ["2026-12-20", 10]]) {
    const m = Motor.criar(OPC);
    m.executar({ tipo: 'ENTRAR', por: 'leo', nome: 'Leo', data });
    const p = m.mundo.jogadores['leo'];
    p.xp = 99999;
    m.mundo.herdades[p.herdade].construcoes.push('moinho');
    p.colheita.trigo = 100;
    let aceitos = 0;
    for (let i = 0; i < 12; i++) {
      const r = m.executar({ tipo: 'PRODUZIR', por: 'leo', produto: 'farinha', id: `f${data}${i}`, em: m.mundo.agora });
      if (r.ok) aceitos++; else break;
    }
    igual(aceitos, esperado, `em ${data} a fila devia aceitar ${esperado}`);
  }
});
console.log(`\n${passou} passaram, ${falhou} falharam\n`);
process.exit(falhou ? 1 : 0);
