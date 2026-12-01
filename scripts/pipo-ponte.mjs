// ---------------------------------------------------------------------------
// A ponte do Pipo.
//
// Pedido do Leandro, escrito dentro do jogo: "Teria alguma forma de deixar
// algum modelo fazendo a ponte? Sintetizando as respostas, e o que precisar ir
// pra você realmente, chegar até você? Até pq assim a gente não gasta tokens
// valiosos."
//
// É isso, e sem modelo nenhum: quase toda mensagem de jogo é "eae", "e aí, o
// que tem pra fazer?", "top" — e essas o Pipo responde sozinho, na hora, com
// os números da vila na mão. O que ele NÃO sabe responder (reclamação, bug,
// dúvida de verdade, ideia) é o que vale acordar quem mexe no jogo: aí ele
// anota, avisa a pessoa que levou adiante, e SAI — e quem está rodando a ponte
// acorda e lê.
//
// Resposta de papo curto: menos de um segundo, custo zero.
// Resposta de coisa séria: continua vindo de gente.
//
//   npm run pipo:ponte -- VILA-XXXXX-XXXXX              fica de plantão
//   npm run pipo:ponte -- VILA-XXXXX-XXXXX --minutos 30
//   npm run pipo:ponte -- VILA-XXXXX-XXXXX --seco       só mostra o que faria
// ---------------------------------------------------------------------------
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { abrirVila, enviar, rpc } from './vila-remota.mjs';
import { visao } from '../src/engine/apresentador.js';
import { projetar } from '../src/engine/tempo.js';
import { EMOCOES, nivelDe } from '../src/engine/conteudo.js';

const ARQ = new URL('../.pipo-ouvido.json', import.meta.url);
const CAIXA = new URL('../.pipo-caixa.jsonl', import.meta.url);
const NOME_PIPO = 'Pipo';
const INTERVALO = 4e3;   // espiada curta: so o que chegou de novo

const args = process.argv.slice(2);
const chave = args.find((a) => a.startsWith('VILA-'))?.toUpperCase();
const seco = args.includes('--seco');
const opcao = (n, p) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : p; };
const minutos = Number(opcao('minutos', 50));

if (!chave) { console.error('uso: npm run pipo:ponte -- VILA-XXXXX-XXXXX [--minutos 50] [--seco]'); process.exit(1); }

const lido = () => { try { return JSON.parse(readFileSync(ARQ, 'utf-8')); } catch { return {}; } };
// O que ele ja disse pra cada um. Sem isso ele se repete e vira robo na hora.
const DITO = new URL('../.pipo-dito.json', import.meta.url);
const leDito = () => { try { return JSON.parse(readFileSync(DITO, 'utf-8')); } catch { return {}; } };
const gravaDito = (o) => { if (seco) return; try { writeFileSync(DITO, JSON.stringify(o, null, 2)); } catch {} };
// No ensaio nada e marcado como lido: senao o teste engolia a mensagem de verdade.
const grava = (o) => { if (seco) return; try { writeFileSync(ARQ, JSON.stringify(o, null, 2)); } catch {} };
const anota = (o) => { try { appendFileSync(CAIXA, JSON.stringify({ ...o, em: new Date().toISOString() }) + '\n'); } catch {} };

// --- o que a ponte NÃO responde ---------------------------------------------
// Estas são as que valem acordar gente. Na dúvida, escala: errar pro lado de
// incomodar um humano é melhor que o Pipo dar uma resposta burra pra um
// problema real — foi assim que a gente descobriu metade dos bugs até aqui.
const RECLAMACAO = /\b(merda|porra|caralho|bosta|droga|lixo|odiei|odeio|horr[ií]vel|p[ée]ssimo|travou|trava|bug|quebr\w+|n[ãa]o funciona|n[ãa]o aparece|n[ãa]o consigo|n[ãa]o achei|n[ãa]o entendi|imposs[ií]vel|desisto|chato|saco|cansei|confus\w+|entediad\w+|t[ée]dio|dif[ií]cil demais|demora|lento|lerd\w+|devagar|travando|ruim|pior|feio|n[ãa]o gostei|estranho|esquisito)\b/i;
const IDEIA = /\b(seria legal|poderia|podia|deveria|sugiro|sugest[ãa]o|e se|que tal|falta|precisa de|quero que|da pra|d[áa] pra)\b/i;

// --- o que ela responde na hora ---------------------------------------------
const SAUDACAO = /^(e+a+e+|ea[ií]|opa|oi+|ol[áa]|fala|salve|suave|bom dia|boa tarde|boa noite|tudo bem|beleza|blz|como (tu |voc[êe] )?(ta|est[áa]|vai))\b/i;
// Zoacao: ele chama o Pipo pelo apelido e nao esta nem perguntando nem
// reclamando — e brincadeira, e brincadeira nao precisa acordar ninguem.
// "Cabelo pimpao, cabelo pimpao!!! E voce, meu amigo Pipao, pimpao" subiu pra
// um humano responder: o oposto de "assim a gente nao gasta tokens valiosos".
// Exige grito ou palavra repetida de proposito, senao "Pipera, da uma olhada
// no jogo" — que QUER um relatorio de gente — cairia aqui tambem.
const APELIDO = /\bpip(o|[ãa]o|[êe]ra|inho|itoco|oca)\b/i;
/** Palavra de 4+ letras repetida na frase: marca de zoacao, nao de relato. */
function repetida(t) {
  const vistas = new Set();
  for (const w of t.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []) {
    if (vistas.has(w)) return true;
    vistas.add(w);
  }
  return false;
}
const ELOGIO = /\b(top|legal|massa|bacana|show|boa|mandou bem|muito bom|otimo|[óo]timo|amei|gostei|curti|maneiro|daora|irado|perfeito)\b/i;
const AGRADECIMENTO = /\b(valeu|obrigad|brigad|vlw|thanks)\b/i;
const QUEFAZER = /\b(o que (tem|fazer|rola|manda|vc me conta|voc[êe] me conta)|que fa[çc]o|tem o que|novidade|e a[ií])\b/i;
// Enchimento de conversa: curto, sem pergunta, sem queixa. Nao tem o que levar
// pra ninguem — e segurar isso aqui e o que mantem a conversa rapida.
const ENCHIMENTO = /^(quero (so |s[óo] )?ver|vamos ver|vou ver|veremos|t[áa]|ta bom|t[áa] bom|ok|okay|certo|sei|hmm+|uhum|aham|pois (e|[ée])|e isso|[ée] isso|show|blz|beleza|falou|fechou|combinado|entendi|saquei|bora|vlw)[.!…]*$/i;

const sorteia = (lista, semente) => lista[Math.abs(Math.trunc(semente)) % lista.length];

/**
 * A coisa mais útil pra essa pessoa fazer agora, em uma frase.
 * Sai dos números de verdade — é isso que separa "resposta pronta" de
 * "resposta burra". A mesma leitura que o aviso do celular usa.
 */
/** Os clientes vem com artigo no nome ("a Igreja"): "de a Igreja" nao e gente. */
function de(cliente) {
  const c = String(cliente ?? '');
  if (/^a /i.test(c)) return `da ${c.slice(2)}`;
  if (/^o /i.test(c)) return `do ${c.slice(2)}`;
  if (/^as /i.test(c)) return `das ${c.slice(3)}`;
  if (/^os /i.test(c)) return `dos ${c.slice(3)}`;
  return `de ${c}`;
}

function oQueFazer(m, p) {
  const v = visao(m, p.id);
  const her = m.herdades[p.herdade];
  const f = v.feira;
  if (f && !f.concluida && !f.euPronto) return `a Feira fecha se tu ${f.texto} — faltam ${f.meuFalta} ${f.unidade} pra tua parte`;
  const pronta = v.encomendas.find((e) => e.pronta);
  if (pronta) return `tem encomenda fechada esperando: ${pronta.moedas} G ${de(pronta.cliente)}`;
  const sos = her.tiles.filter((t) => t?.problema).length;
  if (sos) return `${sos} planta tua parou pedindo socorro`;
  const maduras = v.minhaHerdade.canteiros.filter((c) => c.pronto).length;
  if (maduras) return `tem ${maduras} canteiro(s) teu no ponto de colher`;
  const vazios = v.minhaHerdade.canteiros.filter((c) => c.vazio).length;
  if (vazios) return `tem ${vazios} canteiro(s) vazio(s) te esperando`;
  if (v.minhaHerdade.vagas > 0) return `tu tem ${v.minhaHerdade.vagas} vaga(s) de construção livre(s) — dá pra levantar coisa nova`;
  const ajuda = v.pedidosDeAjuda[0];
  if (ajuda) return `a horta d${ajuda.dono ? 'e ' + (m.jogadores[ajuda.dono]?.nome ?? 'alguém') : 'e alguém'} tá pedindo socorro`;
  const falta = v.encomendas[0]?.itens.find((i) => !i.ok);
  if (falta) return `a encomenda ${de(v.encomendas[0].cliente)} precisa de ${falta.qtd - falta.tenho} ${falta.nome.toLowerCase()}`;
  return null;
}

/**
 * A resposta pronta — ou null, que quer dizer "isso aqui é pra gente".
 * `giro` é usado quando a primeira escolha saiu igual à última que ele disse:
 * gira a frase até sair diferente.
 */
let vez = 0;   // gira a cada resposta: senão o mesmo "Bora." sai duas vezes
function responder(m, p, texto, giro = 0) {
  const t = texto.trim();
  const n = t.length + t.charCodeAt(0) + giro + vez;
  const faca = oQueFazer(m, p);
  const nv = nivelDe(p.xp ?? 0);
  const denovo = giro > 0;

  // Reclamação e ideia sobem sempre, mesmo vindo embrulhadas num elogio.
  if (RECLAMACAO.test(t) || IDEIA.test(t)) return null;

  // Enchimento de conversa, ou frase curtinha sem pergunta: a ponte segura.
  if (ENCHIMENTO.test(t) || (t.length <= 22 && !t.includes('?'))) {
    const ok = sorteia(['Tamo aí.', 'Pode ver.', 'Tô na área.', 'Bora.', 'Fechou.'], n);
    return faca ? `${ok} ${faca.charAt(0).toUpperCase()}${faca.slice(1)}.` : `${ok} Vila em ordem por aqui.`;
  }

  if (QUEFAZER.test(t)) {
    return faca ? `${sorteia(['Oh:', 'Olha:', 'Tem sim:'], n)} ${faca}.`
      : `Tá tudo em dia por aqui, ${p.nome.split(' ')[0]} — horta plantada, vila em ordem. Se tu achar que tá vazio demais, me fala que eu levo adiante.`;
  }
  if (SAUDACAO.test(t)) {
    const ola = denovo
      ? sorteia(['Falei agora há pouco, mas segue valendo:', 'De novo eu, hein.', 'Tô aqui ainda —'], n)
      : sorteia([`Suave, ${p.nome.split(' ')[0]}!`, `Eae! Tô por aqui.`, `Opa! Firme.`, `Salve!`, `Tamo aí.`], n);
    return faca ? `${ola} ${faca.charAt(0).toUpperCase()}${faca.slice(1)}.` : `${ola} Vila em ordem, nível ${nv} e tudo plantado.`;
  }
  if (AGRADECIMENTO.test(t)) return sorteia(['Tamo junto.', 'De nada, vizinho.', 'Precisando, grita.', 'Tranquilo.'], n);
  if (ELOGIO.test(t)) {
    const fim = faca && !denovo ? ` Oh, ${faca}.` : '';
    return `${sorteia(['Valeu!', 'Boa!', 'Aê!', 'Massa.'], n)}${fim}`;
  }
  if (APELIDO.test(t) && !t.includes('?') && repetida(t)) {
    const riso = sorteia(['Kkkk, tu é doido!', 'Aí sim, vizinho!', 'Essa foi boa!', 'Hahaha, tamo junto!'], n);
    return faca ? `${riso} E oh: ${faca}.` : `${riso} Vila em ordem por aqui, nível ${nv}.`;
  }

  return null;   // não sei responder isso: é pra gente de verdade
}

// ---------------------------------------------------------------------------
const estado = lido();
const limite = Date.now() + minutos * 60e3;
let desde = Number(opcao('desde', estado[chave] ?? -1));
console.log(`🌉 a ponte do Pipo está de plantão na ${chave} (até ${minutos} min)`);

// Abre a vila uma vez só. Daqui pra frente o motor é mantido vivo: cada
// espiada traz apenas os comandos novos e os aplica aqui mesmo.
// Abrir a vila le o log inteiro, varias paginas: e a parte mais exposta a um
// soluco de rede, e um soluco aqui significava plantao que nunca comecou.
const aberta = await tentando('abrir a vila', () => abrirVila(chave), 5);
if (!aberta.ok) { console.error('nao consegui abrir a vila — a rede esta fora'); process.exit(1); }
const { vila, log: logInicial, motor } = aberta.valor;
const euId = Object.values(motor.mundo.jogadores).find((p) => p.nome === NOME_PIPO)?.id;
if (!euId) { console.error(`O ${NOME_PIPO} não está nessa vila.`); process.exit(1); }
let ultimaOrdemVista = logInicial.at(-1)?.ordem ?? 0;
if (desde < 0) desde = ultimaOrdemVista;

// A rede cai. Um ECONNRESET de um segundo numa leitura do Supabase derrubava o
// plantao INTEIRO: em 01/12 a ponte morreu as 10:00 e ficou 42 min fora do ar,
// e quem falasse com o Pipo nesse buraco tomava silencio — o oposto do que ela
// existe pra fazer. Agora ela insiste, e o que nao sair desta volta sai na
// proxima: faltar 20s de conversa e muito melhor que faltar o plantao.
async function tentando(oQue, fn, vezes = 4) {
  for (let i = 1; ; i++) {
    try { return { ok: true, valor: await fn() }; }
    catch (e) {
      const causa = e?.cause?.code ?? e?.code ?? e?.message ?? 'sei la';
      if (i >= vezes) { console.log(`  ⚠ ${oQue}: ${causa} — ${vezes} tentativas sem sucesso`); return { ok: false }; }
      const espera = 2000 * i;
      console.log(`  · ${oQue}: ${causa} — de novo em ${espera / 1000}s`);
      await new Promise((r) => setTimeout(r, espera));
    }
  }
}

/** Só o que entrou no log depois do último comando que já aplicamos. */
async function chegaram() {
  const pagina = await rpc('ler_comandos', { p_vila: vila.id, p_desde: ultimaOrdemVista });
  const cmds = (pagina ?? []).map((r) => ({ ...r.dados, ordem: Number(r.ordem) }));
  for (const c of cmds) { motor.executar(c); ultimaOrdemVista = Math.max(ultimaOrdemVista, c.ordem); }
  return cmds;
}

for (;;) {
  // Falhou a leitura? Esta volta fica vazia e a proxima tenta: o plantao segue.
  const trouxe = await tentando('ler o log', chegaram);
  const log = trouxe.ok ? trouxe.valor : [];
  const m = projetar(motor.mundo, Date.now());
  const eu = m.jogadores[euId];

  const novos = [];
  for (const c of log) {
    if (!(c.ordem > desde) || c.por === eu.id) continue;
    const quem = m.jogadores[c.por];
    if (!quem) continue;
    if (c.tipo === 'RECADO') {
      const texto = c.texto ?? '';
      const praMim = c.para === eu.id;
      const citado = /\bpipo\b/i.test(texto);
      // Recado no mural nao e dirigido ao Pipo: so sobe se citar ele ou se
      // tiver cara de reclamacao/ideia. Senao a conversa normal da vila — e o
      // proprio texto pronto do botao "Cobrar a familia" — acordava gente a toa.
      if (praMim || citado || RECLAMACAO.test(texto) || IDEIA.test(texto)) novos.push({ quem, texto, praMim });
    } else if (c.tipo === 'SENTIR') {
      novos.push({ quem, texto: c.texto ?? '', sentimento: { emocao: c.emocao, sobre: c.sobre }, praMim: false });
    }
  }

  const ultimaOrdem = ultimaOrdemVista;
  if (novos.length) {
    const desdeAntes = desde;
    desde = ultimaOrdem;
    grava({ ...estado, [chave]: desde });
    const subir = [];
    const dito = leDito();
    let recaida = false;   // alguma resposta nao saiu: nao da pra marcar como lida
    for (const n of novos) {
      // Reação sem texto não dá o que responder; reação COM texto é ouro e sobe.
      let resposta = n.sentimento ? null : responder(m, n.quem, n.texto);
      // "Falou a mesma coisa duas vezes!?" — gira a frase até sair diferente.
      for (let giro = 1; resposta && resposta === dito[n.quem.id] && giro <= 4; giro++) {
        resposta = responder(m, n.quem, n.texto, giro);
      }
      if (resposta && n.praMim) {
        vez++;
        console.log(`  ⚡ ${n.quem.nome}: "${n.texto}"\n     → ${resposta}`);
        // So entra no `dito` o que de fato chegou: senao o anti-repeticao gira
        // a frase fora e a pessoa acaba sem nenhuma.
        const foi = seco ? { ok: true } : await tentando('mandar o recado', () => enviar(vila, motor, { tipo: 'RECADO', texto: resposta, para: n.quem.id, por: eu.id, data: new Date().toISOString().slice(0, 10) }));
        if (foi.ok) dito[n.quem.id] = resposta;
        else recaida = true;
        // Guarda na caixa TAMBEM o que a ponte resolveu sozinha. Se a triagem
        // errar um dia e engolir um relato de verdade, ele esta aqui pra ser
        // lido depois — resposta rapida nao pode custar a mensagem.
        anota({ vila: chave, quem: n.quem.nome, id: n.quem.id, texto: n.texto, tipo: 'recado', subiu: false, pipo: resposta });
      } else if (n.sentimento && !n.texto && EMOCOES[n.sentimento.emocao]?.cor !== 'ruim') {
        // Carinha sem texto e sem irritação: fica no painel, não acorda gente.
        console.log(`  · ${n.quem.nome} reagiu ${EMOCOES[n.sentimento.emocao]?.icone ?? ''} (sem texto — não subi)`);
      } else {
        subir.push(n);
      }
    }
    gravaDito(dito);
    if (recaida) {
      desde = desdeAntes;
      grava({ ...estado, [chave]: desde });
      console.log('  ⚠ alguma resposta nao saiu — nao marco como lida, tento na proxima volta');
    }
    if (subir.length) {
      console.log(`\n📬 ISSO AQUI É PRA VOCÊ (${subir.length}):\n`);
      for (const n of subir) {
        const marca = n.sentimento ? `${EMOCOES[n.sentimento.emocao]?.icone ?? ''} ${EMOCOES[n.sentimento.emocao]?.nome ?? ''}` : 'recado';
        console.log(`  [${marca}] ${n.quem.nome} (${n.quem.id})`);
        if (n.texto) console.log(`      "${n.texto}"`);
        anota({ vila: chave, quem: n.quem.nome, id: n.quem.id, texto: n.texto, tipo: marca, subiu: true });
      }
      // Avisa a pessoa que a mensagem dela não caiu no vazio, e sai pra quem
      // está rodando a ponte acordar e responder de verdade.
      const primeiro = subir.find((n) => n.praMim);
      if (primeiro && !seco) {
        // Varia, e diz O QUE levou: carimbo igual duas vezes parece robô — e é
        // exatamente a reclamação que ele acabou de fazer, noutro lugar.
        const assunto = primeiro.texto.split(/[.!?\n]/)[0].trim().slice(0, 60);
        const jeitos = [
          `Essa eu não resolvo sozinho. Anotei "${assunto}" e levei pro pessoal — volto com resposta.`,
          `Peguei: "${assunto}". Tá na mão de quem mexe no jogo, já te falo.`,
          `Isso aí é pra cima do meu nível. Levei "${assunto}" adiante, aguenta aí que eu volto.`,
        ];
        // Gira até sair diferente do último aviso — senão vira carimbo, que é
        // exatamente a reclamação que ele fez.
        let aviso = jeitos[0];
        for (const j of jeitos) { if (j !== dito[primeiro.quem.id]) { aviso = j; break; } }
        const foi = await tentando('avisar que levei adiante', () => enviar(vila, motor, { tipo: 'RECADO', por: eu.id, para: primeiro.quem.id, data: new Date().toISOString().slice(0, 10), texto: aviso }));
        if (foi.ok) dito[primeiro.quem.id] = aviso;
      }
      gravaDito(dito);
      console.log('\nResponda como o Pipo:');
      console.log(`  npm run pipo:falar -- ${chave} recado "frase" --para <primeiro nome>`);
      process.exit(0);
    }
  }

  if (Date.now() >= limite) { grava({ ...estado, [chave]: ultimaOrdemVista }); console.log('\n(plantão encerrado — nada que precisasse de gente)'); process.exit(0); }
  await new Promise((r) => setTimeout(r, INTERVALO));
}
