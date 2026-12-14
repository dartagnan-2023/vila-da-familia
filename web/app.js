import { Motor } from '../src/engine/motor.js';
import { faixaDePreco } from '../src/engine/regras.js';
import { visao, acoesPossiveis, iconeDe } from '../src/engine/apresentador.js';
import { novaChave, lerChave, extrairChave } from '../src/engine/convite.js';
import { TransporteLocal, Sessao } from '../src/net/transporte.js';
import { TransporteSupabase, criarVila, acharVila } from '../src/net/supabase.js';
import { CULTURAS, CONSTRUCOES, OBRAS, PRODUTOS, PROBLEMAS, EMOCOES, MOMENTOS, nivelDe, nomeDe, precoDe } from '../src/engine/conteudo.js';
import { dataLocal, diasPendentes, comandoDoDia } from '../src/engine/calendario.js';
import { projetar, estaMadura, duracaoCultura, rotuloDuracao } from '../src/engine/tempo.js';
import { VERSAO } from './versao.js';
import { VilaCanvas } from './vila-canvas.js';

// ---------------------------------------------------------------------------
// A tela nova: uma tela so, o mundo e a interface. Celular em pe.
// Esta camada nao conhece regra de jogo: ela pinta `visao()` e manda comandos.
// A tela antiga continua em ../web-classico/.
// ---------------------------------------------------------------------------

const nuvem = await (async () => {
  try {
    const cfg = await import('./config.js');
    if (!cfg.SUPABASE_URL) return null;
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    return createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY);
  } catch (e) {
    console.warn('[vila] sem nuvem, jogando no aparelho:', e.message);
    return null;
  }
})();

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

class TransporteSalvo extends TransporteLocal {
  constructor(chave) { super(JSON.parse(localStorage.getItem(chave) ?? '[]')); this.chaveStorage = chave; }
  async enviar(cmd) { const c = await super.enviar(cmd); localStorage.setItem(this.chaveStorage, JSON.stringify(this.log)); return c; }
}

const app = { motor: null, sessao: null, transporte: null, eu: null, chave: null, vilaId: null, online: false, cultura: 'trigo', conversaCom: null };
window.vila = app;

// Quem faz as encomendas mora na rua. A vendinha e da familia.
const LOJAS = [
  { cliente: 'a Padaria da Esquina', nome: 'Padaria', icone: '🍞' },
  { cliente: 'o Mercadinho', nome: 'Mercado', icone: '🛒' },
  { cliente: 'a Feira de Domingo', nome: 'Feira', icone: '🧺' },
  { cliente: 'a Escola', nome: 'Escola', icone: '🏫' },
  { cliente: 'o Restaurante do Zé', nome: 'Do Zé', icone: '🍲' },
  { cliente: 'a Igreja', nome: 'Igreja', icone: '⛪' },
  { cliente: 'a Pousada', nome: 'Pousada', icone: '🛏️' },
  { cliente: 'a Quermesse', nome: 'Quermesse', icone: '🎪' },
];

// --- vilas neste aparelho ----------------------------------------------------
const vilasSalvas = () => Object.keys(localStorage)
  .filter((k) => k.startsWith('vila:') && k.split(':').length === 2)
  .map((k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } })
  .filter((v) => v && v.chave);
const salvaVila = (v) => localStorage.setItem(`vila:${v.chave}`, JSON.stringify(v));
const chaveDaUrl = () => extrairChave(new URLSearchParams(location.search).get('chave') ?? location.hash);
const linkDeConvite = (chave) => `${location.origin}${location.pathname}?chave=${chave}`;
const mensagemDeConvite = (chave) => `Vem pra nossa vila! 🌳 Abre o link, coloca seu nome e pronto:\n${linkDeConvite(chave)}\n\n(se pedir, a chave é ${chave})`;
const linkWhatsApp = (texto) => `https://wa.me/?text=${encodeURIComponent(texto)}`;

function telaEntrada() {
  const vilas = vilasSalvas();
  // Um aviso do Pipo chega com ?chave=... na URL, e essa chave e a da MINHA
  // vila — nao um convite. A tela lia qualquer chave na URL como convite e
  // pedia nome de novo: "sou levado pra essa tela, como se fosse pra eu criar
  // um user novo (inclusive foi esse o problema que me fez criar o usuario
  // lelecs)" (Leandro, 07/12). Convite so e convite se eu ainda nao tiver
  // gente nessa vila — e, se tiver, a lista "Voltar pra vila" volta a
  // aparecer em vez de sumir atras do convite.
  const naUrl = chaveDaUrl();
  const convite = naUrl && !vilas.some((v) => v.chave === naUrl) ? naUrl : null;
  $('entrada').hidden = false;
  $('entrada').innerHTML = `
  <div class="caixa">
    <h1>🌳 Vila Raízes</h1>
    <p class="sub">${nuvem ? 'a vila da família, entre casas' : 'só neste aparelho'}</p>
    ${vilas.length && !convite ? `<h3 style="margin:0 0 6px;font-family:'Baloo 2'">Voltar pra vila</h3>
      <div class="lista" style="margin-bottom:14px">${vilas.map((v) => `<button class="item" data-acao="abrir-vila" data-chave="${esc(v.chave)}"><span class="ic">🏡</span><span class="txt"><b>${esc(v.nome)}</b>${esc(v.chave)}</span>›</button>`).join('')}</div>` : ''}
    <h3 style="margin:0 0 6px;font-family:'Baloo 2'">${convite ? '🔑 Você foi convidado(a)!' : '🔑 Tenho uma chave'}</h3>
    <input class="campo" id="in-chave" placeholder="VILA-XXXXX-XXXXX" value="${esc(convite ?? '')}" ${convite ? 'readonly' : ''} autocapitalize="characters"/>
    <input class="campo" id="in-nome" maxlength="18" placeholder="Seu nome (ex: Vovó Rosa)" autofocus/>
    <button class="btn cheio" data-acao="usar-chave" style="margin-top:4px">Entrar na vila</button>
    <details>
      <summary>Não tenho chave — quero fundar uma vila nova</summary>
      <input class="campo" id="in-vila" placeholder="Nome da vila (ex: Vila Gomes)" style="margin-top:10px"/>
      <button class="btn cheio fraco" data-acao="fundar">Fundar</button>
    </details>
  </div>`;
}

async function fundar(nomeVila, nomeJogador) {
  const chave = novaChave();
  const semente = `${chave}-${Date.now().toString(36)}`;
  const vila = { chave, nome: nomeVila, semente, vilaId: null, eu: null };
  if (nuvem) { try { vila.vilaId = await criarVila(nuvem, { chave, nome: nomeVila, semente }); } catch (e) { return toast(e.message, 'ruim'); } }
  salvaVila(vila);
  await abrirVila(chave, nomeJogador);
}

// Entrar na vila é a coisa mais lenta do jogo: achar a vila, baixar o log
// inteiro (hoje 7.743 comandos, que o servidor entrega de mil em mil — oito
// idas e voltas) e reproduzir o mundo todo. Medido daqui, cabeado: 6,5 s.
//
// E a tela não dizia nada disso. "Cliquei várias vezes na vila e não abria,
// nem dava mensagem de erro." Claro: o botão seguia clicável e cada clique
// chamava abrirVila() de novo, que fecha o transporte e troca o motor — por
// cima da entrada que ainda estava no meio do caminho. Clicar mais atrapalha
// em vez de ajudar, e é exatamente o que qualquer pessoa faz quando a tela
// fica muda. Agora o primeiro clique mostra que está trabalhando e os outros
// pegam carona nele em vez de começarem uma entrada nova.
let entrando = null;
function entradaUnica(rotulo, fn) {
  if (entrando) return entrando;
  const esperando = toast(rotulo, 'demora');
  document.body.classList.add('ocupado');
  entrando = (async () => { try { return await fn(); } finally { esperando.remove(); document.body.classList.remove('ocupado'); entrando = null; } })();
  return entrando;
}

async function usarChave(digitada, nomeJogador) {
  const lida = lerChave(extrairChave(digitada) ?? digitada);
  if (!lida.valida) return toast(lida.erro, 'ruim');
  let vila = vilasSalvas().find((v) => v.chave === lida.chave);
  if (!vila) {
    if (!nuvem) return toast('essa chave não abre nenhuma vila deste aparelho', 'ruim');
    let achada;
    try { achada = await acharVila(nuvem, lida.chave); } catch (e) { return toast(e.message, 'ruim'); }
    if (!achada) return toast('nenhuma vila com essa chave', 'ruim');
    vila = { chave: lida.chave, nome: achada.nome, semente: achada.semente, vilaId: achada.id, eu: null };
    salvaVila(vila);
  }
  await abrirVila(vila.chave, nomeJogador);
}

async function abrirVila(chave, nomeJogador) {
  const vila = vilasSalvas().find((v) => v.chave === chave);
  if (!vila) return toast('vila não encontrada', 'ruim');
  app.transporte?.fechar?.();
  app.chave = chave; app.vilaId = vila.vilaId;
  app.online = Boolean(nuvem && vila.vilaId);
  app.transporte = app.online ? new TransporteSupabase({ client: nuvem, vilaId: vila.vilaId }) : new TransporteSalvo(`vila:log:${chave}`);
  app.motor = Motor.criar({ semente: vila.semente, nome: vila.nome });
  app.eu = vila.eu;
  app.sessao = new Sessao({ motor: app.motor, transporte: app.transporte, jogadorId: app.eu ?? 'convidado', aoAtualizar: (mundo, r) => { pinta(); atualizaConversa(); avisaChegada(r); } });
  try { await app.sessao.sincronizar(); } catch (e) { return toast(`não deu para carregar a vila: ${e.message}`, 'ruim'); }
  await virarDiasPendentes();
  if (sinoLigado()) inscrevePush().catch(() => {});
  const salvo = app.eu && app.motor.mundo.jogadores[app.eu];
  const mesmoNome = (a, b) => a && b && a.trim().toLowerCase() === b.trim().toLowerCase();
  if (nomeJogador && !mesmoNome(salvo?.nome, nomeJogador)) {
    const jaExiste = Object.values(app.motor.mundo.jogadores).find((p) => mesmoNome(p.nome, nomeJogador));
    if (jaExiste) trocarDeFamiliar(jaExiste.id);
    // Vila com gente dentro e um nome que nao bate com ninguem: confere antes
    // de criar pessoa nova. Vila vazia e outra coisa — ai a pessoa e a primeira.
    else if (gentePraEscolher().length) return telaQuemEVoce(chave, nomeJogador);
    else await entrarComoFamiliar(nomeJogador);
  }
  // Aparelho que nao sabe quem e: PERGUNTA. Isto aqui pegava o primeiro da
  // lista calado, o que e pior ainda que criar gente nova — abria a vila com
  // voce fingindo ser outra pessoa.
  if (!app.eu || !app.motor.mundo.jogadores[app.eu]) {
    if (gentePraEscolher().length) return telaQuemEVoce(chave, null);
    return toast('diga seu nome para entrar na vila', 'ruim');
  }
  trocarDeFamiliar(app.eu);
  finalizarEntrada(chave);
}

function finalizarEntrada(chave) {
  localStorage.setItem('vila:ultima', chave);
  $('entrada').hidden = true;
  if (location.search) history.replaceState(null, '', location.pathname);
  pinta();
  guia();
}

/** Pra se reconhecer na lista: nivel e quando a pessoa jogou pela ultima vez.
 *  O nome da herdade nao servia — e o proprio nome de novo. */
function ultimaVezDe(x) {
  const nv = nivelDe(x.xp ?? 0);
  const hoje = app.motor.mundo.dataDoDia;
  if (!x.agiuEm) return `nível ${nv}`;
  if (x.agiuEm === hoje) return `nível ${nv} · jogou hoje`;
  const [a, m, dd] = x.agiuEm.split('-');
  return `nível ${nv} · última vez ${dd}/${m}`;
}

/** Quem da vila da pra assumir: todo mundo menos o Pipo, que e o robo. */
const gentePraEscolher = () => Object.values(app.motor?.mundo?.jogadores ?? {}).filter((x) => x.nome !== 'Pipo');

// "Vamos implementar uma forma de identificar que o usuario e o mesmo, mas
// entrando numa plataforma diferente" (Leandro, 09/12). O aparelho novo nao
// tem como saber quem voce e — mas a VILA sabe, e ela ja esta carregada aqui.
// Entao em vez de adivinhar pelo nome digitado (foi assim que nasceu o
// Lelecs: nome diferente, pessoa nova, sem ninguem perguntar nada), mostra a
// familia e deixa voce se apontar. Criar gente nova vira uma escolha, nao um
// acidente.
let entradaPendente = null;
function telaQuemEVoce(chave, nomeDigitado) {
  entradaPendente = { chave, nome: nomeDigitado };
  const gente = gentePraEscolher();
  $('entrada').hidden = false;
  $('entrada').innerHTML = `
  <div class="caixa">
    <h1>👋 Quem é você?</h1>
    <p class="sub">${esc(app.motor.mundo.nome)} já tem gente dentro. Toque no seu nome — é a mesma horta, de qualquer aparelho.</p>
    <div class="lista" style="margin-bottom:14px">${gente.map((x) => `<button class="item" data-acao="sou-eu" data-id="${esc(x.id)}"><span class="ic">${x.sprite}</span><span class="txt"><b>${esc(x.nome)}</b>${esc(ultimaVezDe(x))}</span>›</button>`).join('')}</div>
    <h3 style="margin:0 0 6px;font-family:'Baloo 2'">Não estou na lista</h3>
    <input class="campo" id="in-novo" maxlength="18" placeholder="Seu nome (ex: Vovó Rosa)" value="${esc(nomeDigitado ?? '')}"/>
    <button class="btn cheio fraco" data-acao="sou-novo">Sou novo(a) aqui — criar minha horta</button>
    <p class="mini" style="margin-top:10px">Criar aqui faz uma pessoa NOVA na vila, com herdade vazia. Se você já joga, seu nome está na lista acima.</p>
  </div>`;
}

let virando = null;
async function virarDiasPendentes() {
  if (!app.sessao || virando) return virando;
  virando = (async () => {
    const hoje = dataLocal();
    if (!app.motor.mundo.dataDoDia && app.motor.mundo.jogadores[app.eu]) await app.sessao.executar({ tipo: 'ACORDAR', data: hoje });
    const datas = diasPendentes(app.motor.mundo.dataDoDia, hoje);
    for (const data of datas) { const r = await app.sessao.executar(comandoDoDia(data)); if (!r.ok) break; }
    if (datas.length) toast(datas.length === 1 ? '🌅 amanheceu na vila' : `🌅 passaram ${datas.length} dias na vila`);
    if (datas.length >= 2) setTimeout(() => pipoPergunta('voltou', 'voltar depois de uns dias'), 5000);
  })().finally(() => { virando = null; });
  return virando;
}
setInterval(() => { if (!document.hidden) virarDiasPendentes(); }, 60000);
setInterval(() => { if (!document.hidden && app.eu && !document.querySelector('.veu')) pinta(); }, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) virarDiasPendentes(); });

async function entrarComoFamiliar(nome) {
  const id = `${nome.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${Math.random().toString(36).slice(2, 6)}`;
  app.sessao.jogadorId = id;
  const r = await app.sessao.executar({ tipo: 'ENTRAR', por: id, nome, nomeHerdade: `Herdade ${nome}`, data: dataLocal() });
  if (!r.ok) return toast(r.erro, 'ruim');
  trocarDeFamiliar(id);
}
function trocarDeFamiliar(id) {
  app.eu = id; app.sessao.jogadorId = id;
  const vila = vilasSalvas().find((v) => v.chave === app.chave);
  if (vila) salvaVila({ ...vila, eu: id });
}

// --- render -------------------------------------------------------------------
const v_ = () => visao(app.motor.mundo, app.eu, Date.now());
const mundoAgora = () => projetar(app.motor.mundo, Date.now());
const nomeCurto = (h) => (h?.nome ?? '').replace(/^Herdade /, '');
const min = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 60 ? `${Math.ceil(s / 60)} min` : `${s}s`; };

function canteiroMeu(c) {
  if (c.vazio) return `<button class="canteiro vazio" data-acao="canteiro" data-tile="${c.i}" aria-label="canteiro vazio: plantar"></button>`;
  const cls = c.pronto ? 'pronto' : 'crescendo';
  return `<button class="canteiro ${cls}" data-acao="canteiro" data-tile="${c.i}" aria-label="${esc(c.nome)}: ${esc(c.rotulo)}">
    ${c.pronto ? c.icone : c.progresso < 40 ? '🌱' : '🌿'}
    ${c.problema ? `<span class="pede">${c.problemaIcone}</span>` : c.pronto ? '' : `<span class="tempo">${c.prontaEm ? min(c.prontaEm - app.motor.mundo.agora) : ''}</span><span class="barra"><i style="--p:${c.progresso}%"></i></span>`}
  </button>`;
}
function canteiroOutro(t, i, herdade, pede = false) {
  if (!t) return `<span class="canteiro vazio"></span>`;
  const pronto = estaMadura(t);
  const brilha = t.problema || pede; // madura ha pouco nao brilha: e do dono
  const p = Math.min(100, Math.round((t.progresso / duracaoCultura(t.cultura)) * 100));
  const c = CULTURAS[t.cultura];
  return `<button class="canteiro ${brilha ? 'pronto' : 'crescendo'}" data-acao="ajudar" data-herdade="${herdade}" data-tile="${i}" data-sub="${pronto ? 'COLHER' : 'CUIDAR'}" aria-label="${esc(c.nome)}">
    ${pronto ? iconeDe(t.cultura) : p < 40 ? '🌱' : '🌿'}
    ${t.problema ? `<span class="pede">${PROBLEMAS[t.problema].icone}</span>` : pronto ? '' : `<span class="barra"><i style="--p:${p}%"></i></span>`}
  </button>`;
}

function pendenciasDe(v) {
  const itens = [];
  const m = app.motor.mundo;
  v.minhaHerdade.canteiros.forEach((c) => { if (c.pronto) itens.push({ ic: c.icone, t: `${c.nome} pronto na sua horta`, vai: 'sec-minha' }); });
  v.minhaHerdade.canteiros.forEach((c) => { if (c.problema) itens.push({ ic: c.problemaIcone, t: `Sua ${c.nome.toLowerCase()} pede ${PROBLEMAS[c.problema].nome}`, vai: 'sec-minha' }); });
  v.minhaHerdade.maquinas.forEach((q) => { if (q.pronta) itens.push({ ic: q.produto.icone, t: `${q.produto.nome} pronto no ${q.nome.toLowerCase()}`, vai: 'sec-minha' }); });
  v.encomendas.forEach((e) => { if (e.pronta) itens.push({ ic: '📦', t: `${e.cliente.replace(/^(a|o) /, '')} paga ${e.moedas} 🪙 — você já tem tudo`, vai: 'sec-rua' }); });
  const porPessoa = {};
  v.pedidosDeAjuda.forEach((p) => { porPessoa[p.dono] = (porPessoa[p.dono] ?? 0) + 1; });
  Object.entries(porPessoa).forEach(([id, n]) => itens.push({ ic: '🤝', t: `${m.jogadores[id]?.nome ?? 'alguém'} precisa de você (${n})`, vai: `her-${m.jogadores[id]?.herdade}` }));
  v.missoesDoDia.forEach((x) => { if (x.cumprida && !x.recebida) itens.push({ ic: '🎁', t: `Prêmio de hoje: ${x.texto} — ${x.premioTexto}`, acao: 'cumprir-missao', indice: x.indice }); });
  const porRemetente = {};
  naoLidas().forEach((n) => { const k = n.para ? n.ator : 'todos'; porRemetente[k] = porRemetente[k] ?? { de: n.de, n: 0, para: n.para }; porRemetente[k].n++; });
  Object.entries(porRemetente).forEach(([k, x]) => itens.push({ ic: '💬', t: x.para ? `${x.de} te mandou ${x.n === 1 ? 'uma mensagem' : `${x.n} mensagens`}` : `${x.de} escreveu no mural${x.n > 1 ? ` (${x.n})` : ''}`, conversa: k }));
  v.vendinha.forEach((l) => { if (l.util && !l.minha) itens.push({ ic: '🏪', t: `${l.vendedor} vende ${l.qtd} ${l.nome.toLowerCase()} — fecha um pedido seu`, vendinha: true }); });
  return itens;
}
function naoLidas() {
  const lido = Number(localStorage.getItem(`vila:lido:${app.chave}`) ?? 0);
  return app.motor.mundo.feed.filter((l) => l.tipo === 'RECADO' && l.seq > lido && l.ator !== app.eu && (!l.ref?.para || l.ref.para === app.eu))
    .map((l) => ({ de: app.motor.mundo.jogadores[l.ator]?.nome ?? 'alguém', ator: l.ator, para: l.ref?.para }));
}
const marcaLidas = () => localStorage.setItem(`vila:lido:${app.chave}`, String(app.motor.mundo.seq));

const hojeLocal = () => new Date().toLocaleDateString('sv');  // 'AAAA-MM-DD' no fuso de quem joga

function pinta() {
  if (!app.motor || !app.eu) return;
  const v = v_();
  const m = mundoAgora();
  const h = v.hud;
  const pend = pendenciasDe(v);
  const ajudas = v.pedidosDeAjuda.length;
  const msgs = naoLidas().length;

  $('topo').innerHTML = `
    <div class="nivel" style="--xp:${Math.round((h.xp / h.xpMax) * 100)}%" title="nível ${h.nivel}"><span>${h.nivel}</span></div>
    <button class="pill${h.divida ? ' devendo' : ''}" data-acao="celeiro" title="${h.divida ? `você deve ${h.divida} 🪙 pra vila` : 'celeiro e vendinha'}">🪙 ${h.divida ? `${h.moedas} · −${h.divida}` : h.moedas}</button>
    <button class="redondo empurra" data-acao="familia-config" title="convidar, avisos">👥</button>
    <button class="redondo" data-acao="pendencias" title="o que tem pra fazer">📬${pend.length ? `<b>${pend.length}</b>` : ''}</button>`;

  const mh = v.minhaHerdade;
  const prontosMeus = mh.canteiros.filter((c) => c.pronto), pedemMeus = mh.canteiros.filter((c) => c.problema);
  // A semente escolhida fica "na mão": tocar num canteiro vazio planta ela de
  // novo, sem reabrir a lista. Trocar é um toque no nome dela.
  const semente = v.catalogo.culturas.find((c) => c.chave === app.cultura && c.liberada) ?? v.catalogo.culturas.find((c) => c.liberada);
  app.cultura = semente.chave;
  const meus = mh.canteiros.map(canteiroMeu).join('')
    + mh.construcoes.filter((b) => !mh.maquinas.some((q) => q.maquina === b.chave)).map((b) => `<button class="canteiro maquina" data-acao="benfeitoria" data-chave="${b.chave}" title="${esc(b.texto)}">${b.icone}<span class="tempo">${esc(b.nome.toLowerCase())}</span></button>`).join('')
    + mh.maquinas.map((q) => `<button class="canteiro maquina" data-acao="maquina" data-maquina="${q.maquina}">${q.pronta ? q.produto.icone : q.icone}<span class="tempo">${q.pronta ? 'pronto!' : q.ocupada ? min(q.prontaEm) : q.nome.toLowerCase()}</span>${q.pronta ? '<span class="pede">✨</span>' : ''}</button>`).join('')
    + (mh.proximoCanteiro ? `<button class="canteiro compra" data-acao="comprar-canteiro" data-preco="${mh.proximoCanteiro}">＋ canteiro<br>${mh.proximoCanteiro} 🪙</button>` : '');
  const machado = h.machadoEm > 0, picareta = h.picaretaEm > 0;

  const outros = Object.values(m.herdades).filter((x) => x.dono && x.dono !== app.eu).map((x) => {
    const p = m.jogadores[x.dono];
    const precisa = v.pedidosDeAjuda.filter((p) => p.herdade === x.id).length;
    return `
      <div class="titulo" id="her-${x.id}" style="font-size:16px;margin-top:10px">
        <button data-acao="pessoa" data-quem="${x.dono}" style="display:flex;align-items:center;gap:6px;font:inherit">${p.sprite} ${esc(p.nome)}</button>
        ${precisa ? `<small style="color:var(--orange2)">precisa de você</small>` : '<small>tudo em ordem</small>'}
        ${precisa > 1 ? `<button class="chip acao" data-acao="ajudar-tudo" data-herdade="${x.id}">🤝 ajudar ${precisa}</button>` : `<button class="chip" data-acao="pessoa" data-quem="${x.dono}">❤️ 💬 🎁</button>`}
      </div>
      <div class="fazenda outra">${x.tiles.map((t, i) => canteiroOutro(t, i, x.id, v.pedidosDeAjuda.some((p) => p.herdade === x.id && p.tile === i))).join('')}</div>`;
  }).join('');

  // Bem comum em crise: a vila inteira sente, entao a vila inteira precisa ver.
  const comum = (chave) => v.comuns.find((c) => c.chave === chave).valor;
  // A faixa olha o que a VILA precisa e o que VOCÊ já fez: quem já construiu a
  // composteira não pode continuar lendo "construa uma composteira".
  const tenho = (efeito) => mh.construcoes.some((b) => b.efeito === efeito);
  const quantas = (efeito) => Object.values(m.herdades).filter((h) => h.dono && h.construcoes.includes(efeito)).length;
  const faltam = () => Object.values(m.herdades).filter((h) => h.dono && !h.construcoes.includes('solo')).map((h) => m.jogadores[h.dono]?.nome).filter(Boolean);
  const crises = [];
  if (comum('agua') < 25) crises.push({ icone: '🏜️', acao: tenho('agua') ? 'mata' : 'construir',
    titulo: `O rio secou — ${comum('agua')} de 100`,
    texto: tenho('agua')
      ? 'Regar gasta a água de todos, e teu Poço já corta o teu gasto pela metade. Segure o arroz e o café (bebem 5 e 3) e plante mudas: mata em pé enche o rio.'
      : 'Regar gasta a água de todos. Um Poço na tua horta corta teu gasto pela metade (8 madeira, 20 moedas). E mata em pé enche o rio.',
    botao: tenho('agua') ? 'Plantar mudas' : 'Fazer um poço' });
  // Quem ja tem a composteira e ja cobrou hoje nao tem mais o que fazer aqui:
  // o cartaz cala pra ele e a cobranca segue pelos avisos de quem falta.
  const jaCobrou = localStorage.getItem('vila:cobrei:solo') === hojeLocal();
  // O adubo vem na frente de cobrar os outros: resolve agora, com o que a
  // pessoa tem na mao, em vez de empurrar o problema pra familia. E a conta da
  // composteira agora diz a verdade — o motor da +1 por dia pra vila, nao +3.
  const ad = v.adubo;
  if (comum('solo') < 25 && !(tenho('solo') && jaCobrou && !ad.pode)) crises.push({
    icone: '🪨', acao: ad.pode ? 'adubar' : tenho('solo') ? 'cobrar' : 'construir',
    titulo: `A terra está cansada — ${comum('solo')} de 100`,
    texto: ad.pode
      ? `Um saco de adubo devolve ${ad.pontos} de terra pra vila inteira, na hora. Custa ${ad.preco} 🪙 e é um por pessoa por dia.`
      : tenho('solo')
        ? `Tua Composteira já está devolvendo terra todo dia. Hoje a vila tem ${quantas('solo')} — cada uma vale +1 por dia.${faltam().length ? ` Ainda falta a de: ${faltam().join(', ')}.` : ' Todo mundo tem a sua!'}${ad.motivo ? ` Adubo no Mercado: ${ad.motivo}.` : ''}`
        : 'Colheita demais sem descanso. Uma Composteira devolve 1 de terra por dia pra vila inteira — 5 madeira e 10 moedas, e não ocupa vaga.',
    botao: ad.pode ? `Comprar adubo (${ad.preco} 🪙)` : tenho('solo') ? 'Cobrar a família' : 'Fazer a minha' });
  if (comum('floresta') < 40) crises.push({ icone: '🪵', acao: 'mata', titulo: `A mata está rala — ${comum('floresta')} de 100`,
    texto: 'Sem árvore a chuva some e a enxurrada leva a terra. Uma muda custa 1 madeira e devolve 4 de mata.', botao: 'Plantar mudas' });

  // O chamado. Fica junto das crises porque e exatamente isso: sem ele, o jogo
  // depende da pessoa lembrar sozinha de abrir — e os numeros dizem que ninguem lembra.
  if (podeChamar() && localStorage.getItem('vila:sino:nao') !== '1') {
    crises.push({ icone: '🔔', acao: precisaInstalar() ? 'instalar' : 'sino',
      titulo: 'Deixa o Pipo te avisar',
      texto: 'Ele te chama no celular quando sua encomenda fechar, sua horta parar ou alguém falar com você — mesmo com o jogo fechado. Sem isso, só descobre quem abre o jogo.',
      botao: precisaInstalar() ? 'Ver como' : 'Pode avisar', dispensa: 'sino-nao', classe: 'convite' });
  }

  const obra = v.missao;
  const cenaViva = app.cena?.canvas;
  // Cada pedaco da tela e um bloco; no celular vao em fila, no PC viram telas.
  const blocoHorta = `
    ${crises.length ? crises.map((c) => `<div class="cartaz ${c.classe ?? 'crise'}" data-acao="${c.acao}" role="button"><span class="ic">${c.icone}</span><span class="txt"><b>${esc(c.titulo)}</b>${esc(c.texto)}</span><span class="btn">${esc(c.botao)}</span>${c.dispensa ? `<button class="chip" data-acao="${c.dispensa}" title="agora não">✕</button>` : ''}</div>`).join('') : ''}
    <div class="titulo" id="sec-minha">🏡 Minha horta
      ${prontosMeus.length >= 2 ? `<button class="chip acao" data-acao="colher-tudo">🌾 colher ${prontosMeus.length}</button>` : ''}
      ${prontosMeus.length < 2 && pedemMeus.length >= 2 ? `<button class="chip acao" data-acao="cuidar-tudo">💧 cuidar ${pedemMeus.length}</button>` : ''}
      <button class="chip semente" data-acao="escolher-semente" title="trocar a semente">${semente.icone} ${esc(semente.nome)} ▾</button>
    </div>
    ${mh.canteiros.every((c) => c.vazio) && v.encomendas.length ? (() => { const e = v.encomendas.find((x) => x.itens.some((i) => CULTURAS[i.chave] && CULTURAS[i.chave].nivel <= h.nivel)) ?? v.encomendas[0]; const i = e.itens.find((x) => CULTURAS[x.chave]) ?? e.itens[0]; return `<button class="cartaz" data-acao="loja" data-cliente="${esc(e.cliente)}" style="margin-bottom:8px"><span class="ic">${i.icone}</span><span class="txt"><b>Horta vazia — plante pra alguém</b>${esc(e.cliente.replace(/^(a|o) /, ''))} quer ${i.qtd} ${esc(i.nome.toLowerCase())} e paga ${e.moedas} 🪙. Toque aqui.</span></button>`; })() : ''}
    <div class="fazenda minha">${meus}</div>
    ${prontosMeus.length >= 3 ? `<button class="btn cheio" data-acao="colher-tudo" style="margin-top:10px">🌾 Colher tudo (${prontosMeus.length})</button>` : ''}
    ${pedemMeus.length >= 2 ? `<button class="btn cheio" data-acao="cuidar-tudo" style="margin-top:10px">💧 Cuidar de tudo (${pedemMeus.length})</button>` : ''}
    <div class="ferramentas">
      <button data-acao="mata" class="${machado ? 'desc' : ''}"><span class="ic">🌳</span>Mata<small>${machado ? `machado descansa ${min(h.machadoEm)}` : `tenho ${h.madeira} 🪵`}</small></button>
      <button data-acao="cmd" data-tipo="MINERAR" class="${picareta ? 'desc' : ''}"><span class="ic">⛏️</span>Pedra<small>${picareta ? `descansa ${min(h.picaretaEm)}` : `tenho ${h.pedra}`}</small></button>
      <button data-acao="construir"><span class="ic">🔨</span>Construir<small>${mh.vagas} vaga(s)</small></button>
      <button data-acao="celeiro"><span class="ic">🧺</span>Celeiro<small>${h.colheita.reduce((s, c) => s + c.qtd, 0)} itens</small></button>
    </div>`;

  const blocoRua = `
    <div class="titulo" id="sec-pedidos">📦 Meus pedidos <small>${v.encomendas.filter((e) => e.pronta).length ? 'tem pedido pronto!' : 'entregue e receba'}</small></div>
    <div class="lista" style="margin-bottom:12px">
      ${v.encomendas.map((e) => {
        const falta = e.itens.filter((i) => !i.ok);
        return `<div class="pedido ${e.pronta ? 'pronto' : ''}">
          <div class="pedido-topo">
            <span>${LOJAS.find((l) => l.cliente === e.cliente)?.icone ?? '📦'} ${esc(e.cliente.replace(/^(a|o) /, ''))}</span>
            <b>${e.moedas} 🪙 · ${e.xp} ✨</b>
          </div>
          <div class="pedido-itens">
            ${e.itens.map((i) => `<span class="${i.ok ? 'ok' : ''}">${i.icone} ${i.tenho}/${i.qtd} ${esc(i.nome.toLowerCase())}</span>`).join('')}
          </div>
          ${e.pronta
            ? `<button class="btn cheio" data-acao="entregar" data-indice="${e.indice}" style="margin-top:8px">📦 Entregar e receber ${e.moedas} 🪙</button>`
            : `<button class="btn cheio fraco" data-acao="loja" data-cliente="${esc(e.cliente)}" style="margin-top:8px">Faltam ${falta.map((i) => `${i.qtd - i.tenho} ${i.nome.toLowerCase()}`).join(', ')} — resolver</button>`}
        </div>`;
      }).join('') || '<p class="mini">Nenhum pedido agora.</p>'}
    </div>

    <div class="titulo" id="sec-rua">🛒 Quem quer comprar <small>toque na loja</small></div>
    <div class="rua">
      ${LOJAS.map((l) => {
        const enc = v.encomendas.filter((e) => e.cliente === l.cliente);
        const pronta = enc.some((e) => e.pronta);
        return `<button class="loja ${pronta ? 'pronta' : ''}" data-acao="loja" data-cliente="${esc(l.cliente)}"><span class="ic">${l.icone}</span><span class="nm">${l.nome}</span>${pronta ? '<span class="bilhete">!</span>' : enc.length ? '<span class="bilhete">📋</span>' : ''}</button>`;
      }).join('')}
      <button class="loja" data-acao="celeiro"><span class="ic">🏪</span><span class="nm">Vendinha</span>${v.vendinha.filter((l) => !l.minha).length ? `<span class="bilhete">${v.vendinha.filter((l) => !l.minha).length}</span>` : ''}</button>
    </div>`;

  const blocoFamilia = `
    <div class="titulo" id="sec-familia">👨‍👩‍👧 A família <small>toque pra ajudar</small><button class="chip" data-acao="familia-config">➕ convidar</button></div>
    ${outros || `<div class="cartaz"><span class="ic">🌱</span><span class="txt"><b>Só você por enquanto</b>Manda o convite pra família. Sozinho o jogo é metade.</span><button class="btn" data-acao="familia-config">Convidar</button></div>`}`;

  // O caixa da familia: dinheiro parado de um vira semente do outro. So aparece
  // quando tem o que mostrar — pra quem esta comecando, e mais uma caixa vazia.
  const fd = v.fundo;
  const duro = fd.maisDuro && !fd.maisDuro.eu && fd.maisDuro.moedas < 60 ? fd.maisDuro : null;
  const blocoFundo = (fd.total > 0 || v.hud.moedas >= 150 || duro) ? `
    <div class="titulo" id="sec-fundo">🏦 Caixa da família</div>
    <button class="cartaz" data-acao="fundo"><span class="ic">🏦</span><span class="txt"><b>${fd.total} G no caixa</b>${
      fd.podeHoje > 0 ? `Você pode pegar até ${fd.podeHoje} G hoje.`
      : duro ? `${esc(duro.nome)} está com ${duro.moedas} G. Quem tem sobrando, guarda aqui.`
      : 'Quem tem sobrando guarda; quem está duro pega.'}</span><span class="btn fraco">Abrir</span></button>` : '';

  // A Feira da semana. Entra ANTES da obra porque e ela que sempre tem algo
  // a fazer — obra acaba, feira recomeca toda segunda.
  const f = v.feira;
  const blocoFeira = f ? `
    <div class="titulo" id="sec-feira">🎪 Feira da Vila <small>${f.concluida ? 'fechada essa semana' : 'recomeça toda segunda'}</small></div>
    <button class="cartaz ${f.concluida ? '' : 'convite'}" data-acao="feira"><span class="ic">${f.concluida ? '🎉' : '🎪'}</span><span class="txt"><b>${f.concluida ? 'A feira aconteceu!' : `Esta semana: ${esc(f.texto)}`}</b>${esc(f.chamada)}${f.concluida ? '' : `<span class="barrao"><i style="--p:${Math.min(100, Math.round((f.meuFeito / f.cota) * 100))}%"></i></span>`}</span><span class="btn fraco">${f.concluida ? 'Ver' : 'Abrir'}</span></button>
    ${f.emFesta ? `<p class="mini" style="margin:6px 4px 0">🎉 A vila está em festa — tudo cresce mais rápido por alguns dias.</p>` : ''}` : '';

  // A festa patrocinada fica FORA do bloco da Feira de proposito: a Feira some
  // quando acaba a semana, e o botao de pagar festa nao pode sumir junto.
  const ft = v.festa;
  const quemPagou = ft.por.length === 1 ? `festa d${/^[AEIOU]/i.test(ft.por[0]) ? 'a' : 'o'} ${ft.por[0]}`
    : ft.por.length > 1 ? `festa de ${ft.por.slice(0, -1).join(', ')} e ${ft.por.at(-1)}` : '';
  const cartazFesta = ft.rolando
    ? `<button class="cartaz convite" data-acao="festa"><span class="ic">🎊</span><span class="txt"><b>A vila está em festa — ${ft.diasRestantes} dia(s)</b>${ft.daVila ? 'Veio da Feira da Vila: tudo cresce ' : `${esc(quemPagou)} — tudo cresce `}+${ft.bonusPct}% pra todo mundo.</span><span class="btn fraco">Emendar</span></button>`
    : `<button class="cartaz" data-acao="festa"><span class="ic">🎉</span><span class="txt"><b>Pagar uma festa pra vila</b>A partir de ${v.festa.tamanhos[0].preco} 🪙: todo mundo cresce +${ft.bonusPct}% por dias seguidos, o cenário vira festa e fica teu nome nela.</span><span class="btn fraco">Ver</span></button>`;

  // O enfeite entra depois da festa porque e o mesmo assunto — gastar o que
  // sobrou — mas o contrario dela: a festa acaba em dias, o enfeite fica.
  const en = v.enfeites;
  const proximo = en.lista.find((x) => !x.tenho);
  const cartazEnfeite = en.meus >= en.total
    ? `<button class="cartaz" data-acao="enfeites"><span class="ic">🗿</span><span class="txt"><b>A tua herdade está completa</b>Os ${en.total} enfeites estão todos lá. Ninguém mais na vila tem isso.</span><span class="btn fraco">Ver</span></button>`
    : `<button class="cartaz${proximo && proximo.posso ? ' convite' : ''}" data-acao="enfeites"><span class="ic">${proximo ? proximo.icone : '🌻'}</span><span class="txt"><b>${en.meus ? `Enfeitar a herdade — ${en.meus} de ${en.total}` : 'Enfeitar a tua herdade'}</b>${proximo ? `${esc(proximo.nome)} sai por ${proximo.preco} 🪙${proximo.posso ? ' — dá pra hoje.' : ` — ${esc(proximo.motivo)}.`}` : ''} Não serve pra nada: aparece na tua herdade e todo mundo vê.</span><span class="btn fraco">Ver</span></button>`;
  const blocoObra = `
    ${blocoFeira}
    <div class="titulo" id="sec-festa">🎉 Festa da vila</div>
    ${cartazFesta}
    <div class="titulo" id="sec-enfeites">🌻 Enfeites da herdade</div>
    ${cartazEnfeite}
    <div class="titulo" id="sec-obra">🏗️ Obra da vila</div>
    ${obra ? `<button class="cartaz" data-acao="obra"><span class="ic">${OBRA_ICONE[obra.chave] ?? '🏗️'}</span><span class="txt"><b>${esc(obra.nome)} — ${obra.pct}% pronta</b>${esc(obra.chamada)} Depois: ${esc(obra.texto)}<span class="barrao"><i style="--p:${obra.pct}%"></i></span></span><span class="btn fraco">Doar</span></button>`
      : `<div class="cartaz"><span class="ic">🏆</span><span class="txt"><b>Todas as obras prontas</b>${v.obras.map((o) => o.nome).join(', ')}. Isso é raro.</span></div>`}
    ${v.obras.filter((o) => o.concluida).length ? `<p class="mini" style="margin:6px 4px 0">🏆 Prontas: ${v.obras.filter((o) => o.concluida).map((o) => `${o.nome} (${o.texto.toLowerCase().replace(/\.$/, '')})`).join(' · ')}</p>` : ''}
    ${blocoFundo}`;

  const rodapeVila = `<p class="mini" style="margin:14px 4px 0;text-align:center">${esc(v.vila.nome)} · ${esc(v.vila.estacao)}, dia ${v.vila.dia} · ${v.vila.iconeClima} ${esc(v.vila.rotuloClima)} · 💧${v.comuns.find((c) => c.chave === 'agua').valor} 🌳${v.comuns.find((c) => c.chave === 'floresta').valor} ❤️${v.comuns.find((c) => c.chave === 'harmonia').valor} 🪨${v.comuns.find((c) => c.chave === 'solo').valor}</p>`
    + `<p style="margin:8px 4px 0;text-align:center"><button class="btn fraco" data-acao="adubar" ${v.adubo.pode ? '' : 'disabled'} title="${esc(v.adubo.motivo || 'um saco por pessoa por dia')}">🪣 Adubar a terra · ${v.adubo.preco} 🪙 por +${v.adubo.pontos}${v.adubo.pode ? '' : ` · ${esc(v.adubo.motivo)}`}</button></p>`;
  // O painel do PC.
  //
  // No celular a barra de status cabe numa linha de texto miudo embaixo do mapa
  // e esta de bom tamanho. No PC o mapa e a tela inteira, e aquela mesma linha
  // virava um texto cinza perdido num mar de verde -- "despinguelado, parece uma
  // favela do caramba" (Leandro, 15/12). O problema nao era so o estilo: numeros
  // em fila ("93 100 100 25") escondem o que importa, que e QUAL deles esta em
  // apuros. Aqui cada comum tem barra e cor pelo proprio estado, entao a terra em
  // 25 fica vermelha e salta, em vez de parecer igual a mata em 100.
  const ICONE_COMUM = { agua: '💧', floresta: '🌳', harmonia: '❤️', solo: '🪨' };
  const painelVila = `<div class="painel">
    <div class="painel-tit">${esc(v.vila.nome)}</div>
    <div class="painel-sub">${esc(v.vila.estacao)}, dia ${v.vila.dia} · ${v.vila.iconeClima} ${esc(v.vila.rotuloClima)}</div>
    <div class="comuns">${v.comuns.map((c) => `<div class="comum ${c.estado}">
      <span class="cic">${ICONE_COMUM[c.chave] ?? '•'}</span>
      <span class="cno">${esc(c.rotulo)}</span>
      <span class="cva">${c.valor}</span>
      <span class="cba"><i style="--p:${c.pct}%"></i></span>
    </div>`).join('')}</div>
    <button class="btn fraco painel-btn" data-acao="adubar" ${v.adubo.pode ? '' : 'disabled'} title="${esc(v.adubo.motivo || 'um saco por pessoa por dia')}">🪣 Adubar · ${v.adubo.preco} 🪙 por +${v.adubo.pontos}</button>
    ${v.adubo.pode ? '' : `<p class="painel-pe">${esc(v.adubo.motivo)}</p>`}
  </div>`;

  const blocoFeed = `
    ${v.sentimentos.length ? `<div class="titulo">💗 Como a família está</div>
    <button class="cartaz" data-acao="pipo"><span class="ic">${v.sentimentos[0].icone}</span><span class="txt"><b>${esc(v.sentimentos[0].nome)}${v.sentimentos[0].meu ? ' (você)' : ''} — ${esc(v.sentimentos[0].rotulo.toLowerCase())}</b>${v.sentimentos[0].texto ? `"${esc(v.sentimentos[0].texto)}"` : 'Toque pra dizer como você está.'}</span><span class="btn fraco">Falar</span></button>` : ''}
    <div class="titulo" id="sec-feed">📜 Últimas da vila</div>
    <div class="lista">${v.feed.slice(0, 12).map((l) => `<div class="item" style="padding:8px 12px"><span class="ic" style="font-size:22px">${l.sprite}</span><span class="txt" style="font-size:13px"><b style="font-size:13px">${esc(l.autor)} <span class="mini">· ${esc(l.quando)}</span></b>${esc(l.texto)}${l.impacto ? ` <span class="mini">→ ${esc(l.impacto)}</span>` : ''}</span></div>`).join('')}</div>
    ${rodapeVila}`;

  const meusPendentes = v.minhaHerdade.canteiros.filter((c) => c.pronto || c.problema).length;
  if (desktop()) {
    // PC: o mapa e o jogo. O resto abre por cima, uma tela de cada vez.
    $('mundo').innerHTML = `<div class="palco"><div id="cena"></div>${painelVila}</div>`;
    app.blocos = { horta: ['🏡 Minha horta', blocoHorta + blocoObra], lojas: ['📦 Pedidos e lojas', blocoRua], familia: ['👨‍👩‍👧 A família', blocoFamilia], feed: ['📜 Últimas da vila', blocoFeed] };
    pintaTelaDesk();
    $('rodape').innerHTML = `
      <button class="${app.tela === 'horta' ? 'ativo' : ''}" data-acao="tela" data-tela="horta"><span class="ic">🏡</span>Horta${meusPendentes ? `<b>${meusPendentes}</b>` : ''}</button>
      <button class="${app.tela === 'lojas' ? 'ativo' : ''}" data-acao="tela" data-tela="lojas"><span class="ic">📦</span>Pedidos${v.encomendas.filter((e) => e.pronta).length ? `<b>${v.encomendas.filter((e) => e.pronta).length}</b>` : ''}</button>
      <button class="${app.tela === 'familia' ? 'ativo' : ''}" data-acao="tela" data-tela="familia"><span class="ic">👨‍👩‍👧</span>Família${ajudas ? `<b>${ajudas}</b>` : ''}</button>
      <button data-acao="conversa"><span class="ic">💬</span>Conversa${msgs ? `<b>${msgs}</b>` : ''}</button>
      <button class="${app.tela === 'feed' ? 'ativo' : ''}" data-acao="tela" data-tela="feed"><span class="ic">📜</span>Últimas</button>`;
  } else {
    app.tela = null; $('tela')?.remove();
    $('mundo').innerHTML = `<div class="bloco a">${blocoHorta}</div><div class="bloco b">
      <div class="titulo" id="sec-vila">🗺️ A vila <small>toque em quem quiser visitar</small></div>
      <div id="cena" style="border-radius:18px;overflow:hidden;box-shadow:var(--shadow);background:#8fae5d;line-height:0"></div>
      </div><div class="bloco c">${blocoRua}${blocoFamilia}</div><div class="bloco d">${blocoObra}</div><div class="bloco e">${blocoFeed}</div>`;
    $('rodape').innerHTML = `
      <button data-acao="vai" data-alvo="sec-minha"><span class="ic">🏡</span>Horta${meusPendentes ? `<b>${meusPendentes}</b>` : ''}</button>
      <button data-acao="vai" data-alvo="sec-familia"><span class="ic">👨‍👩‍👧</span>Família${ajudas ? `<b>${ajudas}</b>` : ''}</button>
      <button data-acao="conversa"><span class="ic">💬</span>Conversa${msgs ? `<b>${msgs}</b>` : ''}</button>`;
  }

  if (!app.cena) app.cena = new VilaCanvas($('cena'), { aoClicar: cliqueNoMapa });
  else $('cena').replaceChildren(cenaViva);
  app.cena.atualizar(v, m);
}

const desktop = () => window.matchMedia('(min-width: 960px)').matches;
window.matchMedia('(min-width: 960px)').addEventListener('change', () => { app.tela = null; pinta(); });

// A tela aberta por cima do mapa (so no PC).
function pintaTelaDesk() {
  let el = $('tela');
  if (!app.tela || !app.blocos?.[app.tela]) { el?.remove(); return; }
  const [titulo, html] = app.blocos[app.tela];
  if (!el) { el = document.createElement('div'); el.id = 'tela'; el.className = 'tela'; $('phone').appendChild(el); }
  const rolagem = el.querySelector('.tela-corpo')?.scrollTop ?? 0;
  el.innerHTML = `<div class="tela-caixa"><button class="fechar" data-acao="tela" data-tela="" title="voltar pra vila (Esc)">✕</button><div class="tela-corpo">${html}</div></div>`;
  el.querySelector('.tela-corpo').scrollTop = rolagem;
}

// O mapa devolve o toque traduzido: mesma acao dos botoes.
function cliqueNoMapa(alvo) {
  const m = app.motor.mundo;
  if (alvo.rio) return toast(`💧 rio da vila: ${m.comuns.agua}/100 de água`);
  if (alvo.poco) return folhaObra();
  if (alvo.loja) return alvo.loja === 'vendinha' ? folhaCeleiro() : folhaLoja(alvo.loja);
  const h = m.herdades[alvo.herdade];
  if (!h) return;
  if (!h.dono) return toast('terra livre — manda a chave pra alguém da família');
  if (h.dono === app.eu) { if (desktop()) { app.tela = 'horta'; pinta(); } else $('sec-minha').scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (desktop()) { app.tela = 'familia'; pinta(); }
  const el = $(`her-${h.id}`); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

// --- folhas (uma decisao por vez) --------------------------------------------
const OBRA_ICONE = { ponte: '🌉', praca: '⛲', acude: '💧', escola: '🏫', mercado: '🏛️', festa: '🎉', biblioteca: '📚' };

function folha(html) {
  fecha();
  const veu = document.createElement('div'); veu.className = 'veu';
  veu.innerHTML = `<div class="folha"><button class="fechar" data-acao="fecha" aria-label="fechar">✕</button>${html}</div>`;
  $('phone').appendChild(veu);
  veu.addEventListener('click', (e) => { if (e.target === veu) fecha(); });
  return veu;
}
const fecha = () => { clearInterval(app.relogioConversa); app.relogioConversa = null; document.querySelector('.veu')?.remove(); };

function folhaPlantar(tile) {
  const v = v_();
  const vazios = v.minhaHerdade.canteiros.filter((c) => c.vazio).length;
  const pedem = {};
  for (const e of v.encomendas) for (const i of e.itens) if (!i.ok && CULTURAS[i.chave]) pedem[i.chave] = (pedem[i.chave] ?? '') + `${pedem[i.chave] ? ' · ' : ''}${e.cliente.replace(/^(a|o) /, '')} quer ${i.qtd - i.tenho}`;
  folha(`<h2>O que plantar?</h2><p>A semente escolhida fica na sua mão: depois é só tocar nos canteiros vazios, um atrás do outro. Pra trocar, toque no nome dela lá em cima.</p>
    ${vazios > 1 ? `<button class="btn cheio" data-acao="plantar-tudo" data-cultura="${app.cultura}" style="margin:0 0 12px">${iconeDe(app.cultura)} Plantar ${esc(nomeDe(app.cultura).toLowerCase())} nos ${vazios} vazios</button>` : ''}
    <div class="cartoes tres">${v.catalogo.culturas.map((c) => `<button class="cartao ${c.liberada ? '' : 'bloq'}" data-acao="plantar" data-tile="${tile}" data-cultura="${c.chave}" ${c.liberada ? '' : 'disabled'}>
      <span class="ic">${c.icone}</span><span class="nm">${esc(c.nome)}</span>
      <span class="dt">${c.liberada ? `${c.minutos >= 60 ? `${Math.round(c.minutos / 60)} h` : `${c.minutos} min`} · ${c.semente} 🪙${c.daEstacao ? '' : ' · fora de estação'}` : `🔒 nível ${c.nivel}`}</span>
      ${pedem[c.chave] && c.liberada ? `<span class="dt" style="color:var(--orange2);font-weight:900">📋 ${esc(pedem[c.chave])}</span>` : ''}</button>`).join('')}</div>`);
}

function folhaLoja(cliente) {
  const v = v_();
  const loja = LOJAS.find((l) => l.cliente === cliente);
  const minhas = v.encomendas.filter((e) => e.cliente === cliente);
  folha(`<h2>${loja.icone} ${esc(cliente.replace(/^(a|o) /, ''))}</h2>
    ${minhas.length ? minhas.map((e) => `
      <p style="margin-bottom:6px">Quer:</p>
      <div class="lista">${e.itens.map((i) => `<div class="item"><span class="ic">${i.icone}</span><span class="txt"><b>${i.qtd} ${esc(i.nome.toLowerCase())}</b>você tem ${i.tenho}</span>${i.ok ? '✅' : `<span style="font-weight:900;color:var(--orange2)">faltam ${i.qtd - i.tenho}</span>`}</div>`).join('')}</div>
      <p style="margin-top:10px">Paga <b>${e.moedas} 🪙</b> e ${e.xp} ✨ — 50% a mais que vender na feira.</p>
      ${e.pronta ? `<button class="btn cheio" data-acao="entregar" data-indice="${e.indice}">📦 Entregar e receber ${e.moedas} 🪙</button>`
        : e.itens.filter((i) => !i.ok).map((i) => CULTURAS[i.chave]
          ? (CULTURAS[i.chave].nivel <= v.hud.nivel
            ? `<button class="btn cheio fraco" data-acao="plantar-falta" data-cultura="${i.chave}" data-qtd="${i.qtd - i.tenho}">${i.icone} Plantar ${esc(i.nome.toLowerCase())} agora (${CULTURAS[i.chave].minutos} min)</button>`
            : `<p class="mini">${i.icone} ${esc(i.nome)} abre no nível ${CULTURAS[i.chave].nivel}.</p>`)
          : PRODUTOS[i.chave]
            ? `<button class="btn cheio fraco" data-acao="maquina" data-maquina="${PRODUTOS[i.chave].maquina}">${i.icone} Fazer ${esc(i.nome.toLowerCase())} no ${esc(CONSTRUCOES[PRODUTOS[i.chave].maquina].nome.toLowerCase())}</button>`
            : '').join('')}`).join('<hr style="border:0;border-top:2px solid var(--paper2);margin:14px 0">')
      : `<p>Não tem pedido pra você agora. Quando tiver, aparece um 📋 em cima da loja. Pedido que você já consegue entregar fica amarelo com "!".</p>`}`);
}

function folhaCeleiro() {
  const v = v_();
  const reservado = {};
  for (const e of v.encomendas) for (const i of e.itens) reservado[i.chave] = Math.max(reservado[i.chave] ?? 0, i.qtd);
  folha(`<h2>🏪 Vendinha da família</h2><p>O que os outros puseram à venda. Comprar ajuda a fechar um pedido — e o dinheiro vai pro parente.</p>
    <div class="lista">${v.vendinha.filter((l) => !l.minha).map((l) => `<div class="item ${l.util ? '' : ''}"><span class="ic">${l.icone}</span><span class="txt"><b>${l.qtd} ${esc(l.nome.toLowerCase())}</b>de ${esc(l.vendedor)}${l.util ? ' · <span style="color:var(--good)">fecha um pedido seu</span>' : ''}</span><button class="btn" data-acao="comprar" data-de="${l.de}" data-lote="${l.lote}" ${l.possoPagar ? '' : 'disabled'}>${l.preco} 🪙</button></div>`).join('') || '<p>Nada à venda agora.</p>'}</div>
    ${v.vendinha.some((l) => l.minha) ? `<h3>À venda por você</h3><div class="lista">${v.vendinha.filter((l) => l.minha).map((l) => `<div class="item"><span class="ic">${l.icone}</span><span class="txt"><b>${l.qtd} ${esc(l.nome.toLowerCase())}</b>por ${l.preco} 🪙</span><button class="btn fraco" data-acao="retirar" data-lote="${l.lote}">Tirar</button></div>`).join('')}</div>` : ''}
    <h3>Seu celeiro <span class="mini">· ${v.hud.moedas} 🪙 no bolso</span></h3>
    ${v.hud.divida ? `<p class="aviso-divida">🤝 A vila levantou benfeitoria na sua terra enquanto você não estava. Você deve <b>${v.hud.divida} 🪙</b> pro caixa da família — sai um pouco por dia, do que sobrar. Dá pra jogar normal.</p>` : ''}
    <div class="lista">${v.hud.colheita.map((c) => {
      const guardado = Math.min(c.qtd, reservado[c.cultura] ?? 0);
      const livre = Math.max(0, c.qtd - (reservado[c.cultura] ?? 0));
      // Por que o motivo: estes dois botoes eram os UNICOS do app inteiro que
      // apagavam sem dizer nada (varri a interface toda procurando). Quando os
      // pedidos reservam tudo, "Feira" ficava ate sem o preco -- botao morto,
      // sem preco e sem explicacao parece defeito do jogo. Foi o que aconteceu
      // com o Leandro em 14/12: "estou impedido de fazer farinha, na tela nao
      // me mostra o motivo... so esmaece o botao". Os 2 paes dele estavam
      // inteiros guardados pra Quermesse.
      const motivo = livre ? '' : guardado >= c.qtd
        ? `teus ${c.qtd} ${c.nome.toLowerCase()} estão guardados pra um pedido — entrega o pedido pra liberar`
        : 'nada livre pra vender';
      return `<div class="item duas ${motivo ? 'apagado' : ''}"><span class="ic">${c.icone}</span><span class="txt"><b>${c.qtd} ${esc(c.nome.toLowerCase())}</b>${guardado ? `${guardado} guardado(s) pra um pedido · ` : ''}feira paga ${c.preco} 🪙 cada${motivo ? `<small class="motivo">⛔ ${esc(motivo)}</small>` : ''}</span>
      <span class="acoes"><button class="btn fraco" data-acao="anunciar" data-item="${c.cultura}" ${livre ? '' : 'disabled'} title="${esc(motivo || 'pôr na vendinha da família')}">🏪 Pra família</button><button class="btn fraco" data-acao="vender" data-item="${c.cultura}" data-qtd="${livre}" ${livre ? '' : 'disabled'} title="${esc(motivo || `vender ${livre} na feira`)}">Feira ${livre ? `${livre * c.preco} 🪙` : ''}</button></span></div>`; }).join('') || '<p>Celeiro vazio. Colhe alguma coisa primeiro.</p>'}</div>
    <p class="mini" style="margin-top:10px">Vender pra família põe na vendinha por 1,5× o preço da feira (${v.minhaVendinha.lotes}/${v.minhaVendinha.maximo} lotes). "Feira" vende na hora pelo preço de feira, guardando o que seus pedidos precisam.</p>`);
}

const idDoPipo = () => Object.values(app.motor?.mundo?.jogadores ?? {}).find((p) => p.nome === 'Pipo')?.id ?? null;

/** Os recados desta conversa, do mais velho pro mais novo. */
function recadosDe(para) {
  return app.motor.mundo.feed.filter((l) => l.tipo === 'RECADO' && (para
    ? (l.ator === app.eu && l.ref?.para === para) || (l.ator === para && l.ref?.para === app.eu)
    : !l.ref?.para)).slice(-15);
}

/**
 * Os balões. Fica separado da folha porque o chat se repinta sozinho quando
 * chega recado novo — e repintar a folha inteira apagaria o que a pessoa
 * estivesse digitando.
 */
function baloesHtml(para, quem) {
  const m = app.motor.mundo;
  const conversa = recadosDe(para);
  const baloes = conversa.map((l) => {
    const meu = l.ator === app.eu;
    const texto = l.texto.replace(/^[^:]+: "/, '').replace(/"$/, '');
    return `<div class="balao ${meu ? 'meu' : ''}">${meu ? '' : `<small>${esc(m.jogadores[l.ator]?.nome ?? '')}</small>`}${esc(texto)}</div>`;
  }).join('');
  const vazio = `<p>${para ? `Nenhum recado entre vocês ainda. Só ${esc(quem?.nome ?? '')} vê o que você escrever aqui.` : 'Nada no mural ainda. Todo mundo da vila lê o que for escrito aqui.'}</p>`;
  return (baloes || vazio) + digitandoHtml(para, conversa);
}

/**
 * O "digitando…" do Pipo.
 *
 * Ele responde de verdade, mas leva de segundos a alguns minutos — sem nada na
 * tela, parece que a mensagem caiu no vazio. O balão só aparece enquanto a
 * resposta ainda é esperada; passado o prazo ele diz a verdade em vez de ficar
 * mentindo que alguém está digitando.
 */
function digitandoHtml(para, conversa) {
  const pipo = idDoPipo();
  if (!para || para !== pipo || !app.esperandoPipo) return '';
  const ultima = conversa.at(-1);
  if (ultima?.ator === pipo) { app.esperandoPipo = null; return ''; }
  const esperando = Date.now() - app.esperandoPipo;
  if (esperando < 3 * 60e3) return '<div class="balao digitando"><small>Pipo</small><i></i><i></i><i></i></div>';
  return '<div class="balao aguarde"><small>Pipo</small>tá na roça agora — ele responde quando passar por aqui.</div>';
}

/** Repinta só os balões da conversa aberta, preservando o que está digitado. */
function atualizaConversa() {
  const caixa = $('conversa');
  if (!caixa) return;
  const para = app.conversaCom;
  const quem = para ? v_().familia.find((f) => f.id === para) : null;
  const novo = baloesHtml(para, quem);
  if (caixa.innerHTML === novo) return;
  const coladoEmbaixo = caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 40;
  caixa.innerHTML = novo;
  if (coladoEmbaixo) caixa.scrollTop = caixa.scrollHeight;
  marcaLidas();
}

function folhaConversa(com) {
  const v = v_();
  const m = app.motor.mundo;
  const outros = v.familia.filter((f) => f.id !== app.eu);
  const para = com && outros.some((f) => f.id === com) ? com : null;
  app.conversaCom = para;
  const conversa = recadosDe(para);
  const quem = para ? outros.find((f) => f.id === para) : null;
  const pendentes = naoLidas().filter((n) => (para ? !(n.para && n.ator === para) : !!n.para));
  marcaLidas();
  folha(`<h2>💬 ${para ? `Conversa com ${esc(quem.nome)}` : 'Mural da família'}</h2>
    <div class="quem"><button class="${!para ? 'on' : ''}" data-acao="conversa" data-com="">📣 Todos${pendentes.some((n) => !n.para) ? ' 🔴' : ''}</button>
      ${outros.map((f) => `<button class="${para === f.id ? 'on' : ''}" data-acao="conversa" data-com="${f.id}">${f.sprite} ${esc(f.nome)}${pendentes.some((n) => n.para && n.ator === f.id) ? ' 🔴' : ''}</button>`).join('')}</div>
    <div class="conversa" id="conversa">${baloesHtml(para, quem)}</div>
    <div class="linha"><input id="in-recado" maxlength="280" placeholder="${para ? `Escreve pra ${esc(quem.nome)}…` : 'Fala com todo mundo…'}" autocomplete="off"/><button class="btn" data-acao="recado" data-para="${para ?? ''}">Enviar</button></div>
    ${para ? `<div style="display:flex;gap:8px;margin-top:10px"><button class="btn fraco" data-acao="abracar" data-para="${para}">❤️ Abraço</button><button class="btn fraco" data-acao="presente-lista" data-para="${para}">🎁 Presente</button></div>` : ''}`);
  const c = $('conversa'); if (c) c.scrollTop = c.scrollHeight;
  // O chat vivo: enquanto a folha estiver aberta, os balões se repintam. Sem
  // isso, recado que chegava com a conversa aberta não aparecia — a tela de
  // fora repintava, a folha não.
  clearInterval(app.relogioConversa);
  app.relogioConversa = setInterval(atualizaConversa, 1000);
  pinta();
}

function folhaPessoa(id) {
  const v = v_();
  const f = v.familia.find((x) => x.id === id);
  const m = app.motor.mundo;
  const her = m.herdades[m.jogadores[id]?.herdade];
  const pedidos = v.pedidosDeAjuda.filter((p) => p.dono === id);
  folha(`<h2>${f.sprite} ${esc(f.nome)} <span class="mini">nível ${f.nivel}</span></h2>
    <p>Laço com você: ${esc(f.laco)}.${pedidos.length ? ` Precisa de você em ${pedidos.length} canteiro(s).` : ' A horta está em ordem.'}</p>
    ${pedidos.length > 1 ? `<button class="btn cheio" data-acao="ajudar-tudo" data-herdade="${her.id}" style="margin:0 0 12px">🤝 Ajudar em tudo (${pedidos.length})</button>` : ''}
    <div class="lista">
      <button class="item" data-acao="abracar" data-para="${id}"><span class="ic">❤️</span><span class="txt"><b>Mandar um abraço</b>+1 harmonia pra vila toda</span></button>
      <button class="item" data-acao="conversa" data-com="${id}"><span class="ic">💬</span><span class="txt"><b>Conversar</b>só vocês dois veem</span></button>
      <button class="item" data-acao="presente-lista" data-para="${id}"><span class="ic">🎁</span><span class="txt"><b>Dar um presente</b>do seu celeiro ou madeira</span></button>
    </div>`);
}

function folhaPresente(para) {
  const v = v_();
  const nome = v.familia.find((f) => f.id === para)?.nome ?? '';
  folha(`<h2>🎁 Presente pra ${esc(nome)}</h2><p>Vai direto pro celeiro dela. Cria laço e ela fica sabendo na hora.</p>
    <div class="lista">
      ${v.hud.colheita.map((c) => `<button class="item" data-acao="presentear" data-para="${para}" data-recurso="colheita" data-item="${c.cultura}" data-qtd="${Math.min(c.qtd, 3)}"><span class="ic">${c.icone}</span><span class="txt"><b>${Math.min(c.qtd, 3)} ${esc(c.nome.toLowerCase())}</b>você tem ${c.qtd}</span>›</button>`).join('')}
      ${v.hud.madeira >= 3 ? `<button class="item" data-acao="presentear" data-para="${para}" data-recurso="madeira" data-qtd="3"><span class="ic">🪵</span><span class="txt"><b>3 madeiras</b>você tem ${v.hud.madeira}</span>›</button>` : ''}
      ${v.hud.pedra >= 3 ? `<button class="item" data-acao="presentear" data-para="${para}" data-recurso="pedra" data-qtd="3"><span class="ic">🪨</span><span class="txt"><b>3 pedras</b>você tem ${v.hud.pedra}</span>›</button>` : ''}
    </div>${!v.hud.colheita.length && v.hud.madeira < 3 ? '<p>Nada pra dar agora — colhe ou corta lenha primeiro.</p>' : ''}`);
}

// Onde cada desafio do dia acontece. Sem isto, "Venda 3 vezes" e uma charada:
// a pessoa entrega encomenda, acha que vendeu, e o contador nao mexe.
const ONDE_MISSAO = {
  vendas:     { folha: 'celeiro',  onde: 'no celeiro ou entregando pedido' },
  compras:    { folha: 'celeiro',  onde: 'na vendinha' },
  cortes:     { folha: 'mata',     onde: 'na mata' },
  arvores:    { folha: 'mata',     onde: 'na mata' },
  doacoes:    { folha: 'obra',     onde: 'na obra da vila' },
  recados:    { folha: 'conversa', onde: 'no mural' },
  ajudas:     { vai: 'sec-familia', onde: 'na horta da família' },
  abracos:    { vai: 'sec-familia', onde: 'na família' },
  encomendas: { vai: 'sec-pedidos', onde: 'nos pedidos' },
  plantios:   { vai: 'sec-minha',   onde: 'na tua horta' },
  colheitas:  { vai: 'sec-minha',   onde: 'na tua horta' },
  cuidados:   { vai: 'sec-minha',   onde: 'na tua horta' },
  producoes:  { vai: 'sec-minha',   onde: 'no moinho ou no forno' },
};

function folhaPendencias() {
  const v = v_();
  const itens = pendenciasDe(v);
  const missoes = v.missoesDoDia;
  folha(`<h2>📬 Pra fazer agora</h2><p>Toque num item e ele te leva lá.</p>
    <div class="lista">${itens.map((x, i) => `<button class="item" data-acao="pendencia" data-i="${i}"><span class="ic">${x.ic}</span><span class="txt">${esc(x.t)}</span>›</button>`).join('') || '<p>Tudo feito. Planta mais alguma coisa? 🌱</p>'}</div>
    <h3>Desafios de hoje <span class="mini">· novos à meia-noite</span></h3>
    <div class="lista">${missoes.map((x) => {
      const o = ONDE_MISSAO[x.chave];
      const levavel = o && !x.recebida && !x.cumprida;
      return `<div class="item ${x.recebida ? 'apagado' : ''}" ${levavel ? `data-acao="missao-ir" data-chave="${x.chave}" role="button"` : ''}><span class="ic">${x.recebida ? '✅' : x.cumprida ? '🎁' : '⬜'}</span><span class="txt"><b>${esc(x.texto)}${o && !x.recebida ? ` <span class="mini">· ${esc(o.onde)}</span>` : ''}</b>${x.recebida ? 'feito' : `${x.feito}/${x.meta} · ${esc(x.premioTexto)}`}</span>${x.cumprida && !x.recebida ? `<button class="btn" data-acao="cumprir-missao" data-indice="${x.indice}">Receber</button>` : levavel ? '›' : ''}</div>`;
    }).join('')}</div>`);
  app.pendencias = itens;
}

function folhaObra() {
  const v = v_();
  const m = v.missao;
  if (!m) return folha('<h2>🏆 Obras prontas</h2><p>A família terminou tudo. Isso é raro.</p>');
  folha(`<h2>${OBRA_ICONE[m.chave] ?? '🏗️'} ${esc(m.nome)} — ${m.pct}%</h2><p>${esc(m.texto)} É obra de todo mundo: cada um dá o que tem.</p>
    ${v.fase === 2 ? '<p class="mini" style="margin:-6px 0 10px">🔓 Obras grandes liberadas — a família terminou as quatro primeiras. Estas custam caro de propósito.</p>' : ''}
    <div class="lista">${m.itens.map((i) => { const tenho = i.recurso === 'moedas' ? v.hud.moedas : v.hud[i.recurso] ?? 0; const dar = Math.min(tenho, i.falta); return `<div class="item"><span class="ic">${{ madeira: '🪵', pedra: '🪨', moedas: '🪙' }[i.recurso]}</span><span class="txt"><b>${i.recurso}: ${i.feito}/${i.alvo}</b>${i.falta ? `faltam ${i.falta} · você tem ${tenho}` : 'completo ✅'}</span>${dar > 0 ? `<button class="btn" data-acao="doar" data-obra="${m.chave}" data-recurso="${i.recurso}" data-qtd="${dar}">Doar ${dar}</button>` : ''}</div>`; }).join('')}</div>
    ${v.obras.filter((o) => !o.concluida && o.chave !== m.chave).length ? `<p class="mini" style="margin-top:10px">Depois: ${v.obras.filter((o) => !o.concluida && o.chave !== m.chave).map((o) => `${o.nome} (${o.texto.toLowerCase()})`).join(' · ')}</p>` : ''}`);
}

// O caixa da familia. Sem taxa, sem truque: o que entra sai inteiro. O unico
// freio e o teto do dia, pra ninguem limpar o caixa de uma vez.
// A Feira. O painel mostra PESSOAS, nao um total — porque e disso que ela
// precisa. O Pipo cumpre a cota dele e para; a familia fecha o resto.
// Pagar festa: tres tamanhos porque o ponto e ESCOLHER quanto gastar. O botao
// de cada um fica sempre e diz o motivo quando nao da — mesma regra do pao.
/**
 * O recado pronto do botao "Cobrar a familia".
 *
 * Era um texto fixo mandando fazer Composteira. Em 12/12 as cinco herdades da
 * Vila Gomes ja tinham a sua, e mesmo assim tres pessoas clicaram no botao e
 * mandaram pra vila um conselho sem nada pra fazer — a terra ficou 13 dias
 * presa abaixo do limiar da praga enquanto a familia repassava o aviso errado.
 * Entao o recado agora olha o estado: so cobra composteira de quem realmente
 * falta, e quando todo mundo ja tem, cobra o que de fato levanta a terra.
 */
function recadoDaTerra() {
  const m = app.motor.mundo;
  const semComposteira = Object.values(m.herdades)
    .filter((h) => h.dono && !h.construcoes.includes('solo'))
    .map((h) => m.jogadores[h.dono]?.nome)
    .filter(Boolean);
  const terra = m.comuns.solo;
  if (semComposteira.length) {
    return `A terra da vila tá no chão (${terra} de 100). Falta a Composteira de: ${semComposteira.join(', ')} — 5 madeira e 10 moedas, e não ocupa vaga.`;
  }
  // Todo mundo ja tem a sua: o que sobra e adubo e segurar as culturas pesadas.
  return `A terra da vila tá no chão (${terra} de 100) e composteira todo mundo já tem. O que levanta agora: um saco de adubo no Mercado (100 🪙, +10, um por pessoa por dia) e segurar café, arroz e abóbora — são elas que cansam a terra. Trigo, flor e milho não tiram nada.`;
}

function folhaEnfeites() {
  const v = v_();
  const en = v.enfeites;
  folha(`<h2>🌻 Enfeites da herdade</h2>
    <p>Isto aqui <b>não dá vantagem nenhuma</b> — não cresce mais rápido, não rende mais moeda, não protege de praga. É dinheiro que vira coisa de olhar, na tua herdade, pra vila inteira ver quem pagou.</p>
    <div class="lista">${en.lista.map((e) => `<div class="item ${e.posso || e.tenho ? '' : 'apagado'}"><span class="ic">${e.tenho ? '✅' : e.icone}</span><span class="txt"><b>${esc(e.nome)} — ${e.preco} 🪙</b>${esc(e.texto)}${e.posso ? '' : `<small class="motivo">${e.tenho ? '🏡 ' : '⛔ '}${esc(e.motivo)}</small>`}</span><button class="btn" ${e.posso ? '' : 'disabled'} title="${esc(e.motivo || e.nome)}" data-acao="enfeitar" data-enfeite="${e.chave}">${e.tenho ? 'Posto' : 'Pôr'}</button></div>`).join('')}</div>
    <p class="mini" style="margin-top:10px">${en.meus} de ${en.total} na tua herdade${en.meus < en.total ? ` · faltam ${en.custoDoResto} 🪙 pra completar` : ' · completa'} · cada um soma +${en.harmonia} de harmonia pra vila.</p>`);
}
function folhaFesta() {
  const v = v_();
  const ft = v.festa;
  const quem = ft.por.length ? ft.por.join(', ') : null;
  folha(`<h2>🎉 Festa da vila</h2>
    ${ft.rolando
      ? `<p><b>Tem festa rolando agora</b> — faltam ${ft.diasRestantes} dia(s). ${quem ? `Quem pagou: <b>${esc(quem)}</b>.` : 'Essa veio da Feira da Vila, é de todo mundo.'} Pagar de novo <b>soma</b> os dias, não desperdiça.</p>`
      : '<p>Você banca, a vila inteira aproveita: tudo cresce mais rápido pra todo mundo, o cenário fica de festa e o teu nome fica nela enquanto durar.</p>'}
    <div class="lista">${ft.tamanhos.map((t) => `<div class="item ${t.posso ? '' : 'apagado'}"><span class="ic">${t.icone}</span><span class="txt"><b>${esc(t.nome)} — ${t.preco} 🪙</b>${t.dias} dias de festa · ${esc(t.texto)}${t.posso ? '' : `<small class="motivo">⛔ ${esc(t.motivo)}</small>`}</span><button class="btn" ${t.posso ? '' : 'disabled'} title="${esc(t.motivo || t.nome)}" data-acao="patrocinar" data-tamanho="${t.chave}">Pagar</button></div>`).join('')}</div>
    <p class="mini" style="margin-top:10px">Festa acelera tudo em +${ft.bonusPct}% pra família inteira, inclusive pra quem está dormindo. Dois parentes podem emendar a festa um do outro.</p>`);
}

function folhaFeira() {
  const v = v_();
  const f = v.feira;
  if (!f) return folha('<h2>🎪 Feira da Vila</h2><p>A feira começa na próxima segunda.</p>');
  folha(`<h2>🎪 ${f.concluida ? 'A feira aconteceu!' : 'Feira da Vila'}</h2>
    <p>A meta desta semana é <b>${esc(f.texto)}</b>. Cada um faz a sua cota de <b>${f.cota} ${esc(f.unidade)}</b> — e a feira só acontece quando <b>${f.pessoasMin} pessoas</b> fecharem a delas. Ninguém segura essa sozinho.</p>
    ${f.concluida ? `<p class="mini">Quem cumpriu levou ${f.premio} G e a vila ganhou dias de festa. Segunda-feira abre outra.</p>` : ''}
    <div class="lista">${f.gente.map((p) => `<div class="item ${p.pronto ? '' : 'apagado'}"><span class="ic">${p.pronto ? '✅' : p.sprite}</span><span class="txt"><b>${esc(p.nome)}${p.eu ? ' (você)' : ''}</b>${p.feito}/${p.cota} ${esc(f.unidade)}${p.pronto ? ' · fechou' : ''}</span></div>`).join('')}</div>
    <p class="mini" style="margin-top:10px">${f.pessoas} de ${f.pessoasMin} pessoas prontas · prêmio ${f.premio} G pra cada um que cumprir${f.emFesta ? ' · a vila está em festa agora 🎉' : ''}</p>`);
}

function folhaFundo() {
  const v = v_();
  const f = v.fundo;
  const tenho = v.hud.moedas;
  const guardar = f.passos.filter((n) => n <= tenho);
  const pegar = f.passos.filter((n) => n <= f.podeHoje);
  folha(`<h2>🏦 Caixa da família</h2>
    <p><b style="font-size:26px;font-family:'Baloo 2'">${f.total} G</b><br>Quem tem sobrando guarda aqui. Quem está duro pega. Nada fica pelo caminho.</p>
    <div class="lista" style="margin-bottom:12px">
      ${f.gente.map((p, i) => `<div class="item ${p.eu ? '' : 'apagado'}" style="padding:8px 12px"><span class="ic" style="font-size:22px">${p.sprite}</span><span class="txt" style="font-size:13px"><b style="font-size:13px">${esc(p.nome)}${p.eu ? ' (você)' : ''}</b>${p.moedas} G${i === 0 && p.moedas < 60 ? ' · é quem mais precisa' : p.moedas > 500 ? ' · tá sobrando' : ''}</span></div>`).join('')}
    </div>
    <h3>Guardar <span class="mini">· você tem ${tenho} G</span></h3>
    <div class="linha-botoes">${guardar.map((n) => `<button class="btn" data-acao="guardar" data-qtd="${n}">+${n} G</button>`).join('') || '<span class="mini">Você não tem moeda sobrando agora.</span>'}</div>
    <h3 style="margin-top:14px">Pegar <span class="mini">· até ${f.tetoPorDia} G por dia${f.jaPegou ? `, já pegou ${f.jaPegou}` : ''}</span></h3>
    <div class="linha-botoes">${f.total === 0 ? '<span class="mini">O caixa está vazio.</span>'
      : f.podeHoje === 0 ? '<span class="mini">Você já pegou o do dia. Amanhã tem mais.</span>'
      : pegar.concat(pegar.includes(f.podeHoje) ? [] : [f.podeHoje]).map((n) => `<button class="btn" data-acao="pegar" data-qtd="${n}">−${n} G</button>`).join('')}</div>`);
}

function folhaConstruir() {
  const v = v_();
  folha(`<h2>🔨 Construir na horta</h2><p>${v.minhaHerdade.vagas} de ${v.minhaHerdade.vagasTotal} vaga(s) livre(s). Você ganha mais uma vaga nos níveis 10, 20 e 30. Cada benfeitoria muda alguma coisa pra você ou pros vizinhos.</p>
    <div class="lista">${v.catalogo.construcoes.map((b) => {
      const [r] = acoesPossiveis(app.motor.mundo, app.eu, [{ tipo: 'CONSTRUIR', construcao: b.chave }]);
      const tem = v.minhaHerdade.construcoes.some((c) => c.chave === b.chave);
      return `<div class="item ${r.habilitado ? '' : 'apagado'}"><span class="ic">${b.icone}</span><span class="txt"><b>${esc(b.nome)} ${tem ? '✅' : b.liberada ? '' : `🔒 nível ${b.nivel}`}</b>${esc(b.texto)}<br><span class="mini">${Object.entries(b.custo).map(([k, q]) => `${q} ${k}`).join(' · ')}${r.habilitado ? '' : ` · ${esc(r.motivo)}`}</span></span>${r.habilitado ? `<button class="btn" data-acao="cmd" data-tipo="CONSTRUIR" data-construcao="${b.chave}">Fazer</button>` : ''}</div>`;
    }).join('')}</div>`);
}

// A mata e de todos: aqui se tira lenha e se repoe. O numero grande e o da vila.
function folhaMata() {
  const v = v_();
  const mata = v.comuns.find((c) => c.chave === 'floresta');
  const h = v.hud;
  const [corte] = acoesPossiveis(app.motor.mundo, app.eu, [{ tipo: 'CORTAR' }]);
  const [muda] = acoesPossiveis(app.motor.mundo, app.eu, [{ tipo: 'PLANTAR_ARVORE' }]);
  folha(`<h2>🌳 A mata da vila</h2>
    <p>${mata.valor}/100 de árvore em pé — é de todo mundo. Mata cheia faz chover mais e dá lenha melhor; mata rala traz seca e erosão pra família inteira.</p>
    <div class="barrao" style="margin-bottom:12px"><i style="--p:${mata.pct}%;background:${mata.valor < 40 ? 'var(--red)' : 'var(--good)'}"></i></div>
    <div class="lista">
      <button class="item ${corte.habilitado ? '' : 'apagado'}" data-acao="cmd" data-tipo="CORTAR"><span class="ic">🪓</span><span class="txt"><b>Cortar lenha</b>${corte.habilitado ? '+4 a 6 🪵 (mais por nível) · tira 3 da mata · machado descansa 2 min' : esc(corte.motivo)}</span>${corte.habilitado ? '›' : ''}</button>
      <button class="item ${muda.habilitado ? '' : 'apagado'}" data-acao="cmd" data-tipo="PLANTAR_ARVORE"><span class="ic">🌱</span><span class="txt"><b>Plantar mudas</b>${muda.habilitado ? 'custa 1 🪵 · devolve +4 de mata · +1 harmonia' : esc(muda.motivo)}</span>${muda.habilitado ? '›' : ''}</button>
    </div>
    <p class="mini" style="margin-top:10px">Você tem ${h.madeira} 🪵 e ${h.pedra} 🪨. Madeira serve pras benfeitorias da sua horta e pras obras da vila.</p>`);
}

function folhaBenfeitoria(chave) {
  const v = v_();
  const b = v.minhaHerdade.construcoes.find((x) => x.chave === chave);
  if (!b) return;
  const custo = CONSTRUCOES[chave]?.custo ?? {};
  folha(`<h2>${b.icone} ${esc(b.nome)}</h2><p>${esc(b.texto)} Está funcionando sozinha — não precisa fazer nada.</p>
    <p class="mini">Desmanchar devolve metade do material (${Object.entries(custo).map(([k, q]) => `${Math.floor(q / 2)} ${k}`).join(' · ')}) e libera a vaga pra outra benfeitoria.</p>
    <button class="btn cheio fraco" data-acao="demolir" data-construcao="${chave}">🧹 Desmanchar</button>`);
}

function folhaMaquina(maquina) {
  const v = v_();
  const q = v.minhaHerdade.maquinas.find((x) => x.maquina === maquina);
  if (!q) return;
  const chamada = q.quantosProntos > 1 ? `${q.quantosProntos} prontos — pega tudo de uma vez.`
    : q.quantosProntos === 1 ? `${q.produto.nome} pronto — pega aí.`
    : q.ocupada ? `Fazendo ${q.produto.nome.toLowerCase()}, sai em ${min(q.prontaEm)}.`
    : 'Livre. Escolhe o que fazer:';
  folha(`<h2>${q.icone} ${esc(q.nome)}</h2><p>${esc(chamada)}${q.fila.length > 1 ? ` A fila inteira acaba em ${min(q.tudoEm)}.` : ''}</p>
    ${q.quantosProntos ? `<button class="btn cheio" data-acao="cmd" data-tipo="RECOLHER" data-maquina="${maquina}">✨ Pegar ${q.quantosProntos > 1 ? `os ${q.quantosProntos}` : esc(q.produto.nome.toLowerCase())}</button>` : ''}
    ${q.fila.length ? `<div class="fila">${q.fila.map((x) => `<span class="posto ${x.pronto ? 'pronto' : ''}" title="${esc(x.nome)} · ${esc(x.rotuloFalta)}">${x.icone}<small>${esc(x.rotuloFalta)}</small></span>`).join('')}${Array.from({ length: q.cabem }, () => '<span class="posto vago">+</span>').join('')}</div>` : ''}
    <div class="lista">${q.receitas.map((r) => {
      const cabe = q.cabem > 0;
      // O botao fica SEMPRE, e diz por que nao da. Antes ele simplesmente nao
      // era emitido, e sumir calado parece defeito: o Leandro achou que o jogo
      // tinha crashado ("sumiu o botao de fazer pao ou bolo") quando na verdade
      // ele tinha acabado de encher as duas maquinas. Dois motivos, nessa ordem:
      // sem vaga na fila vem antes de falta de insumo, porque mesmo com insumo
      // na mao a fila cheia manda.
      const motivo = !cabe ? `fila cheia (${q.fila.length}/${q.fila.length + q.cabem})`
        : r.podeFazer ? '' : `falta ${r.faltaTexto}`;
      return `<div class="item ${motivo ? 'apagado' : ''}"><span class="ic">${r.icone}</span><span class="txt"><b>${esc(r.nome)}</b>${esc(r.entradaTexto)} · ${r.minutos} min · vale ${r.preco} 🪙${motivo ? `<small class="motivo">⛔ ${esc(motivo)}</small>` : ''}</span><button class="btn" ${motivo ? 'disabled' : ''} title="${esc(motivo || r.nome)}" data-acao="cmd" data-tipo="PRODUZIR" data-produto="${r.chave}" data-maquina="${maquina}">${q.fila.length ? '+ Fila' : 'Fazer'}</button></div>`;
    }).join('')}</div>
    <p class="mini" style="margin-top:10px">${q.cabem ? `Cabem mais ${q.cabem} na fila — eles saem um atrás do outro sozinhos.` : 'Fila cheia. Pega o que estiver pronto pra abrir espaço.'}</p>`);
}

function folhaAnunciar(item) {
  const v = v_();
  const c = v.hud.colheita.find((x) => x.cultura === item);
  if (!c) return;
  const qtd = Math.min(c.qtd, 20);
  const [mn, mx] = faixaDePreco(item, qtd);
  const justo = Math.min(mx, Math.round(c.preco * qtd * 1.5));
  folha(`<h2>${c.icone} Vender ${esc(c.nome.toLowerCase())} pra família</h2><p>Você tem ${c.qtd}. Feira paga ${c.preco} 🪙 cada; pra família dá pra pedir até ${c.preco * 2}. Quem comprar vê na hora.</p>
    <div class="lista">
      <button class="item" data-acao="anuncia" data-item="${item}" data-qtd="${qtd}" data-preco="${mn}"><span class="ic">🤝</span><span class="txt"><b>${qtd} por ${mn} 🪙</b>preço de feira — puro favor</span>›</button>
      <button class="item" data-acao="anuncia" data-item="${item}" data-qtd="${qtd}" data-preco="${justo}"><span class="ic">⚖️</span><span class="txt"><b>${qtd} por ${justo} 🪙</b>justo: 1,5× a feira</span>›</button>
      <button class="item" data-acao="anuncia" data-item="${item}" data-qtd="${qtd}" data-preco="${mx}"><span class="ic">💰</span><span class="txt"><b>${qtd} por ${mx} 🪙</b>teto: 2× a feira</span>›</button>
    </div>`);
}

function folhaFamiliaConfig() {
  const v = v_();
  const outrosNomes = v.familia.filter((f) => f.id !== app.eu);
  folha(`<h2>👥 A família</h2>
    <p>Quem tem a chave entra na vila de qualquer aparelho. Manda pra quem falta:</p>
    <div class="chave">${esc(app.chave)}</div>
    <a class="btn cheio zap" style="display:block;text-align:center;text-decoration:none;color:#fff;margin-top:0" href="${linkWhatsApp(mensagemDeConvite(app.chave))}" target="_blank" rel="noopener">📲 Convidar pelo WhatsApp</a>
    <button class="btn cheio fraco" data-acao="copiar" data-texto="${esc(linkDeConvite(app.chave))}">Copiar link</button>
    <h3>Na vila</h3>
    <div class="lista">${v.familia.map((f) => `<div class="item"><span class="ic">${f.sprite}</span><span class="txt"><b>${esc(f.nome)}${f.id === app.eu ? ' (você)' : ''}</b>nível ${f.nivel}${f.id !== app.eu ? ` · laço ${esc(f.laco)}` : ''}</span>${f.id !== app.eu ? `<button class="btn fraco" data-acao="trocar" data-quem="${f.id}" title="jogar como esta pessoa neste aparelho">Jogar como</button>` : ''}</div>`).join('')}</div>
    <h3>Avisos</h3>
    <div class="lista">
      ${precisaInstalar() ? `<button class="item" data-acao="instalar"><span class="ic">📲</span><span class="txt"><b>Receber avisos no celular</b>no iPhone, primeiro adicione o jogo à tela de início — toque pra ver como</span></button>`
        : 'Notification' in window && Notification.permission !== 'denied' ? `<button class="item" data-acao="sino"><span class="ic">${sinoLigado() ? '🔔' : '🔕'}</span><span class="txt"><b>${sinoLigado() ? 'Avisos ligados' : 'Ligar avisos'}</b>${sinoLigado() ? 'o Pipo te chama quando a vila precisar, mesmo com o jogo fechado' : 'o Pipo avisa quando sua planta ficar pronta ou alguém falar com você — mesmo com o jogo fechado'}</span></button>` : ''}
      <button class="item" data-acao="pipo"><span class="ic">👧</span><span class="txt"><b>Falar com o Pipo</b>reclamar, elogiar, dar ideia — ele leva pra quem mexe no jogo</span></button>
      <button class="item" data-acao="trocar-vila"><span class="ic">🔁</span><span class="txt"><b>Trocar de vila</b>voltar pra tela de entrada</span></button>
      <button class="item" data-acao="guia-de-novo"><span class="ic">👋</span><span class="txt"><b>Ver o guia de novo</b>os primeiros passos</span></button>
      <a class="item" href="../web-classico/" style="text-decoration:none;color:inherit"><span class="ic">🕹️</span><span class="txt"><b>Tela clássica</b>a versão antiga, 8-bit</span></a>
    </div>
    <p class="mini" style="margin-top:10px">versão ${VERSAO}${app.online ? ' · entre casas' : ' · só neste aparelho'}</p>`);
}

// --- feedback -----------------------------------------------------------------
// Erro não tem prazo de validade. "Quando abriu veio um toast lá embaixo,
// vermelho, falando algo sobre não conseguir carregar, mas não deu tempo de
// ler" — e não daria mesmo: 2600 ms, o mesmo tempo de um "colheu trigo", numa
// linha só com reticências cortando o resto. Um erro que ninguém consegue ler
// é um erro que não existe pra gente, e era justamente o que ia explicar por
// que a vila não abria. Agora o vermelho fica na tela até alguém tocar nele.
function toast(t, tipo = '', aoClicar = null) {
  const fica = tipo === 'ruim' || tipo === 'demora';
  // Um vermelho de cada vez: ficar na tela não pode virar pilha de vermelho.
  if (fica) for (const velho of $('phone').querySelectorAll('.toast.ruim, .toast.demora')) velho.remove();
  const d = document.createElement(aoClicar || fica ? 'button' : 'div');
  d.className = `toast ${tipo}`;
  d.textContent = aoClicar ? `${t} ›` : tipo === 'ruim' ? `${t}  ✕` : t;
  if (aoClicar) d.onclick = () => { d.remove(); aoClicar(); };
  else if (tipo === 'ruim') d.onclick = () => d.remove();
  $('phone').appendChild(d);
  if (!fica) setTimeout(() => d.remove(), aoClicar ? 9000 : 2600);
  return d;
}
function moeda(x, y, n) {
  if (!n) return;
  const ph = $('phone').getBoundingClientRect();
  const d = document.createElement('div'); d.className = 'moeda'; d.textContent = `+${n} 🪙`;
  d.style.left = `${x - ph.left - 30}px`; d.style.top = `${y - ph.top - 20}px`;
  $('phone').appendChild(d); setTimeout(() => d.remove(), 1000);
}

async function manda(cmd, ev) {
  const antes = app.motor.mundo.jogadores[app.eu];
  const nivelAntes = nivelDe(antes?.xp ?? 0), moedasAntes = antes?.inventario.moedas ?? 0;
  const r = await app.sessao.executar({ ...cmd, data: dataLocal() });
  if (!r.ok) { toast(r.erro, 'ruim'); return r; }
  pinta();
  const depois = app.motor.mundo.jogadores[app.eu];
  const ganho = (depois?.inventario.moedas ?? 0) - moedasAntes;
  if (ganho > 0 && ev) moeda(ev.clientX, ev.clientY, ganho);
  const nv = nivelDe(depois?.xp ?? 0);
  if (cmd.tipo === 'CUMPRIR_ENCOMENDA') setTimeout(() => pipoPergunta('encomenda', 'a encomenda'), 2500);
  else if (cmd.tipo === 'AJUDAR') setTimeout(() => pipoPergunta('ajudou', 'ajudar alguém'), 2500);
  else if (cmd.tipo === 'COLHER' && (depois?.feitos?.colheitas ?? 0) <= 2) setTimeout(() => pipoPergunta('primeiraColheita', 'a primeira colheita'), 2500);
  if (nv > nivelAntes) {
    const novidades = [...Object.values(CULTURAS).filter((c) => c.nivel === nv).map((c) => c.nome), ...Object.values(CONSTRUCOES).filter((b) => b.nivel === nv).map((b) => b.nome)];
    setTimeout(() => toast(`⬆ Nível ${nv}!${novidades.length ? ` Liberou: ${novidades.join(', ')}` : ''}`, 'bom'), 400);
    setTimeout(() => pipoPergunta('nivel', `o nível ${nv}`), 3000);
  }
  guiaAvanca(cmd.tipo);
  return r;
}
// Varios comandos seguidos levam ~1s cada na rede. Sem sinal, parece travado:
// mostra um contador que anda e trava o botao ate terminar.
let emLote = false;
async function mandaVarios(cmds, seVazio) {
  if (!cmds.length) return toast(seVazio);
  if (emLote) return 0;
  emLote = true;
  document.body.classList.add('ocupado');
  const barra = document.createElement('div');
  barra.className = 'toast'; $('phone').appendChild(barra);
  let feitos = 0;
  try {
    for (const c of cmds) {
      barra.textContent = `⏳ ${feitos + 1} de ${cmds.length}…`;
      const r = await manda(c);
      if (!r.ok) break;
      feitos++;
    }
  } finally { barra.remove(); emLote = false; document.body.classList.remove('ocupado'); }
  return feitos;
}

// --- toques -------------------------------------------------------------------
document.addEventListener('click', async (e) => {
  const alvo = e.target.closest('[data-acao]');
  if (!alvo) return;
  const d = alvo.dataset;
  const v = app.motor && app.eu ? v_() : null;
  const acoes = {
    'sou-eu': () => entradaUnica('entrando…', async () => {
      const { chave } = entradaPendente ?? {};
      trocarDeFamiliar(d.id);
      await virarDiasPendentes();
      finalizarEntrada(chave ?? app.chave);
      toast(`👋 bem-vindo de volta, ${app.motor.mundo.jogadores[d.id]?.nome ?? ''}`, 'bom');
    }),
    'sou-novo': () => {
      const nome = $('in-novo').value.trim();
      if (!nome) return toast('diga seu nome primeiro', 'ruim');
      const igual = gentePraEscolher().find((x) => x.nome.trim().toLowerCase() === nome.toLowerCase());
      if (igual) return toast(`já tem ${igual.nome} nessa vila — toque no nome lá em cima`, 'ruim');
      entradaUnica('criando tua horta…', async () => {
        const chave = entradaPendente?.chave ?? app.chave;
        await entrarComoFamiliar(nome);
        await virarDiasPendentes();
        finalizarEntrada(chave);
      });
    },
    'usar-chave': () => { const nome = $('in-nome').value.trim(); if (!nome) return toast('diga seu nome primeiro', 'ruim'); entradaUnica('procurando a vila…', () => usarChave($('in-chave').value, nome)); },
    'abrir-vila': () => entradaUnica('abrindo a vila…', () => abrirVila(d.chave, $('in-nome')?.value.trim() || null)),
    fundar: () => { const vila = $('in-vila').value.trim(), nome = $('in-nome').value.trim(); const k = extrairChave(vila); if (k) return usarChave(k, nome); if (!vila || !nome) return toast('preencha o nome da vila e o seu', 'ruim'); fundar(vila, nome); },
    fecha, vai: () => { fecha(); if (desktop()) { app.tela = { 'sec-minha': 'horta', 'sec-rua': 'lojas', 'sec-familia': 'familia', 'sec-feed': 'feed', 'sec-obra': 'horta' }[d.alvo] ?? app.tela; pinta(); } $(d.alvo)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
    tela: () => { app.tela = d.tela || null; pinta(); },

    canteiro: () => {
      const c = v.minhaHerdade.canteiros[Number(d.tile)];
      if (c.vazio) {
        const s = v.catalogo.culturas.find((x) => x.chave === app.cultura && x.liberada);
        if (!s) return folhaPlantar(c.i);
        return manda({ tipo: 'PLANTAR', tile: c.i, cultura: s.chave }, e)
          .then((r) => r.ok && toast(`${s.icone} ${s.nome} · pronto em ${s.minutos} min`, 'bom'));
      }
      if (c.pronto) return manda({ tipo: 'COLHER', tile: c.i }, e).then((r) => r.ok && toast(`${c.icone} colheu ${c.nome.toLowerCase()} · foi pro celeiro`, 'bom'));
      if (c.problema) return manda({ tipo: 'CUIDAR', tile: c.i }, e).then((r) => r.ok && toast(`${c.problemaIcone} cuidou · voltou a crescer`, 'bom'));
      toast(`${c.nome} pronta em ${min(c.prontaEm - app.motor.mundo.agora)} — planta em outro canteiro enquanto isso`);
    },
    'escolher-semente': () => folhaPlantar(v.minhaHerdade.canteiros.find((c) => c.vazio)?.i ?? null),
    plantar: async () => {
      app.cultura = d.cultura; fecha();
      if (d.tile === 'null' || d.tile === '') { pinta(); return toast(`${iconeDe(d.cultura)} ${nomeDe(d.cultura)} na mão — toque nos canteiros`, 'bom'); }
      const r = await manda({ tipo: 'PLANTAR', tile: Number(d.tile), cultura: d.cultura }, e);
      if (r.ok) toast(`${iconeDe(d.cultura)} ${nomeDe(d.cultura)} · pronto em ${CULTURAS[d.cultura].minutos} min`, 'bom');
    },
    'plantar-tudo': async () => { fecha(); const vazios = v.minhaHerdade.canteiros.filter((c) => c.vazio); const n = await mandaVarios(vazios.map((c) => ({ tipo: 'PLANTAR', tile: c.i, cultura: d.cultura })), 'nenhum canteiro vazio'); if (n) toast(`${iconeDe(d.cultura)} plantou em ${n} canteiro(s)`, 'bom'); },
    'colher-tudo': async () => { const n = await mandaVarios(v.minhaHerdade.canteiros.filter((c) => c.pronto).map((c) => ({ tipo: 'COLHER', tile: c.i })), 'nada maduro'); if (n) toast(`🌾 colheu ${n} canteiro(s) · foi pro celeiro`, 'bom'); },
    'cuidar-tudo': async () => { const n = await mandaVarios(v.minhaHerdade.canteiros.filter((c) => c.problema).map((c) => ({ tipo: 'CUIDAR', tile: c.i })), 'ninguém pedindo'); if (n) toast(`💧 cuidou de ${n} planta(s)`, 'bom'); },
    'plantar-falta': async () => {
      fecha(); app.cultura = d.cultura;
      const vazios = v.minhaHerdade.canteiros.filter((c) => c.vazio);
      const rende = Math.max(1, CULTURAS[d.cultura].rende);
      const precisa = Math.min(vazios.length, Math.ceil(Number(d.qtd) / rende));
      if (!vazios.length) return toast('sem canteiro vazio — colhe alguma coisa primeiro');
      const n = await mandaVarios(vazios.slice(0, precisa).map((c) => ({ tipo: 'PLANTAR', tile: c.i, cultura: d.cultura })), '');
      if (n) { toast(`${iconeDe(d.cultura)} plantou ${n} · pronto em ${CULTURAS[d.cultura].minutos} min`, 'bom'); $('sec-minha').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    },
    'comprar-canteiro': () => manda({ tipo: 'COMPRAR_CANTEIRO' }, e).then((r) => r.ok && toast('＋ canteiro novo!', 'bom')),
    ajudar: async () => {
      const m = mundoAgora(); const t = m.herdades[d.herdade]?.tiles[Number(d.tile)]; const dono = m.jogadores[m.herdades[d.herdade]?.dono]?.nome ?? 'alguém';
      if (t && !t.problema && !estaMadura(t)) return toast(`${CULTURAS[t.cultura].nome} de ${dono} está bem — pronta em ${min(duracaoCultura(t.cultura) - t.progresso)}`);
      if (t && !t.problema && estaMadura(t) && !v.pedidosDeAjuda.some((p) => p.herdade === d.herdade && p.tile === Number(d.tile)) && !d.forca) {
        return toast(`${CULTURAS[t.cultura].nome} de ${dono} acabou de ficar pronta — deixa ${dono} colher; se passar de 10 min, ela pede`, '', () => manda({ tipo: 'AJUDAR', herdade: d.herdade, tile: Number(d.tile), acao: 'COLHER' }, e).then((r) => r.ok && toast(`🌾 colheu pra ${dono}`, 'bom')));
      }
      const r = await manda({ tipo: 'AJUDAR', herdade: d.herdade, tile: Number(d.tile), acao: d.sub }, e);
      if (r.ok) toast(d.sub === 'COLHER' ? `🌾 colheu pra ${dono} · +5 ✨ · +harmonia` : `🤝 cuidou da planta de ${dono} · +5 ✨`, 'bom');
    },
    'ajudar-tudo': async () => { fecha(); const cmds = v.pedidosDeAjuda.filter((p) => p.herdade === d.herdade).map((p) => ({ tipo: 'AJUDAR', herdade: p.herdade, tile: p.tile, acao: p.acao })); const n = await mandaVarios(cmds, 'nada pra ajudar aqui agora'); if (n) toast(`🤝 ajudou em ${n} canteiro(s)`, 'bom'); },
    loja: () => folhaLoja(d.cliente),
    entregar: async () => { fecha(); const r = await manda({ tipo: 'CUMPRIR_ENCOMENDA', indice: Number(d.indice) }, e); if (r.ok) toast('📦 entregue! o dinheiro já está com você', 'bom'); },
    celeiro: folhaCeleiro,
    vender: async () => { const q = Number(d.qtd); if (!q) return toast('isso está guardado pra um pedido seu — entrega vale mais'); const r = await manda({ tipo: 'VENDER', cultura: d.item, quantidade: q }, e); if (r.ok) { toast(`vendeu ${q} na feira`, 'bom'); folhaCeleiro(); } },
    anunciar: () => folhaAnunciar(d.item),
    anuncia: async () => { const r = await manda({ tipo: 'ANUNCIAR', item: d.item, quantidade: Number(d.qtd), preco: Number(d.preco) }); if (r.ok) { toast('🏪 na vendinha · a família vê na hora', 'bom'); folhaCeleiro(); } },
    comprar: async () => { const r = await manda({ tipo: 'COMPRAR', de: d.de, lote: Number(d.lote) }); if (r.ok) { toast('comprou · foi pro seu celeiro', 'bom'); folhaCeleiro(); } },
    retirar: async () => { const r = await manda({ tipo: 'RETIRAR', lote: Number(d.lote) }); if (r.ok) folhaCeleiro(); },
    pessoa: () => folhaPessoa(d.quem),
    abracar: async () => { fecha(); const r = await manda({ tipo: 'ABRACAR', para: d.para }); if (r.ok) toast('❤️ abraço mandado · +1 harmonia', 'bom'); },
    'presente-lista': () => folhaPresente(d.para),
    presentear: async () => { fecha(); const cmd = d.recurso === 'colheita' ? { tipo: 'PRESENTEAR', para: d.para, recurso: 'colheita', item: d.item, quantidade: Number(d.qtd) } : { tipo: 'PRESENTEAR', para: d.para, recurso: d.recurso, quantidade: Number(d.qtd) }; const r = await manda(cmd); if (r.ok) { toast('🎁 presente entregue', 'bom'); ofereceZap(`${v.hud.nome} te deixou um presente na ${app.motor.mundo.nome}!`); } },
    conversa: () => folhaConversa(d.com || null),
    recado: async () => {
      const t = $('in-recado').value.trim();
      if (!t) return toast('escreve alguma coisa');
      const r = await manda({ tipo: 'RECADO', texto: t, para: d.para || undefined });
      if (!r.ok) return;
      // Falou com o Pipo? Ele vai responder — a tela avisa que a resposta vem.
      if (d.para && d.para === idDoPipo()) app.esperandoPipo = Date.now();
      folhaConversa(d.para || null);
      ofereceZap(`${v.hud.nome} te deixou um recado na ${app.motor.mundo.nome}: "${t}"`);
    },
    pendencias: folhaPendencias,
    pendencia: () => { const x = app.pendencias?.[Number(d.i)]; if (!x) return; fecha(); if (x.conversa) return folhaConversa(x.conversa === 'todos' ? null : x.conversa); if (x.vendinha) return folhaCeleiro(); if (x.acao === 'cumprir-missao') return manda({ tipo: 'CUMPRIR_MISSAO', indice: x.indice }, e); if (desktop()) { app.tela = x.vai === 'sec-rua' ? 'lojas' : x.vai.startsWith('her-') ? 'familia' : 'horta'; pinta(); } $(x.vai)?.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
    'missao-ir': () => {
      const o = ONDE_MISSAO[d.chave];
      if (!o) return;
      if (o.folha === 'celeiro') return folhaCeleiro();
      if (o.folha === 'mata') return folhaMata();
      if (o.folha === 'obra') return folhaObra();
      if (o.folha === 'conversa') return folhaConversa(null);
      fecha();
      if (desktop()) { app.tela = o.vai === 'sec-pedidos' ? 'lojas' : o.vai === 'sec-familia' ? 'familia' : 'horta'; pinta(); }
      setTimeout(() => $(o.vai)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80);
    },
    'cumprir-missao': async () => { const r = await manda({ tipo: 'CUMPRIR_MISSAO', indice: Number(d.indice) }, e); if (r.ok) { toast('🎁 prêmio recebido', 'bom'); folhaPendencias(); } },
    obra: folhaObra,
    feira: folhaFeira,
    fundo: folhaFundo,
    guardar: async () => { const r = await manda({ tipo: 'GUARDAR', moedas: Number(d.qtd) }); if (r.ok) { toast(`🏦 guardou ${d.qtd} G · a família agradece`, 'bom'); folhaFundo(); } },
    pegar: async () => { const r = await manda({ tipo: 'PEGAR', moedas: Number(d.qtd) }); if (r.ok) { toast(`🏦 pegou ${d.qtd} G do caixa`, 'bom'); folhaFundo(); } },
    doar: async () => {
      // As obras grandes custam centenas de moedas: ninguem esvazia o bolso sem querer.
      if (d.recurso === 'moedas' && Number(d.qtd) > 200 && !confirm(`Doar ${d.qtd} G para a ${v.missao?.nome ?? 'obra'}? Não volta.`)) return;
      const r = await manda({ tipo: 'DOAR', obra: d.obra, recursos: { [d.recurso]: Number(d.qtd) } });
      if (r.ok) { toast(`doou ${d.qtd} ${d.recurso} · a vila agradece`, 'bom'); folhaObra(); }
    },
    construir: folhaConstruir,
    maquina: () => folhaMaquina(d.maquina),
    benfeitoria: () => folhaBenfeitoria(d.chave),
    mata: folhaMata,
    demolir: async () => { if (!confirm('Desmanchar? Volta metade do material.')) return; fecha(); const r = await manda({ tipo: 'DEMOLIR', construcao: d.construcao }); if (r.ok) toast('🧹 desmanchado · vaga livre', 'bom'); },
    cmd: async () => {
      const cmd = { tipo: d.tipo }; if (d.construcao) cmd.construcao = d.construcao; if (d.produto) cmd.produto = d.produto; if (d.maquina) cmd.maquina = d.maquina;
      const antes = v.hud;
      const r = await manda(cmd, e);
      if (!r.ok) return;
      const dep = v_().hud;
      if (d.tipo === 'CORTAR') { toast(`🪓 +${dep.madeira - antes.madeira} madeira · −3 de mata`, 'bom'); folhaMata(); }
      else if (d.tipo === 'PLANTAR_ARVORE') { toast('🌱 mudas plantadas · +4 de mata · +1 harmonia', 'bom'); folhaMata(); }
      else if (d.tipo === 'MINERAR') toast(`⛏️ +${dep.pedra - antes.pedra} pedra`, 'bom');
      else if (d.tipo === 'CONSTRUIR') { fecha(); toast(`🔨 ${CONSTRUCOES[d.construcao].nome} pronto!`, 'bom'); }
      else if (d.tipo === 'PRODUZIR') { toast(`${iconeDe(d.produto)} ${nomeDe(d.produto).toLowerCase()} na fila`, 'bom'); if (d.maquina) folhaMaquina(d.maquina); else fecha(); }
      else if (d.tipo === 'RECOLHER') { toast('✨ pegou · foi pro celeiro', 'bom'); if (d.maquina && v_().minhaHerdade.maquinas.find((x) => x.maquina === d.maquina)?.fila.length) folhaMaquina(d.maquina); else fecha(); }
    },
    'familia-config': folhaFamiliaConfig,
    copiar: async () => { try { await navigator.clipboard.writeText(d.texto); toast('copiado', 'bom'); } catch { toast(d.texto); } },
    trocar: () => { trocarDeFamiliar(d.quem); fecha(); pinta(); toast(`agora você é ${app.motor.mundo.jogadores[d.quem]?.nome}`); },
    'trocar-vila': () => { localStorage.removeItem('vila:ultima'); app.transporte?.fechar?.(); fecha(); telaEntrada(); },
    sentir: async () => {
      document.querySelector('.pipo')?.remove(); app.perguntando = null;
      const r = await manda({ tipo: 'SENTIR', emocao: d.emocao, sobre: d.sobre });
      if (r.ok) folhaSentir(d.emocao, d.sobre);
    },
    'sentir-texto': async () => {
      const t = $('in-sentir').value.trim();
      if (!t) return fecha();
      const r = await manda({ tipo: 'SENTIR', emocao: d.emocao, sobre: d.sobre, texto: t });
      if (r.ok) { fecha(); toast('📨 chegou no Pipo — obrigado de verdade', 'bom'); }
    },
    'pipo-fecha': () => { document.querySelector('.pipo')?.remove(); app.perguntando = null; },
    pipo: folhaPipo,
    enfeites: folhaEnfeites,
    enfeitar: async () => {
      const it = v_().enfeites.lista.find((x) => x.chave === d.enfeite);
      const r = await manda({ tipo: 'ENFEITAR', enfeite: d.enfeite }, e);
      if (r.ok) { fecha(); toast(`${it?.icone ?? '🌻'} ${it?.nome ?? 'enfeite'} na tua herdade — olha a cena`, 'bom'); }
    },
    festa: folhaFesta,
    patrocinar: async () => {
      const t = v_().festa.tamanhos.find((x) => x.chave === d.tamanho);
      const r = await manda({ tipo: 'PATROCINAR_FESTA', tamanho: d.tamanho }, e);
      if (r.ok) { fecha(); toast(`🎊 ${t?.nome ?? 'festa'} paga — a vila é tua`, 'bom'); }
    },
    adubar: async () => {
      const r = await manda({ tipo: 'ADUBAR' }, e);
      if (r.ok) toast('🪣 adubo espalhado — a terra da vila agradece', 'bom');
    },
    cobrar: () => {
      // Cobrou? Entao o recado e com os outros. O cartaz cala pra ele ate amanha.
      localStorage.setItem('vila:cobrei:solo', hojeLocal());
      folhaConversa(null);
      setTimeout(() => { const i = $('in-recado'); if (i && !i.value) { i.value = recadoDaTerra(); i.focus(); } }, 150);
    },
    'guia-de-novo': () => { fecha(); localStorage.setItem('vila:guia', '0'); guia(); },
    sino: async () => {
      if (sinoLigado()) {
        localStorage.setItem('vila:sino', 'off');
        await desinscrevePush();
        toast('🔕 avisos desligados');
        return folhaFamiliaConfig();
      }
      const p = await Notification.requestPermission();
      if (p !== 'granted') { toast('sem permissão — dá pra ligar nas configurações do navegador', 'ruim'); return folhaFamiliaConfig(); }
      localStorage.setItem('vila:sino', 'on');
      const r = await inscrevePush();
      toast(r ? '🔔 pronto — o Pipo te acha mesmo com o jogo fechado' : '🔔 avisos ligados (só com o jogo aberto)', 'bom');
      folhaFamiliaConfig();
    },
    'sino-nao': () => { localStorage.setItem('vila:sino:nao', '1'); pinta(); toast('beleza — dá pra ligar depois em 👥'); },
    instalar: () => folha(`<h2>📲 Receber avisos no celular</h2>
      <p>O iPhone só manda aviso de jogo que está na tela de início. É rápido:</p>
      <div class="lista">
        <div class="item"><span class="ic">1️⃣</span><span class="txt"><b>Toque no botão de compartilhar</b>aquele quadradinho com a seta pra cima, embaixo da tela</span></div>
        <div class="item"><span class="ic">2️⃣</span><span class="txt"><b>Role e toque em "Adicionar à Tela de Início"</b></span></div>
        <div class="item"><span class="ic">3️⃣</span><span class="txt"><b>Abra a Vila pelo ícone novo</b>e aqui mesmo aparece o botão de ligar os avisos</span></div>
      </div>
      <p class="mini" style="margin-top:10px">No Android não precisa disso — se este aviso apareceu pra você, é porque está no iPhone.</p>`),
  };
  await acoes[d.acao]?.();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'in-recado') document.querySelector('.folha [data-acao="recado"]')?.click();
  if (e.key === 'Enter' && (e.target.id === 'in-nome' || e.target.id === 'in-chave')) document.querySelector('[data-acao="usar-chave"]')?.click();
  if (e.key === 'Escape') { if (document.querySelector('.veu')) fecha(); else if (app.tela) { app.tela = null; pinta(); } }
});

// --- guia dos primeiros minutos ------------------------------------------------
const PASSOS = [
  { t: 'Bem-vindo(a)! Toque num canteiro com + pra plantar.', alvo: () => document.querySelector('.minha .canteiro.vazio'), avanca: 'PLANTAR' },
  { t: 'Agora ela cresce sozinha. Quando brilhar, toque pra colher.', alvo: () => document.querySelector('.minha .canteiro.pronto'), avanca: 'COLHER' },
  { t: 'Alguém da família precisa de você? Planta com 💧🐛🌿 ou brilhando na horta deles: toque pra ajudar.', alvo: () => document.querySelector('.outra .canteiro .pede')?.closest('.canteiro') ?? document.querySelector('.outra .canteiro.pronto'), avanca: 'AJUDAR' },
  { t: 'Loja amarela com "!" = pedido que você já consegue entregar. Toque nela.', alvo: () => document.querySelector('.loja.pronta'), avanca: 'CUMPRIR_ENCOMENDA' },
  { t: 'É isso: plantar, colher, ajudar, entregar. Quando tiver algo pra fazer, o 📬 lá em cima avisa.', alvo: () => document.querySelector('[data-acao="pendencias"]') },
];
const passoGuia = () => Number(localStorage.getItem('vila:guia') ?? 0);
function guia() {
  document.querySelector('.guia')?.remove(); document.querySelector('.mao')?.remove();
  let n = passoGuia(); if (!app.eu || !PASSOS[n]) return;
  // Primeira vez sem canteiro vazio mas com planta pronta? O passo certo e o de colher.
  if (n === 0 && !PASSOS[0].alvo() && PASSOS[1].alvo()) { n = 1; localStorage.setItem('vila:guia', '1'); }
  const p = PASSOS[n];
  const g = document.createElement('div'); g.className = 'guia';
  g.innerHTML = `<span class="ic">👋</span><span>${p.t}</span><button id="pular">${n === PASSOS.length - 1 ? 'Valeu' : 'Pular'}</button>`;
  $('phone').appendChild(g);
  $('pular').onclick = () => { localStorage.setItem('vila:guia', String(n === PASSOS.length - 1 ? 99 : n + 1)); guia(); };
  const alvo = p.alvo(); if (!alvo) return;
  const r0 = alvo.getBoundingClientRect(), ph0 = $('phone').getBoundingClientRect();
  if (r0.top < ph0.top + 60 || r0.bottom > ph0.bottom - 200) alvo.scrollIntoView({ block: 'center', behavior: 'instant' });
  setTimeout(() => {
    const r = alvo.getBoundingClientRect(), ph = $('phone').getBoundingClientRect();
    const m = document.createElement('div'); m.className = 'mao'; m.textContent = '👆';
    m.style.left = `${r.left - ph.left + r.width / 2 - 10}px`; m.style.top = `${r.top - ph.top + r.height / 2 + 6}px`;
    $('phone').appendChild(m);
  }, 250);
}
function guiaAvanca(tipo) {
  const n = passoGuia(); const p = PASSOS[n];
  if (p && p.avanca === tipo) { localStorage.setItem('vila:guia', String(n + 1)); setTimeout(guia, 700); }
  else if (p && !document.querySelector('.mao')) setTimeout(guia, 700); // o alvo pode ter aparecido agora
}

// --- o Pipo puxa conversa -------------------------------------------------------
// Uma pergunta curta na hora quente, resposta de um toque. É o canal entre quem
// joga e quem muda o jogo: cada batida dessas vira decisão na próxima versão.
const ESPERA_PIPO = 40 * 60e3;   // no máximo uma pergunta a cada 40 min
const chavePipo = () => `vila:pipo:${app.chave}`;
const podePerguntar = () => Date.now() - Number(localStorage.getItem(chavePipo()) ?? 0) > ESPERA_PIPO;

function pipoPergunta(momento, sobre) {
  if (!MOMENTOS[momento] || !podePerguntar() || document.querySelector('.veu') || app.perguntando) return;
  app.perguntando = { momento, sobre };
  localStorage.setItem(chavePipo(), String(Date.now()));
  const cx = document.createElement('div');
  cx.className = 'pipo';
  cx.innerHTML = `
    <div class="pipo-fala"><b>Pipo</b> ${esc(MOMENTOS[momento])}</div>
    <div class="pipo-emocoes">${Object.entries(EMOCOES).map(([k, e]) => `<button data-acao="sentir" data-emocao="${k}" data-sobre="${esc(sobre ?? momento)}" title="${esc(e.nome)}">${e.icone}</button>`).join('')}</div>
    <button class="pipo-x" data-acao="pipo-fecha" aria-label="agora não">✕</button>`;
  $('phone').appendChild(cx);
  setTimeout(() => cx.classList.add('some'), 25000);
  setTimeout(() => cx.remove(), 26000);
}

// Depois da batida, a chance de escrever — sem obrigar.
function folhaSentir(emocao, sobre) {
  const e = EMOCOES[emocao];
  folha(`<h2>${e.icone} ${esc(e.nome)}</h2>
    <p>Anotado, e o Pipo lê tudo. Quer contar em uma linha? Isso é o que vira mudança no jogo.</p>
    <div class="linha"><input id="in-sentir" maxlength="200" placeholder="Ex: a encomenda de 13 arroz é impossível" autocomplete="off"/><button class="btn" data-acao="sentir-texto" data-emocao="${emocao}" data-sobre="${esc(sobre ?? '')}">Enviar</button></div>
    <button class="btn cheio fraco" data-acao="fecha" style="margin-top:8px">Agora não, valeu</button>`);
  setTimeout(() => $('in-sentir')?.focus(), 100);
}

// A caixa do Pipo: falar quando quiser, e ver o humor da vila.
function folhaPipo() {
  const v = v_();
  folha(`<h2>👧 Falar com o Pipo</h2>
    <p>O Pipo é o zelador da vila: ele lê o que a família sente e leva pra quem mexe no jogo. Reclamação vale mais que elogio.</p>
    <div class="pipo-emocoes grande">${Object.entries(EMOCOES).map(([k, e]) => `<button data-acao="sentir" data-emocao="${k}" data-sobre="conversa" title="${esc(e.nome)}">${e.icone}<small>${esc(e.nome)}</small></button>`).join('')}</div>
    ${v.sentimentos.length ? `<h3>O que a família andou sentindo</h3>
      <div class="lista">${v.sentimentos.slice(0, 8).map((s) => `<div class="item" style="padding:8px 12px"><span class="ic">${s.icone}</span><span class="txt" style="font-size:13px"><b style="font-size:13px">${esc(s.nome)}${s.meu ? ' (você)' : ''}</b>${s.texto ? esc(s.texto) : `${esc(s.rotulo.toLowerCase())}${s.sobre ? ` · ${esc(s.sobre)}` : ''}`}</span></div>`).join('')}</div>` : ''}`);
}
// --- o carteiro: a unica coisa que alcanca a pessoa com o jogo fechado -------
// `new Notification()` (abaixo) so funciona com a aba viva. Quem entrega de
// verdade e o service worker, e ele precisa de uma inscricao guardada no banco
// para a rotina do Pipo saber onde achar cada um.
let registroSW = null;
async function registraCarteiro() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    registroSW = await navigator.serviceWorker.register('./sw.js');
    navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.de === 'pipo') window.focus?.(); });
    // Quem ja tinha ligado o sino antes do push existir entra na lista sozinho.
    if (sinoLigado()) inscrevePush().catch(() => {});
    return registroSW;
  } catch (e) { console.warn('[vila] carteiro não registrou', e); return null; }
}

const temPush = () => 'serviceWorker' in navigator && 'PushManager' in window;
// iPhone so entrega aviso para jogo adicionado a tela de inicio. Sem isso o
// botao de ligar o sino so ia frustrar — melhor ensinar o caminho primeiro.
const noIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalado = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const precisaInstalar = () => noIphone() && !instalado();
// Vale chamar a pessoa? So se o aviso pode funcionar e ela ainda nao ligou.
const podeChamar = () => temPush() && Boolean(nuvem) && Boolean(app.chave) && Boolean(app.eu)
  && 'Notification' in window && Notification.permission !== 'denied' && !sinoLigado();

const base64ParaBytes = (s) => {
  const b = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

// `navigator.serviceWorker.ready` e uma promessa que, se o carteiro nao
// registrou, nunca resolve — nem resolve, nem rejeita. Sem este prazo o botao
// do sino ficava girando pra sempre: nenhum aviso, nenhum erro, nada na tela.
const comPrazo = (promessa, ms = 4000) =>
  Promise.race([promessa, new Promise((_, falha) => setTimeout(() => falha(new Error('o carteiro não respondeu')), ms))]);

async function inscrevePush() {
  if (!temPush() || !nuvem || !app.chave || !app.eu) return false;
  try {
    const cfg = await import('./config.js');
    if (!cfg.VAPID_PUBLICA) return false;
    const reg = registroSW ?? (await comPrazo(navigator.serviceWorker.ready));
    const inscricao = (await reg.pushManager.getSubscription())
      ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ParaBytes(cfg.VAPID_PUBLICA) }));
    const { error } = await nuvem.rpc('salvar_aviso', { p_chave: app.chave, p_jogador: app.eu, p_inscricao: inscricao.toJSON() });
    if (error) throw error;
    return true;
  } catch (e) { console.warn('[vila] push não inscreveu', e); return false; }
}

async function desinscrevePush() {
  try {
    const reg = registroSW ?? (navigator.serviceWorker ? await comPrazo(navigator.serviceWorker.ready) : null);
    const i = await reg?.pushManager.getSubscription();
    await i?.unsubscribe();
    if (nuvem && app.chave && app.eu) await nuvem.rpc('apagar_aviso', { p_chave: app.chave, p_jogador: app.eu });
  } catch (e) { console.warn('[vila] push não saiu da lista', e); }
}

const ICONE_NOTIF = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#7cb342"/><text x="32" y="46" font-size="40" text-anchor="middle">🌳</text></svg>');
const tituloBase = document.title;
let naoLidos = 0;
const sinoLigado = () => 'Notification' in window && Notification.permission === 'granted' && localStorage.getItem('vila:sino') !== 'off';
const ultimoAviso = new Map();
function avisaChegada(r) {
  if (!r?.eventos?.length || !app.eu) return;
  const m = app.motor.mundo;
  const nomeDe_ = (id) => m.jogadores[id]?.nome ?? 'alguém';
  const minha = m.jogadores[app.eu]?.herdade;
  for (const ev of r.eventos) {
    if (ev.ator === app.eu) continue;
    const d = ev.dados ?? {};
    let texto = null, abre = null;
    if (ev.tipo === 'RECADO') { if (d.para && d.para !== app.eu) continue; texto = `💬 ${d.para ? ev.texto.replace(/ → [^:]+:/, ' → você:') : ev.texto}`; abre = () => folhaConversa(d.para ? ev.ator : null); }
    else if (ev.tipo === 'ABRACOU' && d.para === app.eu) { texto = `❤️ ${nomeDe_(ev.ator)} te mandou um abraço`; abre = () => folhaPessoa(ev.ator); }
    else if (ev.tipo === 'PRESENTEOU' && d.para === app.eu) { texto = `🎁 ${ev.texto}`; abre = () => folhaPessoa(ev.ator); }
    else if (ev.tipo === 'COMPROU' && d.de === app.eu) texto = `💰 ${ev.texto}`;
    else if (ev.tipo === 'ANUNCIOU') { texto = `🏪 ${ev.texto}`; abre = folhaCeleiro; }
    else if (ev.tipo === 'OBRA_CONCLUIDA') { texto = `🏆 ${ev.texto}`; setTimeout(() => pipoPergunta('obra', 'a obra da vila'), 4000); }
    else if ((ev.tipo === 'CUIDOU' || ev.tipo === 'COLHEU') && d.herdade === minha) {
      const k = `horta:${ev.ator}`; if (Date.now() - (ultimoAviso.get(k) ?? 0) < 5 * 60e3) continue; ultimoAviso.set(k, Date.now());
      texto = `🤝 ${nomeDe_(ev.ator)} está cuidando da sua horta`;
      setTimeout(() => pipoPergunta('ajudaram', 'alguém cuidar da sua horta'), 4000);
    }
    else if (ev.tipo === 'JOGADOR_ENTROU') texto = `🏠 ${nomeDe_(ev.ator)} chegou na vila!`;
    else if (ev.tipo === 'SENTIU' && d.texto) texto = `${EMOCOES[d.emocao]?.icone ?? '💬'} ${ev.texto}`;
    if (!texto) continue;
    notifica(texto, abre);
  }
}
function notifica(texto, abre) {
  if (document.hidden) {
    naoLidos++; document.title = `(${naoLidos}) ${tituloBase}`;
    if (sinoLigado()) { try { const n = new Notification(app.motor.mundo.nome ?? 'Vila', { body: texto, icon: ICONE_NOTIF, tag: 'vila' }); n.onclick = () => { window.focus(); n.close(); abre?.(); }; } catch {} }
  } else { toast(texto, 'bom', abre); if (sinoLigado()) plim(); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { naoLidos = 0; document.title = tituloBase; } });
function plim() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    [[660, 0], [990, 0.09]].forEach(([f, t]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.value = 0.04; o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.08); });
  } catch {}
}
const prontasAvisadas = new Set();
setInterval(() => {
  if (!app.motor || !app.eu) return;
  const v = v_();
  const novas = v.minhaHerdade.canteiros.filter((c) => c.pronto && !prontasAvisadas.has(`${c.i}:${c.nome}`));
  for (const c of v.minhaHerdade.canteiros) if (!c.pronto) prontasAvisadas.delete(`${c.i}:${c.nome}`);
  if (!novas.length) return;
  for (const c of novas) prontasAvisadas.add(`${c.i}:${c.nome}`);
  if (document.hidden) notifica(`🌾 ${novas.length === 1 ? `${novas[0].nome} pronto` : `${novas.length} canteiros prontos`} na sua horta`);
}, 20000);
function ofereceZap(mensagem) {
  const a = document.createElement('a');
  a.href = linkWhatsApp(`${mensagem}\n${linkDeConvite(app.chave)}`); a.target = '_blank'; a.rel = 'noopener';
  a.className = 'toast'; a.style.background = '#25d366'; a.style.textDecoration = 'none'; a.style.bottom = '160px';
  a.textContent = '📲 avisar no WhatsApp';
  $('phone').appendChild(a); setTimeout(() => a.remove(), 10000);
}

// --- atualizacao sozinha ---------------------------------------------------------
let atualizando = false;
async function conferirVersao() {
  if (atualizando || !navigator.onLine) return;
  try {
    const r = await fetch(`./versao.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const { v } = await r.json();
    if (!v || v === VERSAO) return;
    atualizando = true;
    toast('🆕 vila atualizada — recarregando…');
    const urls = new Set([location.href.split('#')[0], ...performance.getEntriesByType('resource').map((x) => x.name)]);
    await Promise.allSettled([...urls].filter((u) => /\.(js|html|css)(\?|$)/.test(u)).map((u) => fetch(u, { cache: 'reload' })));
    const tenta = () => { if (!document.querySelector('.veu') && document.activeElement?.tagName !== 'INPUT') location.reload(); else setTimeout(tenta, 5000); };
    tenta();
  } catch {}
}
setInterval(conferirVersao, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) conferirVersao(); });
setTimeout(conferirVersao, 3000);

// --- vai ------------------------------------------------------------------------
registraCarteiro();
telaEntrada();
{
  const ultima = localStorage.getItem('vila:ultima');
  // Pela mesma porta dos cliques: assim o botão da vila na tela de entrada
  // pega carona nesta abertura em vez de começar outra por cima dela.
  // Chave na URL de uma vila que este aparelho conhece (o toque no aviso do
  // Pipo): entra direto. Se ele conhece a vila mas nao sabe quem eu sou —
  // aparelho novo, aba anonima, cache limpo — quem pergunta e a tela "Quem e
  // voce?", com a familia na lista. Chave de vila estranha: ai sim e convite.
  const naUrl = chaveDaUrl();
  const minha = naUrl && vilasSalvas().some((x) => x.chave === naUrl) ? naUrl : null;
  const abrir = minha ?? (!naUrl && ultima && vilasSalvas().some((x) => x.chave === ultima) ? ultima : null);
  if (abrir) entradaUnica('abrindo a vila…', () => abrirVila(abrir, null));
}
