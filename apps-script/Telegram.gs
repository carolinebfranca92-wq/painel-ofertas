/**
 * Telegram.gs
 * Envio via Bot API (HTML parse_mode). Token apenas em Script Properties.
 */

function telegramChamar_(metodo, corpo, origem) {
  var token = segredo_('TELEGRAM_BOT_TOKEN');
  var url = 'https://api.telegram.org/bot' + token + '/' + metodo;
  var opcoes = {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(corpo),
    followRedirects: false,
    muteHttpExceptions: true
  };
  for (var tentativa = 0; tentativa < 2; tentativa++) {
    var resp;
    try {
      resp = UrlFetchApp.fetch(url, opcoes);
    } catch (e) {
      return { ok: false, erro: redigir_(String(e && e.message || e)) };
    }
    var status = resp.getResponseCode();
    var json = null;
    try { json = JSON.parse(resp.getContentText()); } catch (e2) { /* ignora */ }
    if (status === 200 && json && json.ok) return { ok: true, resultado: json.result };
    var desc = json && json.description ? json.description : ('HTTP ' + status);
    // limite de taxa: espera o tempo pedido (ate 20s) e tenta uma vez mais
    if (status === 429 && tentativa === 0) {
      var espera = json && json.parameters && json.parameters.retry_after ? json.parameters.retry_after : 5;
      if (espera <= 20) { Utilities.sleep(espera * 1000 + 500); continue; }
    }
    var dica = '';
    if (status === 401) dica = ' (token do bot invalido; confira TELEGRAM_BOT_TOKEN)';
    else if (status === 400 && /chat not found/i.test(desc)) dica = ' (chat_id errado ou bot nao esta no canal)';
    else if (status === 403) dica = ' (bot sem permissao; adicione como administrador do canal / inicie conversa com o bot)';
    return { ok: false, erro: desc + dica, status: status };
  }
  return { ok: false, erro: 'falha apos retentativa' };
}

/** Posta no canal: foto com legenda; se legenda > 1024 ou foto falhar, mensagem de texto. */
function telegramPostar_(chatId, imagem, textoHtml) {
  if (imagem && textoHtml.length <= 1024) {
    var r = telegramChamar_('sendPhoto', {
      chat_id: chatId, photo: imagem, caption: textoHtml, parse_mode: 'HTML'
    }, 'sendPhoto');
    if (r.ok) return { ok: true, via: 'foto' };
    registrarLog_('AVISO', 'telegram', 'sendPhoto falhou (' + r.erro + '); usando sendMessage.');
  }
  var m = telegramChamar_('sendMessage', {
    chat_id: chatId, text: textoHtml, parse_mode: 'HTML', disable_web_page_preview: false
  }, 'sendMessage');
  if (m.ok) return { ok: true, via: 'texto' };
  return { ok: false, erro: m.erro };
}

/** Envia a copy em formato WhatsApp (texto puro) para o chat privado da usuaria. */
function telegramEnviarFilaWpp_(textoWpp) {
  var chat = segredoOpcional_('TELEGRAM_FILA_WPP_CHAT_ID');
  if (!chat) return { ok: false, ignorado: true, erro: 'TELEGRAM_FILA_WPP_CHAT_ID nao configurado' };
  var r = telegramChamar_('sendMessage', {
    chat_id: chat, text: textoWpp, disable_web_page_preview: true
  }, 'fila-wpp');
  return r.ok ? { ok: true } : { ok: false, erro: r.erro };
}

/** Numero de membros do canal/grupo (Bot API getChatMemberCount). Retorna { ok, total } ou { ok:false, erro }. */
function telegramContarMembros_(chatId) {
  var r = telegramChamar_('getChatMemberCount', { chat_id: chatId }, 'membros');
  if (r.ok && typeof r.resultado === 'number' && isFinite(r.resultado)) return { ok: true, total: Math.floor(r.resultado) };
  return { ok: false, erro: r.ok ? 'resposta inesperada do Telegram' : r.erro };
}
