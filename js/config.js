/* =========================================================
   Configuração da sincronização entre aparelhos (Supabase)
   Preencha com os dados do seu projeto: no Supabase, Project Settings → API.
   - SUPABASE_URL: "Project URL" (https://xxxx.supabase.co)
   - SUPABASE_ANON_KEY: a chave "anon public" (ou "publishable")
   A chave anon é pública de propósito: quem protege os dados são as regras
   de acesso do banco (supabase/schema.sql), que só deixam cada conta ver as
   próprias partidas. NUNCA coloque aqui a chave "service_role" (secreta).
   Com os dois em branco, o app funciona como antes, só neste aparelho.
   ========================================================= */
const SUPABASE_URL = 'https://dufrbwoladxczrebrdbk.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_ACzbN2eOK5V_tP_qceZXgA_m69DrdpY';
