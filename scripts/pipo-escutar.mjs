// ---------------------------------------------------------------------------
// O ouvido do Pipo — ao vivo.
//
// A rotina de hora em hora era o tempo de resposta dele: você escrevia, ele
// respondia até 60 minutos depois. Dentro de uma conversa isso não é conversa.
//
// Este script fica escutando a vila e SAI no instante em que alguém fala com o
// Pipo, reclama, ou deixa uma reação. Quem está rodando ele (eu, nesta sessão)
// é acordado na hora, lê o que foi dito, escreve a resposta do Pipo com
// `pipo:falar` e põe o ouvido de volta. Resposta em segundos, não em uma hora.
//
// Zero API: quem pensa a frase é quem está na conversa, não um modelo pago por
// mensagem. O custo é o mesmo de qualquer outro comando que eu já rodo aqui.
//
//   npm run pipo:escutar -- VILA-XXXXX-XXXXX            espera (até 50 min)
//   npm run pipo:escutar -- VILA-XXXXX-XXXXX --minutos 10
//   npm run pipo:escutar -- VILA-XXXXX-XXXXX --desde 0  conta tudo como novo
//
// Sai com 0 quando ouviu alguma coisa (e imprime o quê), 0 e "nada" no fim do
// prazo. O marcador de onde parou fica em `.pipo-ouvido.json`.
// ---------------------------------------------------------------------------
import { readFileSync, writeFileSync } from 'node:fs';
import { abrirVila } from './vila-remota.mjs';
import { EMOCOES } from '../src/engine/conteudo.js';

const ARQ = new URL('../.pipo-ouvido.json', import.meta.url);
const NOME_PIPO = 'Pipo';
const INTERVALO = 12e3;   // de 12 em 12 segundos: rápido pro jogo, leve pro banco

const args = process.argv.slice(2);
const chave = args.find((a) => a.startsWith('VILA-'))?.toUpperCase();
const opcao = (n, padrao) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : padrao; };
const minutos = Number(opcao('minutos', 50));

if (!chave) {
  console.error('uso: npm run pipo:escutar -- VILA-XXXXX-XXXXX [--minutos 50]');
  process.exit(1);
}

const lido = () => { try { return JSON.parse(readFileSync(ARQ, 'utf-8')); } catch { return {}; } };
const grava = (o) => { try { writeFileSync(ARQ, JSON.stringify(o, null, 2)); } catch {} };

// Palavra dura não é problema: é sinal de que alguém se importa o bastante.
const IRRITACAO = /\b(merda|porra|caralho|bosta|droga|lixo|odiei|odeio|horr[ií]vel|p[ée]ssimo|travou|bug|n[ãa]o funciona|imposs[ií]vel|desisto|chato|saco|cansei|confus[ao])\b/i;

/** O que, no feed novo, merece acordar quem está escutando. */
function escutar(mundo, euId, desde) {
  const out = [];
  for (const l of mundo.feed) {
    if (l.seq <= desde || l.ator === euId) continue;
    const quem = mundo.jogadores[l.ator]?.nome ?? 'alguém';
    if (l.tipo === 'RECADO') {
      const texto = l.texto.replace(/^[^:]+: "/, '').replace(/"$/, '');
      const praMim = l.ref?.para === euId;
      const citado = /\bpipo\b/i.test(texto);
      if (praMim || citado || !l.ref?.para) {
        out.push({ seq: l.seq, de: quem, deId: l.ator,
          tipo: praMim ? 'falou comigo' : citado ? 'me citou' : 'mural',
          texto, urgente: IRRITACAO.test(texto) });
      }
    } else if (l.tipo === 'SENTIU') {
      const s = (mundo.sentimentos ?? []).find((x) => x.seq === l.seq);
      if (s) out.push({ seq: l.seq, de: quem, deId: l.ator, tipo: 'reação',
        texto: s.texto ?? '', emocao: `${EMOCOES[s.emocao]?.icone ?? ''} ${EMOCOES[s.emocao]?.nome ?? s.emocao}`,
        sobre: s.sobre, urgente: EMOCOES[s.emocao]?.cor === 'ruim' });
    } else if (l.tipo === 'JOGADOR_ENTROU') {
      out.push({ seq: l.seq, de: quem, deId: l.ator, tipo: 'chegou agora', texto: `${quem} entrou na vila pela primeira vez` });
    }
  }
  return out;
}

const estado = lido();
const { motor: primeiro } = await abrirVila(chave);
const euId = Object.values(primeiro.mundo.jogadores).find((p) => p.nome === NOME_PIPO)?.id;
if (!euId) { console.error(`O ${NOME_PIPO} não está nessa vila.`); process.exit(1); }

let desde = Number(opcao('desde', estado[chave] ?? primeiro.mundo.seq));
const limite = Date.now() + minutos * 60e3;
console.log(`👂 o Pipo está ouvindo a ${chave} (de ${INTERVALO / 1000} em ${INTERVALO / 1000}s, por até ${minutos} min)`);

for (;;) {
  const { motor } = await abrirVila(chave);
  const novos = escutar(motor.mundo, euId, desde);
  if (novos.length) {
    grava({ ...estado, [chave]: motor.mundo.seq });
    console.log(`\n📬 CHEGOU PRO PIPO (${novos.length}):\n`);
    for (const n of novos) {
      console.log(`  ${n.urgente ? '🔥 ' : ''}[${n.tipo}] ${n.de}${n.emocao ? ` — ${n.emocao}` : ''}${n.sobre ? ` (${n.sobre})` : ''}`);
      if (n.texto) console.log(`      "${n.texto}"`);
      console.log(`      id: ${n.deId}`);
    }
    console.log('\nResponda como o Pipo:');
    console.log(`  npm run pipo:falar -- ${chave} recado "frase" --para <primeiro nome>`);
    process.exit(0);
  }
  if (Date.now() >= limite) {
    grava({ ...estado, [chave]: motor.mundo.seq });
    console.log('\n(nada novo — o Pipo ficou ouvindo e ninguém falou)');
    process.exit(0);
  }
  desde = Math.max(desde, 0);
  await new Promise((r) => setTimeout(r, INTERVALO));
}
