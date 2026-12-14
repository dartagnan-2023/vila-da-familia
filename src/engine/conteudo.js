// ---------------------------------------------------------------------------
// Todo o balanceamento vive aqui. Mexer nestes numeros muda o jogo inteiro
// sem tocar em uma linha de logica.
//
// Referencia de ritmo (ver docs/ESTUDO-JOGABILIDADE.md): Hay Day comeca com
// trigo em 2 minutos e nao tem energia. O limite e tempo, semente e canteiro.
// ---------------------------------------------------------------------------

const MIN = 60_000, HORA = 60 * MIN;

export const CONFIG = {
  diasPorEstacao: 12,
  energiaMax: 10,               // legado: energia nao limita mais nada
  comumMax: 100,
  tilesPorHerdade: 9,
  canteirosMax: 12,             // 9 de nascenca + ate 3 comprados
  precoCanteiro: [60, 90, 120], // o 10o, o 11o e o 12o
  construcoesPorHerdade: 3,          // de nascenca
  vagasNosNiveis: [10, 20, 30],      // e mais uma em cada um destes
  feedMax: 300,
  encomendasAbertas: 3,
  filaMaquina: 5,               // quantos cabiam empilhados no moinho/forno ATE 14/12/2026
  filaMaquinaNova: 10,          // quantos cabem desde filaDesde (ver filaMaxima)
  filaDesde: '2026-12-15',      // antes disto a fila era 5: o passado fica como estava
  moedaPorMinuto: 1,            // o que a encomenda paga pelo TEMPO que a planta leva
  encomendaCadeia: '2026-12-15', // desde quando o pedido conta a cadeia inteira (ver minutosDaCadeia)
};

// A vendinha: cada um poe o que sobra a venda para a familia. O preco anda entre
// o de feira e o dobro dele — a encomenda paga 1,5x, entao comprar do parente
// ate esse ponto ainda compensa para quem compra, e rende mais para quem vende.
export const VENDINHA = {
  lotes: 3,          // lotes gratis por pessoa
  lotesCeleiro: 3,   // o Celeiro (nv 6) abre mais estes
  precoMin: 1,       // x preco de feira
  precoMax: 2,
  qtdMax: 20,
};

export const ESTACOES = ['Primavera', 'Verao', 'Outono', 'Inverno'];

// `minutos`: tempo de relogio ate ficar pronta. `rende`: unidades por colheita.
// `nivel`: quando desbloqueia. `xp`: ao colher. Curva copiada do Hay Day.
export const CULTURAS = {
  trigo:   { nome: 'Trigo',   minutos: 2,   nivel: 1,  xp: 1,  rende: 2, semente: 1,  preco: 2,  agua: 1, solo: 0, estacoes: ESTACOES },
  flor:    { nome: 'Flor',    minutos: 3,   nivel: 2,  xp: 2,  rende: 1, semente: 2,  preco: 4,  agua: 1, solo: 0, estacoes: ESTACOES, poliniza: true, harmonia: 1 },
  milho:   { nome: 'Milho',   minutos: 5,   nivel: 3,  xp: 3,  rende: 2, semente: 2,  preco: 4,  agua: 2, solo: 0, estacoes: ['Primavera', 'Verao', 'Outono'] },
  cenoura: { nome: 'Cenoura', minutos: 10,  nivel: 4,  xp: 5,  rende: 2, semente: 3,  preco: 6,  agua: 2, solo: 1, estacoes: ['Primavera', 'Outono', 'Inverno'] },
  abobora: { nome: 'Abóbora', minutos: 30,  nivel: 5,  xp: 12, rende: 1, semente: 6,  preco: 20, agua: 3, solo: 2, estacoes: ['Verao', 'Outono'] },
  arroz:   { nome: 'Arroz',   minutos: 60,  nivel: 7,  xp: 20, rende: 2, semente: 8,  preco: 18, agua: 5, solo: 2, estacoes: ['Primavera', 'Verao'] },
  cafe:    { nome: 'Café',    minutos: 240, nivel: 10, xp: 60, rende: 1, semente: 20, preco: 90, agua: 3, solo: 3, estacoes: ['Outono', 'Inverno'] },
};

// Cadeia de producao: o segundo loop. "Sempre tem algo no forno".
export const PRODUTOS = {
  farinha: { nome: 'Farinha', maquina: 'moinho', entrada: { trigo: 2 },   minutos: 3,  xp: 3,  preco: 6 },
  pao:     { nome: 'Pao',     maquina: 'forno',  entrada: { farinha: 2 }, minutos: 5,  xp: 6,  preco: 16 },
  bolo:    { nome: 'Bolo',    maquina: 'forno',  entrada: { farinha: 2, milho: 2 }, minutos: 12, xp: 15, preco: 40 },
};

export const CONSTRUCOES = {
  moinho:      { nome: 'Moinho',      nivel: 3, custo: { madeira: 10, moedas: 40 }, efeito: 'moinho',     texto: 'Moi trigo em farinha (3 min). Farinha vale 3x o trigo.' },
  forno:       { nome: 'Forno',       nivel: 5, custo: { madeira: 15, pedra: 5, moedas: 80 }, efeito: 'forno', texto: 'Assa pão (5 min) e bolo (12 min) com farinha.' },
  poco:        { nome: 'Poço',        nivel: 2, custo: { madeira: 8,  moedas: 20 }, efeito: 'agua',      texto: 'Cuidar da sede consome metade da água comum.' },
  colmeia:     { nome: 'Colmeia',     nivel: 4, custo: { madeira: 6,  moedas: 15 }, efeito: 'poliniza',  texto: '+15% de colheita para as herdades VIZINHAS.' },
  composteira: { nome: 'Composteira', nivel: 3, custo: { madeira: 5,  moedas: 10 }, efeito: 'solo', semVaga: true, texto: 'Soma 3 de fertilidade por dia na tua horta (todo mundo já ganha 2) e devolve 1 de terra pra vila. Não ocupa vaga.' },
  celeiro:     { nome: 'Celeiro',     nivel: 6, custo: { madeira: 12, moedas: 30 }, efeito: 'estoque',   texto: '+20% no preço de venda.' },
  forja:       { nome: 'Forja',       nivel: 8, custo: { madeira: 14, pedra: 10, moedas: 40 }, efeito: 'ferramenta', poluicao: 2, texto: 'Machado e picareta descansam na metade do tempo, mas polui os vizinhos.' },
};

// Obras coletivas: ninguem conclui sozinho. E o contrato social do jogo.
//
// Duas fases. A fase 1 e barata: existe pra ensinar que doar vale a pena. A
// fase 2 so aparece quando a 1 inteira esta pronta, e custa caro de proposito:
// e o ralo do ouro de quem ja comprou tudo (12 canteiros, 3 vagas cheias) e,
// de quebra, devolve pra vila o objetivo comum que acabou junto com a Escola.
export const OBRAS = {
  ponte:    { nome: 'Ponte',   fase: 1, custo: { madeira: 40, pedra: 20 },  bonus: 'velocidade', texto: 'Tudo cresce 10% mais rápido para TODOS.' },
  praca:    { nome: 'Praça',   fase: 1, custo: { madeira: 25, moedas: 100 }, bonus: 'harmonia',   texto: '+2 de harmonia por dia.' },
  acude:    { nome: 'Açude',   fase: 1, custo: { pedra: 35, moedas: 60 },   bonus: 'agua',       texto: 'A água comum recarrega 50% mais rápido.' },
  escola:   { nome: 'Escola',  fase: 1, custo: { madeira: 30, pedra: 15, moedas: 80 }, bonus: 'sabedoria', texto: 'Colheitas rendem +1 unidade.' },

  mercado:    { nome: 'Mercado',           fase: 2, custo: { madeira: 60, moedas: 800 },            bonus: 'comercio', texto: 'Toda encomenda paga +20% para TODOS.' },
  festa:      { nome: 'Festa da Colheita', fase: 2, custo: { madeira: 40, pedra: 40, moedas: 600 }, bonus: 'festa',    texto: 'Sábado e domingo tudo cresce em DOBRO.' },
  biblioteca: { nome: 'Biblioteca',        fase: 2, custo: { pedra: 50, moedas: 1200 },             bonus: 'estudo',   texto: 'Tudo que a família faz rende +30% de XP.' },
};

// O caixa da familia: quem tem sobrando guarda, quem esta duro tira. O teto
// diario existe pra ninguem esvaziar o caixa de uma vez — e pra sobrar amanha.
export const FUNDO = {
  tetoPorDia: 100,
  passos: [10, 50, 200],
};

// XP por acao que nao e colheita nem producao.
export const XP = {
  plantar: 1, cuidar: 1, ajudar: 5, cortar: 2, minerar: 2, arvore: 4,
  construir: 10, doar: 3, presente: 2, abraco: 1, recado: 1, encomendaBase: 5, missao: 5,
  anunciar: 1, comprar: 2, sentir: 2,
};
/** XP acumulado necessario para estar no nivel n: 10, 30, 60, 100, 150... */
export const xpParaNivel = (n) => 5 * (n - 1) * n;
export function nivelDe(xp) {
  let n = 1;
  while (xpParaNivel(n + 1) <= xp) n++;
  return n;
}

export const TEMPO = {
  hora: HORA,
  minuto: MIN,
  descansoMachado: 2 * MIN,     // sem energia, a ferramenta e o limite
  descansoPicareta: 4 * MIN,
  // A planta pede ajuda (sede/praga/mato) e PARA ate alguem resolver.
  // So culturas de 10 min ou mais; nos pontos abaixo do crescimento.
  pedidoMinimoMinutos: 10,
  pontosDePedido: [0.4, 0.75],
  passandoDoPontoMinutos: 10,   // madura ha tanto tempo = pede pra alguem colher
  chanceSegundoPedido: 0.5,
};

export const PROBLEMAS = {
  sede:  { nome: 'sede',  icone: '💧', verbo: 'regou', agua: true },
  praga: { nome: 'praga', icone: '🐛', verbo: 'tirou a praga de' },
  mato:  { nome: 'mato',  icone: '🌿', verbo: 'capinou' },
};

// O que dá pra sentir. Uma batida, sem texto: é assim que a vila fala rápido.
// O texto é opcional — quando vem, é ouro pra próxima atualização.
export const EMOCOES = {
  amei:    { icone: '😍', nome: 'Amei',        cor: 'bom' },
  ri:      { icone: '😂', nome: 'Me diverti',  cor: 'bom' },
  tantofaz:{ icone: '😐', nome: 'Tanto faz',   cor: '' },
  irritou: { icone: '😤', nome: 'Me irritou',  cor: 'ruim' },
  travei:  { icone: '🤯', nome: 'Não entendi', cor: 'ruim' },
  ideia:   { icone: '💡', nome: 'Tenho ideia',  cor: '' },
};

// Momentos em que o Pipo puxa conversa. Um por vez, no máximo um por hora.
export const MOMENTOS = {
  nivel:      'Subiu de nível. Valeu a pena chegar aqui?',
  encomenda:  'Entregou o pedido. Foi fácil demais, difícil demais, ou no ponto?',
  ajudou:     'Você ajudou alguém agora. Isso é o melhor do jogo ou é obrigação?',
  ajudaram:   'Alguém cuidou da sua horta. O que você sentiu?',
  obra:       'A obra ficou pronta. A família merece o quê agora?',
  praga:      'Perdeu planta pra praga. Isso é desafio bom ou sacanagem?',
  voltou:     'Faz tempo que você não aparecia. O que te trouxe de volta?',
  primeiraColheita: 'Primeira colheita. Deu vontade de continuar?',
};

// Missoes do dia: 3 sorteadas por dia (semente + dia), iguais para todos.
export const MISSOES = [
  { chave: 'cuidados',   meta: 3, texto: 'Cuide de 3 plantas',       premio: { moedas: 8 } },
  { chave: 'plantios',   meta: 6, texto: 'Plante 6 canteiros',       premio: { moedas: 6 } },
  { chave: 'colheitas',  meta: 8, texto: 'Colha 8 canteiros',        premio: { moedas: 12 } },
  { chave: 'ajudas',     meta: 1, texto: 'Ajude um parente',         premio: { moedas: 10 } },
  { chave: 'ajudas',     meta: 3, texto: 'Ajude 3 vezes',            premio: { moedas: 25 } },
  { chave: 'abracos',    meta: 2, texto: 'Abrace 2 pessoas',         premio: { moedas: 6 } },
  { chave: 'cortes',     meta: 2, texto: 'Corte lenha 2 vezes',      premio: { moedas: 8 } },
  { chave: 'arvores',    meta: 1, texto: 'Replante a mata',          premio: { moedas: 12 } },
  { chave: 'doacoes',    meta: 1, texto: 'Doe para a obra da vila',  premio: { moedas: 10 }, exige: 'obra' },
  { chave: 'vendas',     meta: 3, texto: 'Venda 3 vezes',            premio: { moedas: 8 } },
  { chave: 'recados',    meta: 1, texto: 'Deixe um recado no mural', premio: { moedas: 4 } },
  { chave: 'encomendas', meta: 1, texto: 'Entregue uma encomenda',   premio: { moedas: 15 } },
  { chave: 'producoes',  meta: 2, texto: 'Produza 2 vezes',          premio: { moedas: 10 } },
];

// ---------------------------------------------------------------------------
// A Feira da Vila: a meta coletiva da SEMANA.
//
// As obras foram desenhadas pra terminar — e terminaram, todas as sete. Quando
// acabaram, acabou junto o motivo de aparecer: "a gente já fez tudo pela vila,
// ou seja, não preciso mais nem jogar". Isto aqui recomeça toda segunda.
//
// O detalhe que faz a coisa funcionar: a meta nao conta QUANTAS vezes foi
// feito, conta QUANTAS PESSOAS fizeram a propria cota. Um bot sozinho — por
// mais trabalhador que seja — nunca fecha a feira. Precisa de gente.
// ---------------------------------------------------------------------------
export const METAS = [
  { chave: 'ajudas',     cota: 3,  texto: 'cuidar da horta de um parente', unidade: 'ajudas' },
  { chave: 'encomendas', cota: 3,  texto: 'entregar encomendas',           unidade: 'entregas' },
  { chave: 'colheitas',  cota: 10, texto: 'colher a lavoura',              unidade: 'colheitas' },
  { chave: 'arvores',    cota: 2,  texto: 'replantar a mata',              unidade: 'mudas' },
  { chave: 'abracos',    cota: 2,  texto: 'abraçar quem é da casa',        unidade: 'abraços' },
  { chave: 'producoes',  cota: 3,  texto: 'botar o moinho e o forno pra rodar', unidade: 'fornadas' },
  { chave: 'plantios',   cota: 12, texto: 'encher os canteiros',           unidade: 'plantios' },
];

// ---------------------------------------------------------------------------
// O mutirao: a vila nao para porque alguem sumiu.
//
// Hoje a terra da vila esta em 1 de 100 e falta exatamente a Composteira de
// duas pessoas que nao abrem o jogo. Cobrar no mural nao resolve: o mural so e
// lido por quem ja entrou. Entao quem esta aqui levanta a benfeitoria na terra
// de quem nao aparece, com a madeira do proprio bolso, e a pessoa fica devendo
// o dinheiro pra vila.
//
// A divida NAO entra em `moedas`. Plantar exige `moedas >= semente`, entao
// saldo negativo de verdade tranca a pessoa fora do jogo justamente no dia em
// que ela volta — o contrario do que o mutirao existe pra fazer. Fica em campo
// proprio, aparece como saldo negativo, e a vila desconta um pouco por dia.
// ---------------------------------------------------------------------------
export const MUTIRAO = {
  desde: '2026-12-03',    // antes disto ninguem devia nada: o passado fica como estava
  sumidoDias: 3,          // so na terra de quem nao da as caras ha 3 dias
  podem: ['composteira'], // so o que serve a vila inteira, nunca o que so enriquece o dono
  cobraPorDia: 5,         // quanto a vila desconta por dia de quem esta devendo
};

// O adubo: a unica torneira que liga dinheiro a terra comum.
//
// "Nao tenho em que gastar meu dinheiro. Estou com 16k e nao tenho nada de
// divertido pra fazer com essa grana" (Leandro, 08/12) — e no mesmo dia a terra
// da vila estava em 5 de 100, com praga comendo lavoura. Eram o mesmo buraco:
// o dinheiro nao tinha onde sair e a terra nao tinha de onde vir.
//
// Um saco por pessoa por dia, de proposito. Sem a trava, quem tem dinheiro
// resolve a terra sozinho num clique e ela deixa de ser assunto da familia.
export const ADUBO = { preco: 100, pontos: 10 };

// Patrocinar festa: o dinheiro vira festa pra vila inteira, com nome de quem
// pagou. "Deveria dar pra patrocinar festas. O cenario mudaria, ficaria com
// clima de festa, e apareceria quem foi que deu a festa" (Leandro, 08/12).
//
// Tres tamanhos porque o ponto e ESCOLHER quanto gastar: com a familia tendo
// terminado as sete obras, sobrou dinheiro e nenhuma decisao pra tomar com ele.
// O bonus e o mesmo da festa que a Feira ja dava (FEIRA.festaBonus): festa e
// uma coisa so no jogo, venha ela de onde vier.
export const FESTA = {
  tamanhos: [
    { chave: 'festinha', nome: 'Festinha',  icone: '🎈', preco: 500,  dias: 2, texto: 'uma lembrancinha pra semana' },
    { chave: 'festa',    nome: 'Festa',     icone: '🎉', preco: 1500, dias: 4, texto: 'o fim de semana inteiro e sobra' },
    { chave: 'festanca', nome: 'Festança',  icone: '🎊', preco: 4000, dias: 7, texto: 'uma semana cheia — a vila nao esquece' },
  ],
  harmonia: 5,
};

// Enfeites da herdade: dinheiro que vira coisa de olhar.
//
// "Vamos pensar em mais atividades, pra poder gastar a grana ganha" (Leandro,
// 08/12, logo depois da festa). A festa passa; o enfeite fica. Cada um custa
// caro, aparece na herdade de quem pagou pra vila inteira ver, e NAO da
// vantagem nenhuma de jogo — de proposito: se desse, viraria obrigacao em vez
// de gosto, e quem tem mais dinheiro jogaria melhor.
//
// Um de cada por herdade, cinco no total, porque sao cinco os cantos livres
// dentro da cerca. Somados dao 14.800 moedas: mais do que a familia tinha
// parado quando isto foi escrito.
export const ENFEITES = [
  { chave: 'flores',  nome: 'Canteiro de girassóis', icone: '🌻', preco: 400,  texto: 'a primeira coisa que se vê da estrada' },
  { chave: 'lampiao', nome: 'Lampião de ferro',      icone: '🏮', preco: 900,  texto: 'fica aceso mesmo quando não tem ninguém' },
  { chave: 'fonte',   nome: 'Fonte de pedra',        icone: '⛲', preco: 2000, texto: 'água correndo só pelo gosto de ouvir' },
  { chave: 'pombal',  nome: 'Pombal',                icone: '🕊️', preco: 3500, texto: 'os pombos vão e voltam todo dia' },
  { chave: 'estatua', nome: 'Estátua da família',    icone: '🗿', preco: 8000, texto: 'pra quem vier depois saber quem fez isso aqui' },
];

export const ENFEITE_HARMONIA = 2;

export const enfeiteDe = (chave) => ENFEITES.find((e) => e.chave === chave) ?? null;

export const FEIRA = {
  desde: '2026-11-09',  // antes disto a Feira nao existia: o passado fica como estava
  pessoasMin: 2,
  // Domingo sem ninguem: o Pipo fecha pra vila nao passar em branco. A data
  // existe porque TODA regra nova re-julga o log inteiro — sem ela, a regra
  // fechava feiras em domingos ja vividos, ligava festa no passado (que
  // acelera o crescimento) e mudava colheitas la atras em cascata.
  sozinhoDesde: '2026-11-22',      // duas pessoas bastam: o Pipo segura uma ponta, falta uma de carne e osso
  premio: 60,         // moedas para CADA um que cumpriu a cota
  harmonia: 12,
  festaDias: 3,       // e a vila inteira cresce mais rapido por 3 dias
  festaBonus: 0.25,
};

// Limiares de destino: quando um comum cruza a linha, o mundo inteiro sente.
export const LIMIARES = {
  secaAgua: 25,
  desmatamento: 30,
  soloExausto: 30,
  harmoniaBaixa: 20,
  harmoniaAlta: 80,
};

export const SPRITES = ['🧑‍🌾', '👩‍🌾', '🧓', '👴', '👦', '👧', '🧔', '👵'];

/** Preco de venda de qualquer item do celeiro (cultura ou produto). */
export const precoDe = (chave) => CULTURAS[chave]?.preco ?? PRODUTOS[chave]?.preco ?? 0;
export const nomeDe = (chave) => CULTURAS[chave]?.nome ?? PRODUTOS[chave]?.nome ?? chave;
export const xpDe = (chave) => CULTURAS[chave]?.xp ?? PRODUTOS[chave]?.xp ?? 0;
