# Segurança e colaboração do Painel de Ofertas

## Antes de autorizar a publicação

O PR prepara uma atualização coordenada do banco, do site e da automação. O site v2 exige a migração. Clientes v1 abertos devem ser recarregados após a troca. Separe uma janela sem edição para as duas usuárias e pause a coleta automática de métricas nessa janela.

| Prioridade | Evidência na versão anterior | Tratamento na v2 |
|---|---|---|
| Alta | O histórico de `config.js` contém um convite de grupo em comentário. A publicação da raiz inclui SQL, documentação e Apps Script. | Links em tabela protegida. A publicação manual usa uma lista de arquivos públicos. O histórico do Git exige tratar o convite anterior como divulgado. |
| Alta | O Apps Script solicitava uma chave administrativa para ler e atualizar uma métrica. | Token exclusivo da função de métricas. O script pode consultar a versão e gravar quatro campos do dia da Bahia. O servidor completa a nota vazia. |
| Alta | O esquema v1 autorizava pelo e-mail do JWT, concedia privilégios sobre sequências de todo o esquema e permitia exclusão física operacional. | Vínculo único por UUID, privilégios explícitos por tabela e coluna, atualização condicionada à versão, lixeira e trilha de alterações. |
| Alta | As operações de edição não verificavam a versão. A automação lia a nota e gravava depois, em outra requisição. | Controle de versão nas quatro tabelas e na automação. Chave de criação única impede repetir um mesmo envio. |
| Média | O cliente e o SQL v1 configuravam Realtime só para tarefas. A troca de sessão podia deixar o diálogo anterior aberto. | Releitura das quatro tabelas após inscrição e reconexão, invalidação das consultas antigas, encerramento do diálogo e limpeza dos dados da sessão. |
| Média | A planilha limpava o histórico antes de regravá-lo e removia linhas antigas de Log e Bruto. | Atualização incremental do menor preço do dia e preservação das linhas existentes. Monitore o tamanho da planilha e arquive cópias privadas antes de atingir a cota. |
| Média | O worker v1 podia guardar navegações com parâmetros. O SDK era carregado por uma referência móvel à versão 2. | Cache limitado ao casco público, sem parâmetros de recuperação. SDK 2.120.0 e licença distribuídos no site. |

O seed e o guia original contêm tarefas de lançamento, calendário promocional, critérios de seleção e horários de postagem. Excluí-los do artefato Pages reduz a distribuição pelo site. Cópias do repositório público e seu histórico continuam acessíveis. Trate como decisão separada a transferência de material comercial para armazenamento privado. A planilha de métricas é um registro da automação e cobre apenas parte do banco.

## Homologação e acesso

1. Confirme no Dashboard do projeto correto os dois membros e suas contas confirmadas em **Authentication → Users**. A migração exige os dois vínculos e conserva os e-mails e identificadores de negócio existentes. A autoria de alterações passa a ser registrada a partir da migração.
2. Em **Authentication → Sign In / Providers**, mantenha desativados o cadastro de novas contas e o login anônimo. Confira a proteção contra senhas vazadas e a disponibilidade no plano.
3. Em **Authentication → URL Configuration**, confira **Site URL** e a lista de retornos permitidos. Para produção, use exatamente `https://carolinebfranca92-wq.github.io/painel-ofertas/`. Use o endereço exato da homologação no respectivo projeto. Valide o envio e a chegada do e-mail com uma conta de teste desse ambiente.
4. Para uma sessão MCP limitada a leitura, conecte o servidor oficial com OAuth no cliente, selecione a organização correta e use `https://mcp.supabase.com/mcp?project_ref=fzsustrwzbrargtddxxj&read_only=true`. A autenticação da pessoa acontece no navegador. [Documentação do MCP](https://supabase.com/docs/guides/getting-started/mcp)
5. Em homologação, use duas contas próprias de teste, uma terceira fora da lista e registros fictícios. Confira o login, a negativa ao terceiro, a edição simultânea, a lixeira, os eventos nas quatro tabelas e o retorno após desligar e religar a rede. Confira a restauração de um backup em projeto isolado.

## Preparar cópia e conferir preservação

- Guarde um backup consistente do projeto com o mecanismo de backup/restauração disponível no plano. Confira que ele cobre os dados de Auth e os UUIDs, as tabelas públicas, políticas, privilégios, triggers e publicações. Registre separadamente as configurações de Auth, versões do Apps Script, gatilhos e configuração de Pages. Restrinja o acesso às cópias e mantenha os segredos no cofre.
- Com as escritas pausadas, registre a contagem de cada tabela, os identificadores e uma exportação privada das colunas originais ordenada pela chave primária. Compare a exportação dessas mesmas colunas e as contagens após a migração. Verifique também as duas associações em `membros`. Um CSV do painel, sozinho, não restaura usuários, políticas ou histórico.
- Proposta de rotina para a equipe: backup diário e antes de cada atualização, cópia criptografada fora do projeto e teste de restauração trimestral. Defina retenção e tempo aceitável de recuperação com a equipe.

## Publicação após aprovação explícita

1. Antes de integrar o PR em `main`, mude **Settings → Pages → Build and deployment → Source** para **GitHub Actions** na janela aprovada. O modo atual baseado na raiz da branch publica automaticamente o conteúdo de um merge.
2. Aplique uma vez a [migração incremental](supabase/migrations/20261202003609_security_and_collaboration.sql) sobre o esquema existente. Ela roda em transação. Se houver erro ou contenção de lock, investigue a causa antes de repetir. Não execute o seed nem reaplique o esquema histórico.
3. Compare os dados com a cópia. Confira as quatro tabelas na publicação `supabase_realtime`, as políticas e os privilégios de `anon` e `authenticated`. Rode novamente o Security Advisor. Ative a proteção contra senhas vazadas se aprovada e disponível. [Orientação do Supabase](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)
4. Gere um segredo aleatório de pelo menos 32 bytes no gerenciador de senhas. Guarde-o sob `METRICAS_ROBO_TOKEN` em **Edge Functions → Secrets** e nas **Propriedades do script**. Publique a função `metricas-robo` no projeto aprovado, com a configuração de JWT indicada em `supabase/config.toml`. Ela valida o token exclusivo e usa internamente a credencial de serviço fornecida pelo runtime. Evite enviar esse valor em argumentos de terminal ou logs.
5. Atualize os arquivos do Apps Script na planilha correta. Confira seus editores, os escopos de planilha atual, chamadas externas, gatilhos e interface. No canal do Telegram, limite o bot às permissões necessárias para postar e consultar membros. Confira o escopo das credenciais de afiliados na Shopee. O roteiro detalhado está no [guia da automação](apps-script/GUIA-CONFIGURACAO.md).
6. No WhatsApp, abra **Dados do grupo → Convidar via link → Redefinir link** para o convite anteriormente comentado em `LINK_GRUPO_WPP`. Faça isso somente após autorização. Em `public.painel_links`, use o Table Editor administrativo para cadastrar a chave `LINK_GRUPO_WPP` e o novo endereço HTTPS. As outras chaves permitidas são `LINK_PLANILHA`, `LINK_TELEGRAM` e `LINK_GUIA`. O endereço antigo do Telegram no código era um atalho do Telegram Web com identificador de conversa. Confira separadamente os convites ativos com a administradora do canal.
7. Integre a versão aprovada e execute manualmente **Actions → Publicar painel aprovado → Run workflow** em `main`. O artefato contém somente o site. Abra-o em dois perfis e recarregue os aplicativos instalados. Em novas versões dos recursos do site, altere a versão do cache em `sw.js`.
8. Confirme um envio autorizado de métricas nos dois destinos, reative o gatilho e remova a propriedade administrativa antiga do Apps Script após validar a troca. Uma rotação da credencial de serviço requer inventário dos outros consumidores e autorização própria.

## Rollback e recuperação

- **Antes do commit da migração**, um erro faz a transação inteira retroceder. Mantenha o artefato e os gatilhos anteriores até a janela aprovada.
- **Depois do commit**, em caso de falha, pause a automação. Sob aprovação, execute [pausar.sql](supabase/rollback/pausar.sql). Ele bloqueia as escritas nas quatro tabelas, inclusive da integração. A leitura continua disponível, e o histórico, a lixeira, as versões e as edições posteriores ficam preservados.
- Se o problema for apenas de interface, publique a última versão **compatível com v2** validada. Na primeira implantação v2, use uma página de manutenção até corrigir o problema. O cliente v1 desconhece a lixeira e as versões e sua configuração antiga contém o convite divulgado.
- Para um defeito de banco, restaure a cópia anterior **em outro projeto**, confira contagens e vínculos e reconcilie as alterações posteriores pelo histórico v2. Antes de qualquer troca definitiva, valide o projeto restaurado, URLs, Auth, credenciais e dados com a equipe. Um retorno integral ao esquema v1 exige decisão sobre como representar a lixeira e as versões.
- Após corrigir e conferir o ambiente, execute [retomar.sql](supabase/rollback/retomar.sql) com aprovação. Teste as duas sessões e retome o gatilho. Esse par de scripts faz contenção e retomada sem excluir registros.

## Testes reproduzíveis

Com Node 22 ou posterior, rode na raiz:

```sh
npm ci --prefix tests
(cd tests && npx playwright install chromium)
npm test --prefix tests
```

Se já houver Chromium no computador, use `CHROMIUM_PATH=/usr/bin/chromium npm test --prefix tests`. A suíte cria um banco PostgreSQL local em memória (PGlite), com roles e claims de teste. Carrega o esquema v1 e uma fixture mínima, aplica a migração e ensaia contenção e retomada. O teste do navegador usa o SDK real, o artefato com o subdiretório de Pages, duas sessões independentes e serviços locais simulando Auth, REST e WebSocket. A função de métricas usa respostas HTTP de teste. O teste de planilha usa uma aba simulada.

| Verificação executada localmente | Resultado |
|---|---|
| Preservação do registro legado e vinculação das duas contas fictícias por UUID | Passou |
| RLS, bloqueio de terceiros e sessões anônimas, proteção de membros e histórico | Passou |
| Segundo envio da mesma criação, edição com versão antiga, exclusão lógica e recuperação | Passou |
| Chromium em janela desktop e em largura de celular, quatro tabelas ao vivo, rascunho em conflito e reconexão | Passou |
| Login, negativa a terceiro, pedido de recuperação, retorno e nova senha com provedor simulado | Passou |
| Casco PWA em cache, abertura offline do login e caminhos sob o subdiretório do Pages | Passou |
| Escopo da função de métricas, campos manuais, token inválido e proteção contra concorrência | Passou |
| Atualização incremental do histórico de preços e preservação de linhas antigas | Passou |

## Checklist de liberação

- [ ] Backup restaurado em ambiente isolado e exportações conferidas.
- [ ] Duas contas reais testadas pelas titulares, recuperação de e-mail e URLs verificadas.
- [ ] RLS, privilégios e Security Advisor revalidados após a migração.
- [ ] Duas sessões com Supabase Realtime real e teste em um celular físico, incluindo Safari se usado.
- [ ] Convite anterior redefinido com aprovação e novo endereço apenas na tabela protegida.
- [ ] Função e gatilho reais validados. Editores da planilha e permissões externas revisados.
- [ ] Publicação aprovada por lista de arquivos e cache novo verificado no Pages.
- [ ] Autoria, conflitos, exclusão e recuperação conferidos em homologação. Plano de contenção disponível.
