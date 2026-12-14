import {
  CULTURAS, PRODUTOS, CONSTRUCOES, OBRAS, LIMIARES, CONFIG, PROBLEMAS, TEMPO, EMOCOES,
  nivelDe, xpParaNivel, precoDe, nomeDe, FUNDO, FEIRA, ADUBO, FESTA, ENFEITES, ENFEITE_HARMONIA,
} from './conteudo.js';
import { vizinhas, temConstrucao, obrasDaVez, faseDaVila } from './mundo.js';
import { REGRAS, missoesDoDia, lotesDe, vagasDe, tetoDeVagas, cumpriramACota, filaDe } from './regras.js';
import { projetar, estaMadura, prontaEm, duracaoCultura, rotuloDuracao, velocidade } from './tempo.js';

// ---------------------------------------------------------------------------
// Camada de vitrine: transforma o estado cru no que a TELA precisa mostrar.
// A UI le SO isto — nunca o mundo direto.
// ---------------------------------------------------------------------------

const ICONE_ITEM = { trigo: '🌾', milho: '🌽', abobora: '🎃', arroz: '🍚', flor: '🌻', cenoura: '🥕', cafe: '☕', farinha: '🫓', pao: '🍞', bolo: '🍰' };
// Mesmo teto que regras.js usa, pela mesma data: a tela nao pode oferecer vaga
// que o motor vai recusar, nem esconder vaga que existe.
const tetoDaFila = (mundo) => (mundo.dataDoDia && mundo.dataDoDia >= CONFIG.filaDesde)
  ? CONFIG.filaMaquinaNova
  : CONFIG.filaMaquina;

const ICONE_CONSTRUCAO = { agua: '🪣', poliniza: '🐝', solo: '♻️', estoque: '🏚️', ferramenta: '🔨', moinho: '🌀', forno: '🔥' };
const ICONE_CLIMA = { sol: '☀️', sol_forte: '🔥', chuva: '🌧️', tempestade: '⛈️' };
export const iconeDe = (chave) => ICONE_ITEM[chave] ?? '📦';

// O saco de adubo, visto da tela: quanto custa, quanto rende e — quando nao
// da — POR QUE nao da. A tela nunca precisa adivinhar o motivo nem repetir a
// regra; ela so escreve o que vem escrito aqui.
// A festa, vista da tela: quem pagou, quanto falta acabar, e quanto custa cada
// tamanho — com o motivo escrito quando nao da pra comprar.
function vistaDaFesta(mundo, eu) {
  const agora = mundo.agora ?? 0;
  const ate = mundo.vila?.festaAte ?? 0;
  const rolando = agora < ate;
  const por = (mundo.vila?.festaPor ?? []).map((id) => mundo.jogadores[id]?.nome).filter(Boolean);
  const moedas = eu?.inventario?.moedas ?? 0;
  return {
    rolando,
    ate,
    // Arredonda pra cima: faltando duas horas, ainda e "1 dia".
    diasRestantes: rolando ? Math.ceil((ate - agora) / 86400e3) : 0,
    por,
    // Festa da Feira nao tem dono: a lista vazia com festa rolando e isso.
    daVila: rolando && por.length === 0,
    bonusPct: Math.round(FEIRA.festaBonus * 100),
    tamanhos: FESTA.tamanhos.map((t) => ({
      ...t,
      posso: Boolean(eu) && moedas >= t.preco,
      motivo: !eu ? '' : moedas >= t.preco ? '' : `faltam ${t.preco - moedas} 🪙`,
    })),
  };
}

/**
 * A vitrine dos enfeites: o que ja esta na minha herdade, o que da pra pagar
 * e, quando nao da, exatamente quanto falta. Tudo sempre na lista — item que
 * desaparece nao ensina nada a quem esta olhando.
 */
function vistaDosEnfeites(mundo, eu, minha) {
  const meus = minha?.enfeites ?? [];
  const moedas = eu?.inventario?.moedas ?? 0;
  return {
    harmonia: ENFEITE_HARMONIA,
    meus: meus.length,
    total: ENFEITES.length,
    custoDoResto: ENFEITES.filter((e) => !meus.includes(e.chave)).reduce((a, e) => a + e.preco, 0),
    lista: ENFEITES.map((e) => ({
      ...e,
      tenho: meus.includes(e.chave),
      posso: Boolean(eu) && !meus.includes(e.chave) && moedas >= e.preco,
      motivo: !eu ? '' : meus.includes(e.chave) ? 'já está na sua herdade'
        : moedas >= e.preco ? '' : `faltam ${e.preco - moedas} 🪙`,
    })),
  };
}
function vistaDoAdubo(mundo, eu) {
  const falta = ADUBO.preco - (eu?.inventario?.moedas ?? 0);
  const cheia = mundo.comuns.solo >= CONFIG.comumMax;
  const jaHoje = Boolean(eu?.hoje?.adubo);
  return {
    preco: ADUBO.preco,
    pontos: ADUBO.pontos,
    pode: Boolean(eu) && !cheia && !jaHoje && falta <= 0,
    motivo: !eu ? '' : cheia ? 'a terra da vila já está no ponto'
      : jaHoje ? 'você já espalhou o seu saco hoje'
      : falta > 0 ? `faltam ${falta} 🪙` : '',
  };
}

export function visao(mundoCru, jogadorId, agora = mundoCru.agora) {
  // A tela ve o mundo COMO ESTA AGORA, sem esperar o proximo comando.
  const mundo = projetar(mundoCru, agora);
  const eu = mundo.jogadores[jogadorId] ?? null;
  const minha = eu ? mundo.herdades[eu.herdade] : null;
  const nv = eu ? nivelDe(eu.xp ?? 0) : 1;

  return {
    vila: {
      nome: mundo.nome, dia: mundo.diaDaEstacao, estacao: mundo.estacao, ano: mundo.ano,
      clima: mundo.clima, iconeClima: ICONE_CLIMA[mundo.clima], rotuloClima: ROTULO_CLIMA[mundo.clima],
      tick: mundo.tick, semente: mundo.semente, dataDoDia: mundo.dataDoDia, agora: mundo.agora,
      velocidade: Math.round(velocidade(mundo) * 100),
    },
    sinergia: sinergia(mundo),
    hud: eu && {
      id: eu.id, nome: eu.nome, sprite: eu.sprite,
      nivel: nv, xp: (eu.xp ?? 0) - xpParaNivel(nv), xpMax: xpParaNivel(nv + 1) - xpParaNivel(nv), xpTotal: eu.xp ?? 0,
      moedas: eu.inventario.moedas, madeira: eu.inventario.madeira, pedra: eu.inventario.pedra,
      // O que ela deve pra vila, e o saldo como ela sente: negativo. As moedas
      // em si nunca ficam negativas, senao plantar trava — mas esconder a
      // divida seria pior que a divida.
      divida: eu.divida ?? 0,
      saldoReal: (eu.inventario.moedas ?? 0) - (eu.divida ?? 0),
      terra: minha ? Math.max(0, minha.fertilidade - minha.poluicao) : 0,
      machadoEm: Math.max(0, (eu.descanso?.machado ?? 0) - mundo.agora),
      picaretaEm: Math.max(0, (eu.descanso?.picareta ?? 0) - mundo.agora),
      colheita: Object.entries(eu.colheita).map(([k, v]) => ({ cultura: k, nome: nomeDe(k), icone: iconeDe(k), qtd: v, preco: precoDe(k) })),
      // legado (a tela antiga lia isto)
      energia: 0, energiaMax: 0,
    },
    comuns: Object.entries(mundo.comuns).map(([chave, valor]) => ({
      chave,
      rotulo: { agua: 'Agua', floresta: 'Mata', solo: 'Terra', harmonia: 'Harmonia' }[chave],
      valor,
      pct: Math.round((valor / CONFIG.comumMax) * 100),
      estado: estadoComum(chave, valor),
    })),
    adubo: vistaDoAdubo(mundo, eu),
    festa: vistaDaFesta(mundo, eu),
    enfeites: vistaDosEnfeites(mundo, eu, minha),
    minhaHerdade: minha && herdadeView(mundo, minha, eu),
    mapa: Object.values(mundo.herdades).map((h) => ({
      id: h.id, x: h.x, y: h.y, nome: h.nome, dono: h.dono,
      sprite: mundo.jogadores[h.dono]?.sprite ?? null,
      minha: h.dono === jogadorId,
      livre: !h.dono,
      fertilidade: h.fertilidade,
      poluicao: h.poluicao,
      plantados: h.tiles.filter(Boolean).length,
      maduros: h.tiles.filter((t) => estaMadura(t)).length,
      pedindo: h.tiles.filter((t) => t?.problema).length,
      construcoes: h.construcoes.map((e) => ({ efeito: e, icone: ICONE_CONSTRUCAO[e] })),
    })),
    // O convite social: onde a sua mao faz falta agora.
    pedidosDeAjuda: minha ? pedidos(mundo, jogadorId) : [],
    // A vendinha da vila: o que cada um pos a venda, os meus por ultimo.
    vendinha: Object.values(mundo.jogadores)
      .flatMap((p) => (p.vendinha ?? []).map((l) => ({
        de: p.id, vendedor: p.nome, sprite: p.sprite, lote: l.id, item: l.item, nome: nomeDe(l.item), icone: iconeDe(l.item),
        qtd: l.qtd, preco: l.preco, unitario: Math.round((l.preco / l.qtd) * 10) / 10, feira: precoDe(l.item),
        minha: p.id === jogadorId, possoPagar: eu ? eu.inventario.moedas >= l.preco : false,
        // ajuda a fechar alguma encomenda minha?
        util: eu ? (eu.encomendas ?? []).some((e) => e.itens[l.item] && (eu.colheita[l.item] ?? 0) < e.itens[l.item]) : false,
      })))
      .sort((a, b) => (a.minha ? 1 : 0) - (b.minha ? 1 : 0) || (b.util ? 1 : 0) - (a.util ? 1 : 0)),
    minhaVendinha: eu ? { lotes: (eu.vendinha ?? []).length, maximo: lotesDe(mundo, eu) } : null,
    // O humor da familia, do mais novo pro mais velho.
    sentimentos: (mundo.sentimentos ?? []).slice(-20).reverse().map((s) => ({
      ...s, nome: mundo.jogadores[s.quem]?.nome ?? 'alguém', icone: EMOCOES[s.emocao]?.icone ?? '·',
      rotulo: EMOCOES[s.emocao]?.nome ?? s.emocao, meu: s.quem === jogadorId,
    })),
    encomendas: eu ? (eu.encomendas ?? []).map((e, i) => ({
      indice: i, cliente: e.cliente, moedas: e.moedas, xp: e.xp,
      itens: Object.entries(e.itens).map(([k, q]) => ({ chave: k, nome: nomeDe(k), icone: iconeDe(k), qtd: q, tenho: eu.colheita[k] ?? 0, ok: (eu.colheita[k] ?? 0) >= q })),
      pronta: Object.entries(e.itens).every(([k, q]) => (eu.colheita[k] ?? 0) >= q),
    })) : [],
    obras: obrasDaVez(mundo).map(([chave, o]) => {
      const prog = mundo.vila.obras[chave]?.progresso ?? {};
      const itens = Object.entries(o.custo).map(([rec, alvo]) => ({ recurso: rec, feito: Math.min(prog[rec] ?? 0, alvo), alvo }));
      const pct = Math.round((itens.reduce((s, i) => s + i.feito / i.alvo, 0) / itens.length) * 100);
      return { chave, nome: o.nome, texto: o.texto, itens, pct, concluida: mundo.vila.concluidas.includes(o.bonus) };
    }),
    feira: feiraDaVila(mundo, eu),
    fundo: fundoDaVila(mundo, eu),
    fase: faseDaVila(mundo),
    missao: missaoAtual(mundo),
    missoesDoDia: eu ? missoesDoDia(mundo).map((m, i) => ({
      indice: i, chave: m.chave, texto: m.texto, meta: m.meta, feito: Math.min(m.meta, eu.hoje?.[m.chave] ?? 0),
      premio: m.premio, premioTexto: `+${m.premio.moedas} G`,
      cumprida: (eu.hoje?.[m.chave] ?? 0) >= m.meta, recebida: (eu.missoesFeitas ?? []).includes(i),
    })) : [],
    familia: Object.values(mundo.jogadores).map((p) => ({
      id: p.id, nome: p.nome, sprite: p.sprite, herdade: p.herdade,
      nivel: nivelDe(p.xp ?? 0),
      reputacao: eu ? (eu.reputacao[p.id] ?? 0) : 0,
      laco: laco(eu ? (eu.reputacao[p.id] ?? 0) : 0, p.id === jogadorId),
      feitos: p.feitos,
    })),
    presagios: presagiosDoDia(mundo),
    marcos: mundo.destino.marcos,
    feed: agruparFeed(mundo).filter((l) => l.tipo !== 'RECADO' || !l.ref?.para || l.ator === jogadorId || l.ref.para === jogadorId).slice(-60).reverse().map((l) => ({
      ...l,
      autor: mundo.jogadores[l.ator]?.nome ?? 'A vila',
      sprite: mundo.jogadores[l.ator]?.sprite ?? '📜',
      quando: rotuloQuando(mundo.tick - l.tick),
      impacto: impactoTexto(l.comuns),
    })),
    catalogo: {
      culturas: Object.entries(CULTURAS).map(([k, c]) => ({ chave: k, ...c, icone: iconeDe(k), liberada: c.nivel <= nv, daEstacao: c.estacoes.includes(mundo.estacao) })),
      construcoes: Object.entries(CONSTRUCOES).map(([k, b]) => ({ chave: k, ...b, icone: ICONE_CONSTRUCAO[b.efeito], liberada: b.nivel <= nv })),
      produtos: Object.entries(PRODUTOS).map(([k, p]) => ({ chave: k, ...p, icone: iconeDe(k), entradaTexto: Object.entries(p.entrada).map(([i, q]) => `${q} ${nomeDe(i).toLowerCase()}`).join(' + ') })),
    },
  };
}

function herdadeView(mundo, h, eu) {
  return {
    id: h.id, nome: h.nome, fertilidade: h.fertilidade, poluicao: h.poluicao,
    construcoes: h.construcoes.map((e) => {
      const [chave, b] = Object.entries(CONSTRUCOES).find(([, x]) => x.efeito === e) ?? [e, { nome: e, texto: '' }];
      return { efeito: e, chave, nome: b.nome, texto: b.texto, icone: ICONE_CONSTRUCAO[e] };
    }),
    vagas: vagasDe(h, mundo),
    vagasTotal: tetoDeVagas(mundo, h),
    proximoCanteiro: h.tiles.length < CONFIG.canteirosMax ? CONFIG.precoCanteiro[h.tiles.length - CONFIG.tilesPorHerdade] : null,
    canteiros: h.tiles.map((t, i) => canteiroView(mundo, t, i)),
    // As maquinas: o que esta fazendo, quando fica pronto, o que da pra por.
    maquinas: ['moinho', 'forno'].filter((m) => h.construcoes.includes(m)).map((m) => {
      const fila = filaDe(h, m);
      const em = fila[0] ?? null;
      const prontos = fila.filter((x) => x.prontoEm <= mundo.agora);
      const ultimo = fila.at(-1);
      const receitas = Object.entries(PRODUTOS).filter(([, p]) => p.maquina === m).map(([k, p]) => ({
        chave: k, nome: p.nome, icone: iconeDe(k), minutos: p.minutos, preco: p.preco,
        entradaTexto: Object.entries(p.entrada).map(([i, q]) => `${q} ${nomeDe(i).toLowerCase()}`).join(' + '),
        podeFazer: Object.entries(p.entrada).every(([i, q]) => (eu.colheita[i] ?? 0) >= q),
        // Quanto falta, com numero. A tela sabia dizer "nao da" e escondia o
        // botao calada: "sumiu o botao de fazer pao ou bolo... acho que
        // crashou alguma coisa" (Leandro, 07/12). Nao tinha crashado nada —
        // o forno estava com 5 na fila e a farinha tinha zerado, e o jogo
        // nao disse nenhuma das duas coisas. Agora diz.
        faltaTexto: Object.entries(p.entrada)
          .filter(([i, q]) => (eu.colheita[i] ?? 0) < q)
          .map(([i, q]) => `${q - (eu.colheita[i] ?? 0)} ${nomeDe(i).toLowerCase()}`)
          .join(' + '),
      }));
      return {
        maquina: m, nome: CONSTRUCOES[m].nome, icone: ICONE_CONSTRUCAO[m],
        ocupada: !!em,
        produto: em ? { chave: em.produto, nome: nomeDe(em.produto), icone: iconeDe(em.produto) } : null,
        pronta: prontos.length > 0,
        prontaEm: em ? Math.max(0, em.prontoEm - mundo.agora) : null,
        // A fila inteira: o que está pronto pra pegar e o que ainda vem atrás.
        fila: fila.map((x) => ({ chave: x.produto, nome: nomeDe(x.produto), icone: iconeDe(x.produto),
          pronto: x.prontoEm <= mundo.agora, falta: Math.max(0, x.prontoEm - mundo.agora),
          rotuloFalta: x.prontoEm <= mundo.agora ? 'pronto' : rotuloDuracao(x.prontoEm - mundo.agora) })),
        quantosProntos: prontos.length,
        cabem: Math.max(0, tetoDaFila(mundo) - fila.length),
        tudoEm: ultimo ? Math.max(0, ultimo.prontoEm - mundo.agora) : 0,
        rotulo: !em ? 'livre'
          : prontos.length > 1 ? `${prontos.length} prontos!`
          : prontos.length === 1 ? `${nomeDe(em.produto)} pronto!`
          : `${nomeDe(em.produto)} em ${rotuloDuracao(em.prontoEm - mundo.agora)}`,
        receitas,
      };
    }),
  };
}

function canteiroView(mundo, t, i) {
  if (!t) return { i, vazio: true };
  const c = CULTURAS[t.cultura];
  const total = duracaoCultura(t.cultura);
  const pronta = estaMadura(t);
  const quando = prontaEm(t, mundo);
  const prob = t.problema ? PROBLEMAS[t.problema] : null;
  return {
    i, vazio: false, cultura: t.cultura, nome: c.nome, icone: iconeDe(t.cultura),
    minutos: c.minutos,
    progresso: Math.min(100, Math.round((t.progresso / total) * 100)),
    pronto: pronta,
    problema: t.problema,
    problemaIcone: prob?.icone ?? null,
    prontaEm: quando,
    rotulo: pronta ? 'pronta!'
      : prob ? `pede ${prob.nome} ${prob.icone}`
      : quando ? `pronta em ${rotuloDuracao(quando - mundo.agora)}` : 'crescendo',
    plantadoPor: t.plantadoPor,
  };
}

// A familia inteira, vizinhos primeiro: ninguem deixa a vo sem agua por
// estar na outra ponta da vila.
function pedidos(mundo, jogadorId) {
  const minha = mundo.herdades[mundo.jogadores[jogadorId].herdade];
  const out = [];
  const perto = new Set(vizinhas(mundo, minha.id).map((v) => v.id));
  const todas = Object.values(mundo.herdades).sort((a, b) => (perto.has(b.id) ? 1 : 0) - (perto.has(a.id) ? 1 : 0));
  for (const v of todas) {
    if (!v.dono || v.dono === jogadorId) continue;
    v.tiles.forEach((t, i) => {
      if (!t) return;
      const c = CULTURAS[t.cultura];
      if (t.problema) out.push({ herdade: v.id, dono: v.dono, tile: i, acao: 'CUIDAR', icone: PROBLEMAS[t.problema].icone, motivo: `${c.nome} com ${PROBLEMAS[t.problema].nome} em ${v.nome}` });
      // Madura ha pouco nao e pedido: o dono provavelmente vem colher. Depois de um tempo, vira.
      else if (estaMadura(t) && (t.maduraEm == null || mundo.agora - t.maduraEm >= TEMPO.passandoDoPontoMinutos * TEMPO.minuto)) out.push({ herdade: v.id, dono: v.dono, tile: i, acao: 'COLHER', icone: '🌾', motivo: `${c.nome} passando do ponto em ${v.nome}` });
    });
  }
  return out.slice(0, 8);
}

function estadoComum(chave, valor) {
  if (chave === 'harmonia') {
    if (valor >= LIMIARES.harmoniaAlta) return 'otimo';
    if (valor <= LIMIARES.harmoniaBaixa) return 'critico';
    return 'ok';
  }
  const limiar = { agua: LIMIARES.secaAgua, floresta: LIMIARES.desmatamento, solo: LIMIARES.soloExausto }[chave];
  if (valor <= limiar) return 'critico';
  if (valor <= limiar * 1.6) return 'alerta';
  return 'ok';
}

/**
 * A Feira da Vila da semana. O numero que importa nao e o total feito, e
 * QUANTAS PESSOAS cumpriram a cota — e por isso que um bot nao fecha sozinho.
 */
function feiraDaVila(mundo, eu) {
  const meta = mundo.vila?.meta;
  if (!meta) return null;
  const prontos = cumpriramACota(mundo);
  const gente = Object.values(mundo.jogadores).map((p) => ({
    id: p.id, nome: p.nome, sprite: p.sprite,
    feito: Math.min(meta.feito?.[p.id] ?? 0, meta.cota),
    cota: meta.cota,
    pronto: prontos.includes(p.id),
    eu: p.id === eu?.id,
  })).sort((a, b) => b.feito - a.feito);
  const meuFeito = Math.min(meta.feito?.[eu?.id] ?? 0, meta.cota);
  return {
    chave: meta.chave, texto: meta.texto, unidade: meta.unidade, cota: meta.cota,
    concluida: Boolean(meta.concluida),
    pessoas: prontos.length, pessoasMin: FEIRA.pessoasMin,
    premio: FEIRA.premio, gente,
    meuFeito, meuFalta: Math.max(0, meta.cota - meuFeito), euPronto: meuFeito >= meta.cota,
    pct: Math.round((prontos.length / FEIRA.pessoasMin) * 100),
    festaAte: mundo.vila.festaAte ?? 0,
    emFesta: (mundo.agora ?? 0) < (mundo.vila.festaAte ?? 0),
    chamada: meta.concluida
      ? 'A feira já aconteceu esta semana. Segunda tem outra.'
      : meuFeito >= meta.cota
        ? `Você já fez a sua parte. Falta ${Math.max(1, FEIRA.pessoasMin - prontos.length)} pessoa(s) — e se ninguém vier, no domingo acontece do mesmo jeito.`
        : `Faltam ${meta.cota - meuFeito} ${meta.unidade} pra você fechar a sua parte.`,
  };
}

/**
 * O caixa da familia visto por quem esta olhando: quanto tem, quanto ele ainda
 * pode tirar hoje, e quem esta mais duro — e esse ultimo numero que faz o
 * parente cheio de moeda abrir o caixa.
 */
function fundoDaVila(mundo, eu) {
  const total = mundo.vila.fundo ?? 0;
  const jaPegou = eu?.hoje?.pegou ?? 0;
  const podeHoje = Math.max(0, Math.min(total, FUNDO.tetoPorDia - jaPegou));
  const gente = Object.values(mundo.jogadores)
    .map((p) => ({ id: p.id, nome: p.nome, sprite: p.sprite, moedas: p.inventario?.moedas ?? 0, eu: p.id === eu?.id }))
    .sort((a, b) => a.moedas - b.moedas);
  return { total, podeHoje, jaPegou, tetoPorDia: FUNDO.tetoPorDia, passos: FUNDO.passos, gente, maisDuro: gente[0] ?? null };
}

/** A obra coletiva mais adiantada que ainda falta: o painel "Missao Familiar". */
function missaoAtual(mundo) {
  const abertas = obrasDaVez(mundo)
    .filter(([, o]) => !mundo.vila.concluidas.includes(o.bonus))
    .map(([chave, o]) => {
      const prog = mundo.vila.obras[chave]?.progresso ?? {};
      const itens = Object.entries(o.custo).map(([rec, alvo]) => ({
        recurso: rec, feito: Math.min(prog[rec] ?? 0, alvo), alvo, falta: Math.max(0, alvo - (prog[rec] ?? 0)),
      }));
      const pct = Math.round((itens.reduce((s, i) => s + i.feito / i.alvo, 0) / itens.length) * 100);
      return { chave, nome: o.nome, texto: o.texto, itens, pct };
    })
    .sort((a, b) => b.pct - a.pct);
  const m = abertas[0];
  if (!m) return null;
  const falta = m.itens.filter((i) => i.falta > 0);
  return {
    ...m,
    chamada: falta.length
      ? `Faltam ${falta.map((i) => `${i.falta} de ${i.recurso}`).join(' e ')} para a família terminar.`
      : 'Pronta para ser concluida!',
  };
}

const ROTULO_CLIMA = { sol: 'Sol firme', sol_forte: 'Sol rachando', chuva: 'Chuva boa', tempestade: 'Temporal' };
const ROTULO_COMUM = { agua: 'agua', floresta: 'mata', solo: 'terra', harmonia: 'harmonia' };

/** "-2 água - +2 harmonia": o que aquela atitude tirou ou deu para todo mundo. */
function impactoTexto(comuns) {
  if (!comuns) return null;
  const partes = Object.entries(comuns)
    .filter(([, v]) => v)
    .map(([k, v]) => `${v > 0 ? '+' : '−'}${Math.abs(v)} ${ROTULO_COMUM[k] ?? k}`);
  return partes.length ? partes.join(' · ') : null;
}

/** O medidor de Sinergia Familiar do topo: agora e a velocidade de tudo. */
function sinergia(mundo) {
  const h = mundo.comuns.harmonia;
  const v = Math.round((velocidade(mundo) - 1) * 100);
  let bonus = v > 0 ? `★ Tudo cresce ${v}% mais rápido para todo mundo!` : v < 0 ? `Tudo cresce ${-v}% mais devagar. Abraço e ajuda resolvem.` : 'A vila está em paz.';
  if (mundo.comuns.agua < LIMIARES.secaAgua) bonus = 'Rio seco: tudo murcha. Replantem a mata.';
  return { valor: h, pct: h, nivel: 1 + Math.floor(h / 20), bonus, estado: estadoComum('harmonia', h) };
}

const rotuloQuando = (dias) => (dias <= 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`);

const laco = (rep, souEu) => {
  if (souEu) return 'voce';
  if (rep >= 10) return 'inseparaveis';
  if (rep >= 6) return 'muito próximos';
  if (rep >= 3) return 'proximos';
  if (rep >= 1) return 'se falam';
  return 'distantes';
};

/** Botoes da tela: ja vem com habilitado/motivo, sem a UI precisar saber as regras. */
export function acoesPossiveis(mundo, jogadorId, comandos) {
  return comandos.map((cmd) => {
    const c = { ...cmd, por: jogadorId };
    const regra = REGRAS[c.tipo];
    const erro = regra ? regra.valida(mundo, c) : 'comando desconhecido';
    return { comando: c, habilitado: !erro, motivo: erro ?? null };
  });
}

// Nove "Pipo plantou trigo" seguidos viram "Pipo plantou 9x trigo". O mural
// e para ler o dia da familia, nao para contar cliques.
const AGRUPAVEIS = { PLANTOU: 'plantou', COLHEU: 'colheu', CUIDOU: 'cuidou de' };
export function agruparFeed(mundo) {
  const out = [];
  for (const l of mundo.feed) {
    if (l.tipo === 'AJUDOU') continue; // a linha seguinte (cuidou/colheu) ja diz onde
    const ult = out[out.length - 1];
    const mesmoBloco = ult && ult.tipo === l.tipo && ult.ator === l.ator && AGRUPAVEIS[l.tipo]
      && ult.ref?.herdade && ult.ref.herdade === l.ref?.herdade;
    if (!mesmoBloco) { out.push({ ...l, itens: [l] }); continue; }
    ult.itens.push(l);
    ult.seq = l.seq; ult.tick = l.tick;
    ult.comuns = somaComuns(ult.comuns, l.comuns);
    ult.texto = textoAgrupado(mundo, ult);
  }
  return out;
}

function textoAgrupado(mundo, l) {
  const quem = mundo.jogadores[l.ator]?.nome ?? 'Alguem';
  const onde = mundo.herdades[l.ref.herdade]?.nome ?? 'a horta';
  const porCultura = {};
  for (const i of l.itens) {
    const c = i.ref?.cultura;
    if (c) porCultura[c] = (porCultura[c] ?? 0) + (l.tipo === 'COLHEU' ? (i.ref.quantidade ?? 1) : 1);
  }
  const partes = Object.entries(porCultura).map(([c, n]) => `${n}x ${nomeDe(c).toLowerCase()}`);
  const coisa = partes.length ? partes.join(' e ') : `${l.itens.length} canteiros`;
  return `${quem} ${AGRUPAVEIS[l.tipo]} ${coisa} em ${onde}.`;
}

const somaComuns = (a, b) => {
  if (!a && !b) return undefined;
  const r = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b ?? {})) r[k] = (r[k] ?? 0) + v;
  return r;
};

// So o que o mundo disse na ULTIMA virada: presagio velho e noticia velha.
function presagiosDoDia(mundo) {
  const lista = mundo.destino.presagios;
  if (!lista.length) return [];
  const ultimoTick = lista[lista.length - 1].tick;
  const vistos = new Set();
  // Humor da vila e vivo: se a familia ja se acertou, o "emburrado" da manha caducou.
  const aindaVale = (p) => (p.chave !== 'discordia' || mundo.comuns.harmonia <= LIMIARES.harmoniaBaixa)
    && (p.chave !== 'festa' || mundo.comuns.harmonia >= LIMIARES.harmoniaAlta);
  return lista.filter((p) => p.tick === ultimoTick && aindaVale(p) && !vistos.has(p.chave) && vistos.add(p.chave)).reverse();
}
