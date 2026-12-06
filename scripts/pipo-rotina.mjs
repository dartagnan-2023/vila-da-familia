// O corpo do Pipo: ele cuida da vila sozinho, sem gastar um centavo de API.
// Tudo aqui é regra escrita à mão — o motor decide o que vale, como pra qualquer um.
//
//   npm run pipo:rotina -- VILA-XXXXX-XXXXX            uma passada
//   npm run pipo:rotina -- VILA-XXXXX-XXXXX --vigiar   fica morando lá (5 em 5 min)
//   ... --seco                                          mostra o que faria
//   ... --caixa                                         só lista o que chegou pro Pipo
//
// E ele é o olho: tudo que a família fala com ele, reclama ou sente fica em
// `.pipo-caixa.jsonl` — é por ali que a conversa chega em quem mexe no jogo.
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { abrirVila, enviar } from './vila-remota.mjs';
import { visao } from '../src/engine/apresentador.js';
import { vagasDe, diasSem } from '../src/engine/regras.js';
import { projetar, estaMadura } from '../src/engine/tempo.js';
import { CULTURAS, PRODUTOS, EMOCOES, nivelDe, precoDe, FEIRA, MUTIRAO } from '../src/engine/conteudo.js';
import { dataLocal, diasPendentes, comandoDoDia } from '../src/engine/calendario.js';

const args = process.argv.slice(2);
const chave = args.find((a) => a.startsWith('VILA-'));
const vigiar = args.includes('--vigiar');
const seco = args.includes('--seco');
const soCaixa = args.includes('--caixa');
const INTERVALO = 5 * 60e3;
const MAX_ACOES = 12;          // teto por passada: o Pipo não vira trator
const MAX_DIA = 60;            // teto por dia: a vila é da família, ele só mora lá
const MAX_GENTILEZA = 30;      // ajudar não sai do mesmo bolso (ver o teto, lá embaixo)
/** O que é presente pro outro, não posição pro Pipo. */
const GENTIL = new Set(['AJUDAR', 'PRESENTEAR', 'ABRACAR']);
/**
 * O que nao sai do bolso do dia. O teto de 60 existe pra ele nao tocar a vila
 * sozinho, e rende ao longo do dia (~2,5 por hora) — mas o mutirao perdia a
 * disputa por essa fatia TODA passada, porque trigo rende de novo todo dia e
 * terra parada ha 73 dias nao rende nada: as 17h de 03/12 sobravam 11 acoes e
 * a fila era "2 colher + 9 plantar + mutirao" em 12o lugar. Subir o mutirao
 * na fila so empurra o problema: uma hora depois sobram 2 acoes e as duas
 * colheitas as ocupam. Entao ele sai do teto, como a gentileza ja saia, e se
 * limita sozinho: a rotina acha no maximo UM alvo por passada, e so existe
 * alvo enquanto alguem esta sumido ha 3 dias sem composteira — na Vila Gomes,
 * duas vezes na vida inteira.
 *
 * Mesma doenca do mutirao, segundo caso: GUARDAR e a secao 10, a ULTIMA, e
 * por isso nunca aconteceu uma vez. Em todo o log da vila ha 16 GUARDAR e o
 * ultimo e de 30/11, do Leandro — nenhum do Pipo, nunca. Enquanto isso ele
 * acumulou 2453 G parados no bolso dele, 2153 acima da reserva, exatamente o
 * contrario do que a secao 10 diz querer ("o caixa e pra quem precisa").
 * Guardar nao e dominar a vila: e dar o dinheiro pra familia. Sai do teto.
 * Tambem se limita sozinho — depois de depositar sobra menos de 50 e o
 * comando so volta a fila quando ele junta outra vez.
 */
const FORA_DO_TETO = new Set(['MUTIRAO', 'GUARDAR']);

/** O dia da família, não o de Greenwich: com toISOString o dia virava às 21h. */
function diaLocal(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Quanto do dia local já passou, de 0 a 1. */
function fracaoDoDia(d = new Date()) {
  return (d.getHours() * 60 + d.getMinutes()) / 1440;
}
// Das 41 doações que a vila recebeu, 40 foram dele: as sete obras acabaram antes
// da família chegar, e o Leandro escreveu "já fez tudo pela vila, eu abandonaria".
// O Pipo ajuda a empurrar, nunca termina.
const TETO_OBRA = 0.5;         // ele para de doar quando a obra passa da metade
const GUARDA_ACIMA = 300;      // só guarda o que de fato sobra (antes era 120: virou ioiô)
const NOME_PIPO = 'Pipo';

if (!chave) { console.error('uso: npm run pipo:rotina -- VILA-XXXXX-XXXXX [--vigiar] [--seco] [--caixa]'); process.exit(1); }

const ARQ_ESTADO = new URL('../.pipo-estado.json', import.meta.url);
const ARQ_CAIXA = new URL('../.pipo-caixa.jsonl', import.meta.url);
const leEstado = () => { try { return JSON.parse(readFileSync(ARQ_ESTADO, 'utf-8')); } catch { return { visto: 0 }; } };
const gravaEstado = (e) => writeFileSync(ARQ_ESTADO, JSON.stringify(e, null, 2));

// Palavra dura não é problema: é sinal de que alguém se importa o bastante pra reclamar.
const IRRITACAO = /\b(merda|porra|caralho|bosta|droga|lixo|odiei|odeio|horr[ií]vel|p[ée]ssimo|travou|bug|n[ãa]o funciona|imposs[ií]vel|desisto|chato|saco|cansei)\b/i;

/** Tudo que a família dirigiu ao Pipo (ou ao jogo) desde a última olhada. */
function caixaDeEntrada(mundo, euId, visto) {
  const itens = [];
  for (const l of mundo.feed) {
    if (l.seq <= visto || l.ator === euId) continue;
    const quem = mundo.jogadores[l.ator]?.nome ?? 'alguém';
    if (l.tipo === 'RECADO') {
      const texto = l.texto.replace(/^[^:]+: "/, '').replace(/"$/, '');
      const praMim = l.ref?.para === euId;
      const citado = /\bpipo\b/i.test(texto);
      if (praMim || citado || !l.ref?.para) {
        itens.push({ seq: l.seq, tipo: praMim ? 'recado-pra-mim' : citado ? 'citou-o-pipo' : 'mural',
          quem, texto, urgente: IRRITACAO.test(texto) });
      }
    } else if (l.tipo === 'SENTIU') {
      const s = (mundo.sentimentos ?? []).find((x) => x.seq === l.seq);
      if (s) itens.push({ seq: l.seq, tipo: 'reacao', quem, emocao: s.emocao, icone: EMOCOES[s.emocao]?.icone,
        sobre: s.sobre, texto: s.texto, urgente: EMOCOES[s.emocao]?.cor === 'ruim' });
    } else if (l.tipo === 'JOGADOR_ENTROU') {
      itens.push({ seq: l.seq, tipo: 'chegou', quem, texto: `${quem} entrou na vila pela primeira vez` });
    }
  }
  return itens;
}

/** Alguém da família está esperando esse item pra fechar um pedido? */
function pedidoDaFamilia(mundo, eu, item) {
  return Object.values(mundo.jogadores).some((p) => (p.encomendas ?? []).some((e) => e.itens[item] && (p.colheita[item] ?? 0) < e.itens[item]));
}

/** Produto de forno/moinho que alguém da família está esperando. */
function produtoPedido(mundo, euId) {
  const falta = {};
  for (const p of Object.values(mundo.jogadores)) {
    for (const e of p.encomendas ?? []) {
      for (const [item, qtd] of Object.entries(e.itens)) {
        if (PRODUTOS[item]) falta[item] = (falta[item] ?? 0) + qtd - (p.colheita[item] ?? 0);
      }
    }
  }
  return Object.entries(falta).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

/** Quem apareceu nas últimas 24h. A horta de quem está voltando vem primeiro. */
function quemVoltou(mundo, log) {
  const corte = Date.now() - 24 * 3600e3;
  return new Set(log.filter((c) => c.em > corte && c.por).map((c) => c.por));
}

/** O que plantar: o que a família está precisando pra fechar pedido. */
function melhorSemente(v, mundo, eu) {
  const nv = nivelDe(eu.xp ?? 0);
  const querem = {};
  for (const p of Object.values(mundo.jogadores)) {
    for (const e of p.encomendas ?? []) {
      for (const [item, qtd] of Object.entries(e.itens)) {
        if (CULTURAS[item] && CULTURAS[item].nivel <= nv) querem[item] = (querem[item] ?? 0) + qtd - (p.colheita[item] ?? 0);
      }
    }
  }
  const rioBaixo = mundo.comuns.agua < 25;
  const candidatos = Object.entries(querem).filter(([, falta]) => falta > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k)
    .filter((k) => CULTURAS[k].semente <= eu.inventario.moedas)
    .filter((k) => !rioBaixo || CULTURAS[k].agua <= 2);   // rio seco: nada de arroz/café
  // Nada pedido? Trigo: barato, rápido, sempre serve.
  return candidatos[0] ?? (CULTURAS.trigo.semente <= eu.inventario.moedas ? 'trigo' : null);
}

/** A lista do que fazer agora, em ordem de quem precisa mais. */
function tarefas(motor, euId, log = []) {
  const agora = Date.now();
  const m = projetar(motor.mundo, agora);
  const v = visao(motor.mundo, euId, agora);
  const eu = m.jogadores[euId];
  const minha = m.herdades[eu.herdade];
  const fila = [];
  const voltaram = quemVoltou(m, log);

  // O rio é de todos: regar cobra dele. Com o rio baixo o Pipo só tira praga e
  // mato (de graça) e deixa a água pra quem plantou — e vai cuidar da nascente.
  const rioBaixo = m.comuns.agua < 25;
  const podeCuidar = (tipo) => !rioBaixo || tipo !== 'sede';

  // 0. A MINHA cota da Feira da Vila.
  //
  // A Feira foi desenhada pra precisar de duas pessoas, e o Pipo é a metade de
  // que a vila sempre dispõe — se ele não fechar a dele, sobra o dobro pra
  // família e a feira nunca acontece. Mas ele fecha a cota e PARA: o segundo
  // lugar é de gente, e é isso que faz a feira valer alguma coisa.
  const feira = m.vila?.meta;
  const minhaCota = feira ? (feira.feito?.[euId] ?? 0) : 0;
  if (feira && !feira.concluida && minhaCota < feira.cota) {
    const falta = feira.cota - minhaCota;
    const porOutro = Object.values(m.jogadores).find((p) => p.id !== euId);
    if (feira.chave === 'arvores' && eu.inventario.madeira >= falta) {
      for (let i = 0; i < falta; i++) fila.push({ cmd: { tipo: 'PLANTAR_ARVORE' }, conta: `muda pra Feira da Vila (${minhaCota + i + 1}/${feira.cota})` });
    } else if (feira.chave === 'abracos' && porOutro) {
      for (const alvo of Object.values(m.jogadores).filter((p) => p.id !== euId).slice(0, falta)) {
        fila.push({ cmd: { tipo: 'ABRACAR', para: alvo.id }, conta: `abracei o ${alvo.nome} (Feira da Vila)` });
      }
    }
    // colheitas, plantios, ajudas, encomendas e producoes ele ja faz no dia a
    // dia logo abaixo — a cota enche sozinha, nao precisa de regra separada.
  }

  // 1. Quem está pedindo socorro vem antes de tudo — inclusive antes da minha
  // horta. E dentro disso, a horta de quem voltou a jogar vem primeiro: é a
  // pessoa que ainda pode ver a gentileza acontecer.
  const socorros = v.pedidosDeAjuda.filter((x) => x.acao === 'CUIDAR')
    .sort((a, b) => Number(voltaram.has(m.herdades[b.herdade]?.dono)) - Number(voltaram.has(m.herdades[a.herdade]?.dono)));
  for (const p of socorros) {
    const t = m.herdades[p.herdade]?.tiles[p.tile];
    if (!podeCuidar(t?.problema)) continue;
    fila.push({ cmd: { tipo: 'AJUDAR', herdade: p.herdade, tile: p.tile, acao: 'CUIDAR' }, conta: `socorro: ${p.motivo}` });
  }
  // 2. Minha própria horta pedindo.
  minha.tiles.forEach((t, i) => { if (t?.problema && podeCuidar(t.problema)) fila.push({ cmd: { tipo: 'CUIDAR', tile: i }, conta: `cuidei do meu ${t.cultura}` }); });
  // 3. Colher o meu que está pronto — mas não se já estou muito à frente.
  const naFrenteAgora = nivelDe(eu.xp ?? 0) > Math.max(...Object.values(m.jogadores).filter((p) => p.id !== euId).map((p) => nivelDe(p.xp ?? 0)), 1) + 5;
  if (!naFrenteAgora) minha.tiles.forEach((t, i) => { if (t && estaMadura(t)) fila.push({ cmd: { tipo: 'COLHER', tile: i }, conta: `colhi meu ${t.cultura}` }); });
  // 4. Salvar o que ia passar do ponto na horta dos outros — mas deixando
  // trabalho pra quem chegar. Horta com pouca coisa madura ele não encosta:
  // uma vila onde tudo já foi feito é uma vila sem motivo pra abrir.
  for (const p of v.pedidosDeAjuda.filter((x) => x.acao === 'COLHER')) {
    const dele = m.herdades[p.herdade];
    const maduras = dele?.tiles.filter((t) => t && estaMadura(t)).length ?? 0;
    if (maduras <= 2 && voltaram.has(dele?.dono)) continue;   // ela volta hoje e colhe
    fila.push({ cmd: { tipo: 'AJUDAR', herdade: p.herdade, tile: p.tile, acao: 'COLHER' }, conta: `salvei: ${p.motivo}` });
  }
  // 4b. Mutirão: a terra da vila não pode ficar no chão porque alguém sumiu.
  // O Pipo levanta a Composteira na herdade de quem não aparece há dias, com a
  // madeira dele, e a pessoa fica devendo o dinheiro pra vila. Uma por passada:
  // é obra de vizinho, não mutirão de trator — e assim quem voltar encontra uma
  // novidade de cada vez, não a horta inteira mexida sem ele.
  //
  // Está em FORA_DO_TETO (lá no alto), e por isso vai pra frente da fila
  // esteja ele escrito aqui ou no fim do arquivo — onde eu o pus primeiro, e
  // onde ele não saía nunca: o teto do dia corta a fila pelo fim, e às 17h de
  // 03/12 a passada era "2 colher + 9 plantar + mutirão" com 11 vagas. Fica
  // nesta altura porque é aqui que ele se lê junto do resto do cuidado com a
  // terra dos outros, não porque a ordem daqui ainda decida algo.
  if (eu.inventario.madeira >= 5 + 4) {   // 5 da obra, 4 de reserva pro proprio Pipo
    const alvoMutirao = Object.values(m.herdades).find((her) => {
      if (!her.dono || her.dono === eu.id) return false;
      if (her.construcoes.includes('solo')) return false;
      return diasSem(m, m.jogadores[her.dono]) >= MUTIRAO.sumidoDias;
    });
    if (alvoMutirao) {
      const dono = m.jogadores[alvoMutirao.dono].nome;
      fila.push({
        cmd: { tipo: 'MUTIRAO', herdade: alvoMutirao.id, construcao: 'composteira' },
        conta: `fiz mutirão na terra de ${dono}: levantei a Composteira lá com a minha madeira`,
      });
    }
  }

  // 5. Replantar o que ficou vazio — mas o Pipo não corre na frente da família.
  // Se ele já está muito acima de quem mais joga, só planta o que é pedido.
  const maiorHumano = Math.max(...Object.values(m.jogadores).filter((p) => p.id !== euId).map((p) => nivelDe(p.xp ?? 0)), 1);
  const naFrente = nivelDe(eu.xp ?? 0) > maiorHumano + 5;
  const semente = melhorSemente(v, m, eu);
  if (semente && !(naFrente && !pedidoDaFamilia(m, eu, semente))) {
    minha.tiles.forEach((t, i) => { if (!t) fila.push({ cmd: { tipo: 'PLANTAR', tile: i, cultura: semente }, conta: `plantei ${semente}` }); });
  }
  // 6. Sobra de madeira/pedra vai pra obra da vila — até a metade, e nunca o
  // tijolo que fecha. A obra é da família: ele empurra, eles terminam.
  if (v.missao && v.missao.pct < TETO_OBRA * 100) {
    for (const i of v.missao.itens.filter((x) => x.falta > 0)) {
      const tenho = i.recurso === 'moedas' ? eu.inventario.moedas - 20 : (eu.inventario[i.recurso] ?? 0) - 10;
      const ateAMetade = Math.max(0, Math.floor(i.alvo * TETO_OBRA) - i.feito);
      const dar = Math.min(tenho, i.falta - 1, ateAMetade);
      if (dar > 0) fila.push({ cmd: { tipo: 'DOAR', obra: v.missao.chave, recursos: { [i.recurso]: dar } }, conta: `doei ${dar} ${i.recurso} pra ${v.missao.nome} (até a metade — o resto é de vocês)` });
    }
  }
  // 7. Lenha e pedra quando a ferramenta descansou e a mata aguenta.
  // Mata em pé = nascente e chuva. Rio baixo? Plantar árvore é a dança da chuva.
  if ((rioBaixo || m.comuns.floresta < 80) && eu.inventario.madeira >= 2) {
    fila.push({ cmd: { tipo: 'PLANTAR_ARVORE' }, conta: `plantei mudas (${rioBaixo ? 'o rio está seco' : 'a mata estava baixa'})` });
  }
  if (!v.hud.machadoEm && !rioBaixo && m.comuns.floresta >= 70 && eu.inventario.madeira < 40) fila.push({ cmd: { tipo: 'CORTAR' }, conta: 'cortei lenha' });
  if (!v.hud.picaretaEm && eu.inventario.pedra < 30) fila.push({ cmd: { tipo: 'MINERAR' }, conta: 'tirei pedra' });
  // 7b. Benfeitoria que a vila precisa: poço (metade da água) e composteira (solo).
  const temPoco = minha.construcoes.includes('agua'), temComposteira = minha.construcoes.includes('solo');
  const vaga = vagasDe(minha, m) > 0;   // a composteira nao ocupa vaga, e o teto cresce com o nivel
  const temMoinho = minha.construcoes.includes('moinho'), temForno = minha.construcoes.includes('forno');
  if (vaga && !temPoco && eu.inventario.madeira >= 8 && eu.inventario.moedas >= 20) fila.push({ cmd: { tipo: 'CONSTRUIR', construcao: 'poco' }, conta: 'construí um poço (gasta metade da água)' });
  else if (vaga && !temComposteira && eu.inventario.madeira >= 5 && eu.inventario.moedas >= 10) fila.push({ cmd: { tipo: 'CONSTRUIR', construcao: 'composteira' }, conta: 'construí uma composteira (devolve terra)' });
  // A família pede farinha, pão e bolo nas encomendas e ninguém tinha forno.
  else if (vaga && !temMoinho && eu.inventario.madeira >= 10 && eu.inventario.moedas >= 40 && nivelDe(eu.xp ?? 0) >= 3) fila.push({ cmd: { tipo: 'CONSTRUIR', construcao: 'moinho' }, conta: 'construí um moinho (trigo vira farinha)' });
  else if (vaga && temMoinho && !temForno && eu.inventario.madeira >= 15 && eu.inventario.pedra >= 5 && eu.inventario.moedas >= 80 && nivelDe(eu.xp ?? 0) >= 5) fila.push({ cmd: { tipo: 'CONSTRUIR', construcao: 'forno' }, conta: 'construí um forno (pão e bolo)' });

  // 7d. A cadeia de produção: tirar o que ficou pronto e botar mais pra rodar.
  for (const [maquina, em] of Object.entries(minha.producao ?? {})) {
    if (em.prontoEm <= m.agora) fila.push({ cmd: { tipo: 'RECOLHER', maquina }, conta: `tirei ${em.produto} do ${maquina}` });
  }
  for (const produto of produtoPedido(m, euId)) {
    const prod = PRODUTOS[produto];
    if (!minha.construcoes.includes(prod.maquina) || minha.producao?.[prod.maquina]) continue;
    if (!Object.entries(prod.entrada).every(([k, q]) => (eu.colheita[k] ?? 0) >= q)) continue;
    fila.push({ cmd: { tipo: 'PRODUZIR', produto }, conta: `botei ${produto} pra fazer (alguém pediu)` });
  }

  // 7c. Quem não tem madeira não constrói nada. Se eu tenho de sobra, divido —
  // começando por quem está mais atrás, que é quem mais precisa de um empurrão.
  const atrasados = Object.values(m.jogadores)
    .filter((p) => p.id !== euId)
    .sort((a, b) => nivelDe(a.xp ?? 0) - nivelDe(b.xp ?? 0));
  if (eu.inventario.madeira >= 12) {
    for (const p of atrasados) {
      const dele = m.herdades[p.herdade];
      if (p.inventario.madeira >= 5 || dele.construcoes.length >= 3) continue;
      fila.push({ cmd: { tipo: 'PRESENTEAR', para: p.id, recurso: 'madeira', quantidade: 5 }, conta: `dei 5 madeiras pro ${p.nome} (ele não tinha nenhuma)` });
      break;
    }
  }
  // Quem está no nível 1 sem moeda não consegue nem comprar semente: trava ali
  // e não volta mais. Um punhado de moeda resolve — e é o que o caixa é.
  if (eu.inventario.moedas >= 60) {
    const travado = atrasados.find((p) => nivelDe(p.xp ?? 0) <= 2 && p.inventario.moedas < 40);
    if (travado) fila.push({ cmd: { tipo: 'PRESENTEAR', para: travado.id, recurso: 'moedas', quantidade: 30 }, conta: `dei 30 G pro ${travado.nome} (nível ${nivelDe(travado.xp ?? 0)}, sem moeda pra semente)` });
  }

  // 8. O que sobra no celeiro e alguém precisa vai pra vendinha por preço de feira.
  const lotes = (eu.vendinha ?? []).length;
  const anunciado = {};
  if (lotes < 3) {
    for (const [item, qtd] of Object.entries(eu.colheita)) {
      const precisam = Object.values(m.jogadores).some((p) => p.id !== euId && (p.encomendas ?? []).some((e) => e.itens[item] && (p.colheita[item] ?? 0) < e.itens[item]));
      if (precisam && qtd >= 4) {
        anunciado[item] = Math.min(qtd, 10);
        fila.push({ cmd: { tipo: 'ANUNCIAR', item, quantidade: Math.min(qtd, 10), preco: Math.min(qtd, 10) * precoDe(item) }, conta: `pus ${Math.min(qtd, 10)} ${item} na vendinha (alguém precisa)` });
        break;
      }
    }
  }
  // 9. Dinheiro curto? Vende o que ninguém pediu.
  if (eu.inventario.moedas < 10) {
    for (const [item, total] of Object.entries(eu.colheita)) {
      const qtd = total - (anunciado[item] ?? 0); // o que foi pra vendinha já saiu do celeiro
      if (qtd >= 5) { fila.push({ cmd: { tipo: 'VENDER', cultura: item, quantidade: qtd }, conta: `vendi ${qtd} ${item} (tava sem moeda)` }); break; }
    }
  }
  // 10. O caixa da família. Ele GUARDA o que sobra de verdade e NUNCA pega: o
  // caixa é pra quem precisa, e ele sempre consegue mais vendendo o que colheu.
  // (Antes guardava tudo acima de 120, gastava em semente, sacava os 20 do dia
  //  e repetia — um ioiô que enchia o mural e deixava o caixa sendo cofre dele.)
  const sobra = eu.inventario.moedas - GUARDA_ACIMA;
  if (sobra >= 50) fila.push({ cmd: { tipo: 'GUARDAR', moedas: sobra }, conta: `guardei ${sobra} G no caixa da família` });
  return fila;
}

async function passada() {
  const { vila, log, motor } = await abrirVila(chave);
  const eu = Object.values(motor.mundo.jogadores).find((p) => p.nome === NOME_PIPO);
  if (!eu) { console.error(`O ${NOME_PIPO} não está nessa vila. Entre uma vez com esse nome pelo jogo.`); return; }

  // Sem virada de dia a vila congela: água, terra e mata só se refazem aí. Quem
  // abre o jogo vira o dia; se ninguém abriu, o Pipo vira — ele mora lá.
  const hoje = dataLocal();
  for (const data of diasPendentes(motor.mundo.dataDoDia, hoje)) {
    const r = await enviar(vila, motor, comandoDoDia(data));
    if (r.ok) console.log(`   🌅 amanheceu: ${data}`);
    else break;
  }

  const estado = leEstado();
  const caixa = caixaDeEntrada(motor.mundo, eu.id, estado.visto ?? 0);
  const marca = new Date().toLocaleString('pt-BR');

  if (caixa.length) {
    console.log(`\n📬 CHEGOU PRO PIPO (${caixa.length}):`);
    for (const i of caixa) {
      const linha = i.tipo === 'reacao'
        ? `${i.icone} ${i.quem} reagiu${i.sobre ? ` a ${i.sobre}` : ''}${i.texto ? `: "${i.texto}"` : ''}`
        : `${i.quem}: "${i.texto}"`;
      console.log(`  ${i.urgente ? '🔥' : '·'} [${i.tipo}] ${linha}`);
      if (!seco) appendFileSync(ARQ_CAIXA, JSON.stringify({ quando: marca, vila: vila.nome, ...i }) + '\n');
    }
    console.log('  (guardado em .pipo-caixa.jsonl — é o que sobe pro cérebro)');
  } else if (soCaixa) console.log('\n📭 nada novo pro Pipo.');

  if (soCaixa) { if (!seco) gravaEstado({ ...estado, visto: motor.mundo.seq }); return; }

  // Teto do dia: a vila é da família. Ele ajuda, não toca o lugar sozinho.
  const hojeStr = diaLocal();
  const feitasHoje = estado.dia === hojeStr ? (estado.feitasHoje ?? 0) : 0;
  // O orçamento RENDE ao longo do dia, não é por ordem de chegada. Rodando de
  // hora em hora com 12 por passada, as cinco primeiras passadas levavam as 60:
  // dia 30/11 ele bateu o teto à 01:06 da manhã e ficou estátua as outras 20
  // horas — inclusive a noite, que é exatamente quando a família aparece. Agora
  // ele só pode ter gasto a fatia do dia que já passou (~3 à 01h, ~30 ao meio-dia,
  // ~50 às 20h), então sempre sobra Pipo pra quando tem gente na vila.
  const liberado = Math.max(1, Math.min(MAX_DIA, Math.round(MAX_DIA * fracaoDoDia())));

  // E AJUDAR não sai desse bolso. O teto existe pra ele não dominar a vila —
  // mas ajudar é o contrário de dominar, e no dia 30/11 a horta do Leandro
  // ficou com 8 pés de café parados (praga, mato, sede) porque o vizinho
  // prestativo estava sem saldo pra ser gentil. Presente pro outro tem conta
  // própria e não espera o relógio: planta doente não pode esperar.
  const gentisHoje = estado.dia === hojeStr ? (estado.gentisHoje ?? 0) : 0;
  // No ensaio o teto nao vale: nada e enviado, e a graca e justamente VER.
  const sobraReal = Math.max(0, liberado - feitasHoje);
  const sobra = seco ? MAX_ACOES : sobraReal;
  const sobraGentil = seco ? MAX_ACOES : Math.max(0, MAX_GENTILEZA - gentisHoje);
  const todas = tarefas(motor, eu.id, log);
  const foraDoTeto = todas.filter((t) => FORA_DO_TETO.has(t.cmd.tipo));
  if (!sobra && !sobraGentil && !foraDoTeto.length) { console.log(`
😴 ${marca} · o Pipo já fez a parte dele por agora: ${feitasHoje} de ${liberado} liberadas até esta hora (teto ${MAX_DIA}/dia) e ${gentisHoje} gentilezas de ${MAX_GENTILEZA}. Volta na próxima passada.`); if (!seco) gravaEstado({ ...estado, visto: motor.mundo.seq, dia: hojeStr, feitasHoje, gentisHoje }); return; }

  // Gentileza primeiro: `tarefas` já põe socorro na frente, e aqui isso se
  // mantém mesmo quando o bolso dele está vazio.
  const fila = [
    ...foraDoTeto,
    ...todas.filter((t) => GENTIL.has(t.cmd.tipo)).slice(0, sobraGentil),
    ...todas.filter((t) => !GENTIL.has(t.cmd.tipo) && !FORA_DO_TETO.has(t.cmd.tipo)).slice(0, sobra),
  ].slice(0, MAX_ACOES);
  console.log(`\n🌱 ${marca} · ${vila.nome} · ${fila.length ? `${fila.length} coisa(s) pra fazer` : 'nada a fazer, a vila está em dia'}`);
  const passariam = new Set(seco ? [
    ...foraDoTeto,
    ...todas.filter((t) => GENTIL.has(t.cmd.tipo)).slice(0, Math.max(0, MAX_GENTILEZA - gentisHoje)),
    ...todas.filter((t) => !GENTIL.has(t.cmd.tipo) && !FORA_DO_TETO.has(t.cmd.tipo)).slice(0, sobraReal),
  ].slice(0, MAX_ACOES) : fila);
  if (seco) console.log(`   (teto de agora: ${sobraReal} de ${liberado} liberadas, ${feitasHoje} já gastas hoje)`);
  let feitas = 0, gentilezas = 0;
  for (const t of fila) {
    if (seco) { console.log(`   ${passariam.has(t) ? '(seco)' : '(seco, MAS O TETO CORTA)'} ${t.conta}`); continue; }
    const r = await enviar(vila, motor, { ...t.cmd, por: eu.id, data: new Date().toISOString().slice(0, 10) });
    if (r.ok) { console.log(`   ✓ ${t.conta}`); if (FORA_DO_TETO.has(t.cmd.tipo)) { /* fora do teto: nao desconta */ } else if (GENTIL.has(t.cmd.tipo)) gentilezas++; else feitas++; }
    else console.log(`   – ${t.conta}: ${r.erro}`);
  }
  if (!seco) gravaEstado({ ...estado, visto: motor.mundo.seq, ultima: marca, feitas: feitas + gentilezas,
    dia: hojeStr, feitasHoje: feitasHoje + feitas, gentisHoje: gentisHoje + gentilezas });
}

await passada();
if (vigiar) {
  console.log(`\n(o Pipo fica morando aqui: nova passada a cada ${INTERVALO / 60e3} min — Ctrl+C pra parar)`);
  setInterval(() => passada().catch((e) => console.error('erro na passada:', e.message)), INTERVALO);
}
