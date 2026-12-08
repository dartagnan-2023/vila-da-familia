import { CONFIG, FEIRA, MUTIRAO } from './conteudo.js';
import { limita } from './mundo.js';
import { gerarEncomenda, metaDaSemana, cumpriramACota } from './regras.js';
import { diaDaSemana } from './tempo.js';

// ---------------------------------------------------------------------------
// O reducer. Evento -> mutacao do mundo. Unico lugar do motor que altera estado.
// Todo evento pode carregar `comuns` (deltas): e assim que uma acao individual
// entra automaticamente na conta coletiva da vila.
// ---------------------------------------------------------------------------

const j = (mundo, id) => mundo.jogadores[id];
const h = (mundo, id) => mundo.herdades[id];

function xp(mundo, id, n) {
  const p = j(mundo, id);
  if (!p || !n) return;
  // A Biblioteca da vila: todo XP de todo mundo rende 30% a mais. Quase toda
  // acao vale 1 ou 2 XP — arredondar na hora comeria o bonus inteiro, entao o
  // troco fica guardado e entra no proximo. Mesma conta em toda maquina.
  if (mundo.vila.concluidas.includes('estudo')) {
    const bruto = n * 1.3 + (p.xpResto ?? 0);
    n = Math.floor(bruto);
    p.xpResto = Math.round((bruto - n) * 1000) / 1000;
  }
  p.xp = (p.xp ?? 0) + n;
}

// Contadores do dia (missoes). Jogadores de vilas antigas podem nao ter `hoje`.
function conta(mundo, id, chave) {
  const p = j(mundo, id);
  if (!p) return;
  p.hoje ??= {};
  p.hoje[chave] = (p.hoje[chave] ?? 0) + 1;
  p.missoesFeitas ??= [];
  // A mesma acao que conta pra missao do dia conta pra Feira da Vila.
  const meta = mundo.vila?.meta;
  if (meta && !meta.concluida && meta.chave === chave) {
    meta.feito[id] = (meta.feito[id] ?? 0) + 1;
  }
}

function creditaReputacao(mundo, de, para, n) {
  const a = j(mundo, de), b = j(mundo, para);
  if (!a || !b || de === para) return;
  a.reputacao[para] = (a.reputacao[para] ?? 0) + n;
  b.reputacao[de] = (b.reputacao[de] ?? 0) + n;
}

/** Jogadores de versoes anteriores ganham os campos novos na primeira mexida. */
export function garantirJogador(mundo, p) {
  if (!p) return;
  p.xp ??= Object.values(p.feitos ?? {}).reduce((s, n) => s + n, 0) * 2; // o que ja fez vale alguma coisa
  p.descanso ??= { machado: 0, picareta: 0 };
  p.hoje ??= {};
  p.missoesFeitas ??= [];
  p.encomendasGeradas ??= 0;
  p.encomendas ??= [];
  p.vendinha ??= [];
  p.vendinhaSeq ??= 0;
  while (p.encomendas.length < CONFIG.encomendasAbertas) {
    p.encomendas.push(gerarEncomenda(mundo, p, p.encomendasGeradas++));
  }
  const her = h(mundo, p.herdade);
  if (her && !her.producao) her.producao = {};
}

/**
 * Campos novos em vilas antigas, e a virada da Feira.
 *
 * Roda a cada comando, depois que o motor ja acertou `dataDoDia` — entao a
 * semana nova comeca no primeiro toque de segunda, em qualquer aparelho, sem
 * precisar que alguem esteja online na virada.
 */
export function garantirVila(mundo) {
  mundo.vila ??= { obras: {}, concluidas: [], doado: {} };
  mundo.vila.fundo ??= 0;
  mundo.vila.festaAte ??= 0;
  mundo.vila.festaPor ??= [];   // quem pagou a festa que esta rolando
  const meta = metaDaSemana(mundo);
  if (!meta) return;
  if (mundo.vila.meta?.semana !== meta.semana) {
    mundo.vila.meta = { ...meta, feito: {}, concluida: false };
  }
}

/**
 * A Feira fecha sozinha no instante em que a segunda pessoa cumpre a cota.
 *
 * Mutacao pura a partir do mesmo estado: toda maquina que reproduzir o log
 * fecha a feira no mesmo comando, entao o hash continua batendo.
 */
function fecharFeira(mundo, ev) {
  const meta = mundo.vila?.meta;
  if (!meta || meta.concluida) return;
  const gente = cumpriramACota(mundo);
  // Domingo e o dia do perdao: se a semana inteira so apareceu uma pessoa (ou
  // so o Pipo), a feira acontece assim mesmo. Nos outros seis dias ela espera.
  const soZinho = FEIRA.sozinhoDesde && mundo.dataDoDia >= FEIRA.sozinhoDesde && diaDaSemana(mundo) === 0;
  const minimo = soZinho ? 1 : FEIRA.pessoasMin;
  if (gente.length < minimo) return;
  meta.concluida = true;
  mundo.vila.festaAte = (mundo.agora ?? 0) + FEIRA.festaDias * 86400e3;
  // Festa da Feira e da vila inteira: ninguem assina essa.
  mundo.vila.festaPor = [];
  for (const id of gente) {
    const p = j(mundo, id);
    if (p) p.inventario.moedas += FEIRA.premio;
  }
  mundo.comuns.harmonia = limita(mundo.comuns.harmonia + FEIRA.harmonia, 0, CONFIG.comumMax);
  const nomes = gente.map((id) => j(mundo, id)?.nome ?? id).join(' e ');
  const texto = gente.length === 1
    ? `🎪 A Feira da Vila aconteceu, e ${nomes} segurou sozinho. +${FEIRA.premio} G e ${FEIRA.festaDias} dias de festa pra vila. Semana que vem tem outra — é mais bonito em dois.`
    : `🎪 A Feira da Vila aconteceu! ${nomes} fecharam a meta de ${meta.texto}. +${FEIRA.premio} G pra cada um e ${FEIRA.festaDias} dias de festa: tudo cresce mais rápido.`;
  mundo.destino.marcos.push({ tick: mundo.tick, texto });
  mundo.feed.push({ seq: ev.seq, tick: mundo.tick, tipo: 'FEIRA_FECHOU', ator: null, texto, comuns: null, ref: {} });
  while (mundo.feed.length > CONFIG.feedMax) mundo.feed.shift();
}

const REDUCERS = {
  JOGADOR_ENTROU(mundo, ev, d) {
    mundo.jogadores[d.jogador.id] = d.jogador;
    const her = h(mundo, d.jogador.herdade);
    her.dono = d.jogador.id;
    her.nome = d.nomeHerdade;
    garantirJogador(mundo, d.jogador);
  },

  PLANTOU(mundo, ev, d) {
    const her = h(mundo, d.herdade);
    her.tiles[d.tile] = { cultura: d.cultura, progresso: 0, pedidos: d.pedidos ?? [], problema: null, plantadoEm: mundo.agora, plantadoPor: ev.ator };
    j(mundo, d.dono).inventario.moedas -= d.custoSemente;
    j(mundo, ev.ator).feitos.plantios++;
    conta(mundo, ev.ator, 'plantios');
    xp(mundo, ev.ator, d.xp);
  },

  CUIDOU(mundo, ev, d) {
    const t = h(mundo, d.herdade).tiles[d.tile];
    if (t) t.problema = null;
    conta(mundo, ev.ator, 'cuidados');
    xp(mundo, ev.ator, d.xp);
  },

  COLHEU(mundo, ev, d) {
    const her = h(mundo, d.herdade);
    her.tiles[d.tile] = null;
    her.fertilidade = limita(her.fertilidade - d.desgasteSolo, 0, 100);
    const dono = j(mundo, d.dono);
    dono.colheita[d.cultura] = (dono.colheita[d.cultura] ?? 0) + d.quantidade;
    dono.feitos.colheitas++;
    conta(mundo, ev.ator, 'colheitas');
    xp(mundo, d.dono, d.xp);
  },

  VENDEU(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    p.colheita[d.cultura] -= d.quantidade;
    if (p.colheita[d.cultura] <= 0) delete p.colheita[d.cultura];
    p.inventario.moedas += d.moedas;
    conta(mundo, ev.ator, 'vendas');
  },

  SENTIU(mundo, ev, d) {
    (mundo.sentimentos ??= []).push({ seq: ev.seq, tick: ev.tick, quem: ev.ator, emocao: d.emocao, sobre: d.sobre, texto: d.texto });
    while (mundo.sentimentos.length > 200) mundo.sentimentos.shift();
    xp(mundo, ev.ator, d.xp);
  },

  ANUNCIOU(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    p.colheita[d.item] -= d.qtd;
    if (p.colheita[d.item] <= 0) delete p.colheita[d.item];
    p.vendinha.push({ id: d.lote, item: d.item, qtd: d.qtd, preco: d.preco });
    p.vendinhaSeq = Math.max(p.vendinhaSeq ?? 0, d.lote + 1);
    xp(mundo, ev.ator, d.xp);
  },

  RETIROU(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    const i = p.vendinha.findIndex((l) => l.id === d.lote);
    if (i < 0) return;
    const [l] = p.vendinha.splice(i, 1);
    p.colheita[l.item] = (p.colheita[l.item] ?? 0) + l.qtd;
  },

  COMPROU(mundo, ev, d) {
    const quem = j(mundo, ev.ator), de = j(mundo, d.de);
    const i = de.vendinha.findIndex((l) => l.id === d.lote);
    if (i < 0) return;
    const [l] = de.vendinha.splice(i, 1);
    quem.inventario.moedas -= l.preco;
    de.inventario.moedas += l.preco;
    quem.colheita[l.item] = (quem.colheita[l.item] ?? 0) + l.qtd;
    conta(mundo, ev.ator, 'compras');
    conta(mundo, d.de, 'vendas');
    creditaReputacao(mundo, ev.ator, d.de, 1);
    xp(mundo, ev.ator, d.xp);
  },

  FESTA_PATROCINADA(mundo, ev, d) {
    const quem = j(mundo, ev.ator);
    quem.inventario.moedas -= d.preco;
    const agora = mundo.agora ?? 0;
    // Acabou a festa anterior? Entao a lista de quem pagou comeca limpa.
    const base = Math.max(agora, mundo.vila.festaAte ?? 0);
    if ((mundo.vila.festaAte ?? 0) <= agora) mundo.vila.festaPor = [];
    mundo.vila.festaAte = base + d.dias * 86400e3;
    mundo.vila.festaPor ??= [];
    if (!mundo.vila.festaPor.includes(ev.ator)) mundo.vila.festaPor.push(ev.ator);
    conta(mundo, ev.ator, 'festas');
    xp(mundo, ev.ator, d.xp);
  },

  ENFEITOU(mundo, ev, d) {
    const quem = j(mundo, ev.ator);
    quem.inventario.moedas -= d.preco;
    const her = h(mundo, d.herdade);
    // ??= porque as herdades nasceram antes dos enfeites existirem.
    her.enfeites ??= [];
    if (!her.enfeites.includes(d.enfeite)) her.enfeites.push(d.enfeite);
    conta(mundo, ev.ator, 'enfeites');
    xp(mundo, ev.ator, d.xp);
  },
  ADUBOU(mundo, ev, d) {
    const quem = j(mundo, ev.ator);
    quem.inventario.moedas -= d.preco;
    // conta() e tambem a trava do um-por-dia: p.hoje zera na virada do dia.
    conta(mundo, ev.ator, 'adubo');
    xp(mundo, ev.ator, d.xp);
  },

  CORTOU_ARVORE(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    p.inventario.madeira += d.madeira;
    p.feitos.cortes++;
    (p.descanso ??= {}).machado = d.descansaAte ?? 0;
    conta(mundo, ev.ator, 'cortes');
    xp(mundo, ev.ator, d.xp);
  },

  PLANTOU_ARVORE(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    p.inventario.madeira -= d.custoMadeira;
    p.feitos.arvores++;
    conta(mundo, ev.ator, 'arvores');
    xp(mundo, ev.ator, d.xp);
  },

  MINEROU(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    p.inventario.pedra += d.pedra;
    (p.descanso ??= {}).picareta = d.descansaAte ?? 0;
    xp(mundo, ev.ator, d.xp);
  },

  CONSTRUIU(mundo, ev, d) {
    h(mundo, d.herdade).construcoes.push(d.efeito);
    const p = j(mundo, ev.ator);
    for (const [rec, qtd] of Object.entries(d.custo)) p.inventario[rec] -= qtd;
    xp(mundo, ev.ator, d.xp);
  },

  MUTIRAO_FEITO(mundo, ev, d) {
    h(mundo, d.herdade).construcoes.push(d.efeito);
    const quem = j(mundo, ev.ator), dono = j(mundo, d.dono);
    for (const [rec, qtd] of Object.entries(d.materiais)) quem.inventario[rec] -= qtd;
    // O que o dono tinha, a vila pega. O que faltou vira divida — nunca saldo
    // negativo, que trancaria ele fora do jogo no dia em que voltasse.
    dono.inventario.moedas -= d.pago;
    dono.divida = (dono.divida ?? 0) + d.divida;
    mundo.vila.fundo = (mundo.vila.fundo ?? 0) + d.pago;
    xp(mundo, ev.ator, d.xp);
  },

  PRODUZINDO(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    for (const [k, q] of Object.entries(d.entrada)) {
      p.colheita[k] -= q;
      if (p.colheita[k] <= 0) delete p.colheita[k];
    }
    const maq = (h(mundo, d.herdade).producao ??= {});
    const antes = maq[d.maquina];
    // Vila antiga guardava um servico so: vira fila na primeira mexida.
    const fila = antes?.fila ?? (antes ? [{ produto: antes.produto, prontoEm: antes.prontoEm }] : []);
    fila.push({ produto: d.produto, prontoEm: d.prontoEm });
    maq[d.maquina] = { fila };
  },

  PRODUZIU(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    const saiu = d.produtos ?? [d.produto];        // `produto` e a forma antiga
    for (const k of saiu) {
      p.colheita[k] = (p.colheita[k] ?? 0) + 1;
      conta(mundo, ev.ator, 'producoes');
    }
    const her = h(mundo, d.herdade);
    const antes = her.producao?.[d.maquina];
    const fila = antes?.fila ?? (antes ? [{ produto: antes.produto, prontoEm: antes.prontoEm }] : []);
    const resta = fila.slice(saiu.length);          // o que sai e sempre do comeco da fila
    if (resta.length) her.producao[d.maquina] = { fila: resta };
    else delete her.producao[d.maquina];
    xp(mundo, ev.ator, d.xp);
  },

  ENCOMENDA_ENTREGUE(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    for (const [k, q] of Object.entries(d.itens)) {
      p.colheita[k] -= q;
      if (p.colheita[k] <= 0) delete p.colheita[k];
    }
    p.inventario.moedas += d.moedas;
    p.encomendas[d.indice] = d.nova;
    p.encomendasGeradas = (p.encomendasGeradas ?? 0) + 1;
    conta(mundo, ev.ator, 'encomendas');
    // Entregar encomenda por moeda E vender — "Caraca, mas entregar encomendas
    // e vender tambem... Nao errei em nada". Ele tem razao: quem decide o que
    // a palavra quer dizer e quem joga, nao quem escreveu o contador.
    conta(mundo, ev.ator, 'vendas');
    xp(mundo, ev.ator, d.xp);
  },

  CANTEIRO_COMPRADO(mundo, ev, d) {
    h(mundo, d.herdade).tiles.push(null);
    j(mundo, ev.ator).inventario.moedas -= d.preco;
  },

  DEMOLIU(mundo, ev, d) {
    const her = h(mundo, d.herdade);
    her.construcoes = her.construcoes.filter((e) => e !== d.efeito);
    const p = j(mundo, ev.ator);
    for (const [rec, qtd] of Object.entries(d.devolve)) p.inventario[rec] += qtd;
  },

  PRESENTEOU(mundo, ev, d) {
    const de = j(mundo, ev.ator), para = j(mundo, d.para);
    if (d.recurso === 'colheita') {
      de.colheita[d.item] -= d.quantidade;
      if (de.colheita[d.item] <= 0) delete de.colheita[d.item];
      para.colheita[d.item] = (para.colheita[d.item] ?? 0) + d.quantidade;
    } else {
      de.inventario[d.recurso] -= d.quantidade;
      para.inventario[d.recurso] += d.quantidade;
    }
    de.feitos.presentes++;
    creditaReputacao(mundo, ev.ator, d.para, 1);
    xp(mundo, ev.ator, d.xp);
  },

  ABRACOU(mundo, ev, d) {
    const de = j(mundo, ev.ator);
    de.gestos[d.para] = mundo.tick;
    de.feitos.abracos++;
    conta(mundo, ev.ator, 'abracos');
    creditaReputacao(mundo, ev.ator, d.para, 1);
    xp(mundo, ev.ator, d.xp);
  },

  RECADO(mundo, ev, d) {
    conta(mundo, ev.ator, 'recados');
    xp(mundo, ev.ator, d.xp);
  },

  AJUDOU(mundo, ev, d) {
    j(mundo, ev.ator).feitos.ajudas++;
    conta(mundo, ev.ator, 'ajudas');
    creditaReputacao(mundo, ev.ator, d.dono, 2);
    xp(mundo, ev.ator, d.xp);
  },

  DOOU(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    const obra = (mundo.vila.obras[d.obra] ??= { progresso: {} });
    for (const [rec, qtd] of Object.entries(d.recursos)) {
      p.inventario[rec] -= qtd;
      obra.progresso[rec] = (obra.progresso[rec] ?? 0) + qtd;
      mundo.vila.doado[rec] = (mundo.vila.doado[rec] ?? 0) + qtd;
    }
    p.feitos.doacoes++;
    conta(mundo, ev.ator, 'doacoes');
    xp(mundo, ev.ator, d.xp);
  },

  FUNDO_GUARDOU(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    p.inventario.moedas -= d.moedas;
    mundo.vila.fundo = (mundo.vila.fundo ?? 0) + d.moedas;
    xp(mundo, ev.ator, d.xp);
  },

  FUNDO_PEGOU(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    p.inventario.moedas += d.moedas;
    mundo.vila.fundo = (mundo.vila.fundo ?? 0) - d.moedas;
    p.hoje ??= {};
    p.hoje.pegou = (p.hoje.pegou ?? 0) + d.moedas;
  },

  OBRA_CONCLUIDA(mundo, ev, d) {
    mundo.vila.concluidas.push(d.bonus);
    mundo.destino.marcos.push({ tick: ev.tick, texto: ev.texto });
  },

  MISSAO_CUMPRIDA(mundo, ev, d) {
    const p = j(mundo, ev.ator);
    (p.missoesFeitas ??= []).push(d.indice);
    if (d.premio.moedas) p.inventario.moedas += d.premio.moedas;
    xp(mundo, ev.ator, d.xp);
  },

  DIA_PASSOU(mundo, ev, d) {
    mundo.tick = d.tick;
    mundo.ano = d.ano;
    mundo.estacao = d.estacao;
    mundo.diaDaEstacao = d.diaDaEstacao;
    mundo.clima = d.clima;
    // A vila cobra quem deve, um pouco por dia e so do que a pessoa tem na
    // mao. Nunca deixa no zero sem nada: quem volta devendo precisa conseguir
    // plantar no mesmo dia, senao a divida vira muro em vez de historia.
    for (const p of Object.values(mundo.jogadores)) {
      if (!p.divida) continue;
      const sobra = Math.max(0, (p.inventario.moedas ?? 0) - MUTIRAO.cobraPorDia);
      const paga = Math.min(p.divida, sobra, MUTIRAO.cobraPorDia);
      if (paga <= 0) continue;
      p.inventario.moedas -= paga;
      p.divida -= paga;
      mundo.vila.fundo = (mundo.vila.fundo ?? 0) + paga;
    }
  },

  CHUVA_MOLHOU(mundo, ev, d) {
    // Chuva do dia: resolve toda sede pendente e marca ate quando chove.
    mundo.chuvaAte = d.ate;
    for (const her of Object.values(mundo.herdades)) {
      for (const t of her.tiles) if (t && t.problema === 'sede') t.problema = null;
    }
  },

  SOLO_MUDOU(mundo, ev, d) {
    const her = h(mundo, d.herdade);
    her.fertilidade = limita(her.fertilidade + (d.fertilidade ?? 0), 0, 100);
    her.poluicao = limita(her.poluicao + (d.poluicao ?? 0), 0, 100);
  },

  // Virada do dia: zera os contadores das missoes. (Energia e legado.)
  ENERGIA_RENOVADA(mundo, ev, d) {
    for (const id of Object.keys(d.energias)) {
      const p = j(mundo, id);
      if (!p) continue;
      p.energia = p.energiaMax = CONFIG.energiaMax;
      for (const k of Object.keys(p.hoje ?? {})) p.hoje[k] = 0;
      p.missoesFeitas = [];
    }
  },

  DESTINO(mundo, ev, d) {
    mundo.destino.presagios.push({ tick: ev.tick, chave: d.chave, texto: ev.texto });
    if (mundo.destino.presagios.length > 50) mundo.destino.presagios.shift();
    if (d.pragaEm) {
      for (const her of Object.values(mundo.herdades)) {
        her.tiles = her.tiles.map((t) => (t && d.pragaEm.includes(t.cultura) ? null : t));
      }
    }
  },

  // Legado: eventos de versoes anteriores que ainda podem estar no log.
  REGOU() {},
  CRESCEU() {},
};

export function aplicar(mundo, ev) {
  if (ev.comuns) {
    for (const [k, delta] of Object.entries(ev.comuns)) {
      mundo.comuns[k] = limita((mundo.comuns[k] ?? 0) + delta, 0, CONFIG.comumMax);
    }
  }
  const fn = REDUCERS[ev.tipo];
  if (!fn) throw new Error(`evento sem reducer: ${ev.tipo}`);
  fn(mundo, ev, ev.dados ?? {});
  // Carimbo de quem deu as caras e quando. O motor nao guarda o log — ele vive
  // na camada de rede — entao este e o unico jeito de uma regra saber que
  // alguem sumiu. Sai do proprio log, igual pra todo mundo que reproduzir.
  if (ev.ator && mundo.jogadores[ev.ator] && mundo.dataDoDia) mundo.jogadores[ev.ator].agiuEm = mundo.dataDoDia;
  fecharFeira(mundo, ev);
}

export function registrarFeed(mundo, ev) {
  const d = ev.dados ?? {};
  // `ref` diz ONDE o ato aconteceu: e o que a tela usa para mandar o boneco ate la.
  const ref = { herdade: d.herdade, tile: d.tile, para: d.para ?? d.dono, cultura: d.cultura, quantidade: d.quantidade, cliente: d.cliente };
  mundo.feed.push({ seq: ev.seq, tick: ev.tick, tipo: ev.tipo, ator: ev.ator, texto: ev.texto, comuns: ev.comuns, ref });
  while (mundo.feed.length > CONFIG.feedMax) mundo.feed.shift();
}
