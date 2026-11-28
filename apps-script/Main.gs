/**
 * Main.gs
 * Menu, setup, gatilhos, captura (Shopee -> Planilha) e envio (Planilha -> Telegram).
 * Nenhuma automacao de WhatsApp: a copy WhatsApp e enviada ao SEU chat privado do Telegram
 * para voce colar manualmente no grupo.
 */

// ------------------------------------------------------------------ Menu/Setup

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Ofertas')
    .addItem('Buscar agora', 'menuBuscarAgora')
    .addItem('Enviar aprovadas agora', 'menuEnviarAgora')
    .addItem('Importar aba Manual', 'menuImportarManual')
    .addItem('Registrar métricas de hoje', 'menuRegistrarMetricas')
    .addItem('Recriar gatilhos', 'recriarGatilhos')
    .addItem('Testar Telegram', 'menuTestarTelegram')
    .addToUi();
}

function avisar_(msg) {
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); }
}

function setup() {
  var criadas = criarAbas_();
  recriarGatilhos();
  var faltando = ['SHOPEE_APP_ID', 'SHOPEE_SECRET', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID']
    .filter(function (k) { return !PropertiesService.getScriptProperties().getProperty(k); });
  var msg = 'Setup concluido. Abas criadas: ' + (criadas.length ? criadas.join(', ') : 'nenhuma (ja existiam)') + '.';
  if (faltando.length) msg += ' ATENCAO: faltam Propriedades do script: ' + faltando.join(', ') + '.';
  if (!PropertiesService.getScriptProperties().getProperty('SUPABASE_SERVICE_KEY')) {
    msg += ' Aviso: SUPABASE_SERVICE_KEY ausente; as metricas diarias serao gravadas so na aba Metricas (veja o guia).';
  }
  Logger.log(msg);
  avisar_(msg);
  return msg;
}

function recriarGatilhos() {
  var nossos = { capturarOfertas: 1, enviarAprovadas: 1, registrarMetricasDiarias: 1 };
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (nossos[t.getHandlerFunction()]) ScriptApp.deleteTrigger(t);
  });
  // O Apps Script executa "perto" do minuto pedido (margem de ate ~15 min).
  [[5, 30], [11, 0], [17, 30]].forEach(function (hm) {
    ScriptApp.newTrigger('capturarOfertas').timeBased()
      .atHour(hm[0]).nearMinute(hm[1]).everyDays(1).inTimezone(TZ).create();
  });
  ScriptApp.newTrigger('enviarAprovadas').timeBased().everyMinutes(30).create();
  // Metricas do dia: ~23:40 (executa entre 23:40 e ~23:55, ainda no mesmo dia em America/Bahia).
  ScriptApp.newTrigger('registrarMetricasDiarias').timeBased()
    .atHour(23).nearMinute(40).everyDays(1).inTimezone(TZ).create();
  Logger.log('Gatilhos recriados: 3 capturas por dia, envio a cada 30 minutos e metricas diarias ~23:40.');
}

function menuBuscarAgora() {
  var r = capturarOfertas();
  avisar_(r && r.resumo ? r.resumo : 'Captura finalizada. Veja a aba Log.');
}

function menuEnviarAgora() {
  var r = enviarAprovadasCore_(true);
  avisar_('Envio manual: ' + r.enviados + ' post(s) enviado(s). ' + (r.motivo || '') + ' Veja a aba Log.');
}

function menuImportarManual() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) {
    avisar_('Outra execucao em andamento. Tente novamente em instantes.');
    return { resumo: 'bloqueado' };
  }
  var r;
  try {
    r = importarManual_();
  } finally {
    descarregarLog_();
    lock.releaseLock();
  }
  avisar_(r.resumo);
  return r;
}

function menuRegistrarMetricas() {
  var r = registrarMetricasDiarias();
  avisar_(r && r.resumo ? r.resumo : 'Metricas registradas. Veja a aba Metricas e o Log.');
  return r;
}

function menuTestarTelegram() {
  var msgs = [];
  try {
    var chat = segredo_('TELEGRAM_CHAT_ID');
    var r = telegramChamar_('sendMessage', {
      chat_id: chat, text: 'Teste do robo de ofertas: canal OK.'
    }, 'teste');
    msgs.push('Canal: ' + (r.ok ? 'OK' : 'FALHOU (' + r.erro + ')'));
    var w = telegramEnviarFilaWpp_('Teste do robo de ofertas: fila WhatsApp OK.');
    msgs.push('Fila WhatsApp: ' + (w.ok ? 'OK' : (w.ignorado ? 'nao configurada' : 'FALHOU (' + w.erro + ')')));
  } catch (e) {
    msgs.push('Erro: ' + redigir_(String(e && e.message || e)));
  }
  avisar_(msgs.join('\n'));
  return msgs;
}

// Marca "aprovada" automaticamente quando a caixa e marcada (gatilho simples).
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var aba = e.range.getSheet();
    if (aba.getName() === ABA.MANUAL) { carimbarCadastroManual_(aba, e.range.getRow(), e.range.getColumn()); return; }
    if (aba.getName() !== ABA.FILA) return;
    if (e.range.getColumn() !== filaIdx_('aprovar') || e.range.getRow() < 2) return;
    var cel = aba.getRange(e.range.getRow(), filaIdx_('status'));
    var st = cel.getValue();
    var marcado = e.range.getValue() === true;
    if (marcado && st === STATUS.CAPTADA) cel.setValue(STATUS.APROVADA);
    else if (!marcado && st === STATUS.APROVADA) cel.setValue(STATUS.CAPTADA);
  } catch (err) { /* gatilho simples nao deve quebrar a edicao */ }
}

// --------------------------------------------------------------------- Slots

function minutosDoDia_(d) {
  var p = fmt_(d, 'HH:mm').split(':');
  return Number(p[0]) * 60 + Number(p[1]);
}

// Slot em que "min" (minutos do dia) cai: inicio <= min < fim.
function slotDaHora_(min, slots) {
  for (var i = 0; i < slots.length; i++) {
    if (min >= slots[i].inicio && min < slots[i].fim) return slots[i];
  }
  return null;
}

// Lista de nomes de slot repetidos pela cota de posts, comecando pelo proximo slot.
function slotsPlanejados_(min, slots) {
  if (!slots.length) return ['geral'];
  var ord = slots.slice().sort(function (a, b) { return a.inicio - b.inicio; });
  var futuros = ord.filter(function (s) { return s.fim > min; });
  var passados = ord.filter(function (s) { return s.fim <= min; });
  var seq = futuros.concat(passados);
  var lista = [];
  seq.forEach(function (s) { for (var i = 0; i < s.posts; i++) lista.push(s.nome); });
  return lista;
}

// ------------------------------------------------------------------- Filtros

function filtrarItem_(it, cfg) {
  if (!it.itemId || !(it.preco > 0) || !it.nome) return { ok: false, motivo: 'dados_incompletos' };
  if (it.desconto < cfg.descontoMin) return { ok: false, motivo: 'desconto' };
  if (it.nota < cfg.notaMin) return { ok: false, motivo: 'nota' };
  if (it.vendas < cfg.vendasMin) return { ok: false, motivo: 'vendas' };
  if (it.comissao < cfg.comissaoMin) return { ok: false, motivo: 'comissao' };
  if (it.preco < cfg.precoMin) return { ok: false, motivo: 'preco_min' };
  if (it.preco > cfg.precoMax) return { ok: false, motivo: 'preco_max' };
  return { ok: true };
}

// Guarda contra "desconto falso": preco de hoje <= tolerancia x minimo dos ultimos dias.
function verificarHistorico_(preco, hist, cfg) {
  var dias = hist ? hist.dias : 0;
  if (dias < 3) return { ok: true, curto: true };
  if (preco <= cfg.tolerancia * hist.min + 1e-9) return { ok: true, curto: false };
  return { ok: false, motivo: 'desconto_suspeito' };
}

function calcularScore_(it) {
  return arredonda2_(it.comissao * it.desconto);
}

function precoDe_(it) {
  if (it.desconto > 0 && it.desconto < 100) return arredonda2_(it.preco / (1 - it.desconto / 100));
  return it.preco;
}

// ------------------------------------------------------------------- Captura

function capturarOfertas() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) {
    Logger.log('Captura ignorada: outra execucao em andamento.');
    return { resumo: 'Outra execucao em andamento. Tente novamente em instantes.' };
  }
  try {
    var imp = importarManual_();
    var r = capturarCore_();
    if (imp.importadas && r && r.resumo) r.resumo += ' Manual: ' + imp.importadas + ' importada(s).';
    return r;
  } catch (e) {
    registrarLog_('ERRO', 'captura', redigir_(String(e && e.stack || e)));
    return { resumo: 'Erro na captura: ' + redigir_(String(e && e.message || e)) };
  } finally {
    descarregarLog_();
    lock.releaseLock();
  }
}

function capturarCore_() {
  var inicio = agora_();
  var inicioMs = inicio.getTime();
  var cfg = lerConfig_();
  var hoje = hojeStr_(inicio);
  var isoAgora = fmt_(inicio, "yyyy-MM-dd'T'HH:mm:ssXXX");

  if (!cfg.nichos.length && !cfg.listagemGeral) {
    registrarLog_('AVISO', 'captura', 'Nenhuma palavra-chave configurada na aba Config.');
    return { resumo: 'Configure palavras-chave na aba Config.' };
  }

  expirarFila_(cfg, inicio);

  var itens = buscarProdutos_(cfg, inicioMs);
  if (!itens.length) {
    registrarLog_('AVISO', 'captura', 'Nenhum item retornado pela Shopee (veja erros acima, se houver).');
    return { resumo: 'Nenhum item retornado. Veja a aba Log.' };
  }

  var mapaHist = lerHistorico_();
  var resumoHist = resumoHistorico_(mapaHist, cfg, hoje);
  gravarBruto_(itens, isoAgora);

  var fila = lerFila_();
  var corteDedup = inicioMs - cfg.dedupDias * 86400000;
  var jaNaFila = {};
  fila.linhas.forEach(function (l) {
    if (l.v['status'] === STATUS.EXPIRADA) return;
    var t = new Date(l.v['data captura']).getTime();
    if (isNaN(t) || t >= corteDedup) jaNaFila[l.v['item_id']] = true;
  });

  var rejeitados = {};
  var candidatos = [];
  itens.forEach(function (it) {
    var f = filtrarItem_(it, cfg);
    if (!f.ok) { rejeitados[f.motivo] = (rejeitados[f.motivo] || 0) + 1; return; }
    if (jaNaFila[it.itemId]) { rejeitados.duplicado = (rejeitados.duplicado || 0) + 1; return; }
    var g = verificarHistorico_(it.preco, resumoHist[it.itemId], cfg);
    if (!g.ok) { rejeitados[g.motivo] = (rejeitados[g.motivo] || 0) + 1; return; }
    it.historicoCurto = g.curto;
    it.score = calcularScore_(it);
    candidatos.push(it);
  });

  // historico de hoje (todos os itens buscados), depois da checagem
  var precosHoje = {};
  itens.forEach(function (it) { if (it.preco > 0) precosHoje[it.itemId] = it.preco; });
  gravarHistorico_(mapaHist, precosHoje, hoje);

  candidatos.sort(function (a, b) { return b.score - a.score; });
  candidatos = candidatos.slice(0, cfg.maxCandidatos);

  var planejados = slotsPlanejados_(minutosDoDia_(inicio), cfg.slots);
  var aammdd = fmt_(inicio, 'yyMMdd');
  var base = fila.linhas.length;
  var novas = [];

  for (var i = 0; i < candidatos.length; i++) {
    if (agora_().getTime() - inicioMs > 280000) {
      registrarLog_('AVISO', 'captura', 'Tempo limite seguro atingido ao gerar links; restante fica para a proxima captura.');
      break;
    }
    var it = candidatos[i];
    var slot = planejados[i % planejados.length];
    var subIds = ['tg', slot, slugify_(it.nicho) || 'geral', aammdd];
    var origem = it[SHOPEE_CAMPO_ORIGEM_LINK] || it.productLink || it.offerLink;
    var link = gerarShortLink_(origem, subIds);
    var obs = it.historicoCurto ? 'histórico curto' : '';
    if (!link) {
      link = it.offerLink || it.productLink;
      obs = (obs ? obs + '; ' : '') + 'sem short link (usando link de oferta)';
    }
    if (!link) {
      registrarLog_('AVISO', 'captura', 'Item ' + it.itemId + ' sem link; ignorado.');
      continue;
    }
    var dados = { nome: it.nome, precoDe: precoDe_(it), precoPor: it.preco, desconto: it.desconto, link: link, cupom: '' };
    var copy = montarCopy_(dados, base + novas.length);
    novas.push({
      'aprovar': false, 'status': STATUS.CAPTADA, 'item_id': it.itemId, 'produto': it.nome,
      'preço de': dados.precoDe, 'preço por': it.preco, '% off': it.desconto, 'nota': it.nota,
      'vendidos': it.vendas, 'comissão %': it.comissao, 'link afiliado': link,
      'sub_id': subIds.join('-'), 'nicho': it.nicho, 'slot': slot, 'imagem': it.imagem,
      'cupom': '', 'copy pronta': copy.html, 'copy whatsapp': copy.wpp, 'data envio': '',
      'data captura': isoAgora, 'observação': obs, 'score': it.score, 'tentativas': 0,
      'plataforma': 'Shopee'
    });
  }

  // modo automatico (DESLIGADO por padrao): aprova os N melhores por score
  var autoAprovados = 0;
  if (cfg.modoAutomatico && cfg.autoTopN > 0) {
    novas.slice().sort(function (a, b) { return b['score'] - a['score']; })
      .slice(0, cfg.autoTopN).forEach(function (o) {
        o['aprovar'] = true;
        o['status'] = STATUS.APROVADA;
        o['observação'] = (o['observação'] ? o['observação'] + '; ' : '') + 'aprovada pelo modo automático';
        autoAprovados++;
      });
  }

  anexarFila_(fila.aba, novas);

  var resumo = 'Captura: ' + itens.length + ' itens lidos, ' + novas.length + ' novos na Fila' +
    (autoAprovados ? ' (' + autoAprovados + ' aprovados pelo modo automatico)' : '') +
    '. Descartes: ' + JSON.stringify(rejeitados) + '.';
  registrarLog_('INFO', 'captura', resumo);
  return { resumo: resumo, novos: novas.length, lidos: itens.length, rejeitados: rejeitados };
}

// Itens captados/aprovados e nao enviados depois de X horas viram "expirada".
function expirarFila_(cfg, agora) {
  var fila = lerFila_();
  var limite = agora.getTime() - cfg.expirarHoras * 3600000;
  var n = 0;
  fila.linhas.forEach(function (l) {
    var st = l.v['status'];
    if (st !== STATUS.CAPTADA && st !== STATUS.APROVADA) return;
    var t = new Date(l.v['data captura']).getTime();
    if (!isNaN(t) && t < limite) {
      atualizarFila_(fila.aba, l.n, { 'status': STATUS.EXPIRADA });
      n++;
    }
  });
  if (n) registrarLog_('INFO', 'captura', n + ' item(ns) marcado(s) como expirada.');
}

// --------------------------------------------------------------------- Envio

function enviarAprovadas() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) {
    Logger.log('Envio ignorado: outra execucao em andamento.');
    return { enviados: 0, motivo: 'bloqueado' };
  }
  try {
    return enviarAprovadasCore_(false);
  } catch (e) {
    registrarLog_('ERRO', 'envio', redigir_(String(e && e.stack || e)));
    return { enviados: 0, motivo: 'erro' };
  } finally {
    descarregarLog_();
    lock.releaseLock();
  }
}

function dadosDaLinha_(v) {
  return {
    nome: v['produto'], precoDe: parseNum_(v['preço de']), precoPor: parseNum_(v['preço por']),
    desconto: parseNum_(v['% off']), link: v['link afiliado'], cupom: String(v['cupom'] || '').trim(),
    plataforma: String(v['plataforma'] || '').trim()
  };
}

function enviarAprovadasCore_(manual) {
  importarManual_(); // itens da aba Manual entram na Fila ja aprovados, antes de decidir o que enviar
  var inicio = agora_();
  var inicioMs = inicio.getTime();
  var cfg = lerConfig_();
  var min = minutosDoDia_(inicio);
  var slot = slotDaHora_(min, cfg.slots);

  if (!manual && !slot) {
    Logger.log('Fora das janelas de postagem; nada a fazer.');
    return { enviados: 0, motivo: 'fora_da_janela' };
  }

  var chatCanal = segredo_('TELEGRAM_CHAT_ID');
  var fila = lerFila_();
  var hoje = hojeStr_(inicio);

  // estatisticas de envios anteriores
  var jaNoSlot = 0;
  var ultimoMs = 0;
  fila.linhas.forEach(function (l) {
    var de = l.v['data envio'];
    if (!de) return;
    var t = new Date(de).getTime();
    if (isNaN(t)) return;
    if (t > ultimoMs) ultimoMs = t;
    if (slot && de.substring(0, 10) === hoje) {
      var m = Number(de.substring(11, 13)) * 60 + Number(de.substring(14, 16));
      if (m >= slot.inicio && m < slot.fim) jaNoSlot++;
    }
  });

  var limite = manual ? cfg.maxEnvioManual : slot.posts - jaNoSlot;
  if (limite <= 0) {
    Logger.log('Slot ' + slot.nome + ' ja atingiu o maximo de posts.');
    return { enviados: 0, motivo: 'slot_cheio' };
  }

  var aprovadas = fila.linhas.filter(function (l) {
    var st = l.v['status'];
    var marcado = l.v['aprovar'] === true || String(l.v['aprovar']).toUpperCase() === 'TRUE';
    return marcado && (st === STATUS.CAPTADA || st === STATUS.APROVADA) &&
      parseNum_(l.v['tentativas']) < cfg.maxTentativas;
  });
  if (!aprovadas.length) return { enviados: 0, motivo: 'sem_aprovadas' };

  // prefere itens planejados para o slot atual, depois maior score
  aprovadas.sort(function (a, b) {
    var pa = slot && a.v['slot'] === slot.nome ? 0 : 1;
    var pb = slot && b.v['slot'] === slot.nome ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return parseNum_(b.v['score']) - parseNum_(a.v['score']);
  });

  var enviados = 0;
  var motivo = '';
  for (var i = 0; i < aprovadas.length; i++) {
    if (enviados >= limite) { motivo = 'limite do slot/manual atingido'; break; }
    var agoraMs = agora_().getTime();
    if (agoraMs - inicioMs > 270000) { motivo = 'tempo limite seguro'; break; }
    if (!manual && ultimoMs && agoraMs - ultimoMs < cfg.intervaloMin * 60000) {
      motivo = 'intervalo minimo de ' + cfg.intervaloMin + ' min ainda nao cumprido';
      break;
    }
    var l = aprovadas[i];
    var v = l.v;
    var copyHtml = String(v['copy pronta']);
    var copyWpp = String(v['copy whatsapp']);
    var cupom = String(v['cupom'] || '').trim();
    if (cupom && copyHtml.indexOf(escaparHtml_(cupom)) < 0) {
      var nova = montarCopy_(dadosDaLinha_(v), l.n);
      copyHtml = nova.html;
      copyWpp = nova.wpp;
      atualizarFila_(fila.aba, l.n, { 'copy pronta': copyHtml, 'copy whatsapp': copyWpp });
    }

    var av = garantirAvisoPlataforma_(v['plataforma'], copyHtml, copyWpp);
    if (av.mudou) {
      copyHtml = av.html;
      copyWpp = av.wpp;
      atualizarFila_(fila.aba, l.n, { 'copy pronta': copyHtml, 'copy whatsapp': copyWpp });
    }

    // sem imagem, telegramPostar_ ja usa sendMessage (sem sendPhoto)
    var r = telegramPostar_(chatCanal, String(v['imagem'] || ''), copyHtml);
    if (!r.ok) {
      var tent = parseNum_(v['tentativas']) + 1;
      var campos = { 'tentativas': tent, 'observação': 'falha no envio: ' + r.erro };
      if (tent >= cfg.maxTentativas) campos['status'] = STATUS.DESCARTADA;
      atualizarFila_(fila.aba, l.n, campos);
      registrarLog_('ERRO', 'envio', 'Falha ao enviar item ' + v['item_id'] + ' (tentativa ' + tent + '): ' + r.erro);
      continue;
    }

    var tsEnvio = fmt_(agora_(), "yyyy-MM-dd'T'HH:mm:ssXXX");
    ultimoMs = agora_().getTime();
    enviados++;
    var statusFinal = STATUS.ENVIADA_TG;
    var w = telegramEnviarFilaWpp_(copyWpp);
    if (w.ok) statusFinal = STATUS.ENVIADA_WPP;
    else if (!w.ignorado) registrarLog_('AVISO', 'envio', 'Copy WhatsApp nao entregue na fila privada: ' + w.erro);
    atualizarFila_(fila.aba, l.n, { 'status': statusFinal, 'data envio': tsEnvio, 'aprovar': true });
    registrarLog_('INFO', 'envio', 'Enviado item ' + v['item_id'] + ' (' + r.via + ') slot ' + (slot ? slot.nome : 'manual') +
      '; copy WhatsApp ' + (w.ok ? 'entregue' : 'nao entregue'));
    if (manual) Utilities.sleep(2000);
    else Utilities.sleep(1100);
  }
  return { enviados: enviados, motivo: motivo };
}

// --------------------------------------------------------------- Aba Manual
// Amazon e Mercado Livre nao tem API para a usuaria: ela cola o link de afiliado e os precos na aba
// Manual e o robo move a linha para a Fila ja aprovada. Nenhuma pagina da Amazon/ML e acessada.

// Carimba "data cadastro" na primeira edicao da linha (chamada pelo onEdit).
function carimbarCadastroManual_(aba, linha, coluna) {
  if (linha < 2) return;
  if (coluna === manualIdx_('data cadastro') || coluna === manualIdx_('status')) return;
  var cel = aba.getRange(linha, manualIdx_('data cadastro'));
  if (String(cel.getValue()) === '') cel.setValue(fmt_(agora_(), "yyyy-MM-dd'T'HH:mm:ssXXX"));
}

// Descobre a plataforma pelo TEXTO do link (sem acessar a pagina). Retorna '' se nao reconhecer.
function detectarPlataforma_(link) {
  var m = String(link || '').toLowerCase().match(/^https?:\/\/([^\/?#:]+)/);
  if (!m) return '';
  var h = m[1];
  if (/(^|\.)(amazon\.[a-z.]+|amzn\.to|amzn\.com|a\.co)$/.test(h)) return 'Amazon';
  if (/(^|\.)(mercadolivre\.com(\.br)?|mercadolibre\.com|meli\.la|mercadolivre\.com\.br)$/.test(h)) return 'Mercado Livre';
  if (/(^|\.)(shopee\.com\.br|shope\.ee|shp\.ee)$/.test(h)) return 'Shopee';
  return '';
}

function normalizarPlataforma_(txt) {
  var k = slugify_(txt);
  for (var i = 0; i < MANUAL_PLATAFORMAS.length; i++) {
    if (slugify_(MANUAL_PLATAFORMAS[i]) === k) return MANUAL_PLATAFORMAS[i];
  }
  return null;
}

// Valida uma linha da aba Manual. Retorna { ok, motivo } ou { ok, dados }.
function validarLinhaManual_(v) {
  var produto = String(v['produto'] || '').replace(/\s+/g, ' ').trim();
  var link = String(v['link afiliado'] || '').trim();
  var por = parseNum_(v['preço por']);
  var deBruto = String(v['preço de'] === undefined || v['preço de'] === null ? '' : v['preço de']).trim();
  var de = parseNum_(v['preço de']);
  var imagem = String(v['imagem'] || '').trim();
  var faltando = [];
  if (!produto) faltando.push('produto');
  if (!link) faltando.push('link afiliado');
  if (!(por > 0)) faltando.push('preço por');
  if (faltando.length) return { ok: false, motivo: 'faltando ' + faltando.join(', ') };
  if (!/^https?:\/\/\S+$/i.test(link)) return { ok: false, motivo: 'link afiliado deve comecar com http e nao ter espacos' };
  if (deBruto !== '' && !(de > 0)) return { ok: false, motivo: 'preço de invalido' };
  if (imagem && !/^https?:\/\/\S+$/i.test(imagem)) return { ok: false, motivo: 'imagem deve ser uma URL comecando com http' };

  var obs = String(v['observação'] || '').trim();
  var plat = normalizarPlataforma_(v['plataforma']);
  var texto = String(v['plataforma'] || '').trim();
  if (texto && !plat) return { ok: false, motivo: 'plataforma invalida "' + texto + '" (use Amazon, Mercado Livre, Shopee ou Outra)' };
  var detectada = detectarPlataforma_(link);
  if (!plat) plat = detectada || 'Outra';
  else if (detectada === 'Amazon' && plat !== 'Amazon') {
    // a divulgacao da Amazon e obrigatoria: o link manda mais que o campo
    plat = 'Amazon';
    obs = (obs ? obs + '; ' : '') + 'plataforma ajustada para Amazon pelo link';
  }
  var desconto = de > por ? arredonda2_((de - por) / de * 100) : 0;
  return { ok: true, dados: {
    produto: produto, link: link, precoPor: por, precoDe: de > por ? de : '', desconto: desconto,
    cupom: String(v['cupom'] || '').trim(), imagem: imagem, nicho: String(v['nicho'] || '').trim() || 'geral',
    obs: obs, plataforma: plat
  } };
}

/**
 * Move linhas novas e completas da aba Manual para a Fila como "aprovada".
 * Idempotente: linhas com status "importada..." nunca sao reprocessadas; linhas com "erro: ..."
 * sao reavaliadas (a usuaria corrige a linha e ela entra na proxima execucao).
 * Chamar com o LockService de script ja obtido. Nunca lanca excecao.
 */
function importarManual_() {
  var res = { importadas: 0, erros: 0, resumo: '' };
  try {
    var aba = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ABA.MANUAL);
    if (!aba) { res.resumo = 'Aba Manual nao existe. Rode setup() para cria-la.'; return res; }
    var ult = aba.getLastRow();
    if (ult < 2) { res.resumo = 'Aba Manual vazia: nada a importar.'; return res; }
    var nCols = MANUAL_HEADERS.length;
    var vals = aba.getRange(2, 1, ult - 1, nCols).getValues();
    var iSt = manualIdx_('status') - 1;

    var fila = null;
    var linksPendentes = {};
    var cfg = null, planejados = null, aammdd = '', base = 0;
    var agora = agora_();
    var isoAgora = fmt_(agora, "yyyy-MM-dd'T'HH:mm:ssXXX");

    for (var i = 0; i < vals.length; i++) {
      var row = vals[i];
      var stAtual = String(row[iSt] || '').trim();
      if (/^importada/i.test(stAtual)) continue;
      var v = {};
      MANUAL_HEADERS.forEach(function (h, j) { v[h] = row[j]; });
      // linha sem produto, link e preco por: nao e um cadastro (nada a avisar)
      if (!String(v['produto'] || '').trim() && !String(v['link afiliado'] || '').trim() && !(parseNum_(v['preço por']) > 0)) continue;

      var n = i + 2;
      var chk = validarLinhaManual_(v);
      if (chk.ok) {
        if (!fila) {
          fila = lerFila_();
          fila.linhas.forEach(function (l) {
            if (l.v['status'] === STATUS.CAPTADA || l.v['status'] === STATUS.APROVADA) {
              linksPendentes[String(l.v['link afiliado'])] = true;
            }
          });
          try { cfg = lerConfig_(); } catch (e0) { cfg = { slots: [] }; }
          planejados = slotsPlanejados_(minutosDoDia_(agora), cfg.slots);
          aammdd = fmt_(agora, 'yyMMddHHmm');
          base = fila.linhas.length;
        }
        if (linksPendentes[chk.dados.link]) chk = { ok: false, motivo: 'duplicado: este link ja esta na Fila aguardando envio' };
      }
      if (!chk.ok) {
        var msg = 'erro: ' + chk.motivo;
        if (stAtual !== msg) {
          aba.getRange(n, iSt + 1).setValue(msg);
          registrarLog_('AVISO', 'manual', 'Linha ' + n + ' da aba Manual nao importada (' + chk.motivo + ').');
        }
        res.erros++;
        continue;
      }

      var d = chk.dados;
      var dadosCopy = { nome: d.produto, precoDe: d.precoDe === '' ? d.precoPor : d.precoDe, precoPor: d.precoPor,
        desconto: d.desconto, link: d.link, cupom: d.cupom, plataforma: d.plataforma };
      var copy = montarCopy_(dadosCopy, base + res.importadas);
      var obj = {
        'aprovar': true, 'status': STATUS.APROVADA, 'item_id': 'man-' + aammdd + '-' + n, 'produto': d.produto,
        'preço de': d.precoDe, 'preço por': d.precoPor, '% off': d.desconto, 'nota': '', 'vendidos': '',
        'comissão %': '', 'link afiliado': d.link, 'sub_id': '', 'nicho': d.nicho,
        'slot': planejados[res.importadas % planejados.length], 'imagem': d.imagem, 'cupom': d.cupom,
        'copy pronta': copy.html, 'copy whatsapp': copy.wpp, 'data envio': '', 'data captura': isoAgora,
        'observação': (d.obs ? d.obs + '; ' : '') + 'origem: aba Manual', 'score': SCORE_MANUAL, 'tentativas': 0,
        'plataforma': d.plataforma
      };
      anexarFila_(fila.aba, [obj]);
      // marca na hora: se algo falhar depois, a linha ja nao sera importada de novo
      aba.getRange(n, iSt + 1).setValue('importada ' + fmt_(agora, 'dd/MM/yyyy HH:mm'));
      if (String(row[manualIdx_('data cadastro') - 1]) === '') aba.getRange(n, manualIdx_('data cadastro')).setValue(isoAgora);
      linksPendentes[d.link] = true;
      res.importadas++;
    }
    if (res.importadas || res.erros) {
      res.resumo = 'Aba Manual: ' + res.importadas + ' importada(s) para a Fila (ja aprovadas), ' + res.erros + ' com erro (veja a coluna status).';
      registrarLog_('INFO', 'manual', res.resumo);
    } else {
      res.resumo = 'Aba Manual: nada novo para importar.';
    }
  } catch (e) {
    registrarLog_('ERRO', 'manual', redigir_(String(e && e.stack || e)));
    res.resumo = 'Erro ao importar a aba Manual: ' + redigir_(String(e && e.message || e));
  }
  return res;
}

// ----------------------------------------------------------- Metricas diarias
// Gatilho diario (~23:40) e menu "Registrar métricas de hoje". Preenche no Supabase SOMENTE as colunas
// que o robo conhece: data, posts_tg, membros_tg, pedidos, comissao_shopee (e nota, se estiver vazia).
// Campos digitados a mao (membros_wpp, posts_wpp, entradas, saidas, cliques, comissao_amazon,
// comissao_ml, tempo_min) nunca sao enviados, entao nunca sao sobrescritos.
//
// Por que isso e seguro: no POST com "Prefer: resolution=merge-duplicates" o PostgREST gera
// INSERT ... ON CONFLICT (data) DO UPDATE SET <colunas presentes no corpo> = EXCLUDED.<...>.
// Colunas ausentes do corpo nao entram no UPDATE. Reforcamos com ?columns=<chaves do corpo>, que
// manda o PostgREST ignorar qualquer outra chave. Fontes que falham (Shopee, Telegram) sao OMITIDAS
// do corpo em vez de enviar 0, para nao apagar um valor correto ja gravado.

// Quantos posts sairam para o Telegram na data (yyyy-MM-dd): status enviada_tg/enviada_wpp com 'data envio' do dia.
function contarPostsTelegram_(linhasFila, dataStr) {
  var n = 0;
  linhasFila.forEach(function (l) {
    var st = l.v['status'];
    if (st !== STATUS.ENVIADA_TG && st !== STATUS.ENVIADA_WPP) return;
    if (String(l.v['data envio']).substring(0, 10) === dataStr) n++;
  });
  return n;
}

// Janela do dia em unix segundos, no fuso do projeto (America/Bahia).
function janelaDoDiaSeg_(dataStr) {
  var offset = fmt_(new Date(dataStr + 'T12:00:00Z'), 'XXX');
  var ini = Math.floor(new Date(dataStr + 'T00:00:00' + offset).getTime() / 1000);
  return { inicio: ini, fim: ini + 86400 - 1 };
}

function supabaseCabecalhos_(chave, extra) {
  var h = { apikey: chave, Authorization: 'Bearer ' + chave };
  Object.keys(extra || {}).forEach(function (k) { h[k] = extra[k]; });
  return h;
}

function supabaseUrlTabela_() {
  return SUPABASE_URL + '/rest/v1/' + SUPABASE_TABELA_METRICAS;
}

// Le a nota do dia. Retorna { ok, existe, nota }. Nunca lanca excecao.
function supabaseLerNota_(chave, dataStr) {
  try {
    var resp = UrlFetchApp.fetch(supabaseUrlTabela_() + '?data=eq.' + encodeURIComponent(dataStr) + '&select=nota', {
      method: 'get',
      headers: supabaseCabecalhos_(chave, { Accept: 'application/json' }),
      muteHttpExceptions: true
    });
    var st = resp.getResponseCode();
    if (st < 200 || st >= 300) return { ok: false };
    var arr = JSON.parse(resp.getContentText());
    if (!Array.isArray(arr)) return { ok: false };
    return { ok: true, existe: arr.length > 0, nota: arr.length ? arr[0].nota : null };
  } catch (e) {
    return { ok: false };
  }
}

// Upsert de uma linha por data. corpo so contem as colunas do robo. Nunca lanca excecao.
function supabaseUpsertMetricas_(chave, corpo) {
  var url = supabaseUrlTabela_() + '?on_conflict=data&columns=' + Object.keys(corpo).join(',');
  try {
    var resp = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: supabaseCabecalhos_(chave, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
      payload: JSON.stringify(corpo),
      muteHttpExceptions: true
    });
    var st = resp.getResponseCode();
    if (st >= 200 && st < 300) return { ok: true, status: st };
    var txt = redigir_(String(resp.getContentText() || '')).substring(0, 300);
    var dica = '';
    if (st === 401 || st === 403) dica = ' DICA: confira SUPABASE_SERVICE_KEY (precisa ser a chave service_role, sem espacos).';
    else if (st === 404) dica = ' DICA: tabela metricas_diarias nao encontrada; rode supabase/schema.sql.';
    else if (st === 400) dica = ' DICA: coluna ou tipo inesperado na tabela metricas_diarias.';
    return { ok: false, status: st, erro: 'HTTP ' + st + ' ' + txt + dica };
  } catch (e) {
    return { ok: false, status: 0, erro: redigir_(String(e && e.message || e)) };
  }
}

function registrarMetricasDiarias() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) {
    Logger.log('Metricas ignoradas: outra execucao em andamento.');
    return { resumo: 'Outra execucao em andamento. Tente novamente em instantes.' };
  }
  try {
    return registrarMetricasCore_(hojeStr_());
  } catch (e) {
    registrarLog_('ERRO', 'metricas', redigir_(String(e && e.stack || e)));
    return { resumo: 'Erro ao registrar metricas: ' + redigir_(String(e && e.message || e)) };
  } finally {
    descarregarLog_();
    lock.releaseLock();
  }
}

function registrarMetricasCore_(dataStr) {
  var agora = agora_();
  var corpo = { data: dataStr };
  var falhas = [];

  // 1) posts enviados ao Telegram hoje (da Fila)
  var postsTg = null;
  try {
    postsTg = contarPostsTelegram_(lerFila_().linhas, dataStr);
    corpo.posts_tg = postsTg;
  } catch (e1) {
    falhas.push('posts');
    registrarLog_('AVISO', 'metricas', 'Nao foi possivel contar os posts da Fila: ' + redigir_(String(e1 && e1.message || e1)));
  }

  // 2) membros do canal
  var membros = null;
  try {
    var m = telegramContarMembros_(segredo_('TELEGRAM_CHAT_ID'));
    if (m.ok) { membros = m.total; corpo.membros_tg = membros; }
    else { falhas.push('membros'); registrarLog_('AVISO', 'metricas', 'getChatMemberCount falhou: ' + m.erro); }
  } catch (e2) {
    falhas.push('membros');
    registrarLog_('AVISO', 'metricas', 'getChatMemberCount falhou: ' + redigir_(String(e2 && e2.message || e2)));
  }

  // 3) pedidos e comissao Shopee do dia (falha NAO derruba o restante)
  var pedidos = null, comissao = null;
  try {
    var j = janelaDoDiaSeg_(dataStr);
    var conv = buscarConversoesPeriodo_(j.inicio, j.fim);
    if (conv.ok) {
      pedidos = conv.pedidos;
      comissao = conv.comissao;
      corpo.pedidos = pedidos;
      corpo.comissao_shopee = comissao;
    } else {
      falhas.push('shopee');
      registrarLog_('ERRO', 'metricas', 'conversionReport falhou; pedidos e comissao Shopee nao foram atualizados: ' + conv.erro);
    }
  } catch (e3) {
    falhas.push('shopee');
    registrarLog_('ERRO', 'metricas', 'conversionReport falhou: ' + redigir_(String(e3 && e3.message || e3)));
  }

  // 4) Supabase (so com a chave service_role em Propriedades do script)
  var statusSupa = '';
  var nota = null;
  var chave = segredoOpcional_('SUPABASE_SERVICE_KEY');
  if (!chave) {
    statusSupa = 'sem chave';
    registrarLog_('AVISO', 'metricas', 'SUPABASE_SERVICE_KEY nao configurada: metricas gravadas apenas na aba Metricas.');
  } else {
    // "nota" so e enviada se estiver vazia (ou se o dia ainda nao existir), para nao apagar texto digitado
    var ln = supabaseLerNota_(chave, dataStr);
    if (ln.ok && (!ln.existe || String(ln.nota === null || ln.nota === undefined ? '' : ln.nota).trim() === '')) {
      nota = 'Registro automático (Telegram e Shopee).' + (falhas.indexOf('shopee') >= 0 ? ' Shopee indisponível neste registro.' : '');
      corpo.nota = nota;
    } else if (!ln.ok) {
      registrarLog_('AVISO', 'metricas', 'Nao foi possivel ler a nota do dia no Supabase; nota nao sera enviada.');
    }
    var up = supabaseUpsertMetricas_(chave, corpo);
    if (up.ok) {
      statusSupa = 'ok';
    } else {
      statusSupa = 'erro ' + up.status;
      registrarLog_('ERRO', 'metricas', 'Supabase nao gravou as metricas de ' + dataStr + ': ' + up.erro);
    }
  }

  // 5) backup na aba Metricas (sempre)
  try {
    gravarMetricaPlanilha_({
      'data': dataStr, 'membros_tg': membros, 'posts_tg': postsTg, 'pedidos': pedidos,
      'comissao_shopee': comissao, 'supabase': statusSupa, 'nota': nota,
      'registrado em': fmt_(agora, "yyyy-MM-dd'T'HH:mm:ssXXX")
    });
  } catch (e4) {
    registrarLog_('ERRO', 'metricas', 'Falha ao gravar a aba Metricas: ' + redigir_(String(e4 && e4.message || e4)));
  }

  var resumo = 'Metricas de ' + dataStr + ': posts Telegram ' + (postsTg === null ? 'n/d' : postsTg) +
    ', membros ' + (membros === null ? 'n/d' : membros) +
    ', pedidos Shopee ' + (pedidos === null ? 'n/d' : pedidos) +
    ', comissao Shopee ' + (comissao === null ? 'n/d' : 'R$ ' + comissao.toFixed(2)) +
    '. Supabase: ' + statusSupa + '.' + (falhas.length ? ' Falhas: ' + falhas.join(', ') + ' (veja o Log).' : '');
  registrarLog_('INFO', 'metricas', resumo);
  return { resumo: resumo, corpo: corpo, supabase: statusSupa, falhas: falhas };
}
