import { build } from '../lib.js';
export default async function handler(req, res) {
  try {
    const r = await build();
    delete r._service_contacts;
    r.clients.forEach(c => delete c._ids);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(r);
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
}
