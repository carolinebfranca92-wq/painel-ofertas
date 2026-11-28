/**
 * Planilha.gs
 * Criacao das abas, leitura/escrita da Fila, Historico_Preco, Bruto e Log.
 */

var FILA_HEADERS = [
  'aprovar', 'status', 'item_id', 'produto', 'preço de', 'preço por', '% off',
  'nota', 'vendidos', 'comissão %', 'link afiliado', 'sub_id', 'nicho', 'slot',
  'imagem', 'cupom', 'copy pronta', 'copy whatsapp', 'data envio',
  'data captura', 'observação', 'score', 'tentativas', 'plataforma'
];
// ATENCAO: novas colunas da Fila entram SEMPRE no fim. As posicoes antigas nao podem mudar,
// pois a planilha em producao ja tem dados nelas. A coluna 'plataforma' vazia vale "Shopee".

// Colunas gravadas como texto puro (evita que o Sheets "interprete" datas e formulas).
var FILA_COLUNAS_TEXTO = [
  'status', 'item_id', 'produto', 'link afiliado', 'sub_id', 'nicho', 'slot',
  'imagem', 'cupom', 'copy pronta', 'copy whatsapp', 'data envio',
  'data captura', 'observação', 'plataforma'
];

// Aba Manual (Amazon / Mercado Livre sem API): [titulo, nota explicativa].
var MANUAL_CAMPOS = [
  ['data cadastro', 'Automatico: preenchida quando voce edita a linha (ou na importacao). Nao precisa preencher.'],
  ['plataforma', 'Escolha na lista: Amazon, Mercado Livre, Shopee ou Outra. Se ficar vazia, o robo tenta descobrir pelo link.'],
  ['produto', 'Obrigatorio. Nome do produto como aparecera na oferta.'],
  ['link afiliado', 'Obrigatorio. Link de afiliado com o SEU tracking ID, comecando com http. Amazon: SiteStripe, opcao "Texto". Mercado Livre: Central de Afiliados ou Barra de Afiliados.'],
  ['preço de', 'Opcional. Preco antigo (R$). Se for maior que o preco por, o robo calcula o % OFF.'],
  ['preço por', 'Obrigatorio. Preco atual (R$). Confira no app antes de preencher.'],
  ['cupom', 'Opcional. Codigo do cupom, se houver.'],
  ['imagem', 'Opcional. URL da imagem (comecando com http). Sem imagem, a oferta vai como mensagem de texto.'],
  ['nicho', 'Opcional. Ex.: casa, beleza, tech. Se vazio, vira "geral".'],
  ['observação', 'Opcional. Anotacao livre (vai para a observacao da Fila).'],
  ['status', 'Automatico. Vazio = ainda nao importada. "importada ..." = ja foi para a Fila (nao importa de novo). "erro: ..." = corrija a linha e ela sera tentada de novo.']
];
var MANUAL_HEADERS = MANUAL_CAMPOS.map(function (c) { return c[0]; });
var MANUAL_PLATAFORMAS = ['Amazon', 'Mercado Livre', 'Shopee', 'Outra'];
// Itens manuais passam na frente dos automaticos dentro do mesmo slot (a usuaria os escolheu a dedo).
var SCORE_MANUAL = 1000;

var BRUTO_HEADERS = [
  'data captura', 'nicho', 'palavra-chave', 'item_id', 'produto', 'preço',
  'preço min', 'preço max', '% off', 'nota', 'vendidos', 'comissão %',
  'loja', 'tipo loja', 'imagem', 'link produto', 'link oferta'
];
var HIST_HEADERS = ['item_id', 'data', 'preço'];
var LOG_HEADERS = ['data', 'nível', 'origem', 'mensagem'];
// Backup das metricas diarias automaticas (mesmos nomes de colunas do Supabase).
var METRICAS_HEADERS = ['data', 'membros_tg', 'posts_tg', 'pedidos', 'comissao_shopee', 'supabase', 'nota', 'registrado em'];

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

function manualIdx_(nome) {
  var i = MANUAL_HEADERS.indexOf(nome);
  if (i < 0) throw new Error('Coluna inexistente na aba Manual: ' + nome);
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

// Escreve apenas os titulos que estao VAZIOS (nunca sobrescreve titulo existente nem dados).
// Garante colunas na grade. Retorna a lista de titulos adicionados.
function garantirCabecalho_(aba, headers) {
  var n = headers.length;
  var max = aba.getMaxColumns();
  if (max < n) aba.insertColumnsAfter(max, n - max);
  var atual = aba.getRange(1, 1, 1, n).getValues()[0];
  var add = [];
  for (var i = 0; i < n; i++) {
    var cel = String(atual[i] === undefined || atual[i] === null ? '' : atual[i]).trim();
    if (cel === headers[i]) continue;
    if (cel === '') {
      var r = aba.getRange(1, i + 1);
      r.setValue(headers[i]);
      r.setFontWeight('bold');
      r.setBackground('#e8eaed');
      add.push(headers[i]);
    } else {
      registrarLog_('AVISO', 'planilha', 'Cabecalho da aba "' + aba.getName() + '" na coluna ' + (i + 1) +
        ' e "' + cel + '" (esperado "' + headers[i] + '"). Nao alterado.');
    }
  }
  return add;
}

// Migra a Fila de producao: acrescenta no fim as colunas novas (hoje: 'plataforma').
// Seguro e barato: so escreve se algum titulo estiver vazio.
function migrarCabecalhoFila_(aba) {
  var add = garantirCabecalho_(aba, FILA_HEADERS);
  if (add.indexOf('plataforma') >= 0) {
    aba.getRange(2, filaIdx_('plataforma'), Math.max(aba.getMaxRows() - 1, 1), 1).setNumberFormat('@');
  }
  if (add.length) registrarLog_('INFO', 'planilha', 'Cabecalho da Fila atualizado (colunas adicionadas: ' + add.join(', ') + ').');
  return add;
}

function formatarManual_(aba) {
  garantirCabecalho_(aba, MANUAL_HEADERS);
  aba.getRange(1, 1, 1, MANUAL_HEADERS.length).setNotes([MANUAL_CAMPOS.map(function (c) { return c[1]; })]);
  aba.setFrozenRows(1);
  var linhas = Math.max(aba.getMaxRows() - 1, 1);
  ['data cadastro', 'plataforma', 'produto', 'link afiliado', 'cupom', 'imagem', 'nicho', 'observação', 'status']
    .forEach(function (nome) { aba.getRange(2, manualIdx_(nome), linhas, 1).setNumberFormat('@'); });
  var regra = SpreadsheetApp.newDataValidation().requireValueInList(MANUAL_PLATAFORMAS, true).build();
  aba.getRange(2, manualIdx_('plataforma'), linhas, 1).setDataValidation(regra);
  var larguras = { 'data cadastro': 130, 'plataforma': 120, 'produto': 280, 'link afiliado': 300, 'preço de': 90,
    'preço por': 90, 'cupom': 100, 'imagem': 200, 'nicho': 90, 'observação': 200, 'status': 220 };
  Object.keys(larguras).forEach(function (k) { aba.setColumnWidth(manualIdx_(k), larguras[k]); });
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
  } else {
    migrarCabecalhoFila_(f.aba); // Fila de producao: acrescenta colunas novas no fim, sem tocar nos dados
  }

  var mn = garantir(ABA.MANUAL);
  if (mn.nova || String(mn.aba.getRange(1, 1).getValue()).trim() === '') formatarManual_(mn.aba);

  var mt = garantir(ABA.METRICAS);
  if (mt.nova) formatarCabecalho_(mt.aba, METRICAS_HEADERS);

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
  ['SHOPEE_SECRET', 'TELEGRAM_BOT_TOKEN', 'SUPABASE_SERVICE_KEY'].forEach(function (k) {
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
  migrarCabecalhoFila_(aba); // no-op quando o cabecalho ja esta completo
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

// ------------------------------------------------------------------- Metricas

// Garante a aba Metricas (instalacoes antigas que ainda nao rodaram o setup).
function obterAbaMetricas_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var aba = ss.getSheetByName(ABA.METRICAS);
  if (!aba) {
    aba = ss.insertSheet(ABA.METRICAS);
    formatarCabecalho_(aba, METRICAS_HEADERS);
  }
  return aba;
}

// Uma linha por data: atualiza a linha da data se ja existir (nova rodada no mesmo dia), senao anexa.
// o: objeto com as chaves de METRICAS_HEADERS; valor null/undefined vira celula vazia.
function gravarMetricaPlanilha_(o) {
  var aba = obterAbaMetricas_();
  var linha = METRICAS_HEADERS.map(function (h) { return o[h] === undefined || o[h] === null ? '' : o[h]; });
  var ult = aba.getLastRow();
  var alvo = 0;
  if (ult >= 2) {
    var datas = aba.getRange(2, 1, ult - 1, 1).getValues();
    for (var i = 0; i < datas.length; i++) {
      var d = ehData_(datas[i][0]) ? fmt_(datas[i][0], 'yyyy-MM-dd') : String(datas[i][0]).substring(0, 10);
      if (d === String(o['data'])) { alvo = i + 2; break; }
    }
  }
  if (alvo) {
    aba.getRange(alvo, 1, 1, 1).setNumberFormat('@');
    aba.getRange(alvo, 1, 1, linha.length).setValues([linha]);
    return alvo;
  }
  return anexarLinhas_(aba, [linha], [1, 7, 8]);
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
