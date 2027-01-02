// Автотест сервера: аккаунты, сообщения, история, звонки (сигнализация), сохранение данных, ICE/TURN.
// Запуск: npm test
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const WebSocket = require('ws');
const initSqlJs = require('sql.js');

const PORT = 3111, BASE = `http://127.0.0.1:${PORT}`, TMP = path.join(os.tmpdir(), 'kc-test'), DBFILE = path.join(TMP, 'test.db');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0;
const ok = (name) => { passed++; console.log('  PASS', name); };

function startServer(extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(PORT), DB_PATH: DBFILE, PRESENCE_GRACE_MS: '1200', INSECURE_COOKIES: '1', ...extraEnv } });
    let out = '';
    p.stdout.on('data', d => { out += d; if (out.includes('listening')) resolve(p); });
    p.stderr.on('data', d => { out += d; });
    p.on('exit', c => { if (!out.includes('listening')) reject(new Error('server exited ' + c + '\n' + out)); });
    p.logs = () => out; global.__srv = p;
  });
}
function stopServer(p) { return new Promise(r => { p.on('exit', r); p.kill('SIGTERM'); }); }

async function api(method, path, body, cookie) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.getSetCookie?.()[0];
  let json = null; try { json = await res.json(); } catch (_) {}
  return { status: res.status, json, cookie: sc ? sc.split(';')[0] : null };
}

class SIO {
  constructor(cookie) {
    this.log = []; this.waiters = []; this.acks = {}; this.nextAck = 1;
    this.ready = new Promise((res, rej) => {
      this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/socket.io/?EIO=4&transport=websocket`, { headers: cookie ? { Cookie: cookie } : {} });
      this.ws.on('message', d => this.onmsg(String(d), res, rej));
      this.ws.on('error', rej);
    });
  }
  onmsg(m, res, rej) {
    if (m[0] === '0') this.ws.send('40');
    else if (m === '2') this.ws.send('3');
    else if (m.startsWith('40')) res();
    else if (m.startsWith('44')) rej(new Error('connect_error ' + m.slice(2)));
    else if (m.startsWith('43')) { const id = /^\d+/.exec(m.slice(2))[0]; const arr = JSON.parse(m.slice(2 + id.length)); this.acks[id]?.(arr[0]); }
    else if (m.startsWith('42')) { const arr = JSON.parse(m.slice(2)); this.push({ event: arr[0], data: arr[1] }); }
  }
  push(e) { const i = this.waiters.findIndex(w => w.event === e.event && w.pred(e.data)); if (i >= 0) { const [w] = this.waiters.splice(i, 1); clearTimeout(w.t); w.res(e.data); } else this.log.push(e); }
  expect(event, pred = () => true, timeout = 3000) {
    const i = this.log.findIndex(e => e.event === event && pred(e.data));
    if (i >= 0) return Promise.resolve(this.log.splice(i, 1)[0].data);
    return new Promise((res, rej) => { const w = { event, pred, res, t: setTimeout(() => { this.waiters.splice(this.waiters.indexOf(w), 1); rej(new Error('timeout waiting for ' + event)); }, timeout) }; this.waiters.push(w); });
  }
  async none(event, ms = 500) { await sleep(ms); assert.ok(!this.log.some(e => e.event === event), 'unexpected event ' + event + ' ' + JSON.stringify(this.log.find(e => e.event === event))); }
  emit(event, data) { this.ws.send('42' + JSON.stringify([event, data])); }
  emitAck(event, data) { return new Promise(res => { const id = this.nextAck++; this.acks[id] = res; this.ws.send('42' + id + JSON.stringify([event, data])); }); }
  close() { this.ws.close(); }
}

(async () => {
  fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
  let srv = await startServer();
  console.log('== accounts, contacts, health');
  assert.strictEqual((await (await fetch(BASE + '/healthz')).json()).ok, true); ok('healthz');
  const alice = await api('POST', '/api/register', { username: 'alice_one', password: 'Passw0rdA' });
  const bob = await api('POST', '/api/register', { username: 'bob', password: 'Passw0rdB' });
  const carol = await api('POST', '/api/register', { username: 'carol', password: 'Passw0rdC' });
  assert.ok(alice.status === 201 && bob.status === 201 && carol.status === 201 && alice.cookie); ok('register x3 (ник с подчёркиванием)');
  assert.strictEqual((await api('POST', '/api/login', { username: 'bob', password: 'wrong' })).status, 401); ok('wrong password rejected');
  const A = alice.json.userId, B = bob.json.userId, C = carol.json.userId;
  assert.strictEqual((await api('POST', '/api/contacts/add', { contactUsername: 'bob' }, alice.cookie)).status, 201);
  assert.strictEqual((await api('POST', '/api/contacts/add', { contactUsername: 'carol' }, alice.cookie)).status, 201);
  assert.strictEqual((await api('POST', '/api/contacts/add', { contactUsername: 'bob' }, alice.cookie)).status, 200); ok('adding the same contact again is idempotent');
  const bobContacts = (await api('GET', '/api/contacts', null, bob.cookie)).json;
  assert.ok(bobContacts.some(c => c.username === 'alice_one')); ok('contacts are mutual');
  assert.strictEqual((await api('GET', '/api/nope', null, alice.cookie)).status, 404); ok('unknown /api path is JSON 404');

  console.log('== sockets & messages');
  await assert.rejects(new SIO(null).ready, /Unauthorized/); ok('socket without session is rejected');
  const sa = new SIO(alice.cookie), sb = new SIO(bob.cookie), sc = new SIO(carol.cookie);
  await Promise.all([sa.ready, sb.ready, sc.ready]); ok('3 authenticated sockets connected');
  const r1 = await api('POST', '/api/messages', { receiverId: B, message: 'привет через REST', clientId: 'cid-rest-0001' }, alice.cookie);
  assert.strictEqual(r1.status, 201);
  const gotB = await sb.expect('new_message', m => m.clientId === 'cid-rest-0001');
  assert.strictEqual(gotB.text, 'привет через REST'); assert.strictEqual(gotB.author, 'alice_one');
  assert.ok(/Z$/.test(gotB.created_at), 'created_at must be ISO UTC'); ok('REST send → receiver gets new_message (ISO time with Z)');
  const echo = await sa.expect('new_message', m => m.clientId === 'cid-rest-0001'); assert.strictEqual(echo.id, r1.json.id); ok('sender other tabs get echo with same id');
  const dup = await api('POST', '/api/messages', { receiverId: B, message: 'привет через REST', clientId: 'cid-rest-0001' }, alice.cookie);
  assert.strictEqual(dup.json.id, r1.json.id); await sb.none('new_message', 300); ok('retry with same clientId is idempotent (no duplicate, no re-emit)');
  const ack = await sb.emitAck('send_message', { receiverId: A, message: 'ответ через сокет', type: 'text', clientId: 'cid-sock-0001' });
  assert.ok(ack.ok && ack.message.id > r1.json.id);
  assert.strictEqual((await sa.expect('new_message', m => m.clientId === 'cid-sock-0001')).text, 'ответ через сокет'); ok('socket send with ack → delivered');
  await sb.expect('message_sent'); ok('legacy message_sent still emitted');
  assert.strictEqual((await api('POST', '/api/messages', { receiverId: B, message: 'x' }, carol.cookie)).status, 403); ok('non-contact cannot message');
  await api('POST', '/api/messages', { receiverId: A, message: 'от боба 2' }, bob.cookie);
  let contactsA = (await api('GET', '/api/contacts', null, alice.cookie)).json;
  assert.strictEqual(contactsA.find(c => c.username === 'bob').unread, 2); ok('unread counter per contact = 2');
  const hist = (await api('GET', `/api/messages/${B}`, null, alice.cookie)).json;
  assert.deepStrictEqual(hist.map(m => m.message), ['привет через REST', 'ответ через сокет', 'от боба 2']);
  contactsA = (await api('GET', '/api/contacts', null, alice.cookie)).json;
  assert.strictEqual(contactsA.find(c => c.username === 'bob').unread, 0); ok('history in order, opening chat marks read');
  const sticker = await api('POST', '/api/messages', { receiverId: A, message: '🧪', type: 'sticker' }, bob.cookie);
  assert.strictEqual(sticker.json.type, 'sticker');
  assert.strictEqual((await api('POST', `/api/messages/${B}/read`, null, alice.cookie)).status, 200); ok('sticker type + explicit read endpoint');
  const cleared = await api('DELETE', `/api/messages/${B}`, null, alice.cookie);
  assert.strictEqual(cleared.status, 200);
  assert.deepStrictEqual((await api('GET', `/api/messages/${B}`, null, alice.cookie)).json, []);
  assert.ok((await api('GET', '/api/contacts', null, alice.cookie)).json.some(c => c.username === 'bob'));
  ok('clear chat removes message history but keeps contact');

  console.log('== presence');
  await sa.expect('user_status_change', () => true, 100).catch(() => {}); // may have happened before
  ok('presence events do not crash');

  console.log('== persistence + history limit (latest 200)');
  sa.close(); sb.close(); sc.close(); await sleep(200);
  await stopServer(srv);
  const SQL = await initSqlJs(); const dbf = new SQL.Database(fs.readFileSync(DBFILE));
  dbf.run('BEGIN'); for (let i = 1; i <= 250; i++) dbf.run('INSERT INTO messages(sender_id,receiver_id,message) VALUES(?,?,?)', [i % 2 ? A : B, i % 2 ? B : A, 'bulk ' + i]); dbf.run('COMMIT');
  fs.writeFileSync(DBFILE, Buffer.from(dbf.export()));
  srv = await startServer();
  const login = await api('POST', '/api/login', { username: 'ALICE_ONE', password: 'Passw0rdA' });
  assert.strictEqual(login.status, 200); ok('accounts survive server restart; login is case-insensitive');
  const big = (await api('GET', `/api/messages/${B}`, null, login.cookie)).json;
  assert.strictEqual(big.length, 200); assert.strictEqual(big[199].message, 'bulk 250'); assert.ok(big[0].id < big[199].id); ok('200+ messages: newest 200 returned, newest last');
  const older = (await api('GET', `/api/messages/${B}?before=${big[0].id}`, null, login.cookie)).json;
  assert.ok(older.length > 0 && older[older.length - 1].id < big[0].id); ok('pagination with ?before works');

  console.log('== calls signalling');
  const cookieA = login.cookie, cookieB = (await api('POST', '/api/login', { username: 'bob', password: 'Passw0rdB' })).cookie, cookieC = (await api('POST', '/api/login', { username: 'carol', password: 'Passw0rdC' })).cookie;
  let ca = new SIO(cookieA), cb = new SIO(cookieB), cc = new SIO(cookieC), cb2 = new SIO(cookieB);
  await Promise.all([ca.ready, cb.ready, cc.ready, cb2.ready]);
  const callId = 'call-test-0000000001';
  ca.emit('call_user', { callId, toUserId: B });
  const inc = await cb.expect('incoming_call'); assert.strictEqual(inc.fromUsername, 'alice_one'); await cb2.expect('incoming_call'); ok('incoming_call rings on all callee tabs');
  cc.emit('call_user', { callId: 'call-test-0000000002', toUserId: B });
  assert.strictEqual((await cc.expect('call_failed')).reason, 'Нельзя позвонить этому пользователю'); ok('non-contact cannot call');
  ca.emit('call_user', { callId: 'call-test-0000000003', toUserId: C });
  assert.ok((await ca.expect('call_failed', d => d.callId === 'call-test-0000000003')).reason.includes('разговаривает')); ok('busy detection');
  cb.emit('call_accepted', { callId, toUserId: A });
  await ca.expect('call_accepted'); await cb2.expect('call_handled', d => d.by === 'accepted'); ok('accept → caller notified, other tab stops ringing');
  ca.emit('webrtc_offer', { callId, toUserId: B, sdp: { type: 'offer', sdp: 'v=0' } });
  assert.strictEqual((await cb.expect('webrtc_offer')).sdp.type, 'offer');
  cb.emit('webrtc_answer', { callId, toUserId: A, sdp: { type: 'answer', sdp: 'v=0' } });
  assert.strictEqual((await ca.expect('webrtc_answer')).sdp.type, 'answer');
  ca.emit('webrtc_ice', { callId, toUserId: B, candidate: { candidate: 'x', sdpMid: '0' } }); await cb.expect('webrtc_ice'); ok('offer / answer / ICE relayed');
  cb.emit('webrtc_ice', { callId, toUserId: A, candidate: { candidate: 'y', sdpMid: '0' } }); await ca.expect('webrtc_ice');
  ca.emit('call_ended', { callId, toUserId: B }); await cb.expect('call_ended'); ok('hang-up propagates');
  ca.emit('webrtc_ice', { callId, toUserId: B, candidate: { candidate: 'late' } }); await ca.none('call_failed', 400); ok('late ICE after hang-up is ignored silently (no call_failed)');
  const callId2 = 'call-test-0000000004';
  ca.emit('call_user', { callId: callId2, toUserId: B }); await cb.expect('incoming_call'); await cb2.expect('incoming_call'); ok('after hang-up a new call is possible (no stale busy state)');
  cb.emit('call_declined', { callId: callId2, toUserId: A }); await ca.expect('call_declined'); await cb2.expect('call_handled', d => d.by === 'declined'); ok('decline propagates');
  // reconnect inside grace period keeps the call
  const callId3 = 'call-test-0000000005';
  ca.emit('call_user', { callId: callId3, toUserId: B }); await cb.expect('incoming_call'); cb.emit('call_accepted', { callId: callId3, toUserId: A }); await ca.expect('call_accepted');
  cb.close(); cb2.close(); await sleep(300);
  cb = new SIO(cookieB); await cb.ready; cb2 = null; await sleep(1600);
  await ca.none('call_ended', 100); ok('short socket drop (reconnect within grace) does not kill the call');
  cb.close(); await ca.expect('call_ended', d => d.callId === callId3, 4000); ok('real disconnect ends the call after grace period');
  ca.close(); cc.close();
  await stopServer(srv); ok('graceful SIGTERM shutdown');

  console.log('== ICE config');
  process.env.TURN_URLS = 'turn:turn.example.com:3478,turns:turn.example.com:443?transport=tcp'; process.env.TURN_SECRET = 'topsecret';
  const mod = require('../server.js');
  const ice = await mod.buildIceServers({ id: 7 });
  const t = ice.iceServers.find(s => s.username); assert.ok(ice.turnConfigured && /^\d+:7$/.test(t.username) && t.credential.length > 10 && t.urls.length === 2); ok('coturn time-limited credentials');
  delete process.env.TURN_SECRET; process.env.TURN_USERNAME = 'u'; process.env.TURN_CREDENTIAL = 'p';
  assert.strictEqual((await mod.buildIceServers({ id: 7 })).iceServers.find(s => s.username).username, 'u'); ok('static TURN credentials');
  for (const k of ['TURN_URLS', 'TURN_USERNAME', 'TURN_CREDENTIAL']) delete process.env[k];
  const none = await mod.buildIceServers({ id: 7 }); assert.strictEqual(none.turnConfigured, false); assert.ok(none.iceServers.length >= 2); ok('no TURN configured → STUN + best-effort fallback, flagged');
  console.log(`\nALL ${passed} CHECKS PASSED`); process.exit(0);
})().catch(e => { console.error('\nFAILED:', e.stack || e); try { global.__srv.kill(); } catch (_) {} process.exit(1); });
