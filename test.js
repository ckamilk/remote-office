// node --test
'use strict';
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto'), tls = require('tls');
const { lanAddress, ensureCA, serverCert, toView, pairing, deviceStore, createHandler, parseMessages, transcriptStore, addressOf, relayResult, relayer, findOpenssl, claudeCommand, qrRows, qrText, whyNoSending } = require('./server');
const { spawn, execFileSync } = require('child_process');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ro-'));
const v4 = (address, internal = false) => [{ family: 'IPv4', address, internal }];

test('only a private LAN address is used, en0 first, never a VPN', () => {
  assert.equal(lanAddress({ lo0: v4('127.0.0.1', true), en5: v4('10.8.0.2'), en0: v4('192.168.1.5') }), '192.168.1.5');
  assert.equal(lanAddress({ en0: v4('8.8.8.8'), utun4: v4('10.8.0.2') }), undefined);
  assert.equal(lanAddress({ en0: v4('172.32.0.1') }), undefined);
  // Windows and Linux names
  assert.equal(lanAddress({ 'vEthernet (WSL)': v4('172.20.0.1'), 'VirtualBox Host-Only Network': v4('192.168.56.1'), Ethernet: v4('10.0.0.2'), 'Wi-Fi': v4('192.168.1.7') }), '192.168.1.7');
  assert.equal(lanAddress({ docker0: v4('172.17.0.1'), 'br-1a2b': v4('172.18.0.1'), wg0: v4('10.9.0.1'), virbr0: v4('192.168.122.1'), wlp2s0: v4('192.168.0.9') }), '192.168.0.9');
});

test('on Windows the real programs are found, not the .cmd shim', t => {
  const dir = tmp();
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const bin = path.join(dir, 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin');
  const git = path.join(dir, 'Git', 'usr', 'bin');
  for (const d of [bin, git]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(bin, 'claude.exe'), '');
  fs.writeFileSync(path.join(git, 'openssl.exe'), '');
  assert.equal(claudeCommand('win32', { Path: `${path.join(dir, 'empty')};${path.join(dir, 'npm')}` }), path.join(bin, 'claude.exe'));
  assert.equal(claudeCommand('linux', {}), 'claude');
  assert.equal(findOpenssl('win32', { ProgramFiles: dir }), path.join(git, 'openssl.exe'));
});

test('the QR code in the terminal reads back as the link', { skip: process.platform !== 'darwin' }, t => {
  const dir = tmp(), file = path.join(dir, 'qr.bmp'), link = 'https://192.168.1.5:8443/#k=01234567';
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const rows = qrRows(link);
  // back from the block characters to pixels, 6 per module, as a 24-bit BMP
  const lines = qrText(rows).replace(/\x1b\[[\d;]*m/g, '').split('\n');
  const dark = (y, x) => (y % 2 ? '▄█' : '▀█').includes(lines[y >> 1][x]);
  const size = rows.length * 6, stride = Math.ceil(size * 3 / 4) * 4, bmp = Buffer.alloc(54 + stride * size, 0xff);
  bmp.fill(0, 0, 54);
  bmp.write('BM');
  for (const [value, at] of [[bmp.length, 2], [54, 10], [40, 14], [size, 18], [size, 22], [(24 << 16) | 1, 26]]) bmp.writeUInt32LE(value, at);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (dark(Math.floor(y / 6), Math.floor(x / 6))) bmp.fill(0, 54 + (size - 1 - y) * stride + x * 3, 54 + (size - 1 - y) * stride + x * 3 + 3);
  fs.writeFileSync(file, bmp);
  const read = `ObjC.import('CoreImage');
function run(argv) {
  const image = $.CIImage.imageWithContentsOfURL($.NSURL.fileURLWithPath(argv[0]));
  const detector = $.CIDetector.detectorOfTypeContextOptions($.CIDetectorTypeQRCode, $(), $());
  return ObjC.unwrap(detector.featuresInImage(image).objectAtIndex(0).messageString);
}`;
  assert.equal(execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', read, file]).toString().trim(), link);
});

test('one root on the phone, and the key kept on the Mac can only vouch for private addresses', t => {
  const dir = tmp();
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const f = n => path.join(dir, n);
  const ssl = args => execFileSync(findOpenssl(), args, { stdio: 'pipe' });
  assert.equal(ensureCA(dir), true);
  assert.equal(ensureCA(dir), false);
  const root = fs.readFileSync(f('ca.crt'), 'utf8');
  for (const n of ['ca.crt', 'issuer.crt']) assert.match(ssl(['x509', '-noout', '-text', '-in', f(n)]).toString(), /Signature Algorithm: ecdsa-with-SHA256/, n);
  const verify = leaf => ssl(['verify', '-CAfile', f('ca.crt'), '-untrusted', f('issuer.crt'), leaf]);
  for (const ip of ['10.1.2.3', '192.168.43.7']) { // the address changes, the root stays
    const { cert } = serverCert(dir, ip);
    verify(f('server.crt'));
    assert.ok(new crypto.X509Certificate(cert).checkIP(ip));
    tls.createSecureContext(serverCert(dir, ip)); // Node rejects weak signatures here, `openssl verify` does not
    assert.equal(cert.toString().match(/BEGIN CERTIFICATE/g).length, 2);
  }
  assert.equal(fs.readFileSync(f('ca.crt'), 'utf8'), root);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['ca.crt', 'issuer.crt', 'issuer.key', 'server.crt', 'server.key']);

  // what a thief of issuer.key could try
  // 'control' is made the same way and must pass, so the others fail for the limit alone
  for (const [n, san] of [['control', 'IP:10.9.9.9'], ['web', 'DNS:example.com'], ['public', 'IP:8.8.8.8'], ['mail', 'email:a@example.com'], ['six', 'IP:fd00::1']]) {
    fs.writeFileSync(f(`${n}.ext`), `subjectAltName=${san}\nextendedKeyUsage=serverAuth\n`);
    ssl(['req', '-new', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-subj', '/CN=Remote Office server', '-keyout', f(`${n}.key`), '-out', f(`${n}.csr`)]);
    ssl(['x509', '-req', '-in', f(`${n}.csr`), '-CA', f('issuer.crt'), '-CAkey', f('issuer.key'), '-set_serial', '9', '-extfile', f(`${n}.ext`), '-out', f(`${n}.crt`)]);
    if (n === 'control') verify(f(`${n}.crt`));
    else assert.throws(() => verify(f(`${n}.crt`)), e => /permitted (sub)?tree|subtree/i.test(`${e.stdout}${e.stderr}`), n);
  }
});

test('a client that trusts only the root completes a real TLS handshake', async t => {
  const dir = tmp(), ip = '192.168.1.5';
  ensureCA(dir);
  const server = tls.createServer(serverCert(dir, ip), socket => socket.end());
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true }); });
  await new Promise((ok, fail) => {
    const socket = tls.connect({
      port: server.address().port, host: '127.0.0.1', ca: fs.readFileSync(path.join(dir, 'ca.crt')),
      checkServerIdentity: (_, cert) => tls.checkServerIdentity(ip, cert),
    }, () => { socket.end(); ok(); });
    socket.on('error', fail);
  });
});

test('waiting sessions come first and nothing private leaves', () => {
  const view = toView([
    { name: 'b', cwd: '/Users/x/b', status: 'idle', sessionId: 's', pid: 1 },
    { cwd: '/Users/x/bg', kind: 'background', state: 'blocked' },
    { name: 'a', cwd: '/Users/x/a', status: 'busy' },
  ]);
  assert.deepEqual(view.map(s => [s.name, s.status]), [['bg', 'waiting'], ['a', 'busy'], ['b', 'idle']]);
  assert.deepEqual(Object.keys(view[0]), ['id', 'name', 'folder', 'status', 'waitingFor', 'local']); // `local` never leaves: see below
});

test('a pairing code works once, expires and locks after five misses', () => {
  const p = pairing();
  assert.ok(p.use(p.code));
  assert.ok(!p.use(p.code));
  const q = pairing();
  for (let i = 0; i < 5; i++) assert.ok(!q.use('x', 'a'));
  assert.ok(!q.use(q.code, 'a'));
  assert.ok(q.use(q.code, 'b')); // one address's misses do not shut out another
  const flood = pairing();
  for (let i = 0; i < 40; i++) flood.use('x', `h${i}`);
  assert.ok(!flood.use(flood.code, 'new'));
  let now = 0;
  const r = pairing(() => now);
  now = 11 * 60000;
  assert.ok(!r.use(r.code));
});

test('sessions are only readable by a paired phone, on the expected host', async t => {
  const devices = deviceStore();
  const pair = pairing();
  const sent = [];
  let allowed = false, deliver = async (to, text) => { sent.push([to, text]); };
  const server = http.createServer(createHandler({
    host: 'box:1', devices, pair, log: () => {}, getSessions: async () => [{ id: 'a', name: 'fake', status: 'idle', local: { pid: 42, name: 'fake' } }],
    transcript: () => ({ v: '7', at: 5, messages: [{ who: 'claude', text: 'hello\n  there' }] }),
    send: { allowed: () => allowed, deliver: (to, text) => deliver(to, text) },
  }));
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  t.after(() => server.close());

  // http.request, because fetch does not let a test set the Host header
  const call = (url, { method = 'GET', headers = {}, body } = {}) => new Promise((ok, fail) => {
    const req = http.request({ port: server.address().port, host: '127.0.0.1', path: url, method, headers: { host: 'box:1', ...headers } }, res => {
      let text = '';
      res.on('data', d => { text += d; });
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on('error', fail);
    req.end(body);
  });

  assert.equal((await call('/', { headers: { host: 'evil.example' } })).status, 421);
  assert.equal((await call('/')).status, 200);
  assert.equal((await call('/../server.js')).status, 404);
  assert.equal((await call('//')).status, 400); // used to throw and take the server down
  assert.equal((await call('//a:99999')).status, 400);
  assert.equal((await call('/api/sessions')).status, 401);
  assert.equal((await call('/api/sessions', { headers: { cookie: 'ro=guess' } })).status, 401);
  const own = { origin: 'https://box:1' };
  assert.equal((await call('/api/pair', { method: 'POST', body: 'wrong', headers: own })).status, 403);
  assert.equal((await call('/api/pair', { method: 'POST', body: pair.code })).status, 403); // no Origin, no pairing
  for (let i = 0; i < 6; i++) await call('/api/pair', { method: 'POST', body: 'x', headers: { origin: 'https://evil.example' } });
  const paired = await call('/api/pair', { method: 'POST', body: pair.code, headers: own });
  const cookie = paired.headers['set-cookie'][0];
  assert.match(cookie, /Secure; HttpOnly; SameSite=Strict/);
  const list = await call('/api/sessions', { headers: { cookie: cookie.split(';')[0] } });
  assert.deepEqual(JSON.parse(list.text), [{ id: 'a', name: 'fake', status: 'idle', at: 5, last: 'hello there' }]);
  const auth = { headers: { cookie: cookie.split(';')[0] } };
  assert.equal((await call('/api/messages?id=a')).status, 401);
  assert.equal(JSON.parse((await call('/api/messages?id=a', auth)).text).messages.length, 1);
  assert.equal(JSON.parse((await call('/api/messages?id=a&v=7', auth)).text).messages, undefined);
  assert.equal((await call('/api/messages?id=other', auth)).status, 404);
  assert.ok(!('local' in JSON.parse((await call('/api/messages?id=a', auth)).text).session));

  // sending: off until the Mac says so, only from this page, only with a paired cookie
  const post = (body, headers = { ...auth.headers, origin: 'https://box:1' }) => call('/api/send', { method: 'POST', headers, body: JSON.stringify(body) });
  const message = { id: 'a', text: '  merhaba  ' };
  assert.equal((await post(message)).status, 403);
  allowed = true;
  assert.equal(JSON.parse((await call('/api/messages?id=a', auth)).text).canSend, true);
  assert.equal((await post(message, { origin: 'https://box:1' })).status, 401);
  assert.equal((await post(message, auth.headers)).status, 403);
  assert.equal((await post(message, { ...auth.headers, origin: 'https://evil.example' })).status, 403);
  assert.equal((await post({ id: 'a', text: '   ' })).status, 400);
  assert.equal((await post({ id: 'a', text: 'x'.repeat(4001) })).status, 400);
  assert.equal((await post({ id: 'other', text: 'x' })).status, 404);
  assert.deepEqual(sent, []);
  assert.equal((await post(message)).status, 200);
  assert.deepEqual(sent, [['fake', 'merhaba']]);

  let release;
  deliver = () => new Promise((ok, fail) => { release = () => fail(new Error('olmadı')); });
  const slow = post(message);
  while (!release) await new Promise(ok => setTimeout(ok, 5));
  assert.equal((await post(message)).status, 409); // one at a time
  release();
  const failure = await slow;
  assert.deepEqual([failure.status, JSON.parse(failure.text)], [502, { error: 'olmadı' }]);
});

test('a session is addressed by name only when the name is its own', t => {
  const dir = tmp();
  t.after(() => fs.rmSync(dir, { recursive: true }));
  fs.writeFileSync(path.join(dir, '7.sock'), '');
  const list = [[1, 'solo'], [7, 'twin'], [8, 'twin'], [9, undefined], [10, 'uds:/tmp/other'], [11, '*'], [12, 'Fix this: now']].map(([pid, name]) => ({ local: { pid, name } }));
  assert.deepEqual(list.map(s => addressOf(s, list, dir)), ['solo', `uds:${path.join(dir, '7.sock')}`, undefined, undefined, undefined, undefined, 'Fix this: now']);
});

test('a send counts only if the exact text went to the exact session', () => {
  const run = (input, result = '{"success":true}', isError = false) => [
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'SendMessage', input }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', is_error: isError, content: [{ type: 'text', text: result }] }] } },
    { type: 'result', result: 'done' },
  ].map(o => JSON.stringify(o)).join('\n');
  relayResult(run({ to: 'x', message: 'selam' }), 'x', 'selam');
  assert.throws(() => relayResult(run({ to: 'y', message: 'selam' }), 'x', 'selam'), /değiştirdi/);
  assert.throws(() => relayResult(run({ to: 'x', message: 'selam!' }), 'x', 'selam'), /değiştirdi/);
  assert.throws(() => relayResult(run({ to: 'x [ab12]', message: 'selam' }), 'x', 'selam'), /değiştirdi/);
  assert.throws(() => relayResult(run({ to: 'x', message: 'selam' }, '{"success":false,"message":"no"}'), 'x', 'selam'), /iletmedi/);
  assert.throws(() => relayResult(run({ to: 'x', message: 'selam' }, 'denied', true), 'x', 'selam'), /iletmedi: denied/);
  // a wrong send is not forgiven by a right one after it
  const wrongThenRight = `${run({ to: 'y', message: 'selam' })}\n${run({ to: 'x', message: 'selam' }).replace(/"t"/g, '"u"')}`;
  assert.throws(() => relayResult(wrongThenRight, 'x', 'selam'), /değiştirdi/);
  // and where the guard cannot be relied on, sending is not offered at all
  assert.equal(whyNoSending('2.1.295 (Claude Code)', {}), undefined);
  assert.equal(whyNoSending('3.0.0', undefined), undefined);
  assert.match(whyNoSending('2.1.294', {}), /2\.1\.295/);
  assert.match(whyNoSending('1.9.999', {}), /2\.1\.295/);
  assert.match(whyNoSending('2.1.309', { disableAllHooks: true }), /disableAllHooks/);
  assert.throws(() => relayResult(JSON.stringify({ type: 'result', result: 'done' }), 'x', 'selam'), /iletmedi: done/);
});

test('a run waits for the message, may send only that, and answers before it exits', async t => {
  const dir = tmp(), fake = path.join(dir, 'claude.js'), file = n => path.join(dir, n);
  // retries: the stand-in may still be writing its marker
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  // A stand-in for `claude`: runs the guard hook as given in --settings, once for the right message and once for
  // a wrong one, reports a good send, then lingers as slow end-of-session hooks would.
  fs.writeFileSync(fake, `const fs = require('fs'), { spawnSync } = require('child_process');
const hook = JSON.parse(process.argv[process.argv.indexOf('--settings') + 1]).hooks.PreToolUse[0].hooks[0];
const guard = message => spawnSync(hook.command, hook.args, { input: JSON.stringify({ tool_input: { to: 'x', message } }) }).status;
const say = o => console.log(JSON.stringify(o));
fs.appendFileSync('started', '.');
process.stdin.once('data', () => {
  fs.writeFileSync('guard', JSON.stringify([guard('selam'), guard('baska'), hook.onFailure]));
  say({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'SendMessage', input: { to: 'x', message: 'selam' } }] } });
  say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: [{ type: 'text', text: '{"success":true}' }] }] } });
  setTimeout(() => fs.writeFileSync('exited', ''), 3000);
});
`);
  const until = async done => { while (!done()) await new Promise(ok => setTimeout(ok, 20)); };
  const relays = relayer(dir, [process.execPath, fake]);
  relays.on();
  await until(() => fs.existsSync(file('started'))); // started before there is anything to send
  await relays.deliver('x', 'selam');
  assert.ok(!fs.existsSync(file('exited'))); // answered while the run was still going
  assert.deepEqual(JSON.parse(fs.readFileSync(file('guard'), 'utf8')), [0, 2, 'block']);
  assert.deepEqual(fs.readdirSync(dir).filter(n => n.startsWith('message-')), []);
  await until(() => fs.readFileSync(file('started'), 'utf8').length === 2); // the next one is already waiting
  relays.off();
  await until(() => fs.existsSync(file('exited'))); // Windows cannot delete the folder of a running program
  await assert.rejects(relayer(dir, [file('missing')]).deliver('x', 'selam'), /çalışmadı/);
});

test('message permission survives a restart, and closing stdin stops the server', async t => {
  const home = tmp();
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }));
  // a bare PATH: `claude` must not be found, so no helper is really started
  const system = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32') : '/usr/bin:/bin';
  const env = { ...process.env, HOME: home, USERPROFILE: home, PATH: system, Path: system, REMOTE_OFFICE_PORT: String(20000 + crypto.randomInt(20000)) };
  const run = async commands => {
    const server = spawn(process.execPath, [path.join(__dirname, 'server.js'), 'app'], { env });
    const events = [];
    require('readline').createInterface({ input: server.stdout }).on('line', line => events.push(JSON.parse(line)));
    const seen = async n => { while (events.filter(e => e.type === 'send').length < n) await new Promise(ok => setTimeout(ok, 20)); };
    await seen(1);
    for (const command of commands) server.stdin.write(`${command}\n`);
    await seen(1 + commands.length);
    server.stdin.end();
    assert.equal(await new Promise(ok => server.on('exit', ok)), 0);
    return events.filter(e => e.type === 'send').map(e => e.on);
  };
  assert.deepEqual(await run(['send on']), [false, true]);
  assert.deepEqual(await run(['send off']), [true, false]);
  assert.deepEqual(await run([]), [false]);
});

test('only what the person and Claude said is shown', t => {
  const line = o => JSON.stringify(o);
  const jsonl = [
    '{broken',
    line({ type: 'user', origin: { kind: 'human' }, message: { content: 'hi<system-reminder>secret</system-reminder>' } }),
    line({ type: 'user', message: { content: [{ type: 'tool_result', content: 'file contents' }] } }),
    line({ type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'hmm' }] } }),
    line({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'cat .env' } }] } }),
    line({ type: 'assistant', isSidechain: true, message: { content: [{ type: 'text', text: 'subagent' }] } }),
    line({ type: 'attachment', attachment: { origin: { kind: 'human' }, prompt: 'also this' } }),
    line({ type: 'attachment', attachment: { origin: { kind: 'task-notification' }, prompt: 'noise' } }),
    line({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'AskUserQuestion', input: { questions: [{ question: 'Go?', options: [{ label: 'Yes' }] }] } }] } }),
  ].join('\n');
  const peer = parseMessages([
    line({ type: 'user', isMeta: true, origin: { kind: 'peer', msg_id: '1', name: 'Telefon', body: 'from the phone' }, message: { content: 'Another session sent…' } }),
    line({ type: 'attachment', attachment: { origin: { kind: 'peer', msg_id: '2', name: 'other', body: 'mid turn' }, prompt: '<cross-session-message>' } }),
    line({ type: 'user', isMeta: true, origin: { kind: 'peer', senderTaskId: 'z', body: 'subagent report' }, message: { content: 'x' } }),
  ].join('\n'));
  assert.deepEqual(peer.map(m => [m.who, m.from, m.text]), [['peer', 'Telefon', 'from the phone'], ['peer', 'other', 'mid turn']]);
  assert.deepEqual(parseMessages(jsonl).map(m => [m.who, m.text]), [['you', 'hi'], ['you', 'also this'], ['claude', 'Soru: Go?\n- Yes']]);

  const dir = tmp(), id = '11111111-2222-3333-4444-555555555555';
  t.after(() => fs.rmSync(dir, { recursive: true }));
  fs.mkdirSync(path.join(dir, 'p'));
  fs.writeFileSync(path.join(dir, 'p', `${id}.jsonl`), jsonl);
  const read = transcriptStore(dir);
  assert.equal(read(id).messages.length, 3);
  const { v } = read(id);
  fs.appendFileSync(path.join(dir, 'p', `${id}.jsonl`), '\n' + line({ type: 'user', message: { content: [{ type: 'tool_result', content: 'more' }] } }));
  assert.equal(read(id).v, v);
  fs.appendFileSync(path.join(dir, 'p', `${id}.jsonl`), '\n' + line({ type: 'assistant', message: { content: [{ type: 'text', text: 'done' }] } }));
  assert.notEqual(read(id).v, v);
  assert.equal(read('../../etc/passwd').messages.length, 0);
});
