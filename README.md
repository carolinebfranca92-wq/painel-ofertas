# Painel de Ofertas da Valinor Aromas

Caroline e Nathalia compartilham tarefas, métricas, campanhas e decisões. Cada uma entra com a própria conta Supabase. A aba Alterações mostra a autora e a Lixeira permite recuperar registros.

## Operar a versão 2

O projeto existente usa uma migração incremental. O roteiro de homologação, configuração, backup, publicação e rollback está em [SECURITY-AND-COLLABORATION.md](SECURITY-AND-COLLABORATION.md). Os arquivos `supabase/schema.sql` e `supabase/seed.sql` pertencem à instalação original. Reexecutar o seed duplica dados.

O navegador usa a chave pública definida em `config.js`. Configure convites e documentos privados na tabela protegida `painel_links`. O login por senha, o vínculo por UUID e as políticas do banco controlam o acesso. As credenciais das integrações ficam nos cofres descritos no [guia do Apps Script](apps-script/GUIA-CONFIGURACAO.md).

## Instalar e usar

No Chrome para Android, abra o site e escolha **Instalar aplicativo**. No Safari para iOS, use **Compartilhar → Adicionar à Tela de Início**. O aplicativo precisa de internet para entrar, consultar e gravar dados. O indicador no topo mostra a conexão e a sincronização. Após um conflito, confira a alteração da colega antes de reabrir o registro.

Para servir o site localmente, execute `python3 -m http.server 8000` na raiz. Use um projeto de homologação na configuração local para ensaiar gravações. O navegador carrega o SDK Supabase JS 2.120.0 do diretório `vendor/`, distribuído com a licença original.
