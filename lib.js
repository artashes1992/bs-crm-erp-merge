const BASE = 'https://test.ooobs.ru/api/v3';
const TOKEN = process.env.BS_TOKEN;
if (!TOKEN) console.warn('BS_TOKEN is not set');

async function fetchAll(src) {
  const out = [];
  let page = 1, total = 1;
  do {
    const r = await fetch(`${BASE}/${src}?page=${page}`, { headers: { 'X-Auth-Token': TOKEN } });
    if (!r.ok) throw new Error(`${src} page ${page}: HTTP ${r.status}`);
    const j = await r.json();
    total = j.total_pages || 1;
    out.push(...(j.items || []));
    page++;
  } while (page <= total);
  // the same record on two pages must not be counted twice (idempotent)
  const seen = new Map();
  for (const it of out) seen.set(src === 'crm' ? it.id : it.code, it);
  return [...seen.values()];
}

function normPhone(p) {
  if (p == null) return null;
  let d = String(p).replace(/\D/g, '');
  if (d.length === 11 && (d[0] === '7' || d[0] === '8')) d = d.slice(1);
  else if (d.length !== 10) return null;
  if (d[0] !== '9' && d[0] !== '3' && d[0] !== '4' && d[0] !== '8') return null;
  return '+7' + d;
}
function normEmail(e) {
  if (e == null) return null;
  const s = String(e).trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

export async function build() {
  const [crm, erp] = await Promise.all([fetchAll('crm'), fetchAll('erp')]);
  let dropped = 0;
  const recs = [];
  for (const c of crm) {
    const phones = [normPhone(c.phone)].filter(Boolean), emails = [normEmail(c.email)].filter(Boolean);
    if (String(c.status || '').toLowerCase() === 'spam' || (!phones.length && !emails.length)) { dropped++; continue; }
    recs.push({ src: 'crm', id: c.id, name: c.name, ts: c.updated_at, amount: Number(c.amount) || 0, contacts: [...new Set([...phones, ...emails])] });
  }
  for (const e of erp) {
    const phones = (e.contacts?.phones || []).map(normPhone).filter(Boolean), emails = (e.contacts?.emails || []).map(normEmail).filter(Boolean);
    if (!phones.length && !emails.length) { dropped++; continue; }
    recs.push({ src: 'erp', id: e.code, name: e.full_name, ts: e.changed, amount: Number(e.balance) || 0, contacts: [...new Set([...phones, ...emails])] });
  }

  const byContact = new Map();
  recs.forEach((r, i) => r.contacts.forEach(c => { if (!byContact.has(c)) byContact.set(c, new Set()); byContact.get(c).add(i); }));

  const components = (excluded) => {
    const par = recs.map((_, i) => i);
    const f = x => (par[x] === x ? x : (par[x] = f(par[x])));
    for (const [c, set] of byContact) {
      if (excluded.has(c)) continue;
      const a = [...set];
      for (let k = 1; k < a.length; k++) par[f(a[k])] = f(a[0]);
    }
    return recs.map((_, i) => f(i));
  };

  // service contacts: a contact that links 3+ different clients (clients = components built without such contacts)
  const service = new Set();
  for (let iter = 0; iter < 10; iter++) {
    const cand = new Set([...byContact].filter(([, s]) => s.size >= 3).map(([c]) => c));
    const comp = components(new Set([...service, ...cand]));
    let changed = false;
    for (const c of cand) {
      const n = new Set([...byContact.get(c)].map(i => comp[i])).size;
      if (n >= 3 && !service.has(c)) { service.add(c); changed = true; }
    }
    if (!changed) break;
  }

  const comp = components(service);
  const groups = new Map();
  recs.forEach((r, i) => { if (!groups.has(comp[i])) groups.set(comp[i], []); groups.get(comp[i]).push(r); });
  const clients = [...groups.values()].map(g => {
    const latest = [...g].sort((a, b) => new Date(b.ts) - new Date(a.ts))[0];
    const all = [...new Set(g.flatMap(r => r.contacts))].filter(c => !service.has(c)).sort();
    return {
      name: latest.name,
      phones: all.filter(c => c.startsWith('+')),
      emails: all.filter(c => !c.startsWith('+')),
      amount: g.reduce((s, r) => s + r.amount, 0),
      sources: [...new Set(g.map(r => r.src))].sort(),
      _ids: g.map(r => r.id),
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  return {
    clients,
    stats: {
      crm_fetched: crm.length,
      erp_fetched: erp.length,
      records_dropped: dropped,
      duplicates_merged: recs.length - clients.length,
      unique_clients: clients.length,
    },
    _service_contacts: [...service],
  };
}
