// netlify/functions/founders.js
// GET    /api/founders                      → lista edições
// POST   /api/founders                      → cria edição
// PUT    /api/founders?key=4                → atualiza edição
// DELETE /api/founders?key=4               → apaga edição
// GET    /api/founders/pessoas?key=4        → lista pessoas de uma edição
// POST   /api/founders/pessoas              → adiciona pessoa
// DELETE /api/founders/pessoas?id=uuid      → remove pessoa

const { getSupabase, getUser, ok, err, preflight } = require('./_supabase');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return preflight();

  const user = await getUser(event.headers['authorization']);
  if (!user) return err('Não autenticado', 401);

  const supabase = getSupabase();
  const path = event.path.replace('/.netlify/functions/founders', '').replace('/api/founders', '');
  const isPessoas = path.includes('pessoas');
  const params = event.queryStringParameters || {};

  // Helper: verificar editor/admin
  async function canEdit() {
    const { data } = await supabase.from('profiles').select('papel').eq('id', user.id).single();
    return ['admin','editor'].includes(data?.papel);
  }

  // ── GET ──────────────────────────────────────
  if (event.httpMethod === 'GET') {
    if (isPessoas) {
      const { key } = params;
      if (!key) return err('key obrigatório');
      const { data, error } = await supabase
        .from('founders_pessoas')
        .select('*')
        .eq('edition_key', +key)
        .order('ordem');
      if (error) return err(error.message);
      return ok({ pessoas: data });
    }

    const { data, error } = await supabase
      .from('founders_editions')
      .select('*')
      .order('edition_key');
    if (error) return err(error.message);
    return ok({ editions: data });
  }

  // ── POST (criar) ──────────────────────────────
  if (event.httpMethod === 'POST') {
    if (!await canEdit()) return err('Sem permissão', 403);

    let body;
    try { body = JSON.parse(event.body || '{}'); }
    catch { return err('JSON inválido'); }

    if (isPessoas) {
      const { edition_key, tipo, nome, ordem } = body;
      if (!edition_key || !tipo) return err('edition_key e tipo obrigatórios');
      const { data, error } = await supabase
        .from('founders_pessoas')
        .insert({ edition_key: +edition_key, tipo, nome: nome || '', ordem: ordem || 0 })
        .select().single();
      if (error) return err(error.message);
      return ok({ pessoa: data }, 201);
    }

    // Descobrir próximo edition_key
    const { data: last } = await supabase
      .from('founders_editions')
      .select('edition_key')
      .order('edition_key', { ascending: false })
      .limit(1).single();
    const nextKey = (last?.edition_key || 0) + 1;

    const { nome, data_evento, local, capacidade } = body;
    const { data, error } = await supabase
      .from('founders_editions')
      .insert({
        edition_key: nextKey,
        nome: nome || `${nextKey}ª Edição`,
        data_evento: data_evento || '',
        local: local || 'São Paulo, SP',
        capacidade: capacidade || 100,
        updated_by: user.id
      })
      .select().single();
    if (error) return err(error.message);
    return ok({ edition: data }, 201);
  }

  // ── PUT (atualizar) ───────────────────────────
  if (event.httpMethod === 'PUT') {
    if (!await canEdit()) return err('Sem permissão', 403);

    let body;
    try { body = JSON.parse(event.body || '{}'); }
    catch { return err('JSON inválido'); }

    if (isPessoas) {
      const { id, nome } = body;
      if (!id) return err('id obrigatório');
      const { error } = await supabase.from('founders_pessoas').update({ nome }).eq('id', id);
      if (error) return err(error.message);
      return ok({ ok: true });
    }

    const { key } = params;
    if (!key) return err('key obrigatório');
    const { error } = await supabase
      .from('founders_editions')
      .update({ ...body, updated_by: user.id })
      .eq('edition_key', +key);
    if (error) return err(error.message);
    return ok({ ok: true });
  }

  // ── DELETE ────────────────────────────────────
  if (event.httpMethod === 'DELETE') {
    if (!await canEdit()) return err('Sem permissão', 403);

    if (isPessoas) {
      const { id } = params;
      if (!id) return err('id obrigatório');
      const { error } = await supabase.from('founders_pessoas').delete().eq('id', id);
      if (error) return err(error.message);
      return ok({ ok: true });
    }

    const { key } = params;
    if (!key) return err('key obrigatório');

    // Não permite apagar se for a única edição
    const { count } = await supabase
      .from('founders_editions').select('*', { count: 'exact', head: true });
    if (count <= 1) return err('Não é possível apagar a única edição');

    const { error } = await supabase
      .from('founders_editions').delete().eq('edition_key', +key);
    if (error) return err(error.message);
    return ok({ ok: true });
  }

  return err('Método não permitido', 405);
};
