'use strict';
const $ = id => document.getElementById(id);
const STATUS = { waiting: 'stWaiting', busy: 'stBusy', idle: 'stIdle' };
const WAITING = {
  'permission prompt': 'wPermission', 'input needed': 'wInput', 'sandbox request': 'wSandbox',
  'worker request': 'wWorker', 'dialog open': 'wDialog',
};
let timer, loading = false, again = false, shown = { id: '', v: '' };

// The phone's own language, if it is one of ours. Until the texts arrive, keys stand in for them.
let words = {}, lang = 'en';
const t = (key, ...args) => (words[key] || key).replace(/\{(\d)\}/g, (_, i) => args[i]);
let translated;
function translate() {
  return translated ||= get('/strings.json').then(r => r.json()).then(all => {
    const two = String(navigator.language).slice(0, 2).toLowerCase();
    lang = Object.hasOwn(all, two) ? two : 'en';
    words = all[lang];
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    for (const n of document.querySelectorAll('[data-text]')) n.textContent = t(n.dataset.text);
    for (const n of document.querySelectorAll('[data-label]')) n.setAttribute('aria-label', t(n.dataset.label));
    for (const n of document.querySelectorAll('[data-placeholder]')) n.placeholder = t(n.dataset.placeholder);
  }).catch(e => { translated = undefined; throw e; });
}

// Everything from the Mac is free text: nodes and textContent only, never innerHTML.
function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
const chip = s => el('span', `chip ${s.status}`, (STATUS[s.status] ? t(STATUS[s.status]) : s.status) + (s.waitingFor ? `: ${WAITING[s.waitingFor] ? t(WAITING[s.waitingFor]) : s.waitingFor}` : ''));

function ago(at) {
  if (!at) return '';
  const minutes = Math.floor((Date.now() - at) / 60000);
  if (minutes < 1) return t('now');
  const past = new Intl.RelativeTimeFormat(lang, { style: 'short' });
  if (minutes < 60) return past.format(-minutes, 'minute');
  return minutes < 1440 ? past.format(-Math.floor(minutes / 60), 'hour') : past.format(-Math.floor(minutes / 1440), 'day');
}

// text written by a person or Claude keeps its own direction, whatever the page's
const auto = node => { node.dir = 'auto'; return node; };

function card(s) {
  const a = el('a', `card ${s.status}`,
    el('div', 'top', auto(el('strong', '', s.name)), chip(s)),
    auto(el('p', 'last', s.last || '')),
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
  $('subtitle').textContent = [count('waiting') && t('needYou', count('waiting')), count('busy') && t('working', count('busy')), t('count', list.length)].filter(Boolean).join(' · ');
  $('list').replaceChildren(...list.map(card));
  return true;
}

// A message another session sent; the phone's own arrive this way too, from the relay named "Remote Office phone".
// shortcut: any local session given that name looks like the phone (display only); mark the relay's own if it matters.
function bubble(m) {
  // the direction goes on the text inside: on the bubble it would also move the bubble to the other side
  const body = auto(el('div', '', ...format(m.text)));
  if (m.who !== 'peer') return el('div', `msg ${m.who}`, body);
  const mine = m.from === 'Remote Office phone';
  return el('div', `msg ${mine ? 'you' : 'claude'}`, el('div', 'from', mine ? t('fromPhone') : t('fromOther', m.from)), body);
}

// `said` is the outcome of the last send, shown until the person types again.
let canSend = false, waiting = false, said = '';
function hint() {
  $('send').hidden = !canSend;
  $('hint').textContent = !canSend ? t('hintOff') : said || t(waiting ? 'hintWaiting' : 'hintDefault');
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
      : [el('p', '', t('noMessages'))]));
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
    await translate();
    screen(id);
    paired = await (id ? showChat(id) : showList());
    $('pair').hidden = paired;
    if (!paired) {
      screen('');
      $('list').replaceChildren();
      $('title').textContent = 'Remote Office';
      shown = { id: '', v: '' };
      $('subtitle').textContent = t('needPair');
    }
    $('note').textContent = paired ? t('updated', new Date().toLocaleTimeString(lang)) : '';
  } catch {
    $('note').textContent = t('unreachable'); // it goes on trying
  }
  loading = false;
  if (again) { again = false; refresh(); }
  else if (paired && !document.hidden) timer = setTimeout(refresh, 5000);
}

$('pair').addEventListener('submit', async e => {
  e.preventDefault();
  const r = await fetch('/api/pair', { method: 'POST', body: $('code').value.trim() }).catch(() => null);
  if (r?.ok) { $('code').value = ''; refresh(); }
  else $('note').textContent = t('wrongCode');
});

$('text').addEventListener('input', () => { if (!$('go').disabled) { said = ''; hint(); } });
$('send').addEventListener('submit', async e => {
  e.preventDefault();
  const id = shown.id, text = $('text').value.trim();
  if (!text || $('go').disabled) return;
  $('go').disabled = true;
  said = t('sendingNow');
  hint();
  const r = await fetch('/api/send', { method: 'POST', body: JSON.stringify({ id, text }) }).catch(() => null);
  const error = r && !r.ok ? (await r.json().catch(() => ({}))).error : '';
  $('go').disabled = false;
  if (shown.id !== id) return;
  if (r?.ok) {
    $('text').value = '';
    said = t('sent');
  } else if (r) {
    said = error || t({ 401: 'pairLost', 403: 'sendClosed', 404: 'gone' }[r.status] || 'sendFailed');
  } else said = t('lostConnection');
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
