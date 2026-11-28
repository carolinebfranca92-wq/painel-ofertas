// Configuracao do painel. Preencha os valores abaixo (veja o README.md, passo 4).
// A "anon key" (chave publica/publishable) e publica por design: a protecao dos dados vem do RLS no banco.
// NUNCA coloque aqui a chave "service_role".
window.PAINEL_CONFIG = {
  SUPABASE_URL: "https://fzsustrwzbrargtddxxj.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ6c3VzdHJ3emJyYXJndGRkeHhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MjQwNzcsImV4cCI6MjExMTQwMDA3N30.ZAYYsbq_kc_Io-U3TvKZar4YM6Th892se7PEGAZRDro",        // chave anon / publishable

  // Opcionais: deixe "" para esconder/desativar o botao na aba Links
  LINK_PLANILHA: "",    // link da planilha Google (Apps Script)
  LINK_TELEGRAM: "",    // link do canal do Telegram
  LINK_GRUPO_WPP: "",   // link de convite do grupo WhatsApp
  LINK_GUIA: ""         // link do guia/manual interno (Doc, Notion etc.)
};
