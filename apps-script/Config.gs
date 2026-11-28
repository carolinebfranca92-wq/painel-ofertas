/**
 * Config.gs
 * Constantes, segredos (somente Script Properties) e leitura da aba Config.
 * NENHUMA credencial fica no codigo nem na planilha.
 */

var TZ = 'America/Bahia';

var ABA = {
  CONFIG: 'Config',
  BRUTO: 'Bruto',
  HIST: 'Historico_Preco',
  FILA: 'Fila',
  MANUAL: 'Manual',
  METRICAS: 'Metricas',
  LOG: 'Log'
};

/* =====================================================================
 * BLOCO DE SUPOSICOES DA API SHOPEE (conferir na documentacao do painel
 * Open API do programa de afiliados). Se algo der erro de "Cannot query
 * field" ou "Unknown argument", ajuste SOMENTE este bloco.
 * ===================================================================== */
var SHOPEE_ENDPOINT = 'https://open-api.affiliate.shopee.com.br/graphql';

// Nomes dos argumentos de productOfferV2 (suposicao, conferir).
var SHOPEE_ARG = {
  keyword: 'keyword',
  sortType: 'sortType',
  page: 'page',
  limit: 'limit',
  listType: 'listType'
};

// Se TRUE, envia listType junto (valor em SHOPEE_LIST_TYPE). Padrao: nao envia.
var SHOPEE_USAR_LIST_TYPE = false;
var SHOPEE_LIST_TYPE = 0;

// Valores de sortType (suposicao baseada em integradores de terceiros):
// 1 relevancia, 2 mais vendidos, 3 preco maior, 4 preco menor, 5 maior comissao.
var SHOPEE_SORT = { RELEVANCIA: 1, VENDAS: 2, PRECO_DESC: 3, PRECO_ASC: 4, COMISSAO: 5 };

// Campos de productOfferV2.nodes CONFERIDOS na documentacao oficial do painel (27/11/2026).
// 'price' foi retirado porque a Shopee marcou como 'To Be Removed'; usamos priceMin.
var SHOPEE_CAMPOS = [
  'itemId', 'productName', 'commissionRate', 'priceMin', 'priceMax',
  'priceDiscountRate', 'sales', 'ratingStar', 'imageUrl', 'offerLink',
  'productLink', 'shopName', 'shopType'
];

// commissionRate vem como fracao em string ("0.0123" = 1,23%), confirmado na doc oficial.
var SHOPEE_COMISSAO_E_FRACAO = true;

// URL de origem usada em generateShortLink: 'productLink' ou 'offerLink'.
var SHOPEE_CAMPO_ORIGEM_LINK = 'productLink';
/* ===================== FIM DO BLOCO DE SUPOSICOES ==================== */

/* =====================================================================
 * BLOCO DE SUPOSICOES: conversionReport (metricas diarias de pedidos e
 * comissao da Shopee). NAO foi conferido na documentacao oficial (fica
 * atras do login). Se o Log mostrar "Cannot query field" ou "Unknown
 * argument" em 'metricas:conversionReport', ajuste SOMENTE este bloco.
 * Pedidos e comissao do dia so vao para o Supabase quando esta chamada
 * funciona; se der erro, essas duas colunas ficam intactas.
 * ===================================================================== */
var SHOPEE_CONV = {
  consulta: 'conversionReport',
  argInicio: 'purchaseTimeStart',          // unix segundos (inicio do dia em America/Bahia)
  argFim: 'purchaseTimeEnd',               // unix segundos (fim do dia)
  argLimite: 'limit',                      // itens por pagina (suposicao)
  argScroll: 'scrollId',                   // paginacao: enviar o scrollId devolvido em pageInfo
  limite: 500,
  maxPaginas: 20,                          // trava de seguranca contra laco infinito
  campoComissao: 'estimatedTotalCommission', // comissao estimada total de cada conversao
  campoConversao: 'conversionId',          // identificador da conversao (usado so como reserva de contagem)
  campoPedidos: 'orders',                  // lista de pedidos dentro de cada conversao ('' = contar conversoes)
  campoPedidoId: 'orderId',                // identificador do pedido dentro de campoPedidos
  campoNos: 'nodes',
  campoPageInfo: 'pageInfo',
  campoTemMais: 'hasNextPage',
  campoScrollRetorno: 'scrollId'
};
/* ===================== FIM DO BLOCO DE SUPOSICOES ==================== */

/* Supabase (tabela public.metricas_diarias). A URL e publica; a chave service_role NUNCA
 * fica aqui: so em Propriedades do script (SUPABASE_SERVICE_KEY). */
var SUPABASE_URL = 'https://fzsustrwzbrargtddxxj.supabase.co';
var SUPABASE_TABELA_METRICAS = 'metricas_diarias';

// Parametros padrao da aba Config: [chave, valor, descricao]
var CONFIG_PADRAO = [
  ['desconto_minimo', 30, 'Desconto minimo (%) para entrar na fila'],
  ['nota_minima', 4.6, 'Nota minima do produto (0 a 5)'],
  ['vendas_minimas', 200, 'Quantidade minima de vendidos'],
  ['comissao_minima', 5, 'Comissao minima (%)'],
  ['preco_min', 20, 'Preco minimo (R$)'],
  ['preco_max', 600, 'Preco maximo (R$)'],
  ['intervalo_min_telegram', 25, 'Intervalo minimo entre posts no Telegram (minutos)'],
  ['modo_automatico', false, 'TRUE aprova sozinho os melhores (DESLIGADO por padrao, veja o guia)'],
  ['auto_top_n', 3, 'No modo automatico: quantos itens aprovar por captura'],
  ['ordenacao_busca', 2, 'sortType da busca: 1 relevancia, 2 vendas, 3 preco maior, 4 preco menor, 5 comissao'],
  ['paginas_por_palavra', 2, 'Paginas buscadas por palavra-chave'],
  ['itens_por_pagina', 40, 'Itens por pagina (limit)'],
  ['listagem_geral', false, 'TRUE tambem faz uma busca geral sem palavra-chave (nicho "geral")'],
  ['max_candidatos_por_execucao', 20, 'Maximo de itens novos colocados na fila por captura'],
  ['dedup_dias', 7, 'Nao repetir o mesmo produto por X dias'],
  ['historico_dias', 30, 'Janela (dias) do historico de preco'],
  ['tolerancia_preco', 1.05, 'Preco de hoje precisa ser <= minimo historico x este fator'],
  ['expirar_horas', 48, 'Apos X horas sem envio, o item vira "expirada"'],
  ['max_envio_manual', 3, 'Maximo de posts por clique em "Enviar aprovadas agora"'],
  ['max_tentativas_envio', 3, 'Tentativas de envio antes de descartar o item']
];

var SLOTS_PADRAO = [
  ['manha', '07:00', '09:00', 3],
  ['almoco', '12:00', '13:30', 2],
  ['tarde', '15:00', '17:00', 3],
  ['noite', '19:00', '22:00', 4]
];

var NICHOS_PADRAO = [
  ['casa', 'organizador, panela, utensilios cozinha, cama banho'],
  ['beleza', 'skincare, protetor solar, perfume, maquiagem'],
  ['tech', 'fone bluetooth, carregador, smartwatch, suporte celular']
];

// ---------------------------------------------------------------- utilitarios

function agora_() { return new Date(); }

function fmt_(data, padrao) { return Utilities.formatDate(data, TZ, padrao); }

function hojeStr_(d) { return fmt_(d || agora_(), 'yyyy-MM-dd'); }

function ehData_(v) { return Object.prototype.toString.call(v) === '[object Date]'; }

function segredo_(nome) {
  var v = PropertiesService.getScriptProperties().getProperty(nome);
  if (!v) {
    throw new Error('Propriedade de script "' + nome + '" nao configurada. ' +
      'Va em Configuracoes do projeto > Propriedades do script e crie "' + nome + '".');
  }
  return String(v).trim();
}

function segredoOpcional_(nome) {
  var v = PropertiesService.getScriptProperties().getProperty(nome);
  return v ? String(v).trim() : '';
}

function parseNum_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  if (v === null || v === undefined || v === '') return 0;
  var s = String(v).trim().replace(/[^0-9,.\-]/g, '');
  if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.indexOf(',') >= 0) s = s.replace(',', '.');
  var n = Number(s);
  return isFinite(n) ? n : 0;
}

function parseBool_(v) {
  if (v === true) return true;
  var s = String(v).trim().toUpperCase();
  return s === 'TRUE' || s === 'SIM' || s === 'VERDADEIRO' || s === '1';
}

// Retorna minutos desde 00:00, ou NaN.
function parseHora_(v) {
  if (ehData_(v)) {
    var p = fmt_(v, 'HH:mm').split(':');
    return Number(p[0]) * 60 + Number(p[1]);
  }
  if (typeof v === 'number') {
    return v >= 0 && v < 1 ? Math.round(v * 1440) : NaN;
  }
  var m = String(v).trim().match(/^(\d{1,2})\s*[:h]\s*(\d{2})?/i);
  if (!m) return NaN;
  var h = Number(m[1]), mi = m[2] ? Number(m[2]) : 0;
  if (h > 24 || mi > 59) return NaN;
  return h * 60 + mi;
}

function slugify_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function arredonda2_(n) { return Math.round(n * 100) / 100; }

// ----------------------------------------------------------- leitura da Config

function lerConfig_() {
  var aba = obterAba_(ABA.CONFIG);
  var v = aba.getDataRange().getValues();
  var bruto = {};
  CONFIG_PADRAO.forEach(function (d) { bruto[d[0]] = d[1]; });
  var nichos = [];
  var slots = [];
  for (var i = 1; i < v.length; i++) {
    var chave = String(v[i][0] || '').trim();
    if (chave && v[i][1] !== '' && v[i][1] !== null) bruto[chave] = v[i][1];
    var nicho = String(v[i][4] || '').trim();
    var kws = String(v[i][5] || '').trim();
    if (nicho && kws) {
      nichos.push({
        nome: nicho,
        palavras: kws.split(',').map(function (s) { return s.trim(); }).filter(Boolean)
      });
    }
    var sn = String(v[i][7] || '').trim();
    if (sn) {
      var ini = parseHora_(v[i][8]);
      var fim = parseHora_(v[i][9]);
      var posts = parseNum_(v[i][10]);
      if (!isNaN(ini) && !isNaN(fim) && fim > ini) {
        slots.push({ nome: slugify_(sn) || sn, inicio: ini, fim: fim, posts: posts > 0 ? posts : 1 });
      }
    }
  }
  return {
    descontoMin: parseNum_(bruto.desconto_minimo),
    notaMin: parseNum_(bruto.nota_minima),
    vendasMin: parseNum_(bruto.vendas_minimas),
    comissaoMin: parseNum_(bruto.comissao_minima),
    precoMin: parseNum_(bruto.preco_min),
    precoMax: parseNum_(bruto.preco_max),
    intervaloMin: parseNum_(bruto.intervalo_min_telegram),
    modoAutomatico: parseBool_(bruto.modo_automatico),
    autoTopN: parseNum_(bruto.auto_top_n),
    ordenacao: parseNum_(bruto.ordenacao_busca) || SHOPEE_SORT.VENDAS,
    paginas: Math.max(1, parseNum_(bruto.paginas_por_palavra)),
    limite: Math.max(1, parseNum_(bruto.itens_por_pagina)),
    listagemGeral: parseBool_(bruto.listagem_geral),
    maxCandidatos: Math.max(1, parseNum_(bruto.max_candidatos_por_execucao)),
    dedupDias: parseNum_(bruto.dedup_dias),
    historicoDias: parseNum_(bruto.historico_dias),
    tolerancia: parseNum_(bruto.tolerancia_preco) || 1.05,
    expirarHoras: parseNum_(bruto.expirar_horas),
    maxEnvioManual: Math.max(1, parseNum_(bruto.max_envio_manual)),
    maxTentativas: Math.max(1, parseNum_(bruto.max_tentativas_envio)),
    nichos: nichos,
    slots: slots
  };
}
