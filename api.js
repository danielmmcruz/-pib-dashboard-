// netlify/functions/dashboard.js
// GET  /api/dashboard?tab=grad&mes=3&ano=2026
// POST /api/dashboard  { tab, mes, ano, dados }
// GET  /api/dashboard/chart?tab=grad&mes=3&ano=2026
// POST /api/dashboard/chart  { tab, mes, ano, pontos }

const { getSupabase, getUser, ok, err, preflight } = require('./_supabase');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return preflight();

  const user = await getUser(event.headers['authorization']);
  if (!user) return err('Não autenticado', 401);

  const supabase = getSupabase();
  const path = event.path.replace('/.netlify/functions/dashboard', '').replace('/api/dashboard', '');
  const isChart = path.includes('chart');
  const params = event.queryStringParameters || {};

  // ── GET ──────────────────────────────────────
  if (event.httpMethod === 'GET') {
    const { tab, mes, ano } = params;
    if (!tab || mes === undefined || !ano) return err('tab, mes e ano obrigatórios');

    if (isChart) {
      const { data, error } = await supabase
        .from('chart_data')
        .select('pontos, updated_at')
        .eq('tab', tab).eq('mes', +mes).eq('ano', +ano)
        .single();
      if (error && error.code !== 'PGRST116') return err(error.message);
      return ok({ pontos: data?.pontos || null, updated_at: data?.updated_at || null });
    }

    const { data, error } = await supabase
      .from('dashboard_state')
      .select('dados, updated_at')
      .eq('tab', tab).eq('mes', +mes).eq('ano', +ano)
      .single();
    if (error && error.code !== 'PGRST116') return err(error.message);
    return ok({ dados: data?.dados || null, updated_at: data?.updated_at || null });
  }

  // ── POST (salvar) ─────────────────────────────
  if (event.httpMethod === 'POST') {
    // Verificar que é editor/admin
    const { data: profile } = await supabase
      .from('profiles').select('papel').eq('id', user.id).single();
    if (!['admin','editor'].includes(profile?.papel)) return err('Sem permissão para editar', 403);

    let body;
    try { body = JSON.parse(event.body || '{}'); }
    catch { return err('JSON inválido'); }

    const { tab, mes, ano } = body;
    if (!tab || mes === undefined || !ano) return err('tab, mes e ano obrigatórios');

    if (isChart) {
      const { pontos } = body;
      if (!Array.isArray(pontos)) return err('pontos deve ser um array');

      const { error } = await supabase
        .from('chart_data')
        .upsert({ tab, mes: +mes, ano: +ano, pontos, updated_by: user.id },
                 { onConflict: 'tab,mes,ano' });
      if (error) return err(error.message);
      return ok({ ok: true });
    }

    const { dados } = body;
    if (!dados || typeof dados !== 'object') return err('dados deve ser um objeto');

    const { error } = await supabase
      .from('dashboard_state')
      .upsert({ tab, mes: +mes, ano: +ano, dados, updated_by: user.id },
               { onConflict: 'tab,mes,ano' });
    if (error) return err(error.message);
    return ok({ ok: true });
  }

  return err('Método não permitido', 405);
};
