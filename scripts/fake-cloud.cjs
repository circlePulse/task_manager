// A stand-in for the Supabase project, so several copies of the app (web and iPhone) can share a
// made-up account: sign-in (any email is an account of its own, any password), push_records with the
// same rule as 0001_records.sql, pulls, and live updates. Kept in memory. Used by timer-devices.cjs.
//   PORT (8444): http, for the web app. With CERT and KEY also https on HTTPS_PORT (8443), for the
//   iPhone simulator (ios/UITests/FakeCloud/server.py says how to make and trust a certificate).
// /_next and /_did hand the iPhone test (ios/UITests/DevicesTests.swift) its next step and take its answer.
// /_records?email= lists an account's records; POST /_put?email= {items} writes some.
const http = require('http'), https = require('https'), crypto = require('crypto'), fs = require('fs');

const accounts = new Map();   // user id -> { rows, subs }
let seq = 0;
let lag = 0;        // ms the iPhone (on https) waits for its records: a slow connection
const steps = [];   // for the iPhone: { id, do, done }
const uidOf = (email) => { const h = crypto.createHash('md5').update(email.toLowerCase()).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20)}`; };
const account = (uid) => { if (!accounts.has(uid)) accounts.set(uid, { rows: new Map(), subs: new Set() }); return accounts.get(uid); };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const userOf = (uid, email) => ({ id: uid, aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {}, identities: [], created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
function session(email) {
  const uid = uidOf(email), exp = Math.floor(Date.now() / 1000) + 86400;
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: uid, email, exp, role: 'authenticated' })}.c2ln`, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: email, user: userOf(uid, email) };
}
const claims = (jwt) => { try { return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url')); } catch { return {}; } };

/** push_records: a field wins only when its stamp is strictly newer. */
function push(uid, items) {
  const a = account(uid);
  return items.map((it) => {
    const k = `${it.kind}:${it.id}`, cur = a.rows.get(k) ?? { user_id: uid, kind: it.kind, id: it.id, data: {}, clock: {} };
    const row = { ...cur, data: { ...cur.data }, clock: { ...cur.clock } };
    for (const [f, ts] of Object.entries(it.clock ?? {})) if (!row.clock[f] || ts > row.clock[f]) { row.data[f] = it.data?.[f] ?? null; row.clock[f] = ts; }
    row.seq = ++seq; row.updated_at = new Date().toISOString();
    a.rows.set(k, row);
    for (const s of a.subs) s(row);
    return row;
  });
}

function onRequest(req, res) {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    const u = new URL(req.url, 'http://x');
    const reply = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*', 'access-control-allow-methods': '*' }); res.end(JSON.stringify(o)); };
    if (req.method === 'OPTIONS') return reply({});
    const json = () => JSON.parse(body || '{}'), me = claims((req.headers.authorization ?? '').slice(7));
    if (u.pathname === '/_records') return reply([...account(uidOf(u.searchParams.get('email'))).rows.values()]);
    if (u.pathname === '/_put') return reply(push(uidOf(u.searchParams.get('email')), json().items));
    if (u.pathname === '/_next') return reply(steps[0] ? { id: steps[0].id, do: steps[0].do } : {});
    if (u.pathname === '/_did') { const s = steps[0]; if (s && String(s.id) === u.searchParams.get('id')) { steps.shift(); s.done(u.searchParams.get('said') ?? ''); } return reply({}); }
    if (u.pathname.endsWith('/token')) return reply(session(json().email ?? json().refresh_token));
    if (u.pathname.endsWith('/user')) return reply(userOf(me.sub, me.email));
    if (lag && req.socket.encrypted && u.pathname.includes('/rest/')) return void setTimeout(() => records(), lag);
    records();
    function records() {
    if (u.pathname.endsWith('/rpc/push_records')) return reply(push(me.sub, json().items));
    if (u.pathname.endsWith('/rest/v1/records')) {
      const after = Number((u.searchParams.get('seq') ?? 'gt.0').split('.')[1]), limit = Number(u.searchParams.get('limit') ?? 1000);
      return reply([...account(me.sub).rows.values()].filter((r) => r.seq > after).sort((a, b) => a.seq - b.seq).slice(0, limit));
    }
    reply(u.pathname.includes('/rest/') ? [] : {});
    }
  });
}

/** Live updates: the part of Supabase Realtime the apps use, over a plain WebSocket. */
function onUpgrade(req, sock) {
  sock.on('error', () => {});
  const key = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
  const frame = (op, data) => {
    const n = data.length, head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x80 | op, 127, 0, 0, 0, 0]), Buffer.from([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255])]);
    if (!sock.destroyed) sock.write(Buffer.concat([head, data]));
  };
  // Messages are objects (version 1) or [join_ref, ref, topic, event, payload] (version 2): answer alike.
  let asList = false;
  const send = (topic, event, payload, ref = null, join = null) => frame(1, Buffer.from(JSON.stringify(asList ? [join, ref, topic, event, payload] : { topic, event, payload, ref, join_ref: join })));
  const leave = [];
  const onMessage = (text) => {
    let m = JSON.parse(text);
    if (Array.isArray(m)) { asList = true; const [join_ref, ref, topic, event, payload] = m; m = { join_ref, ref, topic, event, payload }; }
    let response = {};
    if (m.event === 'phx_join') {
      const wanted = (m.payload?.config?.postgres_changes ?? []).map((c, i) => ({ ...c, id: i + 1 }));
      response = { postgres_changes: wanted };
      const uid = wanted[0]?.filter?.split('eq.')[1];
      if (uid) {
        const columns = [['kind', 'text'], ['id', 'text'], ['data', 'jsonb'], ['clock', 'jsonb'], ['seq', 'int8'], ['user_id', 'uuid'], ['updated_at', 'timestamptz']].map(([name, type]) => ({ name, type }));
        const sub = (row) => send(m.topic, 'postgres_changes', { ids: wanted.map((w) => w.id), data: { schema: 'public', table: 'records', commit_timestamp: row.updated_at, type: 'UPDATE', columns, record: row, old_record: {}, errors: null } });
        account(uid).subs.add(sub); leave.push(() => account(uid).subs.delete(sub));
      }
    }
    send(m.topic, 'phx_reply', { status: 'ok', response }, m.ref, m.join_ref);
    if (m.event === 'phx_join') send(m.topic, 'system', { status: 'ok', message: 'Subscribed to PostgreSQL', extension: 'postgres_changes', channel: m.topic.replace('realtime:', '') });
  };
  let buf = Buffer.alloc(0), parts = [];
  sock.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    for (;;) {
      if (buf.length < 2) return;
      let n = buf[1] & 127, at = 2;
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4; } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); at = 10; }
      if (buf.length < at + 4 + n) return;
      const mask = buf.subarray(at, at + 4), data = Buffer.from(buf.subarray(at + 4, at + 4 + n)).map((x, i) => x ^ mask[i & 3]);
      const op = buf[0] & 15, fin = buf[0] & 128;
      buf = buf.subarray(at + 4 + n);
      if (op === 8) { sock.end(); return; }
      if (op === 9) { frame(10, data); continue; }
      if (op > 2) continue;
      parts.push(data);
      if (fin) { const text = Buffer.concat(parts).toString(); parts = []; onMessage(text); }
    }
  });
  sock.on('close', () => leave.forEach((f) => f()));
}

function start({ port = 8444, httpsPort, cert, key } = {}) {
  const servers = [http.createServer(onRequest).listen(port, 'localhost')];
  if (cert && key) servers.push(https.createServer({ cert: fs.readFileSync(cert), key: fs.readFileSync(key) }, onRequest).listen(httpsPort ?? 8443, 'localhost'));
  for (const s of servers) s.on('upgrade', onUpgrade);
  let id = 0;
  const ask = (what) => new Promise((done) => steps.push({ id: ++id, do: what, done }));
  return { ask, slow: (ms) => { lag = ms; }, records: (email) => [...account(uidOf(email)).rows.values()], put: (email, items) => push(uidOf(email), items), close: () => servers.forEach((s) => { s.closeAllConnections?.(); s.close(); }) };
}
module.exports = { start };
if (require.main === module) { start({ port: Number(process.env.PORT ?? 8444), httpsPort: Number(process.env.HTTPS_PORT ?? 8443), cert: process.env.CERT, key: process.env.KEY }); console.log('ready'); }
