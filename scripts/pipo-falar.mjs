// A boca do Pipo: manda o que ele diz ou dá, de fora do jogo. Zero API — quem
// pensa a frase é quem chama (uma pessoa, ou o Claude do app pela assinatura).
//
//   npm run pipo:falar -- CHAVE recado "Juliana, teu arroz tava com sede, molhei"
//   npm run pipo:falar -- CHAVE recado "..." --para juliana
//   npm run pipo:falar -- CHAVE abraco --para jessica
//   npm run pipo:falar -- CHAVE presente --para lelecs --item trigo --qtd 5
//
// O nome depois de --para pode ser o primeiro nome (ele acha o id sozinho).
import { abrirVila, enviar } from './vila-remota.mjs';

const args = process.argv.slice(2);
const chave = args.find((a) => a.startsWith('VILA-'));
const acao = args.find((a) => ['recado', 'abraco', 'presente'].includes(a));
const opcao = (nome, padrao = null) => { const i = args.indexOf(`--${nome}`); return i >= 0 ? args[i + 1] : padrao; };
const depois = args.slice(args.indexOf(acao) + 1);
const texto = depois.find((a, i) => !a.startsWith('--') && !depois[i - 1]?.startsWith('--'));

if (!chave || !acao) {
  console.error('uso: npm run pipo:falar -- VILA-XXXXX-XXXXX recado "texto" [--para nome]');
  console.error('     npm run pipo:falar -- VILA-XXXXX-XXXXX abraco --para nome');
  console.error('     npm run pipo:falar -- VILA-XXXXX-XXXXX presente --para nome --item trigo --qtd 5');
  process.exit(1);
}

const { vila, log, motor } = await abrirVila(chave);
const eu = Object.values(motor.mundo.jogadores).find((p) => p.nome === 'Pipo');
if (!eu) { console.error('O Pipo não está nessa vila.'); process.exit(1); }

// ---------------------------------------------------------------------------
// Duas travas pro mural — e só pro mural (recado sem --para). Recado com nome
// é resposta a alguém e nunca é spam; mural é megafone.
//
// Honestidade sobre a origem disto: eu vim consertar um spam do Pipo que NÃO
// existe. A mesma cobrança da Composteira aparece 11 vezes no mural, mas é do
// Leandro — os 6 murais do Pipo em dois meses são todos diferentes. Fica assim
// mesmo porque a regra é certa e quem pode quebrá-la sou eu: o mural do Pipo é
// escrito pelo modelo na tarefa de hora em hora, e a única barreira era um
// "não repita o que já disse" no SKILL.md. Pedido a modelo falha calado.
//
// A segunda trava é a frase do Leandro: "tou só cobrando, mas ninguém entra,
// então a cobrança não se sustenta". Uma linha no mural espera ser lida;
// enquanto ninguém passa, a próxima não acrescenta nada — só empilha. Quando
// alguém voltar, o Pipo fala de novo, uma vez. (O mural alcança só quem já
// abriu o jogo; pra chamar quem está fora existe o pipo:avisar, que vai no
// celular. Cobrança no mural é megafone apontado pra sala vazia.)
// ---------------------------------------------------------------------------
function travaDoMural() {
  const meusMurais = log.filter((c) => c.tipo === 'RECADO' && !c.para && c.por === eu.id);

  const igual = meusMurais.find((c) => c.texto?.trim() === texto.trim());
  if (igual) {
    const quando = igual.em ? new Date(igual.em).toLocaleDateString('pt-BR') : 'antes';
    return `o Pipo já disse exatamente isso no mural (${quando}). Repetir não avisa ninguém, só empilha.`;
  }

  const ultimo = meusMurais.at(-1);
  if (!ultimo) return null;                       // primeira vez: pode falar
  const alguemPassou = log.some((c) => c.ordem > ultimo.ordem && c.por !== eu.id);
  if (!alguemPassou) {
    const quando = ultimo.em ? new Date(ultimo.em).toLocaleDateString('pt-BR') : 'antes';
    return `ninguém entrou na vila desde o último mural do Pipo (${quando}) — aquela linha ainda não foi lida por ninguém. Falar de novo é gritar em sala vazia.`;
  }
  return null;
}


const acha = (nome) => {
  if (!nome) return undefined;
  const p = Object.values(motor.mundo.jogadores).find((x) => x.id === nome || x.nome.toLowerCase().startsWith(String(nome).toLowerCase()));
  if (!p) { console.error(`não achei "${nome}" na vila. Tem: ${Object.values(motor.mundo.jogadores).map((x) => x.nome).join(', ')}`); process.exit(1); }
  return p.id;
};

const para = acha(opcao('para'));
const cmds = {
  recado: () => ({ tipo: 'RECADO', texto, para }),
  abraco: () => ({ tipo: 'ABRACAR', para }),
  presente: () => ({ tipo: 'PRESENTEAR', para, recurso: opcao('recurso', 'colheita'), item: opcao('item'), quantidade: Number(opcao('qtd', 3)) }),
};
if (acao === 'recado' && !texto) { console.error('faltou o texto do recado'); process.exit(1); }

if (acao === 'recado' && !para && !args.includes('--forcar')) {
  const impede = travaDoMural();
  if (impede) {
    console.error(`✗ não mandei: ${impede}`);
    console.error('  (se for mesmo pra mandar, repita com --forcar)');
    process.exit(2);
  }
}

const pronto = { ...cmds[acao](), por: eu.id, data: new Date().toISOString().slice(0, 10) };

// --ensaio: passa pelas travas e mostra o que sairia, sem escrever no log da
// vila. É o que torna a trava do mural testável sem sujar o mural pra testar.
if (args.includes('--ensaio')) {
  console.log(`(ensaio) passaria: ${JSON.stringify(pronto)}`);
  process.exit(0);
}

const r = await enviar(vila, motor, pronto);
console.log(r.ok ? `✓ ${r.eventos?.[0]?.texto ?? 'feito'}` : `✗ ${r.erro}`);
