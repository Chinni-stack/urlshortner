const $ = id => document.getElementById(id);
const el = (tag, text, parent, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; parent.appendChild(e); return e; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// theme
let theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
try { theme = localStorage.getItem('theme') || theme; } catch (e) {}
document.documentElement.dataset.theme = theme;
$('theme').onclick = () => { theme = theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = theme; try { localStorage.setItem('theme', theme); } catch (e) {} };

// navigation
const pages = [...document.querySelectorAll('section')];
pages.forEach(s => { const b = el('button', s.dataset.t, $('nav')); b.onclick = () => { reset(); pages.forEach(p => p.classList.toggle('show', p === s)); if (s.id === 'req') countUp(); [...$('nav').children].forEach(c => c.classList.toggle('on', c === b)); scrollTo(0, 0); }; });

function countUp() {
  document.querySelectorAll('[data-n]').forEach(b => {
    const end = +b.dataset.n, start = performance.now();
    const tick = now => { const t = Math.min(1, Math.max(0, (now - start) / 1200)); b.textContent = Math.round(end * t).toLocaleString(); if (t < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
}

// diagram
const NODES = {
  client: ['💻', 'Client', 'Browser or app that creates and opens links.'],
  lb: ['⚖️', 'Load Balancer', 'Spreads traffic over healthy servers.'],
  write: ['✍️', 'Write Service', 'Validates the URL and creates the code.'],
  zk: ['🔢', 'ZooKeeper', 'Gives each write server a unique number range.'],
  redis: ['⚡', 'Redis', 'Keeps popular codes in memory for fast redirects.'],
  read: ['📖', 'Read Service', 'Turns a code back into the long URL.'],
  db: ['🗄️', 'Database', 'Permanent storage, with replicas.'],
  cron: ['⏰', 'Cron Job', 'Deletes expired rows in the background.']
};
for (const [id, [icon, name, info]] of Object.entries(NODES)) {
  const n = el('button', '', $('stage'), 'node'); n.id = 'n-' + id; el('b', icon, n); el('span', name, n);
  n.onclick = () => { reset(); n.classList.add('act'); $('say').textContent = name + ': ' + info; };
}
const FLOWS = {
  'Create': [['client','lb','POST /v1/urls arrives.'],['lb','write','A write server is chosen.'],['zk','write','The server uses its number range (fetched earlier, not per request).'],['write','db','The number becomes a Base62 code and is saved.'],['write','client','201 Created with the short URL, returned via the load balancer.']],
  'Cache hit': [['client','lb','GET /{code} arrives.'],['lb','read','A read server is chosen.'],['read','redis','Check the cache.'],['redis','read','Hit: long URL found.'],['read','client','302 redirect.']],
  'Cache miss': [['client','lb','GET /{code} arrives.'],['lb','read','A read server is chosen.'],['read','redis','Cache miss.'],['read','db','Query by code.'],['db','read','Row found and still valid.'],['read','redis','Store in cache with a TTL.'],['read','client','302 redirect.']],
  'Expiry': [['client','lb','An old link is opened.'],['lb','read','A read server is chosen.'],['read','db','Cache missed. The row is past expires_at.'],['read','client','410 Gone.'],['cron','db','Later, the cron job deletes expired rows.']]
};
let flow = 'Create', at = 0, run = 0, playing = false, busy = false;
function reset() {
  run++; at = 0; playing = false; busy = false;
  $('dot').getAnimations().forEach(a => a.cancel());
  document.querySelectorAll('.node').forEach(n => n.classList.remove('act'));
  $('play').textContent = '▶ Play';
  $('say').textContent = 'Press Play to follow: ' + flow;
}
const pos = id => { const n = $('n-' + id); return `translate(${n.offsetLeft + n.offsetWidth / 2 - 9}px, ${n.offsetTop + n.offsetHeight / 2 - 9}px)`; };
async function next() {
  if (busy) return;
  if (at >= FLOWS[flow].length) reset();
  busy = true;
  const mine = run, [a, b, text] = FLOWS[flow][at];
  document.querySelectorAll('.node').forEach(n => n.classList.toggle('act', n.id === 'n-' + a || n.id === 'n-' + b));
  $('say').textContent = `Step ${at + 1} of ${FLOWS[flow].length}: ${text}`;
  const anim = $('dot').animate([{ transform: pos(a), opacity: 1 }, { transform: pos(b), opacity: 1 }], { duration: 900, easing: 'ease-in-out', fill: 'forwards' });
  for (let i = 1; i <= 4; i++) {
    const t = el('i', '', $('stage'), 'trail');
    t.animate([{ transform: pos(a) + ' scale(.7)', opacity: .7 / i }, { transform: pos(b) + ' scale(.3)', opacity: 0 }], { duration: 900, delay: i * 70, easing: 'ease-in-out' }).onfinish = () => t.remove();
  }
  try { await anim.finished; } catch (e) {}
  if (mine === run) { at++; busy = false; }
}
$('play').onclick = async () => {
  if (playing) { playing = false; $('play').textContent = '▶ Play'; return; }
  if (at >= FLOWS[flow].length) reset();
  playing = true; $('play').textContent = '⏸ Pause';
  const mine = run;
  while (playing && mine === run && at < FLOWS[flow].length) {
    if (busy) { await sleep(100); continue; }
    await next(); await sleep(1200);
  }
  if (mine === run) { playing = false; $('play').textContent = '▶ Play'; }
};
$('next').onclick = () => { if (!playing) next(); };
$('reset').onclick = reset;
Object.keys(FLOWS).forEach((name, i) => { const b = el('button', name, $('tabs'), i ? '' : 'on'); b.onclick = () => { flow = name; [...$('tabs').children].forEach(c => c.classList.toggle('on', c === b)); reset(); }; });

// Base62
const B62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
$('enc').onclick = () => {
  let n = Number($('num').value), code = '', i = 0;
  $('steps').textContent = '';
  if ($('num').value === '' || !Number.isSafeInteger(n) || n < 0) { $('steps').textContent = 'Enter a whole number from 0 to 9007199254740991.'; return; }
  do {
    const r = n % 62, q = Math.floor(n / 62);
    code = B62[r] + code;
    el('div', `${n} ÷ 62 = ${q}, remainder ${r} → ${B62[r]}`, $('steps')).style.animationDelay = i++ * 0.35 + 's';
    n = q;
  } while (n);
  el('div', 'Short code: ' + code, $('steps')).style.animationDelay = i * 0.35 + 's';
};

// AI features: keys stay on the server (.env)
let history = [];
async function type(node, text) {
  const size = Math.max(3, Math.ceil(text.length / 150));
  node.textContent = '';
  for (let i = 0; i < text.length; i += size) { node.textContent += text.slice(i, i + size); $('chat').scrollTop = $('chat').scrollHeight; await sleep(15); }
}
async function ask(text) {
  const q = (text || $('q').value).trim();
  if ($('ask').disabled || !q) return;
  const mine = history;
  el('div', q, $('chat'), 'msg me'); $('q').value = ''; $('ask').disabled = true;
  const out = el('div', '✨ Thinking…', $('chat'), 'msg');
  try {
    const res = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q, web: $('web').checked, mode: $('mode').value, history: mine.slice(-6) }), signal: AbortSignal.timeout(100000) });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || 'Request failed');
    await type(out, d.answer);
    d.links.forEach(r => { const a = el('a', '\n' + r.title, out); a.href = r.url; a.target = '_blank'; a.rel = 'noopener'; });
    mine.push({ role: 'user', content: q }, { role: 'assistant', content: d.answer });
  } catch (e) {
    out.textContent = location.protocol === 'file:' ? 'Start the server and open http://localhost:3000' : e.message;
  } finally { $('ask').disabled = false; }
}
$('ask').onclick = () => ask();
$('q').onkeydown = e => { if (e.key === 'Enter') ask(); };
const clearChat = () => { history = []; $('chat').textContent = ''; };
$('clear').onclick = clearChat; $('mode').onchange = clearChat;
const CHIPS = { 'Start interview': 'interview', 'Quiz me': 'quiz', 'Why Base62?': 'tutor', 'What if Redis goes down?': 'tutor', 'How to shard the database?': 'tutor' };
Object.entries(CHIPS).forEach(([label, mode]) => { el('button', label, $('chips')).onclick = () => { if ($('ask').disabled) return; if ($('mode').value !== mode) { $('mode').value = mode; clearChat(); } ask(label); }; });
$('explain').onclick = () => {
  if ($('ask').disabled) return;
  const step = $('say').textContent, name = flow;
  $('nav').children[4].click(); $('mode').value = 'tutor'; clearChat();
  ask(`In the "${name}" flow of a URL shortener, explain this: ${step}`);
};

$('nav').firstChild.click();