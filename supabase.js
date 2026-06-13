/* ── Supabase Client ──────────────────────────────────────── */
const SUPABASE_URL = 'https://twjqmekmojtncntvvxpj.supabase.co';
const SUPABASE_KEY = 'sb_publishable_AHG0lXWfZEgKpbCQMooO6g_PKpNNBlE';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/* ── Auth helpers ────────────────────────────────────────── */
async function sbGetUser() {
  const { data } = await sb.auth.getUser();
  return data.user;
}

async function sbSignUp(email, password) {
  return sb.auth.signUp({ email, password });
}

async function sbSignIn(email, password) {
  return sb.auth.signInWithPassword({ email, password });
}

async function sbSignOut() {
  return sb.auth.signOut();
}

/* ── Claims CRUD ─────────────────────────────────────────── */
async function sbFetchClaims() {
  const { data, error } = await sb.from('claims').select('*').order('claim_date', { ascending: false });
  if (error) { console.error(error); return []; }
  return data.map(rowToClaim);
}

function rowToClaim(r) {
  return {
    id:         r.id,
    claimNo:    r.claim_no,
    type:       r.type,
    project:    r.project,
    client:     r.client,
    amount:     Number(r.amount),
    retention:  r.retention != null ? Number(r.retention) : null,
    amountPaid: Number(r.amount_paid),
    claimDate:  r.claim_date,
    dueDate:    r.due_date,
    status:     r.status,
    notes:      r.notes || '',
  };
}

function claimToRow(c, userId) {
  return {
    id:          c.id,
    user_id:     userId,
    claim_no:    c.claimNo,
    type:        c.type,
    project:     c.project,
    client:      c.client,
    amount:      c.amount,
    retention:   c.retention,
    amount_paid: c.amountPaid,
    claim_date:  c.claimDate,
    due_date:    c.dueDate || null,
    status:      c.status,
    notes:       c.notes,
  };
}

async function sbUpsertClaim(claim, userId) {
  const row = claimToRow(claim, userId);
  // Don't send `id` for new claims (let Postgres generate UUID)
  if (!row.id || row.id.length < 30) delete row.id;
  const { data, error } = await sb.from('claims').upsert(row).select().single();
  if (error) { console.error(error); throw error; }
  return rowToClaim(data);
}

async function sbDeleteClaim(id) {
  const { error } = await sb.from('claims').delete().eq('id', id);
  if (error) console.error(error);
}

/* ── Settings ────────────────────────────────────────────── */
async function sbFetchSettings(userId) {
  const { data, error } = await sb.from('user_settings').select('*').eq('user_id', userId).maybeSingle();
  if (error) { console.error(error); return null; }
  if (!data) return null;
  return {
    name:      data.company_name || 'My Company',
    regno:     data.reg_no || '',
    address:   data.address || '',
    phone:     data.phone || '',
    email:     data.email || '',
    retention: data.retention != null ? Number(data.retention) : 5,
    lang:      data.lang || 'en',
  };
}

/* ── Attachments ─────────────────────────────────────────── */
async function sbUploadAttachment(file, claimId, userId) {
  const safeName = file.name.replace(/[^\w.\-]/g, '_');
  const path = `${userId}/${claimId}/${Date.now()}_${safeName}`;
  const { error: upErr } = await sb.storage.from('attachments').upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  if (upErr) throw upErr;
  const { data, error } = await sb.from('claim_attachments').insert({
    claim_id:  claimId,
    user_id:   userId,
    file_path: path,
    file_name: file.name,
    file_size: file.size,
    mime_type: file.type || null,
  }).select().single();
  if (error) { await sb.storage.from('attachments').remove([path]); throw error; }
  return data;
}

async function sbListAttachments(claimId) {
  const { data, error } = await sb.from('claim_attachments').select('*').eq('claim_id', claimId).order('uploaded_at', { ascending: false });
  if (error) { console.error(error); return []; }
  return data;
}

async function sbDeleteAttachment(att) {
  await sb.storage.from('attachments').remove([att.file_path]);
  await sb.from('claim_attachments').delete().eq('id', att.id);
}

async function sbGetSignedUrl(filePath) {
  const { data, error } = await sb.storage.from('attachments').createSignedUrl(filePath, 60 * 10); // 10 min
  if (error) { console.error(error); return null; }
  return data.signedUrl;
}

async function sbAttachmentCounts(claimIds) {
  if (!claimIds || !claimIds.length) return {};
  const { data, error } = await sb.from('claim_attachments').select('claim_id').in('claim_id', claimIds);
  if (error) { console.error(error); return {}; }
  const counts = {};
  data.forEach(r => { counts[r.claim_id] = (counts[r.claim_id] || 0) + 1; });
  return counts;
}

/* ── Admin queries ───────────────────────────────────────── */
async function sbIsAdmin(userId) {
  const { data, error } = await sb.from('profiles').select('is_admin').eq('user_id', userId).maybeSingle();
  if (error) { console.error(error); return false; }
  return !!(data && data.is_admin);
}

async function sbFetchAllProfiles() {
  // Admin RLS allows reading all profiles; non-admin sees only own
  const { data, error } = await sb.from('profiles').select('*').order('created_at', { ascending: false });
  if (error) { console.error(error); return []; }
  return data;
}

async function sbFetchAllClaims() {
  // Admin sees all; non-admin still gets RLS-filtered to own
  const { data, error } = await sb.from('claims').select('*').order('claim_date', { ascending: false });
  if (error) { console.error(error); return []; }
  return data; // raw rows including user_id
}

async function sbSaveSettings(s, userId) {
  const row = {
    user_id:      userId,
    company_name: s.name,
    reg_no:       s.regno,
    address:      s.address,
    phone:        s.phone,
    email:        s.email,
    retention:    s.retention,
    lang:         s.lang || currentLang || 'en',
    updated_at:   new Date().toISOString(),
  };
  const { error } = await sb.from('user_settings').upsert(row);
  if (error) console.error(error);
}
