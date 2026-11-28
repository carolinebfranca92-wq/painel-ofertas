/**
 * Planilha.gs
 * Criacao das abas, leitura/escrita da Fila, Historico_Preco, Bruto e Log.
 */

var FILA_HEADERS = [
  'aprovar', 'status', 'item_id', 'produto', 'preço de', 'preço por', '% off',
  'nota', 'vendidos', 'comissão %', 'link afiliado', 'sub_id', 'nicho', 'slot',
  'imagem', 'cupom', 'copy pronta', 'copy whatsapp', 'data envio',
  'data captura', 'observação', 'score', 'tentativas'
];
// Colunas gravadas como texto puro (evita que o Sheets "interprete" datas e formulas).
var FILA_COLUNAS_TEXTO = [
  'status', 'item_id', 'produto', 'link afiliado', 'sub_id', 'nicho', 'slot',
  'imagem', 'cupom', 'copy pronta', 'copy whatsapp', 'data envio',
  'data captura', 'observação'
];
var BRUTO_HEADERS = [
  'data captura', 'nicho', 'palavra-chave', 'item_id', 'produto', 'preço',
  'preço min', 'preço max', '% off', 'nota', 'vendidos', 'comissão %',
  'loja', 'tipo loja', 'imagem', 'link produto', 'link oferta'
];
var HIST_HEADERS = ['item_id', 'data', 'preço'];
var LOG_HEADERS = ['data', 'nível', 'origem', 'mensagem'];

var STATUS = {
  CAPTADA: 'captada', APROVADA: 'aprovada', ENVIADA_TG: 'enviada_tg',
  ENVIADA_WPP: 'enviada_wpp', EXPIRADA: 'expirada', DESCARTADA: 'descartada'
};

var LOG_BUFFER_ = [];

function filaIdx_(nome) {
  var i = FILA_HEADERS.indexOf(nome);
  if (i < 0) throw new Error('Coluna inexistente na Fila: ' + nome);
  return i + 1;
}

function obterAba_(nome) {
  var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nome);
  if (!aba) throw new Error('Aba "' + nome + '" nao encontrada. Rode setup() primeiro.');
  return aba;
}

function formatarCabecalho_(aba, headers) {
  var r = aba.getRange(1, 1, 1, headers.length);
  r.setValues([headers]);
  r.setFontWeight('bold');
  r.setBackground('#e8eaed');
  aba.setFrozenRows(1);
}

function criarAbas_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var criadas = [];
  function garantir(nome) {
    var a = ss.getSheetByName(nome);
    if (a) return { aba: a, nova: false };
    criadas.push(nome);
    return { aba: ss.insertSheet(nome), nova: true };
  }

  // Config
  var c = garantir(ABA.CONFIG);
  if (c.nova || c.aba.getLastRow() < 2) {
    var a = c.aba;
    garantirLinhas_(a, CONFIG_PADRAO.length + 1);
    a.getRange(1, 1, 1, 3).setValues([['parametro', 'valor', 'descricao']]);
    a.getRange(2, 1, CONFIG_PADRAO.length, 3).setValues(CONFIG_PADRAO);
    a.getRange(1, 5, 1, 2).setValues([['nicho', 'palavras_chave (separadas por virgula)']]);
    a.getRange(2, 5, NICHOS_PADRAO.length, 2).setValues(NICHOS_PADRAO);
    a.getRange(1, 8, 1, 4).setValues([['slot', 'inicio (HH:MM)', 'fim (HH:MM)', 'posts por slot']]);
    a.getRange(2, 8, SLOTS_PADRAO.length, 1).setValues(SLOTS_PADRAO.map(function (s) { return [s[0]]; }));
    a.getRange(2, 9, SLOTS_PADRAO.length, 2).setNumberFormat('@');
    a.getRange(2, 9, SLOTS_PADRAO.length, 2).setValues(SLOTS_PADRAO.map(function (s) { return [s[1], s[2]]; }));
    a.getRange(2, 11, SLOTS_PADRAO.length, 1).setValues(SLOTS_PADRAO.map(function (s) { return [s[3]]; }));
    ['A1:C1', 'E1:F1', 'H1:K1'].forEach(function (rg) {
      a.getRange(rg).setFontWeight('bold');
      a.getRange(rg).setBackground('#e8eaed');
    });
    a.setFrozenRows(1);
    a.setColumnWidth(1, 200);
    a.setColumnWidth(3, 420);
    a.setColumnWidth(6, 420);
  }

  var b = garantir(ABA.BRUTO);
  if (b.nova) formatarCabecalho_(b.aba, BRUTO_HEADERS);

  var h = garantir(ABA.HIST);
  if (h.nova) {
    formatarCabecalho_(h.aba, HIST_HEADERS);
    h.aba.getRange(2, 1, h.aba.getMaxRows() - 1, 2).setNumberFormat('@');
  }

  var f = garantir(ABA.FILA);
  if (f.nova) {
    formatarCabecalho_(f.aba, FILA_HEADERS);
    FILA_COLUNAS_TEXTO.forEach(function (nome) {
      f.aba.getRange(2, filaIdx_(nome), f.aba.getMaxRows() - 1, 1).setNumberFormat('@');
    });
    var regra = SpreadsheetApp.newDataValidation().requireValueInList(
      [STATUS.CAPTADA, STATUS.APROVADA, STATUS.ENVIADA_TG, STATUS.ENVIADA_WPP,
        STATUS.EXPIRADA, STATUS.DESCARTADA], true).build();
    f.aba.getRange(2, filaIdx_('status'), f.aba.getMaxRows() - 1, 1).setDataValidation(regra);
    f.aba.setColumnWidth(filaIdx_('produto'), 280);
  }

  var l = garantir(ABA.LOG);
  if (l.nova) formatarCabecalho_(l.aba, LOG_HEADERS);

  // remove a aba padrao vazia, se existir
  var padrao = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1') || ss.getSheetByName('Planilha1');
  if (padrao && ss.getSheets().length > 1 && padrao.getLastRow() === 0) ss.deleteSheet(padrao);
  return criadas;
}

// Garante linhas suficientes (setValues fora da grade da erro no Sheets).
function garantirLinhas_(aba, ultimaLinhaNecessaria) {
  var max = aba.getMaxRows();
  if (ultimaLinhaNecessaria > max) aba.insertRowsAfter(max, ultimaLinhaNecessaria - max);
}

// Anexa linhas (matriz) ao fim da aba. colsTexto: indices (1-based) a gravar como texto.
function anexarLinhas_(aba, linhas, colsTexto) {
  if (!linhas.length) return 0;
  var inicio = Math.max(aba.getLastRow(), 1) + 1;
  garantirLinhas_(aba, inicio + linhas.length - 1);
  (colsTexto || []).forEach(function (c) {
    aba.getRange(inicio, c, linhas.length, 1).setNumberFormat('@');
  });
  aba.getRange(inicio, 1, linhas.length, linhas[0].length).setValues(linhas);
  return inicio;
}

// ------------------------------------------------------------------------ Log

function registrarLog_(nivel, origem, msg) {
  var texto = redigir_(String(msg));
  Logger.log('[' + nivel + '] ' + origem + ': ' + texto);
  LOG_BUFFER_.push([fmt_(agora_(), "yyyy-MM-dd'T'HH:mm:ssXXX"), nivel, origem, texto.substring(0, 1500)]);
}

// Remove segredos conhecidos de qualquer texto antes de logar.
function redigir_(texto) {
  var props = PropertiesService.getScriptProperties();
  ['SHOPEE_SECRET', 'TELEGRAM_BOT_TOKEN'].forEach(function (k) {
    var v = props.getProperty(k);
    if (v && v.length > 5) texto = texto.split(v).join('***');
  });
  return texto.replace(/bot\d{5,}:[A-Za-z0-9_\-]{10,}/g, 'bot***');
}

function descarregarLog_() {
  if (!LOG_BUFFER_.length) return;
  var linhas = LOG_BUFFER_;
  LOG_BUFFER_ = [];
  try {
    var aba = obterAba_(ABA.LOG);
    anexarLinhas_(aba, linhas, [1]);
    var total = aba.getLastRow();
    if (total > 3000) aba.deleteRows(2, total - 2000);
  } catch (e) {
    Logger.log('Falha ao gravar Log: ' + redigir_(String(e)));
  }
}

// ----------------------------------------------------------------------- Fila

function iso_(v) {
  if (ehData_(v)) return fmt_(v, "yyyy-MM-dd'T'HH:mm:ssXXX");
  return String(v || '');
}

function lerFila_() {
  var aba = obterAba_(ABA.FILA);
  var ult = aba.getLastRow();
  var linhas = [];
  if (ult >= 2) {
    var vals = aba.getRange(2, 1, ult - 1, FILA_HEADERS.length).getValues();
    vals.forEach(function (row, i) {
      var o = {};
      FILA_HEADERS.forEach(function (h, j) { o[h] = row[j]; });
      if (String(o['item_id']) === '' && String(o['produto']) === '') return;
      o['item_id'] = String(o['item_id']);
      o['data envio'] = iso_(o['data envio']);
      o['data captura'] = iso_(o['data captura']);
      linhas.push({ n: i + 2, v: o });
    });
  }
  return { aba: aba, linhas: linhas };
}

function atualizarFila_(aba, n, campos) {
  Object.keys(campos).forEach(function (k) {
    aba.getRange(n, filaIdx_(k)).setValue(campos[k]);
  });
}

function objParaLinhaFila_(o) {
  return FILA_HEADERS.map(function (h) { return o[h] === undefined ? '' : o[h]; });
}

function anexarFila_(aba, objs) {
  if (!objs.length) return;
  var matriz = objs.map(objParaLinhaFila_);
  var inicio = anexarLinhas_(aba, matriz, FILA_COLUNAS_TEXTO.map(filaIdx_));
  aba.getRange(inicio, 1, matriz.length, 1).insertCheckboxes();
  aba.getRange(inicio, 1, matriz.length, 1).setValues(objs.map(function (o) { return [o['aprovar'] === true]; }));
}

// ------------------------------------------------------------------ Historico

function lerHistorico_() {
  var aba = obterAba_(ABA.HIST);
  var ult = aba.getLastRow();
  var mapa = {}; // chave itemId|data -> preco
  if (ult >= 2) {
    aba.getRange(2, 1, ult - 1, 3).getValues().forEach(function (r) {
      var id = String(r[0]);
      if (!id) return;
      var d = ehData_(r[1]) ? fmt_(r[1], 'yyyy-MM-dd') : String(r[1]).substring(0, 10);
      var p = parseNum_(r[2]);
      if (p > 0) mapa[id + '|' + d] = p;
    });
  }
  return mapa;
}

// Resumo por item: menor preco e numero de dias distintos na janela (antes de hoje ser gravado).
function resumoHistorico_(mapa, cfg, hoje) {
  var corte = fmt_(new Date(agora_().getTime() - cfg.historicoDias * 86400000), 'yyyy-MM-dd');
  var res = {};
  Object.keys(mapa).forEach(function (k) {
    var partes = k.split('|');
    var id = partes[0], d = partes[1];
    if (d < corte) return;
    var r = res[id] || (res[id] = { min: Infinity, datas: {}, dias: 0 });
    if (mapa[k] < r.min) r.min = mapa[k];
    if (!r.datas[d]) { r.datas[d] = true; r.dias++; }
  });
  return res;
}

function gravarHistorico_(mapa, precosHoje, hoje) {
  // upsert: um valor por item por dia (menor preco observado no dia)
  Object.keys(precosHoje).forEach(function (id) {
    var k = id + '|' + hoje;
    var p = precosHoje[id];
    if (!(p > 0)) return;
    if (mapa[k] === undefined || p < mapa[k]) mapa[k] = p;
  });
  var corte = fmt_(new Date(agora_().getTime() - 45 * 86400000), 'yyyy-MM-dd');
  var linhas = [];
  Object.keys(mapa).forEach(function (k) {
    var partes = k.split('|');
    if (partes[1] < corte) return;
    linhas.push([partes[0], partes[1], mapa[k]]);
  });
  linhas.sort(function (a, b) { return a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0; });
  var aba = obterAba_(ABA.HIST);
  var ult = aba.getLastRow();
  if (ult >= 2) aba.getRange(2, 1, ult - 1, 3).clearContent();
  if (linhas.length) {
    garantirLinhas_(aba, linhas.length + 1);
    aba.getRange(2, 1, linhas.length, 2).setNumberFormat('@');
    aba.getRange(2, 1, linhas.length, 3).setValues(linhas);
  }
  return linhas.length;
}

// ---------------------------------------------------------------------- Bruto

function gravarBruto_(itens, agoraIso) {
  var aba = obterAba_(ABA.BRUTO);
  // mantem so as linhas mais recentes para nao estourar o limite da planilha
  var ult = aba.getLastRow();
  if (ult > 4000) aba.deleteRows(2, ult - 2000);
  var linhas = itens.map(function (i) {
    return [agoraIso, i.nicho, i.palavra, i.itemId, i.nome, i.preco, i.precoMin, i.precoMax,
      i.desconto, i.nota, i.vendas, i.comissao, i.loja, i.tipoLoja, i.imagem,
      i.productLink, i.offerLink];
  });
  anexarLinhas_(aba, linhas, [1, 4, 5, 13, 14, 15, 16, 17]);
}
