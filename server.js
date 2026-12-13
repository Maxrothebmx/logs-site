// Logs website + order form backend.
// Serves the static site from /public and emails each order (with the receipt photo attached) via Resend.
const express = require('express');
const multer = require('multer');
const path = require('path');

const PORT = process.env.PORT || 3000;
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const ORDER_EMAIL_TO = process.env.ORDER_EMAIL_TO;
const ORDER_EMAIL_FROM = process.env.ORDER_EMAIL_FROM || 'Logs Orders <onboarding@resend.dev>';

const app = express();
app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 30 },
  fileFilter: (req, file, cb) => cb(null, /^image\//.test(file.mimetype)),
});

// Simple in-memory rate limit: 10 orders per IP per hour.
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 3600e3);
  list.push(now);
  hits.set(ip, list);
  return list.length > 10;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clip = (s, n = 200) => String(s ?? '').trim().slice(0, n);

const FIELDS = [
  ['prod', 'Product'], ['shop', 'Shop'], ['model', 'Case'], ['custom', 'Custom case'],
  ['cal', 'Caliber'], ['other', 'Other caliber'], ['len', 'Shell length'], ['bullet', 'Bullet type'],
  ['name', 'Name'], ['email', 'Email'], ['phone', 'Phone'],
  ['a1', 'Address'], ['a2', 'Address 2'], ['city', 'City'], ['st', 'State'], ['zip', 'ZIP'],
];
const REQUIRED = ['prod', 'shop', 'cal', 'name', 'email', 'a1', 'city', 'st', 'zip'];

app.post('/api/order', (req, res) => {
  upload.single('receipt')(req, res, async (err) => {
    if (err) return res.status(400).json({ ok: false, error: 'Upload failed. Try a smaller photo.' });
    const b = req.body || {};
    if (b.company) return res.json({ ok: true }); // honeypot: silently drop bots
    if (limited(req.ip)) return res.status(429).json({ ok: false, error: 'Too many orders. Try again later.' });
    if (!req.file) return res.status(400).json({ ok: false, error: 'Receipt photo is required.' });
    const missing = REQUIRED.filter((k) => !clip(b[k]));
    if (missing.length) return res.status(400).json({ ok: false, error: 'Missing: ' + missing.join(', ') });
    if (!/^\S+@\S+\.\S+$/.test(clip(b.email))) return res.status(400).json({ ok: false, error: 'Invalid email.' });
    if (!RESEND_API_KEY || !ORDER_EMAIL_TO) {
      console.error('RESEND_API_KEY or ORDER_EMAIL_TO is not set');
      return res.status(500).json({ ok: false, error: 'Order email is not configured.' });
    }

    const orderId = 'LG-' + Date.now().toString(36).toUpperCase();
    const shipBy = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const rows = FIELDS.filter(([k]) => clip(b[k]))
      .map(([k, label]) => `<tr><td style="padding:4px 12px 4px 0;color:#666">${label}</td><td style="padding:4px 0"><b>${esc(clip(b[k]))}</b></td></tr>`)
      .join('');
    const html = `<h2 style="font-family:sans-serif">New Logs order ${orderId}</h2>
<p style="font-family:sans-serif">Ship by ${shipBy}. Receipt photo is attached; check it before printing.</p>
<table style="font-family:sans-serif;font-size:14px">${rows}</table>`;
    const ext = (req.file.mimetype.split('/')[1] || 'jpg').replace('jpeg', 'jpg');

    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: ORDER_EMAIL_FROM,
          to: [ORDER_EMAIL_TO],
          reply_to: clip(b.email),
          subject: `Logs order ${orderId}: ${clip(b.prod)}, ${clip(b.cal) === 'other' ? clip(b.other) : clip(b.cal)}`,
          html,
          attachments: [{ filename: `receipt-${orderId}.${ext}`, content: req.file.buffer.toString('base64') }],
        }),
      });
      if (!r.ok) {
        console.error('Resend error', r.status, await r.text());
        return res.status(502).json({ ok: false, error: 'Could not send order. Please try again.' });
      }
      res.json({ ok: true, orderId });
    } catch (e) {
      console.error(e);
      res.status(502).json({ ok: false, error: 'Could not send order. Please try again.' });
    }
  });
});

app.get('/healthz', (req, res) => res.send('ok'));
app.listen(PORT, () => console.log(`Logs site on :${PORT}`));
