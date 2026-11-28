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
  Logger.log(msg);
  avisar_(msg);
  return msg;
}

function recriarGatilhos() {
  var nossos = { capturarOfertas: 1, enviarAprovadas: 1 };
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (nossos[t.getHandlerFunction()]) ScriptApp.deleteTrigger(t);
  });
  // O Apps Script executa "perto" do minuto pedido (margem de ate ~15 min).
  [[5, 30], [11, 0], [17, 30]].forEach(function (hm) {
    ScriptApp.newTrigger('capturarOfertas').timeBased()
      .atHour(hm[0]).nearMinute(hm[1]).everyDays(1).inTimezone(TZ).create();
  });
  ScriptApp.newTrigger('enviarAprovadas').timeBased().everyMinutes(30).create();
  Logger.log('Gatilhos recriados: 3 capturas por dia e envio a cada 30 minutos.');
}

function menuBuscarAgora() {
  var r = capturarOfertas();
  avisar_(r && r.resumo ? r.resumo : 'Captura finalizada. Veja a aba Log.');
}

function menuEnviarAgora() {
  var r = enviarAprovadasCore_(true);
  avisar_('Envio manual: ' + r.enviados + ' post(s) enviado(s). ' + (r.motivo || '') + ' Veja a aba Log.');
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
    return capturarCore_();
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
      'data captura': isoAgora, 'observação': obs, 'score': it.score, 'tentativas': 0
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
    desconto: parseNum_(v['% off']), link: v['link afiliado'], cupom: String(v['cupom'] || '').trim()
  };
}

function enviarAprovadasCore_(manual) {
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
