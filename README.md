# Painel do Grupo de Ofertas

Painel privado para duas pessoas (Carol e sócia) organizarem o grupo de ofertas de afiliados (WhatsApp + Telegram). Site estático (HTML, CSS e JavaScript puro) publicado no GitHub Pages, com login e dados no Supabase (plano gratuito).

Seções: Próximos passos, Kanban, Métricas, Campanhas, Decisões e Links.

## Como a segurança funciona

- O repositório é **público**, então o código do site é visível para qualquer pessoa. Isso é normal e esperado.
- Os **dados** ficam no Supabase e só são liberados para quem estiver logado **e** estiver na tabela `membros` (regra RLS no banco). Quem não é membro não lê nem grava nada, mesmo conhecendo a URL e a chave.
- Não existe cadastro público: só os 2 usuários criados por você conseguem entrar.

## Passo a passo

### 1. Criar conta e projeto no Supabase

1. Acesse https://supabase.com e crie uma conta (gratuita).
2. Clique em **New project**. Escolha um nome (ex.: `painel-ofertas`), crie uma senha forte para o banco (guarde-a) e selecione a região **South America (São Paulo)**.
3. Aguarde alguns minutos até o projeto ficar pronto.

### 2. Criar as tabelas e os dados iniciais

1. No menu lateral, abra **SQL Editor** > **New query**.
2. Cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**. Pode rodar mais de uma vez sem problema.
3. Abra `supabase/seed.sql` e **troque `EMAIL_CAROL` e `EMAIL_SOCIA`** pelos emails reais das duas pessoas (os mesmos que você vai cadastrar no passo 3). Depois cole no SQL Editor e rode.
   - Rode o `seed.sql` **uma vez só**: rodar de novo duplica tarefas e campanhas.
   - Se o email não estiver na tabela `membros`, a pessoa consegue fazer login mas o painel mostra "Acesso não liberado".

### 3. Configurar o login (Authentication)

1. **Authentication > Users > Add user > Create new user**: crie os 2 usuários com email e senha. Marque a opção de confirmar o email automaticamente (Auto Confirm User), se aparecer.
2. **Authentication > Sign In / Providers** (ou Settings): **desligue "Allow new users to sign up"**. Assim ninguém mais consegue criar conta.
3. **Authentication > URL Configuration**:
   - **Site URL**: a URL do seu Pages, ex.: `https://SEU_USUARIO.github.io/NOME_DO_REPO/`
   - **Redirect URLs**: adicione a mesma URL (e `http://localhost:8000/` se quiser testar no computador). Isso é necessário para o link de "Esqueci a senha" voltar para o painel.

### 4. Copiar URL e chave para o config.js

1. No Supabase: **Project Settings > API** (ou **API Keys**).
2. Copie a **Project URL** e a chave **anon / publishable**.
3. Abra `config.js` e cole nos campos `SUPABASE_URL` e `SUPABASE_ANON_KEY`.
4. Opcional: preencha `LINK_PLANILHA`, `LINK_TELEGRAM`, `LINK_GRUPO_WPP` e `LINK_GUIA` para ativar os botões da aba Links.

> A chave **anon/publishable é pública por design**: ela só identifica o projeto. Quem protege os dados é o **RLS** (regras do banco criadas pelo `schema.sql`).
> **NUNCA** coloque a chave **service_role** (ou "secret") no `config.js` nem em nenhum arquivo do repositório. Ela ignora o RLS e daria acesso total.

### 5. Publicar no GitHub Pages

1. Crie um repositório no GitHub e envie **o conteúdo desta pasta** para a raiz dele (o arquivo `.nojekyll` deve ir junto).
2. No repositório: **Settings > Pages**. Em **Build and deployment**, escolha **Deploy from a branch**, branch `main` e pasta `/ (root)`. Salve.
3. Depois de 1 a 2 minutos o site fica em `https://SEU_USUARIO.github.io/NOME_DO_REPO/`. Use essa URL no passo 3.

### 6. Testar o login

1. Abra a URL do Pages. Se aparecer "Falta configurar o painel", o `config.js` ainda tem os valores de exemplo (ou o cache do navegador está antigo: recarregue com Ctrl+F5).
2. Entre com o email e a senha de cada pessoa. Teste as duas.
3. Teste "Esqueci a senha" com um dos emails: o link recebido deve abrir o painel e pedir a nova senha.
4. Abra o painel em dois aparelhos, mova uma tarefa em um e veja se aparece no outro (o selo "ao vivo" indica que a atualização automática está ativa; se ficar "manual", o painel continua funcionando e atualiza ao voltar para a aba).

## Instalar como aplicativo

O painel pode ser instalado no celular ou tablet e abre em tela cheia, como um app, com o ícone "Ofertas".

- **Android (Chrome):** abra o endereço do painel, toque no menu (três pontinhos) e em **Instalar app** (ou **Adicionar à tela inicial**).
- **iPhone e iPad (Safari):** abra o endereço do painel, toque em **Compartilhar** e depois em **Adicionar à Tela de Início**. No iOS só o Safari instala; o Chrome do iPhone não mostra essa opção.

Os dados e o login continuam vindo do Supabase e exigem internet. O app guarda apenas os arquivos da tela e, quando há atualização no site, ela chega sozinha na próxima abertura com internet.

## Projeto pausado por inatividade

No plano gratuito, o Supabase **pausa o projeto após cerca de 1 semana sem uso**. Quando isso acontece, o painel mostra erro de conexão. Para reativar:

1. Entre em https://supabase.com/dashboard e abra o projeto.
2. Clique em **Restore project** (ou **Resume**) e aguarde alguns minutos.
3. Recarregue o painel.

Os dados continuam salvos durante a pausa (por tempo limitado, então não deixe o projeto pausado por muitos meses). Usar o painel pelo menos uma vez por semana evita a pausa.

## Rodar no computador (opcional)

```
python3 -m http.server 8000
```

Abra http://localhost:8000/ (lembre de incluir essa URL nas Redirect URLs).

## Estrutura

- `index.html`, `app.js`, `styles.css`: o site.
- `config.js`: URL e chave do Supabase e links opcionais.
- `manifest.webmanifest`, `sw.js`, `icons/`, `apple-touch-icon.png`: instalação como aplicativo (PWA).
- `supabase/schema.sql`: tabelas, função `is_membro()` e regras RLS.
- `supabase/seed.sql`: membros, tarefas iniciais e calendário de campanhas.
- `.nojekyll`: faz o GitHub Pages servir os arquivos como estão.

## Observações

- Os dados das tarefas vêm da lista de próximos passos da Fase 1 (Shopee + Telegram). Amazon e Mercado Livre entram depois, conforme orçamento e vendas.
- Para adicionar uma terceira pessoa no futuro: crie o usuário no Supabase e insira o email na tabela `membros`.
