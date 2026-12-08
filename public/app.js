'use strict';
const $ = id => document.getElementById(id);
const STATUS = { waiting: 'Seni bekliyor', busy: 'Çalışıyor', idle: 'Boşta' };
const WAITING = {
  'permission prompt': 'onay', 'input needed': 'cevap', 'sandbox request': 'ağ izni',
  'worker request': 'yardımcı isteği', 'dialog open': 'açık pencere',
};
let timer, loading = false, again = false, shown = { id: '', v: '' };

// Everything from the Mac is free text: nodes and textContent only, never innerHTML.
function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
const chip = s => el('span', `chip ${s.status}`, (STATUS[s.status] || s.status) + (s.waitingFor ? `: ${WAITING[s.waitingFor] || s.waitingFor}` : ''));

function ago(at) {
  if (!at) return '';
  const minutes = Math.floor((Date.now() - at) / 60000);
  if (minutes < 1) return 'şimdi';
  if (minutes < 60) return `${minutes} dk önce`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)} sa önce` : `${Math.floor(minutes / 1440)} gün önce`;
}

function card(s) {
  const a = el('a', `card ${s.status}`,
    el('div', 'top', el('strong', '', s.name), chip(s)),
    el('p', 'last', s.last || ''),
    el('div', 'meta', [s.folder, ago(s.at)].filter(Boolean).join(' · ')));
  a.href = `#${s.id}`;
  return el('li', '', a);
}

const inline = text => text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).map(bit => {
  if (/^`[^`]+`$/.test(bit)) return el('code', '', bit.slice(1, -1));
  if (/^\*\*[^*]+\*\*$/.test(bit)) return el('strong', '', bit.slice(2, -2));
  return bit;
});

function table(block) {
  const rows = block.trim().split('\n').filter(line => !/^\|[\s:|-]+$/.test(line.trim()));
  const cells = (line, tag) => line.trim().replace(/^\||\|$/g, '').split('|').map(c => el(tag, '', ...inline(c.trim())));
  return el('div', 'table', el('table', '', ...rows.map((line, i) => el('tr', '', ...cells(line, i ? 'td' : 'th')))));
}

// ``` blocks, tables, `code` and **bold**; the rest stays as written.
function format(text) {
  return text.split('```').flatMap((part, i) => {
    if (i % 2) return [el('pre', '', part.replace(/^[\w-]*\n/, ''))];
    // split with a capture group: tables land on the odd positions
    return part.split(/((?:^[ \t]*\|.*(?:\n|$)){2,})/m).flatMap((piece, j) => j % 2 ? [table(piece)] : inline(piece));
  });
}

function screen(id) {
  $('back').hidden = $('chat').hidden = $('reply').hidden = !id;
  $('list').hidden = !!id;
}

// An address that is gone can hang for a long while: give up and say so.
const get = url => fetch(url, { signal: AbortSignal.timeout(6000) });

async function showList() {
  const r = await get('/api/sessions');
  if (r.status === 401) return false;
  if (!r.ok) throw new Error(r.status);
  const list = await r.json();
  if (location.hash.slice(1)) return true; // the person opened a session meanwhile
  const count = status => list.filter(s => s.status === status).length;
  $('title').textContent = 'Remote Office';
  $('subtitle').textContent = [count('waiting') && `${count('waiting')} seni bekliyor`, count('busy') && `${count('busy')} çalışıyor`, `${list.length} oturum`].filter(Boolean).join(' · ');
  $('list').replaceChildren(...list.map(card));
  return true;
}

// A message another session sent; the phone's own arrive this way too, from the relay named "Telefon".
// shortcut: any local session named "Telefon" looks like the phone (display only); mark the relay's own if it matters.
function bubble(m) {
  if (m.who !== 'peer') return el('div', `msg ${m.who}`, ...format(m.text));
  const mine = m.from === 'Telefon';
  return el('div', `msg ${mine ? 'you' : 'claude'}`, el('div', 'from', mine ? 'Telefondan' : `Başka oturumdan: ${m.from}`), ...format(m.text));
}

// `said` is the outcome of the last send, shown until the person types again.
let canSend = false, waiting = false, said = '';
function hint() {
  $('send').hidden = !canSend;
  $('hint').textContent = !canSend ? 'Mesaj yazmak için bilgisayardaki Remote Office simgesinden "Telefondan mesaj gönderme"yi aç.'
    : said || (waiting ? 'Bu oturum bilgisayarda cevap bekliyor; buradan yazdığın o pencereyi cevaplamaz.'
      : 'Mesaj oturuma "başka oturumdan" diye ulaşır; onay yerine geçmez.');
}

async function showChat(id) {
  if (shown.id !== id) {
    shown = { id, v: '' };
    $('text').value = said = ''; // never carry a draft to another session
    $('send').hidden = true;
    $('hint').textContent = '';
    $('chat').replaceChildren();
    $('title').textContent = '…';
    $('subtitle').textContent = '';
  }
  const r = await get(`/api/messages?id=${encodeURIComponent(id)}&v=${shown.v}`);
  if (r.status === 401) return false;
  if (r.status === 404) { location.hash = ''; return true; } // session closed
  if (!r.ok) throw new Error(r.status);
  const data = await r.json();
  if (shown.id !== id || location.hash.slice(1) !== id) return true;
  $('title').textContent = data.session.name;
  $('subtitle').replaceChildren(chip(data.session), ` ${data.session.folder}`);
  canSend = data.canSend;
  waiting = data.session.status === 'waiting';
  hint();
  if (data.messages) {
    const first = !shown.v;
    const atBottom = innerHeight + scrollY >= document.body.scrollHeight - 120;
    shown.v = data.v;
    $('chat').replaceChildren(...(data.messages.length
      ? data.messages.map(bubble)
      : [el('p', '', 'Henüz mesaj yok.')]));
    if (first || atBottom) scrollTo(0, document.body.scrollHeight);
  }
  return true;
}

async function refresh() {
  if (loading) { again = true; return; }
  loading = true;
  clearTimeout(timer);
  const id = location.hash.slice(1);
  let paired = true;
  try {
    screen(id);
    paired = await (id ? showChat(id) : showList());
    $('pair').hidden = paired;
    if (!paired) {
      screen('');
      $('list').replaceChildren();
      $('title').textContent = 'Remote Office';
      shown = { id: '', v: '' };
      $('subtitle').textContent = 'Eşleştirme gerekiyor';
    }
    $('note').textContent = paired ? `Güncellendi ${new Date().toLocaleTimeString('tr')}` : '';
  } catch {
    $('note').textContent = 'Bilgisayara ulaşılamıyor. Remote Office açık mı? Telefon aynı ağda mı? Gerekirse bilgisayardaki karekodu yeniden okut.'; // it goes on trying
  }
  loading = false;
  if (again) { again = false; refresh(); }
  else if (paired && !document.hidden) timer = setTimeout(refresh, 5000);
}

$('pair').addEventListener('submit', async e => {
  e.preventDefault();
  const r = await fetch('/api/pair', { method: 'POST', body: $('code').value.trim() }).catch(() => null);
  if (r?.ok) { $('code').value = ''; refresh(); }
  else $('note').textContent = 'Kod yanlış ya da süresi doldu. Bilgisayarda "Yeni karekod"a bas.';
});

$('text').addEventListener('input', () => { if (!$('go').disabled) { said = ''; hint(); } });
$('send').addEventListener('submit', async e => {
  e.preventDefault();
  const id = shown.id, text = $('text').value.trim();
  if (!text || $('go').disabled) return;
  $('go').disabled = true;
  said = 'Gönderiliyor… (birkaç saniye sürer)';
  hint();
  const r = await fetch('/api/send', { method: 'POST', body: JSON.stringify({ id, text }) }).catch(() => null);
  const error = r && !r.ok ? (await r.json().catch(() => ({}))).error : '';
  $('go').disabled = false;
  if (shown.id !== id) return;
  if (r?.ok) {
    $('text').value = '';
    said = 'Gönderildi. Oturum okuyunca yukarıda görünür; görünmezse bilgisayarda onay bekliyor olabilir.';
  } else if (r) {
    said = error || { 401: 'Eşleştirme düştü; karekodu yeniden okut.', 403: 'Bilgisayarda mesaj izni kapalı.', 404: 'Bu oturum kapanmış.' }[r.status] || 'Gönderilemedi.';
  } else said = 'Bağlantı koptu; gidip gitmediğini oturumdan kontrol et.';
  hint();
  refresh();
});
addEventListener('hashchange', () => { scrollTo(0, 0); pairFromLink().finally(refresh); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

// A scanned QR code carries the pairing code after `#`: use it once and take it out of the address.
async function pairFromLink() {
  const code = /^#k=(\d{8})$/.exec(location.hash)?.[1];
  if (!code) return;
  history.replaceState(null, '', '/');
  await fetch('/api/pair', { method: 'POST', body: code, signal: AbortSignal.timeout(6000) }).catch(() => {});
}

// The QR code carries the computer's address, which every phone finds. Where the phone also finds its name, move
// there before pairing: the name survives a network change, so a saved home-screen icon keeps working.
async function goHome() {
  const { url } = await (await get('/api/home')).json();
  if (!url) return;
  await fetch(`${url}/icon.svg`, { mode: 'no-cors', signal: AbortSignal.timeout(3000) });
  location.replace(`${url}/${location.hash}`);
  await new Promise(() => {}); // leaving: the code must not be used up here
}
goHome().catch(() => {}).then(pairFromLink).finally(refresh);
