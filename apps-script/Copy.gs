/**
 * Copy.gs
 * Montagem do texto: 3 modelos rotativos. Versao Telegram (HTML) e WhatsApp (texto com asteriscos).
 * Maximo de 3 emojis por texto.
 */

var AVISO_PRECO = 'Preço e estoque podem mudar a qualquer momento.';
// Divulgacao exigida pelo Programa de Associados da Amazon (sem emoji, nao conta no limite de 3).
var AVISO_AMAZON = 'Link de afiliado Amazon.';

function ehAmazon_(plataforma) { return slugify_(plataforma) === 'amazon'; }

// Garante a divulgacao nas duas copias de itens Amazon (ex.: copy editada a mao na Fila).
function garantirAvisoPlataforma_(plataforma, html, wpp) {
  var mudou = false;
  if (ehAmazon_(plataforma)) {
    if (html.indexOf(AVISO_AMAZON) < 0) { html += '\n' + AVISO_AMAZON; mudou = true; }
    if (wpp.indexOf(AVISO_AMAZON) < 0) { wpp += '\n' + AVISO_AMAZON; mudou = true; }
  }
  return { html: html, wpp: wpp, mudou: mudou };
}

function escaparHtml_(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// 1234.5 -> "1.234,50"
function formatarValor_(n) {
  var f = Number(n).toFixed(2).split('.');
  var inteiro = f[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return inteiro + ',' + f[1];
}

function limparNome_(nome) {
  var s = String(nome || '').replace(/\s+/g, ' ').trim();
  return s.length > 110 ? s.substring(0, 107).trim() + '...' : s;
}

// Remove marcadores de formatacao do WhatsApp do texto livre.
function limparWpp_(s) {
  return String(s).replace(/[*_~`]/g, '');
}

var MODELOS_COPY_ = [
  { abre: '🔥', link: '🛒', rotulo: '' },
  { abre: '⚡', link: '👉', rotulo: 'Achado do dia: ' },
  { abre: '💥', link: '🛍️', rotulo: 'Olha essa oferta: ' }
];

/**
 * dados: { nome, precoDe, precoPor, desconto, link, cupom, plataforma (opcional) }
 * indice: inteiro (rotaciona entre os 3 modelos).
 * Retorna { html, wpp }.
 */
function montarCopy_(dados, indice) {
  var m = MODELOS_COPY_[Math.abs(indice) % MODELOS_COPY_.length];
  var nome = limparNome_(dados.nome);
  var de = formatarValor_(dados.precoDe);
  var por = formatarValor_(dados.precoPor);
  var off = Math.round(dados.desconto);
  var cupom = String(dados.cupom || '').trim();
  // Sem desconto real (ex.: item manual sem "preço de"), nao mostra "De X por Y (0% OFF)".
  var comDesconto = off >= 1 && Number(dados.precoDe) > Number(dados.precoPor);
  var amazon = ehAmazon_(dados.plataforma);

  var html = [];
  html.push(m.abre + ' ' + escaparHtml_(m.rotulo) + '<b>' + escaparHtml_(nome) + '</b>');
  html.push('');
  html.push(comDesconto ? 'De R$ ' + de + ' por <b>R$ ' + por + '</b> (' + off + '% OFF)' : 'Por <b>R$ ' + por + '</b>');
  if (cupom) html.push('🎟️ Cupom: <b>' + escaparHtml_(cupom) + '</b>');
  html.push('');
  html.push(m.link + ' ' + escaparHtml_(dados.link));
  html.push('');
  html.push(AVISO_PRECO);
  if (amazon) html.push(AVISO_AMAZON);

  var wpp = [];
  wpp.push(m.abre + ' ' + m.rotulo + '*' + limparWpp_(nome) + '*');
  wpp.push('');
  wpp.push(comDesconto ? 'De R$ ' + de + ' por *R$ ' + por + '* (' + off + '% OFF)' : 'Por *R$ ' + por + '*');
  if (cupom) wpp.push('🎟️ Cupom: *' + limparWpp_(cupom) + '*');
  wpp.push('');
  wpp.push(m.link + ' ' + dados.link);
  wpp.push('');
  wpp.push(AVISO_PRECO);
  if (amazon) wpp.push(AVISO_AMAZON);

  return { html: html.join('\n'), wpp: wpp.join('\n') };
}
