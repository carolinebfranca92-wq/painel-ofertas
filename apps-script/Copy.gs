/**
 * Copy.gs
 * Montagem do texto: 3 modelos rotativos. Versao Telegram (HTML) e WhatsApp (texto com asteriscos).
 * Maximo de 3 emojis por texto.
 */

var AVISO_PRECO = 'Preço e estoque podem mudar a qualquer momento.';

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
 * dados: { nome, precoDe, precoPor, desconto, link, cupom }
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

  var html = [];
  html.push(m.abre + ' ' + escaparHtml_(m.rotulo) + '<b>' + escaparHtml_(nome) + '</b>');
  html.push('');
  html.push('De R$ ' + de + ' por <b>R$ ' + por + '</b> (' + off + '% OFF)');
  if (cupom) html.push('🎟️ Cupom: <b>' + escaparHtml_(cupom) + '</b>');
  html.push('');
  html.push(m.link + ' ' + escaparHtml_(dados.link));
  html.push('');
  html.push(AVISO_PRECO);

  var wpp = [];
  wpp.push(m.abre + ' ' + m.rotulo + '*' + limparWpp_(nome) + '*');
  wpp.push('');
  wpp.push('De R$ ' + de + ' por *R$ ' + por + '* (' + off + '% OFF)');
  if (cupom) wpp.push('🎟️ Cupom: *' + limparWpp_(cupom) + '*');
  wpp.push('');
  wpp.push(m.link + ' ' + dados.link);
  wpp.push('');
  wpp.push(AVISO_PRECO);

  return { html: html.join('\n'), wpp: wpp.join('\n') };
}
