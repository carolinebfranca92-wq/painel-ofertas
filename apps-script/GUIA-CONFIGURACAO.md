# Guia de configuração: Ofertas Shopee -> Planilha -> Telegram

Custo: R$ 0. Tempo estimado de configuração: 1h30 a 2h na primeira vez.

## O que o robô faz

1. **3 vezes por dia** (por volta de 05:30, 11:00 e 17:30) busca produtos na Shopee (Open API de Afiliados) usando as palavras-chave da aba `Config`.
2. Aplica filtros (desconto, nota, vendas, comissão, preço), a **guarda contra desconto falso** (compara com o histórico de preço) e a **trava de repetição** (7 dias).
3. Gera o link de afiliado curto (com sub_ids) e o texto pronto, e coloca os itens na aba `Fila`.
4. **Você revisa a Fila e marca a caixa "aprovar".** Nada é publicado sem a sua aprovação (a menos que você ligue o modo automático, que vem desligado).
5. A cada 30 minutos o robô verifica se está dentro de uma janela de postagem e publica no canal do Telegram. Em seguida manda a versão para WhatsApp (texto simples) para o **seu chat privado** no Telegram, para você copiar e colar no grupo manualmente.

Não existe automação de WhatsApp aqui, de propósito: clientes não oficiais violam os Termos de Uso do WhatsApp e podem banir o seu número.

---

## Parte 1. Criar a planilha e colar o código

1. Acesse https://sheets.google.com com a sua conta Google e crie uma **planilha em branco**. Nomeie como `Ofertas Shopee`.
2. No menu da planilha, clique em **Extensões > Apps Script**. Abre uma nova aba com o editor.
3. Clique no nome do projeto ("Projeto sem título") no topo e renomeie para `Ofertas Shopee`.
4. Ative o arquivo de manifesto: clique no ícone de engrenagem (**Configurações do projeto**) à esquerda e marque **"Mostrar o arquivo de manifesto appsscript.json no editor"**. Volte ao ícone **Editor** (`<>`).
5. Crie os arquivos de código. Em **Arquivos**, clique no `+` > **Script** e crie, um por um, com estes nomes (sem digitar `.gs`, o Google adiciona):
   `Config`, `Planilha`, `Shopee`, `Copy`, `Telegram`, `Main`.
6. Para cada arquivo, abra o conteúdo correspondente que veio nesta pasta (`Config.gs`, `Planilha.gs`, etc.), copie tudo e cole no editor, **substituindo** o que já estiver lá. **Apague o arquivo padrão `Código.gs`** (ele só traz uma função vazia). Não deixe nenhuma função duplicada entre os arquivos.
7. Abra o `appsscript.json` no editor e substitua todo o conteúdo pelo do arquivo `appsscript.json` desta pasta. Ele define o fuso `America/Bahia` e o motor V8.
8. Clique em **Salvar projeto** (ícone de disquete) ou Ctrl+S.

---

## Parte 2. Criar o bot no Telegram

1. No Telegram, procure por **@BotFather** (tem selo azul de verificado) e inicie a conversa.
2. Envie `/newbot`.
3. Digite um nome de exibição (ex.: `Ofertas da Carol`).
4. Digite um nome de usuário que **termine em `bot`** (ex.: `ofertas_carol_bot`). Se já existir, tente outro.
5. O BotFather responde com o **token**, parecido com `123456789:AAH...`. Copie e guarde. **Esse token é uma senha**: não coloque em planilha, print ou código.
6. Se o token vazar, envie `/revoke` ao BotFather para gerar outro.

## Parte 3. Adicionar o bot como administrador do canal

1. Abra o seu canal do Telegram > toque no nome do canal > **Editar** (ícone de lápis) > **Administradores** > **Adicionar administrador**.
2. Pesquise o usuário do bot (ex.: `ofertas_carol_bot`) e selecione.
3. Deixe marcada a permissão **Publicar mensagens** e confirme.

## Parte 4. Descobrir os chat_id

Você precisa de dois números:

- **TELEGRAM_CHAT_ID**: o canal onde as ofertas serão publicadas.
- **TELEGRAM_FILA_WPP_CHAT_ID**: o seu chat privado com o bot (onde chegam os textos para colar no WhatsApp).

**Chat privado (TELEGRAM_FILA_WPP_CHAT_ID):**

1. Abra a conversa com o seu bot e envie `/start` (o bot só consegue escrever para quem falou com ele primeiro).
2. No navegador, abra (troque `SEU_TOKEN` pelo token do bot):
   `https://api.telegram.org/botSEU_TOKEN/getUpdates`
3. Procure `"chat":{"id":123456789,...` na resposta. Esse número é o seu chat_id.

**Canal (TELEGRAM_CHAT_ID):**

- Se o canal é **público** (tem @nome), use o próprio `@nome_do_canal` como chat_id (inclua o `@`).
- Se for **privado**: publique qualquer mensagem no canal e abra de novo o `getUpdates`. Procure `"channel_post":{..."chat":{"id":-100xxxxxxxxxx`. O número começa com `-100`. Use ele inteiro, com o sinal de menos.
- Se o `getUpdates` vier vazio (`"result":[]`), mande outra mensagem no canal e atualize a página.
- Alternativa: encaminhe uma mensagem do canal para o bot `@userinfobot` ou `@getidsbot`, que mostra o id.

---

## Parte 5. Obter as credenciais da Shopee

1. Entre no painel de afiliados da Shopee Brasil e procure a área **Open API** (conta de afiliado aprovada).
2. Anote o **AppID** e o **Secret**. Mantenha o Secret privado.
3. Aproveite para abrir a **documentação da Open API no próprio painel** e conferir os itens da seção "Conferir na documentação do painel Open API" mais abaixo.

---

## Parte 6. Guardar as credenciais (Propriedades do script)

As credenciais ficam **somente** em Propriedades do script. Não ficam no código nem na planilha.

1. No editor do Apps Script, clique na engrenagem (**Configurações do projeto**).
2. Role até **Propriedades do script** > **Adicionar propriedade do script**.
3. Crie uma linha para cada nome abaixo (o nome precisa ser exatamente igual, em maiúsculas):

| Propriedade | Valor |
|---|---|
| `SHOPEE_APP_ID` | AppID da Open API |
| `SHOPEE_SECRET` | Secret da Open API |
| `TELEGRAM_BOT_TOKEN` | Token que o BotFather deu |
| `TELEGRAM_CHAT_ID` | Canal (`@canal` ou `-100...`) |
| `TELEGRAM_FILA_WPP_CHAT_ID` | Seu chat privado (número) |
| `SUPABASE_SERVICE_KEY` | (opcional) chave `service_role` do Supabase, só para as métricas diárias. Veja a seção "Métricas diárias automáticas" |

4. Clique em **Salvar propriedades do script**. Sem espaços antes ou depois dos valores.

---

## Parte 7. Rodar o setup() uma vez e autorizar

1. No editor, abra o arquivo `Main`. No menu suspenso de funções (ao lado de "Depurar"), selecione **`setup`** e clique em **Executar**.
2. Aparece **"Autorização necessária"**. Clique em **Revisar permissões**, escolha sua conta.
3. Aparece "O Google não verificou este app" (normal, o código é seu). Clique em **Avançado** > **Acessar Ofertas Shopee (não seguro)** > **Permitir**.
4. As permissões pedidas são: editar esta planilha, acessar serviços externos (Shopee e Telegram), gerenciar gatilhos e mostrar menus.
5. Rode `setup` de novo se a primeira execução parou na autorização. Ao terminar, a planilha mostra uma mensagem e ganha as abas **Config, Bruto, Historico_Preco, Fila, Log**, e os **gatilhos** são criados (veja em **Gatilhos**, ícone de relógio: 3 capturas por dia e 1 envio a cada 30 min).
6. Volte à planilha e recarregue a página (F5). Aparece o menu **Ofertas**.

O `setup()` pode ser rodado de novo sem perder o que você já configurou na aba `Config`, nem os dados da `Fila` e da `Manual`. Ao atualizar uma planilha antiga, rode o `setup()` de novo: ele cria a aba `Manual` e acrescenta a coluna `plataforma` no fim da `Fila`.

---

## Parte 8. Ajustar a aba Config

- **Colunas A:C**: limites (desconto mínimo 30, nota mínima 4,6, vendas mínimas 200, comissão mínima 5, preço mín. 20 e máx. 600, intervalo entre posts 25 min, etc.). Altere só a coluna **valor**.
- **Colunas E:F**: nichos e palavras-chave (separadas por vírgula). Edite à vontade. Cada palavra-chave gasta pelo menos 1 chamada à API por captura (multiplicada pelo número de páginas), então comece com 10 a 15 palavras.
- **Colunas H:K**: slots de horário (nome, início, fim, posts por slot). Escreva as horas como `07:00`. Os padrões são 07:00-09:00, 12:00-13:30, 15:00-17:00 e 19:00-22:00 (horário da Bahia).

## Parte 9. Testar passo a passo

1. **Testar Telegram**: menu **Ofertas > Testar Telegram**. Deve aparecer "Canal: OK" e "Fila WhatsApp: OK" e chegar uma mensagem de teste nos dois lugares. Se falhar, veja a Parte 11.
2. **Buscar agora**: menu **Ofertas > Buscar agora**. Aguarde (1 a 4 minutos). Ao final aparece um resumo ("X itens lidos, Y novos na Fila"). Veja a aba **Fila** e a aba **Log**.
3. **Aprovar**: na aba `Fila`, revise cada linha (produto, preço, link, texto em "copy pronta"). Marque a caixa da coluna **aprovar** nas ofertas que quiser publicar. O status passa para `aprovada`.
   - Linhas com "histórico curto" na coluna observação ainda não têm 3 dias de histórico de preço: confira o preço na Shopee antes de aprovar.
   - Para incluir um cupom, escreva na coluna **cupom** antes do envio: o texto é refeito automaticamente.
   - Pode editar a coluna "copy pronta" à mão (use só `<b>...</b>` para negrito; troque `&` por `&amp;` e `<` por `&lt;`).
4. **Enviar**: menu **Ofertas > Enviar aprovadas agora**. No modo manual o robô ignora janelas e intervalo, mas posta no máximo `max_envio_manual` itens (padrão 3) por clique. Confira o canal e o seu chat privado.
5. Depois disso, o envio automático (a cada 30 min) só publica **dentro das janelas**, respeitando posts por slot e o intervalo mínimo (25 min), e só envia o que estiver aprovado.

## Status da Fila

| Status | Significado |
|---|---|
| `captada` | Entrou na fila, aguardando sua aprovação |
| `aprovada` | Você marcou a caixa |
| `enviada_tg` | Publicada no canal (a cópia para sua fila WhatsApp não foi entregue ou não está configurada) |
| `enviada_wpp` | Publicada no canal **e** o texto de WhatsApp foi entregue no seu chat privado, pronto para colar |
| `expirada` | Passou de 48 h sem ser enviada (preço pode ter mudado) |
| `descartada` | Falhou 3 vezes no envio, ou você descartou manualmente |

O WhatsApp continua 100% manual: você copia o texto do seu chat privado e cola no grupo.

## Sobre o sub_id e o slot

Cada link é gerado com os sub_ids `[tg, slot, nicho, AAMMDD]` (ex.: `tg-noite-casa-261128`), que aparecem nos relatórios da Shopee para você saber o que performa. O **slot** é o horário *planejado* no momento da captura. Se a oferta sair em outro slot, o sub_id continua o original.

## Modo automático (desligado por padrão)

Na aba `Config`, `modo_automatico = TRUE` faz o robô aprovar sozinho os `auto_top_n` melhores itens de cada captura (maior comissão x desconto). **Isso retira a curadoria humana**: itens podem ser publicados sem você ter visto. Deixe `FALSE` enquanto não confiar nos filtros. Itens aprovados assim aparecem com a observação "aprovada pelo modo automático".

## Ofertas da Amazon e do Mercado Livre (aba Manual)

Amazon e Mercado Livre não têm API disponível para você (a API de Criadores da Amazon exige 10 vendas em 30 dias; o Mercado Livre não tem API de afiliados). Por isso essas ofertas entram **semi-manualmente**, pela aba `Manual`. O robô **nunca** acessa páginas da Amazon ou do Mercado Livre.

**Como usar**

1. **Pegue o link de afiliado.**
   - Amazon: com a conta de Associados logada, abra o produto e use a barra **SiteStripe** no topo. Clique em **Texto** e copie o link (ele já leva o seu tracking ID, ex.: `?tag=seuid-20`).
   - Mercado Livre: use a **Central de Afiliados** (gerador de links) ou a **Barra de Afiliados** / extensão do navegador, e copie o link de afiliado gerado.
2. **Confira o preço no app** da loja antes de preencher. O robô não verifica preço.
3. **Preencha uma linha** na aba `Manual`: plataforma (lista), produto, link afiliado, preço por (obrigatórios) e, se quiser, preço de, cupom, imagem (URL), nicho e observação. As colunas `data cadastro` e `status` são automáticas (passe o mouse no título de cada coluna para ver a explicação).
4. **Pronto.** Na próxima captura, envio automático (a cada 30 min) ou ao clicar em **Ofertas > Importar aba Manual**, a linha vira um item **já aprovado** na `Fila` e sai no próximo slot, junto com a cópia de WhatsApp no seu chat privado. Itens manuais saem na frente dos automáticos dentro do mesmo slot. Se quiser segurar, desmarque **aprovar** na Fila.

**Status da linha na aba Manual**

- vazio: ainda não importada.
- `importada ...`: já está na Fila. Nunca é importada duas vezes (para repostar, crie outra linha).
- `erro: motivo`: faltou produto, link ou preço por, o link não começa com `http`, plataforma inválida, link duplicado na Fila etc. Corrija a linha e ela será tentada de novo sozinha.

**Detalhes**

- Sem `preço de` (ou com `preço de` menor ou igual ao `preço por`), a oferta sai como "Por R$ X", sem % OFF. Com `preço de` maior, o % OFF é calculado.
- Sem imagem, a oferta vai como mensagem de texto (o link mostra a prévia).
- Itens manuais não têm `sub_id` (a Amazon e o Mercado Livre rastreiam pelo tracking ID dentro do próprio link).
- A coluna `plataforma` da Fila foi adicionada no fim da tabela. As ofertas da Shopee ficam com `Shopee` (linhas antigas, com a coluna vazia, contam como Shopee).

**Amazon: divulgação obrigatória**

- Toda oferta da Amazon leva a linha "Link de afiliado Amazon." no texto do Telegram e do WhatsApp. O robô também acrescenta essa linha se você editar a cópia e apagá-la, e trata como Amazon qualquer link de domínio Amazon, mesmo que a plataforma escolhida seja outra.
- Coloque na **descrição do canal** (e do grupo de WhatsApp, se possível): "Como participante do Programa de Associados da Amazon, sou remunerado pelas compras qualificadas efetuadas."
- Não use o link de afiliado fora do que o programa permite e não mostre preços "ao vivo" como se fossem garantidos: o aviso de que preço e estoque podem mudar já vai em todo texto.

---

## Métricas diárias automáticas (Supabase)

Todo dia, perto das 23:40 (horário da Bahia), o robô registra as métricas do dia na tabela `metricas_diarias` do painel e guarda uma cópia na aba **Metricas** da planilha. Para rodar na hora, use o menu **Ofertas > Registrar métricas de hoje**. Depois de colar a versão nova do código, rode **Ofertas > Recriar gatilhos** (ou `setup()`) uma vez para criar o gatilho diário.

**O que o robô preenche sozinho:**

| Coluna no painel | De onde vem |
|---|---|
| `posts_tg` | Linhas da Fila enviadas ao Telegram hoje |
| `membros_tg` | Telegram (`getChatMemberCount` do `TELEGRAM_CHAT_ID`) |
| `pedidos` e `comissao_shopee` | Shopee Open API (`conversionReport`), soma da comissão estimada do dia |
| `nota` | Só se estiver vazia (texto "Registro automático...") |

**O que continua manual (o robô nunca envia, então nunca sobrescreve):** membros e posts do WhatsApp, entradas, saídas, cliques, comissão da Amazon, comissão do Mercado Livre e tempo gasto. Se a Shopee ou o Telegram falharem, a coluna correspondente é omitida (não grava 0) e o motivo aparece na aba **Log**.

### SUPABASE_SERVICE_KEY

- **É secreta.** Ela ignora todas as regras de segurança do banco. Cole **somente** em Propriedades do script (Parte 6). **Nunca** coloque no `config.js`, no GitHub, em prints, planilha ou conversa.
- **Onde achar:** Supabase > projeto > **Settings** > **API Keys** > aba **Legacy API Keys** > linha `service_role` > **Reveal** > copie.
- **Onde colar:** Apps Script > Configurações do projeto > Propriedades do script > nome `SUPABASE_SERVICE_KEY`, valor = a chave (sem espaços) > Salvar.
- **Sem a chave:** o robô não chama o Supabase, grava apenas a aba **Metricas** e registra um aviso no Log. Nada quebra.
- **Se vazar:** no mesmo lugar do Supabase gere uma nova chave e troque a propriedade.
- **Atenção no painel:** o formulário "Adicionar ou atualizar um dia" da aba Métricas substitui a linha inteira. Se usar esse formulário em um dia já registrado pelo robô, preencha também os campos automáticos, ou edite pela tabela, que altera um campo por vez.

## Parte 10. Limites e cotas (plano gratuito)

- Cada execução do Apps Script pode durar até **6 minutos** (o robô para sozinho em ~4,5 min).
- **UrlFetch** (chamadas externas) tem cota diária (cerca de 20.000 em contas gratuitas, valor sujeito a mudança pelo Google). Uso típico deste robô: algumas centenas por dia. Se reduzir palavras-chave e páginas, gasta menos.
- Gatilhos por horário: o Google executa "por volta" do minuto pedido (margem de até ~15 min). É normal a captura das 05:30 rodar às 05:40.
- Telegram: o robô respeita limites (pausa entre posts e espera quando a API pede). Em canais, mantenha o intervalo mínimo de 25 min para não parecer spam.
- Se alguma coisa passar do esperado, veja o item "quota" na Parte 11.

## Parte 11. Problemas comuns

| Sintoma (aba Log) | Causa provável | O que fazer |
|---|---|---|
| `signature invalid` / `Invalid Signature` / dica "assinatura invalida" | AppID ou Secret errados, com espaço sobrando, ou de outro país | Recopie `SHOPEE_APP_ID` e `SHOPEE_SECRET` do painel (conta do Brasil), sem espaços. O robô assina `AppId + Timestamp + corpo + Secret` em SHA256. |
| `HTTP 401` ou `403` | Credencial inválida, expirada ou conta de afiliado sem acesso à Open API | Confira no painel se a Open API está habilitada e se o Secret não foi regenerado. |
| `Cannot query field ...` / `Unknown argument ...` | Nome de campo/argumento da API diferente do suposto | Confira a documentação no painel e ajuste o **bloco de suposições** no topo de `Config.gs` (veja abaixo). |
| `Service invoked too many times for one day: urlfetch` ou "provável cota diária" | Cota diária de UrlFetch esgotada | Aguarde até o dia seguinte; reduza palavras-chave (aba Config) e `paginas_por_palavra`. |
| `Exceeded maximum execution time` | Muitas palavras-chave para uma única captura | Reduza palavras-chave/páginas. |
| `Telegram ... chat not found` | `TELEGRAM_CHAT_ID` errado ou bot não está no canal | Revise as Partes 3 e 4. |
| `Telegram ... 403 Forbidden` / `bot was blocked` | Bot sem permissão de publicar, ou você nunca enviou `/start` ao bot (para a fila WhatsApp) | Torne o bot administrador com "Publicar mensagens"; envie `/start` ao bot. |
| `Telegram 401 Unauthorized` | Token inválido | Recopie o token ou gere outro com `/revoke`. |
| `Telegram ... can't parse entities` | Edição manual deixou o HTML da "copy pronta" inválido | Corrija as tags (só `<b>`), ou apague a coluna "copy pronta" daquela linha e volte a captar. |
| `Propriedade de script "X" não configurada` | Falta uma propriedade (Parte 6) | Crie a propriedade com o nome exato. |
| Nada entra na Fila | Filtros rígidos demais, itens repetidos ou palavras-chave fracas | Veja no Log o resumo "Descartes: {...}" e afrouxe os limites da Config. |
| Nenhum post sai | Nenhuma linha aprovada, fora das janelas, intervalo ou cota do slot atingida | Marque aprovar; confira horário; use "Enviar aprovadas agora" para testar. |
| Menu "Ofertas" não aparece | Página não recarregada | Recarregue a planilha (F5) ou rode `onOpen` no editor. |

## Conferir na documentação do painel Open API

Os nomes abaixo foram levantados em fontes públicas de terceiros (integradores e SDKs), **não** na documentação oficial, que fica atrás do login. Confira cada um e, se divergir, ajuste o bloco marcado em `Config.gs`:

1. **Endpoint** `https://open-api.affiliate.shopee.com.br/graphql` e formato do cabeçalho `Authorization: SHA256 Credential=..., Timestamp=..., Signature=...` (assinatura = sha256 de AppId + Timestamp + Payload + Secret).
2. **Argumentos** de `productOfferV2`: `keyword`, `sortType`, `page`, `limit` (e `listType`, `matchId`, que o robô não usa por padrão).
3. **Valores de `sortType`**: 1 relevância, 2 mais vendidos, 3 preço maior, 4 preço menor, 5 maior comissão.
4. **Campos** retornados: `itemId, productName, commissionRate, price, priceMin, priceMax, priceDiscountRate, sales, ratingStar, imageUrl, offerLink, productLink, shopName, shopType` e a estrutura `nodes` / `pageInfo { page limit hasNextPage }`.
5. **commissionRate**: é fração (0.08 = 8%) ou percentual (8)? Se for percentual, troque `SHOPEE_COMISSAO_E_FRACAO` para `false`. Se as comissões na Fila estiverem 100x fora, é isso.
6. **priceDiscountRate**: assumido como percentual inteiro (35 = 35%).
7. **Preço "de"**: a API não informa o preço original, então o robô **calcula** `preço por / (1 - desconto)`. É uma estimativa.
8. **generateShortLink**: `generateShortLink(input: { originUrl, subIds })` retornando `shortLink`, limite de quantidade/formato de sub_ids (o robô envia 4: canal, slot, nicho, data).
9. Limites de requisições por minuto/hora da Open API.
10. **conversionReport** (métricas diárias): argumentos `purchaseTimeStart`, `purchaseTimeEnd` (unix em segundos), `limit` e `scrollId` (paginação); campos `nodes { conversionId estimatedTotalCommission orders { orderId } }` e `pageInfo { hasNextPage scrollId }`. Os nomes ficam no bloco `SHOPEE_CONV` de `Config.gs`. Se o Log mostrar erro em `metricas:conversionReport`, corrija só esse bloco; pedidos e comissão ficam sem atualizar até lá, o resto das métricas segue normal.

## Segurança

- Credenciais só em Propriedades do script (inclui a `SUPABASE_SERVICE_KEY`). Não as cole em células, comentários ou prints.
- Compartilhe a planilha apenas com quem precisa. Quem pode editar a planilha pode ver o código do script.
- O robô remove token, secret e a chave do Supabase do texto de erros antes de gravar no Log.
