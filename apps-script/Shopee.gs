/**
 * Shopee.gs
 * Cliente da Shopee Affiliate Open API (Brasil, GraphQL).
 * Autenticacao: Authorization: SHA256 Credential={AppId}, Timestamp={ts}, Signature={hex}
 * Assinatura = sha256_hex(AppId + Timestamp + Payload + Secret), Payload = corpo JSON exato.
 */

function sha256Hex_(texto) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto, Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var v = b < 0 ? b + 256 : b;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

function assinaturaShopee_(appId, timestamp, payload, secret) {
  return sha256Hex_(String(appId) + String(timestamp) + payload + String(secret));
}

function cabecalhoShopee_(appId, secret, payload, timestamp) {
  var ts = timestamp || Math.floor(agora_().getTime() / 1000);
  var assin = assinaturaShopee_(appId, ts, payload, secret);
  return 'SHA256 Credential=' + appId + ', Timestamp=' + ts + ', Signature=' + assin;
}

/**
 * Executa uma query GraphQL. Retorna { ok, data, httpStatus, erros:[...], auth:boolean }.
 * Nunca lanca excecao por erro de rede ou GraphQL; registra no Log.
 */
function chamarShopee_(query, origem) {
  var appId = segredo_('SHOPEE_APP_ID');
  var secret = segredo_('SHOPEE_SECRET');
  var payload = JSON.stringify({ query: query });
  var opcoes = {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: cabecalhoShopee_(appId, secret, payload) },
    payload: payload,
    followRedirects: false,
    muteHttpExceptions: true
  };
  var resp;
  try {
    resp = UrlFetchApp.fetch(SHOPEE_ENDPOINT, opcoes);
  } catch (e) {
    var msgRede = String(e && e.message || e);
    var quota = /too many times|quota|limit exceeded/i.test(msgRede);
    registrarLog_('ERRO', origem, 'Falha de rede/UrlFetch: ' + msgRede +
      (quota ? ' (provavel cota diaria do UrlFetch; tente amanha ou reduza paginas/palavras)' : ''));
    return { ok: false, httpStatus: 0, erros: [msgRede], auth: false };
  }
  var status = resp.getResponseCode();
  var texto = resp.getContentText();
  var json = null;
  try { json = JSON.parse(texto); } catch (e2) { /* corpo nao-JSON */ }

  var erros = [];
  if (json && json.errors && json.errors.length) {
    erros = json.errors.map(function (er) {
      var ext = er.extensions ? ' ext=' + JSON.stringify(er.extensions) : '';
      return String(er.message) + ext;
    });
  }
  var auth = status === 401 || status === 403 ||
    erros.some(function (m) { return /signature|credential|timestamp|unauthor|auth/i.test(m); });

  if (status !== 200 || erros.length) {
    var dica = '';
    if (auth) dica = ' DICA: confira SHOPEE_APP_ID/SHOPEE_SECRET (sem espacos) e se o relogio/timestamp esta ok (assinatura invalida).';
    else if (/cannot query field|unknown argument|validation/i.test(erros.join(' '))) dica = ' DICA: nome de campo/argumento diferente do esperado; confira o bloco de suposicoes em Config.gs.';
    else if (status === 429 || /rate|limit|too many/i.test(erros.join(' '))) dica = ' DICA: limite de requisicoes da Shopee; reduza paginas/palavras.';
    registrarLog_('ERRO', origem, 'HTTP ' + status + '; erros GraphQL: ' +
      (erros.length ? erros.join(' | ') : texto.substring(0, 300)) + dica);
  }
  var ok = status === 200 && json && !erros.length && json.data !== undefined && json.data !== null;
  return { ok: !!ok, data: json ? json.data : null, httpStatus: status, erros: erros, auth: auth };
}

function montarQueryProdutos_(keyword, pagina, cfg) {
  var args = [];
  if (keyword) args.push(SHOPEE_ARG.keyword + ': ' + JSON.stringify(keyword));
  args.push(SHOPEE_ARG.sortType + ': ' + Math.floor(cfg.ordenacao));
  args.push(SHOPEE_ARG.page + ': ' + pagina);
  args.push(SHOPEE_ARG.limit + ': ' + Math.floor(cfg.limite));
  if (SHOPEE_USAR_LIST_TYPE) args.push(SHOPEE_ARG.listType + ': ' + SHOPEE_LIST_TYPE);
  return '{ productOfferV2(' + args.join(', ') + ') { nodes { ' + SHOPEE_CAMPOS.join(' ') +
    ' } pageInfo { page limit hasNextPage } } }';
}

function normalizarItem_(n, nicho, palavra) {
  var preco = parseNum_(n.priceMin);
  var pMin = parseNum_(n.priceMin);
  var pMax = parseNum_(n.priceMax);
  if (!(preco > 0)) preco = pMin;
  var com = parseNum_(n.commissionRate);
  if (SHOPEE_COMISSAO_E_FRACAO) com = com * 100;
  var tipo = n.shopType;
  if (Array.isArray(tipo)) tipo = tipo.join(',');
  return {
    itemId: String(n.itemId),
    nome: String(n.productName || '').replace(/\s+/g, ' ').trim(),
    preco: preco,
    precoMin: pMin,
    precoMax: pMax,
    desconto: parseNum_(n.priceDiscountRate),
    nota: parseNum_(n.ratingStar),
    vendas: parseNum_(n.sales),
    comissao: arredonda2_(com),
    imagem: String(n.imageUrl || ''),
    offerLink: String(n.offerLink || ''),
    productLink: String(n.productLink || ''),
    loja: String(n.shopName || ''),
    tipoLoja: tipo === undefined || tipo === null ? '' : String(tipo),
    nicho: nicho,
    palavra: palavra || ''
  };
}

/**
 * Busca produtos para todos os nichos/palavras. Para cedo se der erro de autenticacao
 * ou se o tempo de execucao passar do limite seguro.
 */
function buscarProdutos_(cfg, inicioMs) {
  var itens = [];
  var vistos = {};
  var tarefas = [];
  cfg.nichos.forEach(function (n) {
    n.palavras.forEach(function (p) { tarefas.push({ nicho: n.nome, palavra: p }); });
  });
  if (cfg.listagemGeral) tarefas.push({ nicho: 'geral', palavra: '' });

  var abortar = false;
  for (var t = 0; t < tarefas.length && !abortar; t++) {
    var tarefa = tarefas[t];
    for (var pg = 1; pg <= cfg.paginas; pg++) {
      if (agora_().getTime() - inicioMs > 270000) {
        registrarLog_('AVISO', 'busca', 'Tempo limite seguro (4,5 min) atingido; busca interrompida.');
        abortar = true;
        break;
      }
      var r = chamarShopee_(montarQueryProdutos_(tarefa.palavra, pg, cfg), 'busca:' + (tarefa.palavra || 'geral'));
      Utilities.sleep(400);
      if (!r.ok) {
        if (r.auth) abortar = true;
        break;
      }
      var po = r.data && r.data.productOfferV2;
      var nodes = po && po.nodes ? po.nodes : [];
      nodes.forEach(function (n) {
        if (!n || n.itemId === undefined || n.itemId === null) return;
        var id = String(n.itemId);
        if (vistos[id]) return;
        vistos[id] = true;
        itens.push(normalizarItem_(n, tarefa.nicho, tarefa.palavra));
      });
      if (!(po && po.pageInfo && po.pageInfo.hasNextPage)) break;
      if (abortar) break;
    }
  }
  return itens;
}

/** Gera short link com subIds [canal, slot, nicho, AAMMDD]. Retorna string ou ''. */
function gerarShortLink_(origem, subIds) {
  if (!origem) return '';
  var q = 'mutation { generateShortLink(input: { originUrl: ' + JSON.stringify(origem) +
    ', subIds: ' + JSON.stringify(subIds) + ' }) { shortLink } }';
  var r = chamarShopee_(q, 'shortlink');
  Utilities.sleep(300);
  if (!r.ok) return '';
  var g = r.data && r.data.generateShortLink;
  return g && g.shortLink ? String(g.shortLink) : '';
}

/** Monta a query conversionReport para a janela [inicioSeg, fimSeg] (unix segundos). Campos em SHOPEE_CONV. */
function montarQueryConversoes_(inicioSeg, fimSeg, scrollId) {
  var c = SHOPEE_CONV;
  var args = [
    c.argInicio + ': ' + Math.floor(inicioSeg),
    c.argFim + ': ' + Math.floor(fimSeg),
    c.argLimite + ': ' + Math.floor(c.limite)
  ];
  if (scrollId) args.push(c.argScroll + ': ' + JSON.stringify(String(scrollId)));
  var campos = [c.campoConversao, c.campoComissao];
  if (c.campoPedidos) campos.push(c.campoPedidos + ' { ' + c.campoPedidoId + ' }');
  return '{ ' + c.consulta + '(' + args.join(', ') + ') { ' + c.campoNos + ' { ' + campos.join(' ') + ' } ' +
    c.campoPageInfo + ' { ' + c.campoTemMais + ' ' + c.campoScrollRetorno + ' } } }';
}

/**
 * Soma pedidos (distintos) e comissao estimada das conversoes de uma janela, paginando por scrollId.
 * Nunca lanca excecao: retorna { ok:false, erro } em qualquer falha (resultado parcial e descartado,
 * para nao gravar totais incompletos). Sucesso: { ok:true, pedidos, comissao, conversoes }.
 */
function buscarConversoesPeriodo_(inicioSeg, fimSeg) {
  var c = SHOPEE_CONV;
  try {
    var pedidos = {};
    var comissao = 0;
    var conversoes = 0;
    var scroll = '';
    for (var pg = 1; pg <= c.maxPaginas; pg++) {
      var r = chamarShopee_(montarQueryConversoes_(inicioSeg, fimSeg, scroll), 'metricas:' + c.consulta);
      if (!r.ok) return { ok: false, erro: r.erros && r.erros.length ? r.erros.join(' | ') : 'HTTP ' + r.httpStatus };
      var rel = r.data ? r.data[c.consulta] : null;
      if (!rel) return { ok: false, erro: 'resposta sem ' + c.consulta };
      var nos = rel[c.campoNos] || [];
      nos.forEach(function (n) {
        if (!n) return;
        conversoes++;
        comissao += parseNum_(n[c.campoComissao]);
        var lista = c.campoPedidos && Array.isArray(n[c.campoPedidos]) ? n[c.campoPedidos] : [];
        var achou = false;
        lista.forEach(function (p) {
          if (p && p[c.campoPedidoId] !== undefined && p[c.campoPedidoId] !== null) {
            pedidos['o:' + p[c.campoPedidoId]] = true;
            achou = true;
          }
        });
        if (!achou) pedidos['c:' + (n[c.campoConversao] !== undefined && n[c.campoConversao] !== null ? n[c.campoConversao] : conversoes)] = true;
      });
      var info = rel[c.campoPageInfo] || {};
      scroll = info[c.campoScrollRetorno] ? String(info[c.campoScrollRetorno]) : '';
      if (!info[c.campoTemMais] || !scroll) break;
      if (pg === c.maxPaginas) registrarLog_('AVISO', 'metricas', 'conversionReport: limite de ' + c.maxPaginas + ' paginas atingido; total pode estar incompleto.');
      Utilities.sleep(300); // o scrollId expira em poucos segundos
    }
    return { ok: true, pedidos: Object.keys(pedidos).length, comissao: arredonda2_(comissao), conversoes: conversoes };
  } catch (e) {
    return { ok: false, erro: redigir_(String(e && e.message || e)) };
  }
}
