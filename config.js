// Configuracao do painel. Use somente a URL do projeto e a chave pública.
// A "anon key" (chave publica/publishable) e publica por design: a protecao dos dados vem do RLS no banco.
// NUNCA coloque aqui a chave "service_role".
window.PAINEL_CONFIG = {
  SUPABASE_URL: "https://fzsustrwzbrargtddxxj.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ6c3VzdHJ3emJyYXJndGRkeHhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MjQwNzcsImV4cCI6MjExMTQwMDA3N30.ZAYYsbq_kc_Io-U3TvKZar4YM6Th892se7PEGAZRDro",        // chave anon / publishable
};
