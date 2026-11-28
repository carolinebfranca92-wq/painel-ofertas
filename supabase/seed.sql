-- Dados iniciais do painel.
-- ATENCAO: troque EMAIL_CAROL e EMAIL_SOCIA pelos emails reais (os mesmos criados em Authentication > Users)
-- ANTES de rodar este arquivo. Sem isso ninguem consegue entrar no painel.

insert into public.membros (email, nome) values
  ('EMAIL_CAROL','Carol'),
  ('EMAIL_SOCIA','Sócia')
on conflict (email) do nothing;

-- Tarefas iniciais (rode apenas uma vez; rodar de novo duplica as tarefas)
insert into public.tarefas (titulo, status, prioridade, responsavel, fase, plataforma, ordem) values
  ('Ativar Open API no painel Shopee Afiliados (botão Aplicar)', 'a_fazer', 'alta', 'Carol', 'Agora (Shopee + Telegram)', 'Shopee', 1),
  ('Completar Informações de Pagamento e Fiscais na Shopee (aviso no painel)', 'a_fazer', 'alta', 'Carol', 'Agora (Shopee + Telegram)', 'Shopee', 2),
  ('Criar bot no @BotFather e canal do Telegram', 'a_fazer', 'alta', null, 'Agora (Shopee + Telegram)', 'Telegram', 3),
  ('Criar planilha Google e colar o Apps Script', 'a_fazer', 'alta', null, 'Agora (Shopee + Telegram)', 'Shopee', 4),
  ('Salvar credenciais nas Propriedades do script', 'a_fazer', 'alta', null, 'Agora (Shopee + Telegram)', 'Shopee', 5),
  ('Rodar setup() e primeira busca, mandar erro ou print da aba Bruto', 'a_fazer', 'alta', null, 'Agora (Shopee + Telegram)', 'Shopee', 6),
  ('Ajustar filtros na aba Config após 3 dias', 'a_fazer', 'media', null, 'Agora (Shopee + Telegram)', 'Shopee', 7),
  ('Fixar mensagem de regras e aviso de afiliado no grupo WhatsApp', 'a_fazer', 'alta', null, 'Agora (Shopee + Telegram)', 'WhatsApp', 8),
  ('Definir padrão de sub_id', 'a_fazer', 'media', null, 'Agora (Shopee + Telegram)', 'Shopee', 9),
  ('Divulgar canal do Telegram no grupo WhatsApp', 'a_fazer', 'media', null, 'Agora (Shopee + Telegram)', 'Telegram', 10),
  ('Criar conta Supabase e projeto', 'a_fazer', 'alta', null, 'Painel', null, 11),
  ('Rodar schema.sql e seed.sql', 'a_fazer', 'alta', null, 'Painel', null, 12),
  ('Criar os 2 usuários', 'a_fazer', 'alta', null, 'Painel', null, 13),
  ('Colar URL e anon key no config.js', 'a_fazer', 'alta', null, 'Painel', null, 14),
  ('Testar login das duas', 'a_fazer', 'media', null, 'Painel', null, 15),
  ('Rotina diária de curadoria e posts (2h)', 'a_fazer', 'media', null, 'Rotina', null, 16),
  ('Revisão semanal aos domingos', 'a_fazer', 'media', null, 'Rotina', null, 17),
  ('Amazon: buscar 10 vendas em 30 dias para liberar Creators API', 'a_fazer', 'baixa', null, 'Depois (com orçamento)', 'Amazon', 18),
  ('Mercado Livre: avaliar MCP oficial e links manuais', 'a_fazer', 'baixa', null, 'Depois (com orçamento)', 'Mercado Livre', 19),
  ('Avaliar n8n na Oracle Always Free', 'a_fazer', 'baixa', null, 'Depois (com orçamento)', null, 20);

-- Campanhas (datas do calendario promocional; ajuste o preparo conforme a realidade)
insert into public.campanhas (nome, data, plataformas, preparo_dias, status) values
  ('Cyber Monday', '2026-11-30', array['Shopee','Amazon','Mercado Livre'], 7, 'planejar'),
  ('12.12 Shopee', '2026-12-12', array['Shopee'], 7, 'planejar'),
  ('Natal', '2026-12-25', array['Shopee','Amazon','Mercado Livre'], 14, 'planejar'),
  ('1.1 Shopee', '2027-01-01', array['Shopee'], 5, 'planejar'),
  ('Volta às aulas', '2027-01-11', array['Shopee','Amazon','Mercado Livre'], 10, 'planejar'),
  ('2.2 Shopee', '2027-02-02', array['Shopee'], 5, 'planejar'),
  ('Dia do Consumidor', '2027-03-15', array['Shopee','Amazon','Mercado Livre'], 7, 'planejar'),
  ('Dia das Mães', '2027-05-09', array['Shopee','Amazon','Mercado Livre'], 14, 'planejar'),
  ('Dia dos Namorados', '2027-06-12', array['Shopee','Amazon','Mercado Livre'], 10, 'planejar'),
  ('Dia dos Pais', '2027-08-08', array['Shopee','Amazon','Mercado Livre'], 14, 'planejar'),
  ('Dia das Crianças', '2027-10-12', array['Shopee','Amazon','Mercado Livre'], 14, 'planejar'),
  ('11.11', '2027-11-11', array['Shopee'], 7, 'planejar'),
  ('Black Friday', '2027-11-26', array['Shopee','Amazon','Mercado Livre'], 21, 'planejar'),
  ('Natal', '2027-12-25', array['Shopee','Amazon','Mercado Livre'], 14, 'planejar');
