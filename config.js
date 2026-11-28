// Configuracao do painel. Preencha os valores abaixo (veja o README.md, passo 4).
// A "anon key" (chave publica/publishable) e publica por design: a protecao dos dados vem do RLS no banco.
// NUNCA coloque aqui a chave "service_role".
window.PAINEL_CONFIG = {
  SUPABASE_URL: "COLE_AQUI_A_PROJECT_URL",          // ex.: https://abcdefgh.supabase.co
  SUPABASE_ANON_KEY: "COLE_AQUI_A_ANON_KEY",        // chave anon / publishable

  // Opcionais: deixe "" para esconder/desativar o botao na aba Links
  LINK_PLANILHA: "",    // link da planilha Google (Apps Script)
  LINK_TELEGRAM: "",    // link do canal do Telegram
  LINK_GRUPO_WPP: "",   // link de convite do grupo WhatsApp
  LINK_GUIA: ""         // link do guia/manual interno (Doc, Notion etc.)
};
