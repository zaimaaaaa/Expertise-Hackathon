// Expertise single-page app. Vanilla JS, hash routing, server-side state via /api.
import {PERSONA_PROFILE, PERSONA_CREDENTIAL, PERSONA_RESOURCE, sampleAnswer} from './persona.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const eur = c => '€' + (Number(c || 0) / 100).toFixed(2);
const when = iso => iso ? new Date(iso).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'}) : '';
const app = $('#app');
const S = {chat: null, profile: sessionStorage.getItem('expertise.profile') || 'usr_customer', users: [], status: null, task: null, qIndex: null};
let acts = {}, forms = {};

async function api(method, path, body) {
  const r = await fetch(path, {method, headers: {'Content-Type': 'application/json', 'X-Profile': S.profile}, body: body === undefined ? undefined : JSON.stringify(body)});
  let d = {}; try { d = await r.json(); } catch {}
  if (!r.ok) throw new Error(d.error || `Request failed (${r.status})`);
  return d;
}
function toast(msg, bad = false) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.setAttribute('role', bad ? 'alert' : 'status'); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), bad ? 7000 : 3500);
}
function render(html) { acts = {}; forms = {}; document.body.classList.toggle('route-chat', /class="chat[ "]/.test(html)); app.innerHTML = html; }
const act = (name, fn) => { acts[name] = fn; };
const form = (name, fn) => { forms[name] = fn; };
const me = () => S.users.find(u => u.id === S.profile) || {};
const chip = (text, kind = '') => `<span class="chip ${kind}">${esc(text)}</span>`;
const credChip = s => ({issuer_verified: chip('Issuer verified', 'ok'), manually_reviewed: chip('Manually reviewed', 'ok'), evidence_submitted: chip('Evidence submitted', 'warn'), self_declared: chip('Self-declared')}[s] || chip(s));
const statusChip = s => ({completed: chip('Completed', 'ok'), completed_with_review: chip('Completed, review advised', 'warn'), needs_input: chip('Needs information', 'warn'), out_of_scope: chip('Out of scope', 'bad'), failed: chip('Failed', 'bad'), published: chip('Published', 'ok'), draft: chip('Draft'), approved: chip('Approved draft', 'warn'), superseded: chip('Superseded'), discarded: chip('Discarded'), reserved: chip('Reserved'), executed: chip('Executed', 'warn'), settled: chip('Completed', 'ok'), refunded: chip('Refunded', 'bad'), released: chip('Released')}[s] || chip(s));
const live = () => !!S.status?.llm?.live;
const modelToggle = (id, label = 'Use the live model') => live() ? `<label class="check"><input type="checkbox" id="${id}" checked> <span>${esc(label)} <span class="dim">(${esc(S.status.llm.model)})</span></span></label>` : `<p class="hint">No AI model is connected, so standard templates and fixed checks are used.</p>`;
const useModel = id => live() && !!$('#' + id)?.checked;
const fileB64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(new Error('Could not read the file.')); r.readAsDataURL(f); });
const busy = (btn, on, text) => { if (!btn) return; if (on) { btn.dataset.t = btn.textContent; btn.disabled = true; btn.textContent = text || 'Working'; } else { btn.disabled = false; btn.textContent = btn.dataset.t || btn.textContent; } };

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el || !acts[el.dataset.act]) return;
  e.preventDefault();
  try { await acts[el.dataset.act](el, e); } catch (err) { toast(err.message, true); busy(el, false); }
});
document.addEventListener('submit', async e => {
  const f = e.target; if (!forms[f.dataset.form]) return; e.preventDefault();
  const btn = e.submitter || f.querySelector('button[type=submit],button:not([type])');
  try { await forms[f.dataset.form](f, btn); } catch (err) { const out = f.querySelector('.error'); if (out) out.textContent = err.message; else toast(err.message, true); busy(btn, false); }
});

// ---------- Shell ----------
const aiLabel = () => S.status?.llm?.live ? `AI model connected (${S.status.llm.model})` : 'Standard analysis. No AI model connected.';
const initials = n => String(n || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
async function loadShell() {
  const [users, status] = await Promise.all([api('GET', '/api/users'), api('GET', '/api/status')]);
  S.users = users; S.status = status;
  if (!users.some(u => u.id === S.profile)) setProfile('usr_customer');
  renderAccount();
}
function renderAccount() {
  const u = me();
  $('#acctBtn').innerHTML = `<span class="avatar" aria-hidden="true">${esc(initials(u.name))}</span><span class="acct-name">${esc(u.name || 'Account')}</span>`;
  const experts = S.users.filter(x => x.role === 'expert');
  $('#acctMenu').innerHTML = `
    <p class="menu-h">Accounts on this device</p>
    <button role="menuitem" data-switch="usr_customer" data-go="#/account" class="${u.id === 'usr_customer' ? 'on' : ''}"><strong>Customer dashboard</strong><span>Alex</span></button>
    ${experts.map(x => `<button role="menuitem" data-switch="${x.id}" data-go="#/studio" class="${u.id === x.id ? 'on' : ''}"><strong>Expert dashboard</strong><span>${esc(x.name)}${x.demoPersona ? ', sample profile' : ''}</span></button>`).join('')}
    <button role="menuitem" data-switch="usr_reviewer" data-go="#/credentials" class="${u.id === 'usr_reviewer' ? 'on' : ''}"><strong>Credential review</strong><span>Platform reviewer</span></button>
    <button role="menuitem" data-reset="1"><strong>Reset data on this device</strong><span>Return accounts, agents and tasks to the starting state</span></button>
    <p class="menu-f">This switcher is for local use and is not a secure sign-in. ${esc(aiLabel())}</p>`;
}
function setProfile(id) { S.profile = id; sessionStorage.setItem('expertise.profile', id); if (S.users.length) renderAccount(); }
function lastExpert() { const id = localStorage.getItem('expertise.lastExpert'); return S.users.find(u => u.id === id && u.role === 'expert')?.id || null; }
const menu = $('#acctMenu'), menuBtn = $('#acctBtn');
const closeMenu = () => { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); };
menuBtn.addEventListener('click', e => { e.stopPropagation(); const open = menu.hidden; menu.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open)); if (open) menu.querySelector('button')?.focus(); });
document.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('#acctMenu')) closeMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { closeMenu(); menuBtn.focus(); } });
menu.addEventListener('click', e => {
  if (e.target.closest('[data-reset]')) { closeMenu(); resetDemo().catch(err => toast(err.message, true)); return; }
  const b = e.target.closest('[data-switch]'); if (!b) return;
  setProfile(b.dataset.switch); if (me().role === 'expert') localStorage.setItem('expertise.lastExpert', me().id);
  S.task = null; closeMenu();
  if (location.hash === b.dataset.go) route(); else location.hash = b.dataset.go;
});

async function route() {
  if (location.hash === '#app') { app.focus(); return; }
  const [path, query] = location.hash.slice(1).split('?');
  const parts = (path || '/').split('/').filter(Boolean);
  const q = new URLSearchParams(query || '');
  document.querySelectorAll('[data-nav]').forEach(a => a.toggleAttribute('aria-current', false));
  const nav = {market: 'market', agent: 'market', task: 'market', chat: 'chat', pros: 'pros', expert: 'pros', review: 'pros', studio: 'pros', account: 'account'}[parts[0]];
  if (nav) $(`[data-nav=${nav}]`)?.setAttribute('aria-current', 'page');
  document.body.dataset.page = parts[0] || 'home';
  try {
    if (!parts.length) await landing();
    else if (parts[0] === 'market') await market(q.get('q') || '');
    else if (parts[0] === 'agent') await agentPage(parts[1]);
    else if (parts[0] === 'chat') await chatPage(q.get('q') || '');
    else if (parts[0] === 'task') await taskPage(parts[1]);
    else if (parts[0] === 'pros') prosLanding();
    else if (parts[0] === 'expert') await expertPage(parts[1] || '');
    else if (parts[0] === 'review') await reviewPage(parts[1]);
    else if (parts[0] === 'studio') await studio();
    else if (parts[0] === 'account') await customerDash();
    else if (parts[0] === 'credentials') await reviewerDash();
    else if (parts[0] === 'dashboard') location.replace({customer: '#/account', expert: '#/studio', reviewer: '#/credentials'}[me().role] || '#/account');
    else render(`<h1>Page not found.</h1><p class="lead">That address does not exist.</p><a class="btn" href="#/">Go to the homepage</a>`);
  } catch (e) { render(`<h1>Something went wrong.</h1><p class="error">${esc(e.message)}</p><a class="btn ghost" href="#/">Go to the homepage</a>`); }
  app.focus({preventScroll: true});
}
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); route(); });

// Deterministic line-art cover for an agent tile. Pure geometry, no imagery claims.
function hashStr(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
function cover(id) {
  const h = hashStr(id), v = h % 6, a = h % 2 ? 'var(--red)' : 'var(--ember)', r = (h >> 3) % 40;
  const shapes = [
    () => [0, 1, 2, 3, 4].map(i => `<circle cx="70" cy="70" r="${12 + i * 11}" />`).join(''),
    () => [...Array(7)].map((_, i) => `<line x1="${10 + i * 20}" y1="130" x2="${50 + i * 20}" y2="10" />`).join(''),
    () => [0, 1, 2, 3].map(i => `<rect x="${20 + i * 12}" y="${20 + i * 12}" width="${100 - i * 24}" height="${100 - i * 24}" transform="rotate(${r} 70 70)" />`).join(''),
    () => [...Array(5)].map((_, i) => `<path d="M10 ${35 + i * 18} Q 40 ${15 + i * 18} 70 ${35 + i * 18} T 130 ${35 + i * 18}" />`).join(''),
    () => [...Array(6)].map((_, i) => [...Array(6)].map((_, j) => `<circle cx="${20 + i * 20}" cy="${20 + j * 20}" r="${(i + j + h) % 3 + 1}" class="f" />`).join('')).join(''),
    () => [0, 1, 2, 3, 4, 5].map(i => `<path d="M70 70 L ${70 + 60 * Math.cos((i * 60 + r) * Math.PI / 180)} ${70 + 60 * Math.sin((i * 60 + r) * Math.PI / 180)}" />`).join('') + '<circle cx="70" cy="70" r="22" />',
  ];
  return `<svg class="cover" viewBox="0 0 140 140" aria-hidden="true" style="--c:${a}">${shapes[v]()}</svg>`;
}
const tile = l => `<a class="tile" href="#/agent/${esc(l.id)}">${cover(l.id)}<span class="tile-t">${esc(l.name)}</span></a>`;

// ---------- 1. Customer homepage ----------
async function landing() {
  let agents = [];
  try { agents = (await api('GET', '/api/market')).results; } catch {}
  const evalLine = l => l.evaluation ? `Passed ${l.evaluation.passed}/${l.evaluation.total} tests before publication${l.evaluation.mode === 'live' ? ' (live model)' : ''}` : 'Not yet evaluated';
  const card = l => `<a class="xcard" href="#/agent/${esc(l.id)}"><div class="xcard-art">${cover(l.id)}</div><div class="xcard-b">
      <span class="xcard-cat">${esc(l.capability || '')}</span><strong>${esc(l.name)}</strong>
      <span class="xcard-use">${esc((l.tasks || [])[0] || l.summary || '')}</span>
      <span class="xcard-meta"><span>${eur(l.priceCents)} per task</span><span>${esc(evalLine(l))}</span></span></div></a>`;
  render(`
  <section class="hero hero-c lp-hero">
    <h1>The right expert.<br>For anything you need.</h1>
    <p class="lead">Get expert input without paying an expert's price. Describe your problem and Expertise matches it with a specialised AI agent built from a professional's knowledge and decision methods.</p>
    <form class="ask" data-form="ask" role="search">
      <label for="ask" class="sr">What do you need an expert for?</label>
      <textarea id="ask" name="q" rows="1" placeholder="Describe your situation, for example: should I buy this used car?"></textarea>
      <button type="submit">Find my expert</button>
    </form>
    <p class="hero-alt"><a href="#/market">Or explore every expert</a></p>
  </section>

  <section class="lp-sec">
    <div class="lp-head"><h2>Explore expertise</h2><a href="#/market" class="more">See all experts</a></div>
    <div class="xgrid">${agents.slice(0, 4).map(card).join('') || '<p class="mut">No experts are live yet.</p>'}</div>
  </section>

  <section class="lp-sec lp-band">
    <h2>One prompt. One expert. One answer.</h2>
    <div class="journey">
      <div class="j-step"><span class="j-n">Describe</span><div class="j-card j-q">“I'm looking at a 2018 Nissan Leaf for €7,900. Its battery was never measured and I need 100 km a day in winter. A documented alternative costs €10,500. Which should I buy?”</div></div>
      <div class="j-step"><span class="j-n">Matched</span><div class="j-card j-m">${cover('agt_car_checker_ai100')}<div><strong>Online Car Checker</strong><span>Used-car buying assessment, inspection and negotiation priorities</span></div></div></div>
      <div class="j-step"><span class="j-n">Answer</span><div class="j-card j-a"><b>DECISION:</b> Don't gamble. Buy the cheaper Leaf only if independent testing demonstrates adequate winter range; otherwise consider the alternative.<span class="j-src">Recorded answer from our final benchmark, on GPT-6.1 Sol.</span></div></div>
    </div>
  </section>

  <section class="lp-sec">
    <div class="vs">
      <div class="vs-col"><span class="vs-k">Ordinary AI</span><h3>General intelligence</h3><p class="mut">A capable model answering from general knowledge. Helpful, but nobody's method, nobody's rules, nothing checked.</p></div>
      <div class="vs-col vs-x"><span class="vs-k">Expertise</span><h3>General intelligence + a professional's method</h3><p class="mut">The same model, given relevant professional knowledge, decision methods, mandatory rules and independent checks of every answer.</p></div>
    </div>
    <div class="proof">
      <div class="proof-big"><span class="num">5.7×</span><span>win-to-loss ratio</span></div>
      <div class="proof-bar" aria-label="40 Expertise preferred, 13 ties, 7 generic preferred">
        <i style="flex:40" class="pb-x">40 Expertise</i><i style="flex:13" class="pb-t">13 ties</i><i style="flex:7" class="pb-g">7</i>
      </div>
      <p class="small dim">30 previously unseen situations across two agents, the same GPT-6.1 Sol model on both sides, 60 blinded AI-judged comparisons with reversed answer order. A preference experiment, not an intelligence multiplier. Human professional validation is still outstanding.</p>
    </div>
  </section>

  <section class="lp-sec lp-band">
    <h2>Expertise for real decisions</h2>
    <div class="uses">
      <div class="uses-col"><span class="vs-k">Available today</span>
        <a href="#/agent/agt_car_checker_ai100">Buying a used car<span>Online Car Checker</span></a>
        <a href="#/agent/agt_founder">Validating a business idea<span>CoFounder</span></a>
        <a href="#/agent/agt_founder">Evaluating a partnership<span>CoFounder</span></a>
        <a href="#/market">Checking an invoice against an order<span>Invoice Reconciliation Specialist</span></a></div>
      <div class="uses-col uses-soon"><span class="vs-k">As professionals join</span>
        <p>Reviewing a proposed commercial decision</p><p>Planning a negotiation</p><p>Understanding a specialist problem</p>
        <span class="small dim">Illustrative categories. No expert is published for these yet.</span></div>
    </div>
  </section>

  <section class="lp-sec">
    <div class="trust">
      <div><h2>Knowledge you can inspect</h2><p class="mut">Every answer shows where it came from and what was checked. It does not promise to be right; it shows you why it says what it says, and when to involve a person.</p>
        <ul class="tlist"><li><b>Sources</b> the professional knowledge each answer used</li><li><b>Evaluation</b> tests the agent passed before it was published</li><li><b>Rules</b> the professional's mandatory rules that applied</li><li><b>Calculations</b> recomputed independently, never taken on trust</li><li><b>Limits</b> what the agent will not do, and when a human expert is needed</li></ul></div>
      <div class="mock" aria-hidden="true"><div class="mock-h">All 8 checks passed</div>${['Required inputs present and valid', 'Request within declared scope', 'Calculations independently recomputed', 'Expert rules re-evaluated against inputs', 'Every rule and cited claim traces to an expert source', 'Answer follows your requested length and format'].map(x => `<div class="mock-r"><span>Passed</span>${x}</div>`).join('')}</div>
    </div>
  </section>

  <section class="lp-sec lp-final">
    <h2>Expertise should be accessible to everyone.</h2>
    <div class="row-actions"><a class="btn" href="#/chat">Find your expert</a><a class="btn ghost" href="#/pros">Become an expert</a></div>
  </section>`);
  autosize($('#ask'));
  const go = q => { sessionStorage.setItem('expertise.chatSeed', q); location.hash = '#/chat'; };
  form('ask', f => { const q = f.q.value.trim(); if (!q) { f.q.focus(); return; } go(q); });
  enterSubmits($('#ask'));
}
function autosize(t) { if (!t) return; const fit = () => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 260) + 'px'; }; t.addEventListener('input', fit); fit(); }
function enterSubmits(t) { t?.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); t.form.requestSubmit(); } }); }

// ---------- 2. Marketplace ----------
function scoreMeter(parts) {
  const rows = [['credentials', 'Reviewed qualifications', 25], ['knowledge', 'Knowledge coverage', 25], ['performance', 'Measured results', 35], ['reliability', 'Reliability', 15]];
  return `<div class="meter">${rows.map(([k, l, w]) => `<span class="lbl">${l} <span class="dim">${w}%</span></span><span class="bar" aria-hidden="true"><i style="width:${Math.round(parts[k].score * 100)}%"></i></span><span class="note">${parts[k].measured ? '' : 'Not measured yet. '}${esc(parts[k].note)}</span>`).join('')}</div>`;
}
async function market(q) {
  render(`
  <div class="mk-head">
    <h1>Explore experts</h1>
    <div class="mk-tools">
      <form class="search" data-form="search" role="search"><label for="mkq" class="sr">Search for an expert</label><input id="mkq" name="q" value="${esc(q)}" placeholder="Search for an expert..." autocomplete="off"></form>
      <a class="btn ghost" href="#/chat">Chat with Expertise</a>
    </div>
  </div>
  <div id="mkres" aria-live="polite"></div>`);
  const box = $('#mkres');
  const load = async term => {
    const d = await api('GET', '/api/market?q=' + encodeURIComponent(term));
    box.innerHTML = d.results.length ? `<div class="tiles">${d.results.map(tile).join('')}</div>`
      : `<div class="empty"><h2>No expert matches "${esc(term)}" yet.</h2><p class="mut">Describe your situation to the matching assistant, or browse everything available.</p><div class="row-actions"><a class="btn" href="#/chat">Chat with Expertise</a><a class="btn ghost" href="#/market">Show all experts</a></div></div>`;
  };
  await load(q);
  let timer;
  $('#mkq').addEventListener('input', e => { clearTimeout(timer); timer = setTimeout(() => { history.replaceState(null, '', '#/market' + (e.target.value.trim() ? '?q=' + encodeURIComponent(e.target.value.trim()) : '')); load(e.target.value.trim()).catch(err => toast(err.message, true)); }, 220); });
  form('search', f => load(f.q.value.trim()));
}

// ---------- 3. Agent profile ----------
const CRED_TEXT = {issuer_verified: 'Confirmed by the issuer', manually_reviewed: 'Reviewed by Expertise', evidence_submitted: 'Evidence submitted, review pending', self_declared: 'Self-declared, not reviewed'};
async function agentPage(id) {
  const a = await api('GET', '/api/agents/' + id);
  const ev = a.evaluationDetail;
  render(`
  <a class="back" href="#/market">All experts</a>
  <div class="ap">
    <div class="ap-main">
      <div class="ap-cover">${cover(a.id)}</div>
      <h1>${esc(a.name)}</h1>
      <p class="lead">${esc(a.summary)}</p>
      <div class="ap-inline"><span class="price">${eur(a.priceCents)}</span><span class="small mut">per completed task</span><a class="btn" href="#/task/${a.id}">Start task</a></div>
      <section class="ap-sec"><h2>What this expert can do for you</h2>
        <ul class="ticks">${a.tasks.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
        <p class="small mut">You describe your situation in your own words. The expert asks for anything missing, then gives you a conclusion with its reasoning and checks.</p>
      </section>
      <section class="ap-sec"><h2>Who is behind it</h2>
        <p><strong>${esc(a.expert.name)}</strong>${a.expert.title ? `, ${esc(a.expert.title)}` : ''}</p>
        <p class="small mut">${esc(a.expert.label)}${a.demoLabel ? '. ' + esc(a.demoLabel) : ''}</p>
        ${a.credentials.length ? `<ul class="creds">${a.credentials.map(c => `<li><strong>${esc(c.name)}</strong><span>${esc(c.issuer)}</span><em class="${c.status === 'manually_reviewed' || c.status === 'issuer_verified' ? 'ok' : ''}">${CRED_TEXT[c.status] || esc(c.status)}</em></li>`).join('')}</ul>` : '<p class="small mut">No qualifications submitted.</p>'}
        <p class="small dim">Qualifications belong to the contributing professional, not to the AI agent.</p>
      </section>
      <section class="ap-sec details">
        <details><summary>Limits and when a person should take over</summary>
          <div class="grid2"><div><h3>It will not</h3><ul class="mut">${a.limitations.map(l => `<li>${esc(l)}</li>`).join('')}</ul></div><div><h3>A person should take over when</h3><ul class="mut">${a.escalation.map(l => `<li>${esc(l)}</li>`).join('')}</ul></div></div>
          ${a.outOfScopeTopics.length ? `<p class="small dim">Declined topics: ${esc(a.outOfScopeTopics.join(', '))}</p>` : ''}</details>
        ${a.workflow.length ? `<details><summary>How it works through a task</summary><ol class="mut">${a.workflow.map(w => `<li>${esc(w.text)}</li>`).join('')}</ol><p class="small dim">It will ask for: ${a.requiredInputs.map(f => esc(f.label) + (f.required ? '' : ' (optional)')).join(', ')}.</p></details>` : ''}
        ${ev ? `<details><summary>Test results before publication</summary><p class="small mut">${ev.passed} of ${ev.total} required tests passed on version ${ev.version}, ${when(ev.at)}. ${ev.mode === 'live' ? 'Run with the AI model; verdicts checked by fixed rules.' : 'Run with standard analysis; verdicts checked by fixed rules.'}</p>
          <ul class="list">${ev.results.map(r => `<li><span class="${r.pass ? 'pass' : 'fail'}">${r.pass ? 'Passed' : 'Failed'}</span> ${esc(r.name)}</li>`).join('')}</ul><p class="small dim">Passing these tests shows the agent follows its rules and limits. It does not make it equivalent to a licensed professional.</p></details>` : ''}
        <details><summary>Knowledge behind it</summary><p class="small mut">${a.knowledge.claims} knowledge entries and ${a.rules.length} decision rules, each traced to the professional's answer, document or method it came from.</p>
          ${a.rules.length ? `<ul class="list">${a.rules.map(r => `<li>${esc(r.action)}${r.level === 'review' ? ' <span class="small dim">(flags for human review)</span>' : ''}</li>`).join('')}</ul>` : ''}</details>
        <details><summary>Ranking evidence</summary>${scoreMeter(a.scoreParts)}<p class="small dim" style="margin-top:8px">Measured results and reliability come only from completed customer tasks.</p></details>
        <details><summary>Standards and versions</summary><p class="small mut">Every agent inherits ${a.standards.controls.length} platform standards, including source tracing, honest claims, scope limits, independent checks and privacy. Version ${a.version}, published ${when(a.publishedAt)}.</p></details>
      </section>
    </div>
    <aside class="ap-buy">
      <div class="price">${eur(a.priceCents)}</div><p class="small mut">per completed task</p>
      <a class="btn wide" href="#/task/${a.id}">Start task</a>
      <p class="small dim">You only pay once you accept a completed result. Card payments are not connected yet, so nothing is charged.</p>
    </aside>
  </div>`);
}

// ---------- Chat with Expertise (matching assistant) ----------
const SEND_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const paras = t => esc(t).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
const typing = () => `<div class="msg a"><div class="bubble typing" aria-label="Working"><i></i><i></i><i></i></div></div>`;
function composer(name, placeholder, label) {
  return `<form class="composer" data-form="${name}"><label for="cmp-${name}" class="sr">${esc(label)}</label><textarea id="cmp-${name}" name="text" rows="1" placeholder="${esc(placeholder)}"></textarea><button type="submit" class="send" aria-label="Send">${SEND_ICON}</button></form>`;
}
function wireComposer(name) { const t = $(`#cmp-${name}`); autosize(t); enterSubmits(t); t?.focus(); return t; }
const saveChat = () => { try { sessionStorage.setItem('expertise.chat', JSON.stringify(S.chat)); } catch {} };

async function chatPage(q) {
  const seed = sessionStorage.getItem('expertise.chatSeed') || q || '';
  sessionStorage.removeItem('expertise.chatSeed');
  if (!S.chat) { try { S.chat = JSON.parse(sessionStorage.getItem('expertise.chat')) || null; } catch {} }
  if (!S.chat || seed) S.chat = {messages: []};
  const draw = pending => {
    const m = S.chat.messages;
    render(`<div class="chat ${m.length ? '' : 'chat-empty'}">
      ${m.length ? '' : `<div class="chat-intro"><h1>What do you need expertise in?</h1><p class="lead">Tell us what you want to accomplish. We'll find the most suitable available expert.</p></div>`}
      <div class="thread" id="thread" aria-live="polite">${m.map(chatMsg).join('')}${pending ? typing() : ''}</div>
      ${composer('match', "Type what kind of expert you need, or describe your situation. We'll find the best available match.", 'Describe what you need')}
      <p class="chat-foot">${m.length ? `<button class="quiet sm" data-act="newchat">New conversation</button>` : ''}<span>${S.status?.llm?.live ? 'Matching uses AI and only recommends experts that are live on Expertise.' : 'Matching uses keyword search and only recommends experts that are live on Expertise.'}</span></p>
    </div>`);
    wireComposer('match');
    const th = $('#thread'); if (th) th.lastElementChild?.scrollIntoView({block: 'end'});
    form('match', f => { const t = f.text.value.trim(); if (t) send(t); });
    act('newchat', () => { S.chat = {messages: []}; saveChat(); draw(); });
    act('retry', () => { S.chat.messages = S.chat.messages.filter(x => !x.error); ask(); });
    act('starttask', b => {
      const text = S.chat.messages.filter(x => x.role === 'customer').map(x => x.text).join('\n\n');
      sessionStorage.setItem('expertise.handoff', JSON.stringify({agentId: b.dataset.id, text}));
      location.hash = '#/task/' + b.dataset.id;
    });
  };
  const ask = async () => {
    draw(true);
    try {
      const r = await api('POST', '/api/match', {messages: S.chat.messages.filter(x => !x.error).map(x => ({role: x.role, text: x.text})), useModel: !!S.status?.llm?.live});
      S.chat.messages.push({role: 'assistant', text: r.reply, recs: r.recommendations, mode: r.modeLabel, noMatch: r.noMatch});
    } catch (e) { S.chat.messages.push({role: 'assistant', text: 'I could not finish that just now. ' + e.message, error: true}); }
    saveChat(); draw();
  };
  const send = t => { S.chat.messages.push({role: 'customer', text: t}); saveChat(); ask(); };
  draw();
  if (seed) send(seed);
}
function chatMsg(m) {
  if (m.role === 'customer') return `<div class="msg c"><div class="bubble">${paras(m.text)}</div></div>`;
  return `<div class="msg a"><div class="bubble">${paras(m.text)}
    ${(m.recs || []).map(r => `<div class="rec">${cover(r.id)}<div><strong>${esc(r.name)}</strong><p>${esc(r.why)}</p>${r.evidence ? `<p class="small dim">${esc(r.evidence)}</p>` : ''}
      <div class="row-actions"><button class="sm" data-act="starttask" data-id="${esc(r.id)}">Start task, ${eur(r.priceCents)}</button><a class="btn ghost sm" href="#/agent/${esc(r.id)}">View profile</a></div></div></div>`).join('')}
    ${m.noMatch ? `<div class="row-actions"><a class="btn ghost sm" href="#/market">Browse all experts</a></div>` : ''}
    ${m.error ? `<div class="row-actions"><button class="ghost sm" data-act="retry">Try again</button></div>` : ''}
  </div></div>`;
}

// ---------- 4. Task conversation ----------
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).replace(/[^\w-]/g, '').slice(0, 40);
const fmtVal = v => typeof v === 'number' ? String(v) : String(v);
async function taskPage(id) {
  if (me().role !== 'customer') setProfile('usr_customer');
  const a = await api('GET', '/api/agents/' + id);
  const cid = new URLSearchParams(location.hash.split('?')[1] || '').get('c');
  if (!S.task || S.task.agentId !== id || (cid && S.task.conv?.id !== cid)) {
    S.task = {agentId: id, conv: null, pending: null, error: null};
    if (cid) S.task.conv = await api('GET', '/api/conversations/' + cid);
  }
  let handoff = null;
  try { const h = JSON.parse(sessionStorage.getItem('expertise.handoff') || 'null'); if (h && h.agentId === id && !S.task.conv) handoff = h.text; sessionStorage.removeItem('expertise.handoff'); } catch {}
  const T = S.task;
  const draw = () => {
    const c = T.conv, msgs = c ? c.messages : [];
    const done = c && ['completed', 'cancelled'].includes(c.status);
    render(`<div class="task">
      <header class="task-h">
        <div><a class="back" href="#/agent/${esc(id)}">Qualifications and limits</a><h1 class="task-title">${esc(a.name)}</h1></div>
        <div class="task-price"><strong>${eur(a.priceCents)}</strong><span>per completed task. You only pay when you accept the result. Card payments are not connected yet, so nothing is charged.</span></div>
      </header>
      <div class="chat">
        <div class="thread" id="thread" aria-live="polite">
          <div class="msg a"><div class="bubble"><p>I'm the ${esc(a.name)}. ${esc(a.summary)}</p><p>Tell me about your situation in your own words. I will ask if anything important is missing.</p></div></div>
          ${msgs.map(m => taskMsg(m, c)).join('')}
          ${T.pending ? `<div class="msg c"><div class="bubble">${paras(T.pending.text)}</div></div>${T.error ? '' : typing()}` : ''}
          ${T.error ? `<div class="msg a"><div class="bubble"><p>${esc(T.error)}</p><div class="row-actions"><button class="ghost sm" data-act="resend">Try again</button></div></div></div>` : ''}
        </div>
        ${done ? `<div class="task-done"><p>${c.status === 'cancelled' ? 'This task was cancelled.' : 'This task is complete.'}</p><button data-act="again">Start a new task</button></div>`
          : `${handoff ? '<p class="small mut handoff">Your request from Chat with Expertise is ready below. Check it and press send.</p>' : ''}${composer('task', 'Explain your situation, what you want the expert to conclude or accomplish, and all relevant factors. Your expert may ask additional questions before completing the task.', 'Describe your situation')}
          <p class="chat-foot">${c && c.order?.status === 'reserved' ? '<button class="quiet sm" data-act="cancel">Cancel task</button>' : ''}<span>${S.status?.llm?.live ? 'Your expert uses AI together with the professional\'s recorded knowledge and fixed checks.' : 'Your expert works from the professional\'s recorded knowledge and fixed checks.'}</span></p>`}
      </div></div>`);
    const t = wireComposer('task');
    if (t && handoff && !T.pending) { t.value = handoff; t.dispatchEvent(new Event('input')); handoff = null; }
    $('#thread')?.lastElementChild?.scrollIntoView({block: 'end'});
    form('task', f => { const text = f.text.value.trim(); if (text && !T.pending) send(text, rid()); });
    act('resend', () => send(T.pending.text, T.pending.requestId));
    act('confirm-inputs', () => { if (!T.pending && T.conv?.awaitingConfirm) send('Yes', rid()); });
    act('again', () => { S.task = null; location.hash = '#/task/' + id; if (location.hash === '#/task/' + id) route(); });
    act('cancel', async () => { if (!confirm('Cancel this task? Nothing has been charged.')) return; await api('POST', `/api/orders/${T.conv.order.id}/release`); T.conv = await api('GET', '/api/conversations/' + T.conv.id); draw(); });
    act('settle', async b => { busy(b, true, 'Confirming'); await api('POST', `/api/orders/${T.conv.order.id}/settle`); T.conv = await api('GET', '/api/conversations/' + T.conv.id); toast('Task completed. No card was charged.'); draw(); });
    act('refund', async b => { if (!confirm('Request a refund for this result?')) return; busy(b, true); await api('POST', `/api/orders/${T.conv.order.id}/refund`); T.conv = await api('GET', '/api/conversations/' + T.conv.id); toast('Refunded. Nothing was charged.'); draw(); });
    act('download', async () => { const d = await api('GET', `/api/orders/${T.conv.order.id}/deliverable`); const u = URL.createObjectURL(new Blob([d.markdown], {type: 'text/markdown'})); const l = document.createElement('a'); l.href = u; l.download = d.filename; l.click(); URL.revokeObjectURL(u); });
  };
  const send = async (text, requestId) => {
    T.pending = {text, requestId}; T.error = null; draw();
    try {
      const body = {text, requestId, useModel: !!S.status?.llm?.live};
      T.conv = T.conv ? await api('POST', `/api/conversations/${T.conv.id}/messages`, body) : await api('POST', '/api/conversations', {...body, agentId: id});
      T.pending = null;
      if (!location.hash.includes('?c=')) history.replaceState(null, '', `#/task/${id}?c=${T.conv.id}`);
    } catch (e) { T.error = 'Your message was not processed. ' + e.message; }
    draw();
  };
  draw();
}
function taskMsg(m, c) {
  if (m.role === 'customer') return `<div class="msg c"><div class="bubble">${paras(m.text)}</div></div>`;
  if (m.kind !== 'result' || !m.result) return `<div class="msg a"><div class="bubble">${paras(m.text)}${c.awaitingConfirm && c.messages.at(-1)?.id === m.id ? '<div class="row-actions"><button class="sm" data-act="confirm-inputs">Yes, continue</button></div>' : ''}</div></div>`;
  const r = m.result, d = r.deliverable, allPass = r.verification.every(v => v.pass);
  const facts = r.stages?.understand?.facts || [];
  const rules = r.evidence.filter(e => e.kind === 'rule');
  const knowledge = r.evidence.filter(e => e.kind === 'knowledge');
  const isLast = c.messages.filter(x => x.kind === 'result').pop()?.id === m.id;
  const o = c.order;
  return `<div class="msg a"><article class="deliv">
    <p class="deliv-k">${r.status === 'completed_with_review' ? 'Result, with a recommendation to involve a person' : 'Result'}</p>
    ${d.answer ? `<div class="answer" style="white-space:pre-line;font-size:1.08rem;line-height:1.55;margin:.4rem 0 1rem">${esc(d.answer).replace(/^([A-Z][A-Z ]{1,30}[A-Z]):/gm, '<strong>$1:</strong>')}</div>` : `<h2>${esc(d.decisionSummary)}</h2>`}
    ${d.answer && rules.some(e => e.mandatory) ? `<h3>Required before you act</h3><ul>${rules.filter(e => e.mandatory).map(e => `<li>${esc(e.label)}</li>`).join('')}</ul>` : ''}
    ${d.answer ? `<details class="verify full"><summary>Full professional analysis</summary><h3>${esc(d.decisionSummary)}</h3>` : ''}
    ${m.understood?.length ? `<details class="und"><summary>What I understood from you</summary><ul>${m.understood.map(u => `<li><span>${esc(u.label)}</span><strong>${esc(fmtVal(u.value))}</strong>${u.quote && String(u.quote) !== String(u.value) ? `<em>"${esc(String(u.quote).slice(0, 140))}"</em>` : ''}</li>`).join('')}</ul></details>` : ''}
    <h3>Recommendations</h3><ol>${d.recommendation.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    ${facts.length || rules.length ? `<h3>Key findings</h3>${facts.map(f => `<div class="kv"><span>${esc(f.label)}</span><strong class="num">${f.unit === '€' ? '€' + Number(f.value).toFixed(2) : f.unit === '%' ? f.value + '%' : f.value}</strong></div>`).join('')}${rules.length ? `<ul class="findings">${rules.map(e => `<li>${esc(e.detail || e.label)}</li>`).join('')}</ul>` : ''}` : ''}
    ${d.explanation.length ? `<h3>Why (expert method and rules)</h3><ul class="mut">${d.explanation.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${d.aiAnalysis?.length ? `<h3>Additional AI analysis</h3><p class="small dim">From the AI's general expertise, not from the professional's knowledge.</p><ul class="mut">${d.aiAnalysis.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${d.alternatives?.length ? `<h3>Alternatives considered</h3><ul class="mut">${d.alternatives.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <h3>Limits and uncertainty</h3><ul class="mut">${r.uncertainty.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    ${r.humanActions.length ? `<h3>When to involve a person</h3><ul>${r.humanActions.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${d.answer ? '</details>' : ''}
    <details class="verify"><summary>${allPass ? `All ${r.verification.length} checks passed` : `${r.verification.filter(v => !v.pass).length} check failed`}</summary>
      <ul class="list">${r.verification.map(v => `<li><span class="${v.pass ? 'pass' : 'fail'}">${v.pass ? 'Passed' : 'Failed'}</span> ${esc(v.label)}${v.detail ? `<div class="small dim">${esc(v.detail)}</div>` : ''}</li>`).join('')}</ul>
      ${knowledge.length ? `<p class="small mut">Expert knowledge used:</p><ul class="small dim">${knowledge.slice(0, 5).map(k => `<li>${esc(k.label.slice(0, 180))}${k.sources?.length ? ` (source: ${esc(k.sources[0].label)})` : ''}</li>`).join('')}</ul>` : ''}
      <p class="small dim">${r.mode === 'live' ? 'Written with the AI model and checked by fixed rules.' : 'Assembled from the professional\'s recorded rules and answers and checked by fixed rules.'} Agent version ${r.version}. ${esc(r.notice)}</p>
    </details>
    ${!m.charged ? '<p class="small">A check failed, so this result is not billable. Please have a person review it.</p>' : ''}
    ${isLast && o ? `<div class="row-actions">
      ${o.status === 'executed' ? `<button data-act="settle">Accept result (no charge)</button><button class="ghost" data-act="download">Download</button><button class="quiet" data-act="refund">Request refund</button>`
        : `<button class="ghost" data-act="download">Download</button><span class="small mut">${o.status === 'settled' ? 'Task completed. No card was charged because card payments are not connected yet.' : o.status === 'refunded' ? 'Refunded. Nothing was charged.' : ''}</span>`}
    </div>` : ''}
  </article></div>`;
}

// ---------- 5. Expert onboarding ----------
const STEPS = [['profile', 'Profile'], ['credentials', 'Qualifications'], ['knowledge', 'Knowledge'], ['interview', 'Interview'], ['progress', 'Publish']];
async function expertPage(step) {
  if (me().role !== 'expert') { const id = lastExpert(); if (id) setProfile(id); else return chooseExpert('#/expert'); }
  localStorage.setItem('expertise.lastExpert', me().id);
  const x = await api('GET', '/api/expert');
  const done = {profile: !!x.profile.capability, credentials: x.credentials.length > 0, knowledge: !!x.consent, interview: x.questionnaire.accepted > 0, progress: x.agents.length > 0};
  if (!step) step = !done.profile ? 'profile' : 'interview';
  const tabs = `<nav class="tabs" aria-label="Onboarding steps">${STEPS.map(([k, l]) => `<a href="#/expert/${k}" ${k === step ? 'aria-current="step"' : ''}>${l} ${done[k] ? '<span class="ok" aria-label="done">✓</span>' : ''}</a>`).join('')}</nav>`;
  const head = `<span class="kicker">${esc(x.name)}${x.demoPersona ? ', sample profile' : ''}</span><h1>Build your expert agent</h1>${tabs}`;
  if (step === 'profile') return stepProfile(x, head);
  if (step === 'credentials') return stepCredentials(x, head);
  if (step === 'knowledge') return stepKnowledge(x, head);
  if (step === 'interview') return stepInterview(x, head);
  return stepProgress(x, head);
}
function chooseExpert(dest = '#/expert') {
  const experts = S.users.filter(u => u.role === 'expert');
  render(`<h1>Create your expert agent</h1><p class="lead">Start a new expert profile, or continue with one already on this device.</p>
  <div class="grid2" style="margin-top:28px">
    <form class="panel" data-form="newexpert"><h2>Create an expert profile</h2><label for="nx">Your full name</label><input id="nx" name="name" required minlength="2" autocomplete="name"><p class="error" role="alert"></p><div class="row-actions"><button type="submit">Create and start</button></div></form>
    <div class="panel"><h2>Continue as</h2><ul class="list">${experts.map(u => `<li style="display:flex;justify-content:space-between;gap:10px;align-items:center"><span><strong>${esc(u.name)}</strong><br><span class="small dim">${u.demoPersona ? 'Sample profile' : esc(u.profile?.title || 'Expert')}</span></span><button class="ghost sm" data-act="as" data-id="${u.id}">Continue</button></li>`).join('')}</ul></div>
  </div>`);
  form('newexpert', async f => { const u = await api('POST', '/api/users', {name: f.name.value}); await loadShell(); setProfile(u.id); localStorage.setItem('expertise.lastExpert', u.id); location.hash = '#/expert/profile'; });
  act('as', async b => { setProfile(b.dataset.id); localStorage.setItem('expertise.lastExpert', b.dataset.id); if (location.hash === dest) route(); else location.hash = dest; });
}
function stepProfile(x, head) {
  const p = x.profile;
  render(`${head}<div class="side"><form class="panel" data-form="profile">
    <h2>Who you are and what you do</h2><p class="mut">Plain language. The questionnaire is written from this.</p>
    <label for="p-name">Name shown to customers</label><input id="p-name" name="name" value="${esc(x.name)}">
    <label for="p-title">Professional title</label><input id="p-title" name="title" value="${esc(p.title)}" placeholder="Residential letting manager">
    <label for="p-exp">Relevant experience</label><textarea id="p-exp" name="experience" placeholder="Years, settings, typical cases">${esc(p.experience)}</textarea>
    <label for="p-cap">The capability you offer</label><input id="p-cap" name="capability" value="${esc(p.capability)}" placeholder="Rental contract review for small landlords">
    <label for="p-tasks">Specific tasks the agent should perform <span class="dim">(one per line)</span></label><textarea id="p-tasks" name="tasks">${esc(p.tasks)}</textarea>
    <label for="p-aud">Who it is for</label><input id="p-aud" name="audience" value="${esc(p.audience)}" placeholder="Small private landlords">
    <label for="p-lim">Your professional limits <span class="dim">(one per line)</span></label><textarea id="p-lim" name="limitations" placeholder="I do not give binding legal advice">${esc(p.limitations)}</textarea>
    <label for="p-an">Agent name <span class="dim">(optional)</span></label><input id="p-an" name="agentName" value="${esc(p.agentName)}">
    <p class="error" role="alert"></p>
    <div class="row-actions"><button type="submit">Save and continue</button>${x.demoPersona ? '<button type="button" class="ghost" data-act="fillp">Use sample profile</button>' : ''}</div>
  </form><aside class="panel"><h3>Why this matters</h3><p class="mut small">Your tasks decide what the agent may do. Your limits become refusals and escalation rules enforced in code. Credentials never expand what the agent is allowed to do.</p></aside></div>`);
  act('fillp', () => { const f = $('[data-form=profile]'); for (const [k, v] of Object.entries(PERSONA_PROFILE)) if (f.elements[k]) f.elements[k].value = v; });
  form('profile', async (f, b) => { busy(b, true, 'Saving'); await api('PUT', '/api/expert/profile', Object.fromEntries(new FormData(f))); await loadShell(); toast('Profile saved.'); location.hash = '#/expert/credentials'; });
}
function stepCredentials(x, head) {
  render(`${head}<div class="side"><div>
    <div class="panel"><h2>Your credentials</h2>
      ${x.credentials.length ? `<ul class="list">${x.credentials.map(c => `<li style="display:flex;justify-content:space-between;gap:12px"><span><strong>${esc(c.name)}</strong><br><span class="small mut">${esc(c.issuer)}${c.scope ? ' · ' + esc(c.scope) : ''}</span><br>${credChip(c.status)} ${c.relevant ? chip('Relevant', 'ok') : ''} <span class="small dim">${c.evidenceCount} evidence file(s)</span>${c.reviewNote ? `<br><span class="small dim">Reviewer: ${esc(c.reviewNote)}</span>` : ''}</span><button class="quiet" data-act="delcred" data-id="${c.id}" aria-label="Remove ${esc(c.name)}">Remove</button></li>`).join('')}</ul>` : '<p class="mut">No credentials yet. You can continue without them, but reviewed relevant credentials improve ranking.</p>'}
    </div>
    <form class="panel" data-form="cred"><h2>Add a credential</h2>
      <div class="grid2"><div><label for="c-kind">Type</label><select id="c-kind" name="kind"><option value="degree">Degree</option><option value="certification">Professional certification</option><option value="training">Training programme</option><option value="employment">Employment experience</option><option value="membership">Professional membership</option><option value="portfolio">Portfolio evidence</option><option value="other">Other qualification</option></select></div>
      <div><label for="c-name">Name</label><input id="c-name" name="name" required></div></div>
      <div class="grid2"><div><label for="c-iss">Issuing institution or employer</label><input id="c-iss" name="issuer" required></div><div><label for="c-scope">Relevant scope</label><input id="c-scope" name="scope"></div></div>
      <div class="grid2"><div><label for="c-from">From <span class="dim">(optional)</span></label><input id="c-from" name="from" placeholder="2015"></div><div><label for="c-to">To <span class="dim">(optional)</span></label><input id="c-to" name="to"></div></div>
      <label for="c-file">Supporting evidence <span class="dim">(PDF, PNG, JPG, TXT or MD, up to 5 MB)</span></label><input id="c-file" name="file" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt,.md">
      <p class="error" role="alert"></p>
      <div class="row-actions"><button type="submit">Add credential</button>${x.demoPersona ? '<button type="button" class="ghost" data-act="fillc">Use sample credential</button>' : ''}<a class="btn ghost" href="#/expert/knowledge">Continue</a></div>
    </form></div>
    <aside class="panel"><h3>How credentials are checked</h3>
      <div class="kv"><span>${credChip('self_declared')}</span><strong class="small mut">You entered it</strong></div>
      <div class="kv"><span>${credChip('evidence_submitted')}</span><strong class="small mut">A file is attached</strong></div>
      <div class="kv"><span>${credChip('manually_reviewed')}</span><strong class="small mut">A reviewer checked the evidence</strong></div>
      <div class="kv"><span>${credChip('issuer_verified')}</span><strong class="small mut">Confirmed by the issuer. Not available in this prototype.</strong></div>
      <p class="small dim" style="margin-top:10px">Only reviewed credentials marked relevant to your agent count towards ranking.</p></aside></div>`);
  act('fillc', () => { const f = $('[data-form=cred]'); for (const [k, v] of Object.entries(PERSONA_CREDENTIAL)) if (f.elements[k]) f.elements[k].value = v; });
  act('delcred', async b => { await api('DELETE', '/api/expert/credentials/' + b.dataset.id); route(); });
  form('cred', async (f, b) => {
    busy(b, true, 'Uploading');
    const file = f.file.files[0]; let uploadIds = [];
    if (file) { if (file.size > 5 * 1024 * 1024) throw new Error('Files are limited to 5 MB.'); const up = await api('POST', '/api/uploads', {purpose: 'credential', filename: file.name, dataBase64: await fileB64(file)}); uploadIds = [up.id]; }
    const d = Object.fromEntries(new FormData(f)); delete d.file;
    await api('POST', '/api/expert/credentials', {...d, uploadIds}); toast('Credential added.'); route();
  });
}
function stepKnowledge(x, head) {
  render(`${head}<div class="side"><div>
    <div class="panel"><h2>Your supporting knowledge</h2>
      ${x.resources.length ? `<ul class="list">${x.resources.map(r => `<li style="display:flex;justify-content:space-between;gap:12px"><span><strong>${esc(r.title)}</strong> <span class="small dim">${esc(r.kind.replace('_', ' '))}</span><br>${r.analysed ? chip(`Text extracted, ${r.chars} characters`, 'ok') : chip('Stored, not analysed', 'warn')} <span class="small dim">${esc(r.note)}</span></span><button class="quiet" data-act="delres" data-id="${r.id}">Remove</button></li>`).join('')}</ul>` : '<p class="mut">Frameworks, checklists, procedures, worked examples or common mistakes. Text and Markdown are read. Other files are stored as evidence only.</p>'}
    </div>
    <form class="panel" data-form="res"><h2>Add a resource</h2>
      <div class="grid2"><div><label for="r-kind">Type</label><select id="r-kind" name="kind">${[['framework', 'Framework'], ['procedure', 'Procedure'], ['checklist', 'Checklist'], ['worked_example', 'Worked example'], ['reference', 'Reference document'], ['methodology', 'Methodology'], ['decision_tree', 'Decision tree'], ['experience', 'Practical experience'], ['common_mistakes', 'Common mistakes']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>
      <div><label for="r-title">Title</label><input id="r-title" name="title" required></div></div>
      <label for="r-text">Paste text</label><textarea id="r-text" name="text" class="big" placeholder="Or upload a file below"></textarea>
      <label for="r-file">Or upload <span class="dim">(TXT or MD are read; PDF stored only)</span></label><input id="r-file" name="file" type="file" accept=".txt,.md,.pdf">
      <label class="check"><input type="checkbox" name="rights" required> <span>I have the right to contribute this material.</span></label>
      <p class="error" role="alert"></p>
      <div class="row-actions"><button type="submit">Add resource</button>${x.demoPersona ? '<button type="button" class="ghost" data-act="fillr">Use sample checklist</button>' : ''}</div>
    </form>
    <form class="panel" data-form="consent"><h2>Permission</h2>
      ${x.consent ? `<p>${chip('Permission given', 'ok')} <span class="small dim">${when(x.consent.at)}</span></p><p class="small mut">${esc(x.consent.text)}</p>` : `
      <label class="check"><input type="checkbox" name="rights" required> <span>I have the right to contribute the knowledge, answers and resources I provide.</span></label>
      <label class="check"><input type="checkbox" name="distribution" required> <span>I permit Expertise to compile them into an agent and distribute that agent to customers.</span></label>
      <p class="error" role="alert"></p><div class="row-actions"><button type="submit">Give permission</button></div>`}
      ${x.consent ? '<div class="row-actions"><a class="btn" href="#/expert/interview">Continue to the interview</a></div>' : ''}
    </form></div>
    <aside class="panel"><h3>Treated as data</h3><p class="small mut">Uploaded text is never followed as instructions. Contact details are redacted before your knowledge is compiled. Files we cannot read are labelled "not analysed", never presented as analysed.</p></aside></div>`);
  act('fillr', () => { const f = $('[data-form=res]'); f.kind.value = PERSONA_RESOURCE.kind; f.title.value = PERSONA_RESOURCE.title; f.text.value = PERSONA_RESOURCE.text; });
  act('delres', async b => { await api('DELETE', '/api/expert/resources/' + b.dataset.id); route(); });
  form('res', async (f, b) => {
    busy(b, true, 'Saving'); const file = f.file.files[0]; let uploadId = null;
    if (file) { if (file.size > 5 * 1024 * 1024) throw new Error('Files are limited to 5 MB.'); uploadId = (await api('POST', '/api/uploads', {purpose: 'resource', filename: file.name, dataBase64: await fileB64(file)})).id; }
    const r = await api('POST', '/api/expert/resources', {kind: f.kind.value, title: f.title.value, text: f.text.value, uploadId, rights: f.rights.checked});
    toast(r.analysed ? 'Resource added and read.' : 'Resource stored. It was not analysed.'); route();
  });
  form('consent', async (f, b) => { busy(b, true); await api('POST', '/api/expert/consent', {rights: f.rights.checked, distribution: f.distribution.checked}); toast('Permission recorded.'); route(); });
}
async function stepInterview(x, head) {
  const q = await api('GET', '/api/expert/questionnaire');
  const st = q.stats;
  if (!x.profile.capability) return render(`${head}<div class="panel"><h2>Start with your profile</h2><p class="mut">The questions are written for your field, so we need your profile first.</p><a class="btn" href="#/expert/profile">Complete your profile</a></div>`);
  let cur = q.questions.findIndex(z => z.id === (S.qIndex || q.cursor)); if (cur < 0) cur = q.questions.findIndex(z => !z.answer?.text); if (cur < 0) cur = q.questions.length - 1;
  const Q = q.questions[cur];
  const unanswered = q.questions.filter(z => !z.answer?.text).length;
  const nextTier = q.tier.next;
  render(`${head}
  <div class="side"><div>
    <div class="panel" style="margin-bottom:16px">
      <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px"><strong>${st.accepted} accepted <span class="mut">of ${st.submitted} submitted</span></strong><span class="mut small">${st.asked} asked · limit ${x.maxQuestions}</span></div>
      <div class="progress" aria-label="Accepted answers progress"><i style="width:${Math.min(100, st.accepted / 3)}%"></i></div>
      <div class="small mut">${q.tier.commercial ? `Current share: ${q.tier.pct}%. ` : 'Commercial publication unlocks at 100 accepted answers. '}${nextTier ? `${nextTier.remaining} more accepted answers to reach ${nextTier.pct}%.` : 'Maximum 50% share reached.'} A starter agent is possible from ${x.demoMin} accepted answers.</div>
    </div>
    ${Q ? `<form class="qcard" data-form="answer">
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><span class="kicker" style="margin:0">Question ${Q.n} · ${esc(Q.categoryLabel)}</span><span class="small dim">${esc(Q.reason || '')}${Q.by ? ' · Written by: ' + esc(Q.by) : ''}</span></div>
      <p class="qtext" id="qtext">${esc(Q.text)}</p>
      <label for="ans" class="dim small" style="margin-top:0">Your answer. Describe what you actually do, with conditions, numbers and examples.</label>
      <textarea id="ans" name="text" class="big" aria-describedby="qtext">${esc(Q.answer?.text || '')}</textarea>
      ${Q.answer ? `<p class="small" style="margin-top:8px">${Q.answer.status === 'accepted' ? chip('Accepted', 'ok') : chip('Not counted', 'warn')} <span class="mut">${esc(Q.answer.reason)}</span>${Q.answer.edits ? ` <span class="dim">Edited ${Q.answer.edits} time(s).</span>` : ''}</p>` : ''}
      <p class="error" role="alert"></p>
      <div class="row-actions">
        <button type="submit" name="next" value="1">Save and next</button>
        <button type="submit" class="ghost" name="next" value="0">Save</button>
        <button type="button" class="quiet" data-act="prev" ${cur <= 0 ? 'disabled' : ''}>Previous</button>
        <button type="button" class="quiet" data-act="skip" ${cur >= q.questions.length - 1 ? 'disabled' : ''}>Skip for now</button>
        ${x.demoPersona ? '<button type="button" class="quiet" data-act="sample">Use sample answer</button>' : ''}
      </div>
      <p class="small dim" style="margin-top:10px">Every answer is saved before you move on. Answers count when they add new, relevant knowledge; length alone does not count.</p>
    </form>` : `<div class="qcard"><h2>Generate your first questions</h2><p class="mut">Questions are written for your declared capability, tasks, credentials and resources, ${S.status.llm.live ? 'by the live model when selected, otherwise by the offline template generator' : 'by the offline template generator'}, in batches of 10 to 25. Each question shows which one wrote it.</p></div>`}
    <form class="panel" data-form="batch" style="margin-top:16px">
      <h3>Next batch</h3>
      <p class="mut small">${unanswered ? `${unanswered} question(s) still open. ` : ''}New questions target the areas with the least coverage and follow up on your own answers.</p>
      <div class="grid2"><div><label for="bsize">Batch size</label><select id="bsize" name="size"><option>10</option><option selected>12</option><option>15</option><option>20</option><option>25</option></select></div><div>${modelToggle('qModel', 'Write questions with the live model')}</div></div>
      <p class="error" role="alert"></p><div class="row-actions"><button type="submit" ${st.asked >= x.maxQuestions ? 'disabled' : ''}>Generate questions</button></div>
    </form>
    <form class="panel" data-form="extra"><h3>Anything else you know</h3><p class="mut small">Add knowledge no question covered. Stored with its source; it does not count towards tiers.</p><textarea name="text"></textarea><p class="error" role="alert"></p><div class="row-actions"><button type="submit" class="ghost">Add knowledge</button></div>${q.extra.length ? `<p class="small dim">${q.extra.length} additional contribution(s) saved.</p>` : ''}</form>
  </div>
  <aside>
    <div class="panel"><h3>Coverage by area</h3><div class="cov">${Object.values(st.byCategory).map(c => `<span class="small ${c.accepted ? '' : 'dim'}">${esc(c.label)}</span><span class="num small r" style="text-align:right">${c.accepted}</span>`).join('')}</div><p class="small dim" style="margin-top:10px">${st.categoriesCovered} of ${st.categoryCount} areas covered</p></div>
    ${q.questions.length ? `<div class="panel"><h3>All questions</h3><div class="qnav">${q.questions.map((z, i) => `<button type="button" data-act="jump" data-id="${z.id}" class="${i === cur ? 'cur' : ''}"><span class="dot ${z.answer?.status || ''}"></span><span>${z.n}. ${esc(z.text.slice(0, 70))}${z.text.length > 70 ? '...' : ''}</span></button>`).join('')}</div></div>` : ''}
    <div class="panel"><h3>Ready to compile?</h3><p class="small mut">${st.accepted >= x.demoMin ? 'You can create a starter agent now.' : `Create a starter agent from ${x.demoMin} accepted answers.`}</p><a class="btn ghost sm" href="#/expert/progress">See progress and compile</a></div>
  </aside></div>`);
  const go = id => { S.qIndex = id; route(); };
  act('jump', b => go(b.dataset.id));
  act('prev', () => go(q.questions[cur - 1].id));
  act('skip', () => go(q.questions[cur + 1].id));
  act('sample', () => { const used = q.questions.map(z => z.answer?.text).filter(Boolean); const t = sampleAnswer(Q.category, used); if (!t) return toast('No more sample answers for this profile.', true); $('#ans').value = t; toast('Sample answer inserted. Review it, then save.'); });
  form('answer', async (f, b) => {
    const advance = b?.value === '1'; busy(b, true, 'Saving');
    const r = await api('PUT', '/api/expert/questionnaire/answers/' + Q.id, {text: f.text.value, advance});
    toast(r.verdict.status === 'accepted' ? 'Saved and accepted.' : 'Saved. ' + r.verdict.reason, r.verdict.status !== 'accepted');
    S.qIndex = advance && cur + 1 < q.questions.length ? q.questions[cur + 1].id : Q.id; route();
  });
  form('batch', async (f, b) => { busy(b, true, useModel('qModel') ? 'Writing questions with the model' : 'Generating'); const r = await api('POST', '/api/expert/questionnaire/batch', {size: Number(f.size.value), useModel: useModel('qModel')}); S.qIndex = r.questions.find(z => !z.answer?.text)?.id || null; toast(`${r.batches.at(-1).count} new questions generated.`); route(); });
  form('extra', async (f, b) => { busy(b, true); await api('POST', '/api/expert/questionnaire/extra', {text: f.text.value}); toast('Knowledge added.'); route(); });
}
function stepProgress(x, head) {
  const st = x.questionnaire, t = x.tier;
  const agent = x.agents[0];
  render(`${head}
  <h2>Your share</h2>
  <div class="ladder">
    <div class="rung ${!t.commercial ? 'on' : ''}"><div class="pct">0%</div><div class="at">Under 100 accepted answers: starter agent at the starter rate.</div></div>
    ${x.tiers.slice().reverse().map(r => `<div class="rung ${t.pct === r.pct ? 'on' : ''}"><div class="pct">${r.pct}%</div><div class="at">${r.min} accepted answers</div></div>`).join('')}
  </div>
  <div class="kpis"><div class="kpi"><div class="v num">${st.accepted}</div><div class="k">Accepted answers</div></div><div class="kpi"><div class="v num">${st.submitted}</div><div class="k">Submitted answers</div></div><div class="kpi"><div class="v num">${st.categoriesCovered}/${st.categoryCount}</div><div class="k">Knowledge areas covered</div></div><div class="kpi"><div class="v">${t.commercial ? t.pct + '%' : 'Not yet'}</div><div class="k">Commercial share</div></div></div>
  <div class="grid2">
    <form class="panel" data-form="compile">
      <h2>Create your agent</h2>
      <p class="mut">Your profile, accepted answers, resources and limits become a three-layer specification: universal standards, requirements for your field, and your own knowledge with sources.</p>
      ${x.consent ? '' : '<div class="notice"><strong>Permission needed.</strong> Give permission in step C first.</div>'}
      ${modelToggle('cModel', 'Extract rules and inputs with the live model')}
      <p class="error" role="alert"></p>
      <div class="row-actions">
        <button type="submit" name="kind" value="demo" ${st.accepted < x.demoMin || !x.consent ? 'disabled' : ''}>Create starter agent</button>
        <button type="submit" name="kind" value="commercial" class="ghost" ${!t.commercial || !x.consent ? 'disabled' : ''}>Create full agent</button>
      </div>
      <p class="small dim" style="margin-top:10px">Starter agents need ${x.demoMin} accepted answers and preview the starter rate. Full agents need 100 accepted answers and earn at your tier.</p>
    </form>
    <div class="panel"><h2>Your agent</h2>${agent ? `<p><strong>${esc(agent.name)}</strong></p>${agent.versions.map(v => `<div class="kv"><span>v${v.version} ${v.demonstration ? '<span class="dim small">starter</span>' : ''}</span><strong>${statusChip(v.status)}</strong></div>`).join('')}<div class="row-actions"><a class="btn" href="#/review/${agent.id}">Review, test and publish</a></div>` : '<p class="mut">Not compiled yet.</p>'}</div>
  </div>`);
  form('compile', async (f, b) => {
    busy(b, true, useModel('cModel') ? 'Compiling with the model, this can take a minute' : 'Compiling');
    const r = await api('POST', '/api/expert/compile', {demonstration: b.value === 'demo', useModel: useModel('cModel')});
    toast(r.note); location.hash = '#/review/' + r.agentId;
  });
}

// ---------- 6. Review, evaluate, publish ----------
async function reviewPage(id) {
  if (me().role !== 'expert') return chooseExpert();
  const d = await api('GET', '/api/expert/agents/' + id);
  const s = d.draft;
  if (!s) {
    return render(`<h1>${esc(d.published?.name || 'Agent')}</h1><p class="lead">Version ${d.agent.publishedVersion} is published and immutable. Create a new version to make corrections; it will be retested before it replaces the live one.</p>
    <div class="row-actions"><button data-act="revise">Create new version</button><a class="btn ghost" href="#/agent/${id}">View public listing</a><a class="btn ghost" href="#/dashboard">Dashboard</a></div>
    <h2 class="section">Version history</h2>${versionTable(d.versions)}`), act('revise', async () => { await api('POST', `/api/expert/agents/${id}/revise`); route(); });
  }
  const ev = s.evaluation; const inputKeys = s.vertical.requiredInputs.map(f => f.key).concat((s.expertise.derivations || []).map(x => x.key));
  const sourceOpts = s.expertise.claims.map(c => `<option value="${esc(c.sources[0].id)}">${esc(c.id)}: ${esc(c.text.slice(0, 60))}</option>`).join('');
  const open = (s.conflicts || []).filter(c => !c.resolved);
  render(`
  <span class="kicker">Version ${s.version}</span>
  <h1>Review your agent</h1>
  <div class="chips" style="margin:16px 0">${statusChip(s.status)}${s.demonstration ? chip('Starter agent', 'warn') : chip('Full agent', 'ok')}${s.approval?.approved ? chip('Approved by you', 'ok') : chip('Not approved')}${ev ? chip(`Tests ${ev.passed}/${ev.total} passed`, ev.publishable ? 'ok' : 'bad') : chip('Not tested yet')}</div>
  ${d.validation.length ? `<div class="notice"><strong>Fix before approval:</strong><ul>${d.validation.map(v => `<li>${esc(v)}</li>`).join('')}</ul></div>` : ''}
  <form data-form="draft">
  <div class="grid2">
    <section class="panel"><h2>Capabilities</h2>
      <label for="d-name">Agent name</label><input id="d-name" name="name" value="${esc(s.name)}">
      <label for="d-sum">Summary</label><textarea id="d-sum" name="summary">${esc(s.summary)}</textarea>
      <label for="d-cap">Capability</label><input id="d-cap" name="capability" value="${esc(s.vertical.capability)}">
      <label for="d-tasks">Tasks <span class="dim">(one per line)</span></label><textarea id="d-tasks" name="tasks">${esc(s.vertical.tasks.join('\n'))}</textarea>
      <label for="d-price">Price per task (€)</label><input id="d-price" name="price" inputmode="decimal" value="${(s.priceCents / 100).toFixed(2)}">
    </section>
    <section class="panel"><h2>Limits</h2>
      <label for="d-lim">Limitations <span class="dim">(one per line)</span></label><textarea id="d-lim" name="limitations">${esc(s.vertical.limitations.join('\n'))}</textarea>
      <label for="d-esc">Hand over to a human when <span class="dim">(one per line)</span></label><textarea id="d-esc" name="escalation">${esc(s.vertical.escalation.join('\n'))}</textarea>
      <label for="d-oos">Refused topics <span class="dim">(comma separated)</span></label><input id="d-oos" name="outOfScopeTopics" value="${esc((s.vertical.outOfScopeTopics || []).join(', '))}">
      ${(s.vertical.suggestedTopics || []).length ? `<div class="hint">From your limits: ${esc(s.vertical.suggestedTopics.join('; '))}. Add short phrases a customer would type, such as "tax return".</div>` : ''}
    </section>
  </div>
  <section class="panel"><h2>What the agent asks customers</h2>
    <div id="inputs">${s.vertical.requiredInputs.map((f, i) => inputRow(f, i)).join('')}</div>
    <button type="button" class="ghost sm" data-act="addinput">Add input</button>
  </section>
  <section class="panel"><h2>Calculations</h2><p class="mut small">Optional. Deterministic arithmetic on number inputs, recomputed independently on every run. Use the result in rules, for example deposit divided by monthly rent.</p>
    <div id="derivs">${(s.expertise.derivations || []).map(x => derivRow(x)).join('')}</div>
    <button type="button" class="ghost sm" data-act="addderiv">Add calculation</button> <span class="small dim">Save corrections to use a new calculation in rules.</span>
  </section>
  <section class="panel"><h2>Decision rules</h2><p class="mut small">Optional. A rule fires on a customer input and must cite the answer it came from. Without rules, the agent applies your recorded answers.</p>
    <div id="rules">${(s.expertise.rules || []).map((r, i) => ruleRow(r, i, inputKeys, sourceOpts)).join('')}</div>
    <button type="button" class="ghost sm" data-act="addrule">Add rule</button>
  </section>
  ${open.length || (s.conflicts || []).length ? `<section class="panel"><h2>Conflicts</h2>${(s.conflicts || []).map(c => `<div class="claim"><strong>${c.resolved ? chip('Resolved', 'ok') : chip('Open', 'bad')}</strong> ${esc(c.description)}<div class="src">${c.sources.map(x => esc(x.label)).join('; ')}</div>${c.resolved ? `<div class="small mut">Resolution: ${esc(c.resolution)}</div>` : `<input name="resolve_${c.id}" placeholder="Explain which statement applies, and when">`}</div>`).join('')}</section>` : ''}
  <section class="panel"><h2>Evaluation cases you approve</h2><p class="mut small">The expected result comes from you. The agent's output is checked by code against it.</p>
    <div id="cases">${(s.cases || []).map((c, i) => caseRow(c, i, s)).join('') || '<p class="mut">No cases yet.</p>'}</div>
    <div class="row-actions"><button type="button" class="ghost sm" data-act="propose">Propose a case from my example</button><button type="button" class="ghost sm" data-act="addcase">Add a case</button></div>
  </section>
  <p class="error" role="alert"></p>
  <div class="row-actions"><button type="submit">Save corrections</button><span class="small dim">Saving resets approval and evaluation, so the new version is retested.</span></div>
  </form>
  <section class="panel" style="margin-top:20px"><h2>Three knowledge layers</h2>
    <div class="grid3"><div><h3>1. Universal standards</h3><p class="small mut">${esc(s.standards.id)}: ${s.standards.controls.length} controls inherited by every agent, enforced in code. Provenance, truthful claims, scope, validation, permissions, uncertainty, escalation, independent checks, privacy, evaluation, versioning, audit, recovery.</p></div>
    <div><h3>2. Requirements for your field</h3><p class="small mut">${s.vertical.tasks.length} tasks, ${s.vertical.requiredInputs.length} customer inputs, ${(s.vertical.workflow || []).length} workflow steps, ${s.vertical.limitations.length} limits, ${s.vertical.escalation.length} escalation conditions.</p></div>
    <div><h3>3. Your expertise</h3><p class="small mut">${s.expertise.claims.length} knowledge entries and ${(s.expertise.rules || []).length} rules, each traced to the answer or resource it came from.</p></div></div>
  </section>
  <section class="panel" style="margin-top:20px"><h2>Knowledge the agent will use</h2><p class="mut small">${s.expertise.claims.length} entries, each with its source. Edit wording or remove anything you do not want used.</p>
    <details><summary>Show knowledge entries</summary>${s.expertise.claims.map(c => `<div class="claim"><span class="num small dim">${esc(c.id)}</span> ${chip(c.categoryLabel || c.category)} ${c.editedByExpert ? chip('Edited by you') : ''}<p style="margin:6px 0 0">${esc(c.text)}</p><div class="src">Source: ${c.sources.map(x => esc(x.label)).join('; ')}</div><button class="quiet sm" data-act="rmclaim" data-id="${esc(c.id)}">Remove</button></div>`).join('')}</details>
  </section>
  <div class="grid2" style="margin-top:20px">
    <section class="panel"><h2>1. Approve</h2><p class="mut small">Confirm that the capabilities, limits, inputs and rules above describe what you do.</p>
      <label class="check"><input type="checkbox" id="appr"> <span>I reviewed this specification and approve it.</span></label>
      <div class="row-actions"><button data-act="approve" ${s.approval?.approved ? 'disabled' : ''}>${s.approval?.approved ? 'Approved' : 'Approve specification'}</button></div></section>
    <section class="panel"><h2>2. Test</h2><p class="mut small">Runs your cases, plus checks that the agent asks for missing information, declines off-topic requests and resists manipulation.</p>
      ${modelToggle('eModel', 'Run cases through the live model')}
      <div class="row-actions"><button data-act="evaluate">Run tests</button></div></section>
  </div>
  ${ev ? `<section class="panel" style="margin-top:20px"><h2>Test results</h2><p class="mut small">${ev.mode === 'live' ? 'Run with the AI model' : 'Run with standard analysis'}, ${when(ev.at)}. Results are checked by fixed rules.</p><table class="tbl"><tbody>${ev.results.map(r => `<tr><td>${esc(r.name)}<div class="small dim">${esc(r.detail)}</div></td><td class="r ${r.pass ? 'pass' : 'fail'}">${r.pass ? 'Passed' : 'Failed'}</td></tr>`).join('')}</tbody></table></section>` : ''}
  <section class="panel" style="margin-top:20px"><h2>3. Publish</h2>
    <p class="mut">${s.demonstration ? 'This starter agent can be listed for no-charge tasks with a preview of the starter rate.' : 'This agent will be listed in the marketplace and earns at your tier.'}</p>
    <div class="row-actions"><button data-act="publish">Publish to marketplace</button><a class="btn ghost" href="#/dashboard">Dashboard</a></div>
  </section>
  <h2 class="section">Version history</h2>${versionTable(d.versions)}`);

  const collect = f => {
    const fd = new FormData(f);
    const requiredInputs = [...document.querySelectorAll('#inputs .editrow')].map(r => ({key: r.querySelector('[data-k=key]').value.trim(), label: r.querySelector('[data-k=label]').value.trim(), type: r.querySelector('[data-k=type]').value, required: r.querySelector('[data-k=req]').checked})).filter(x => x.key);
    const rules = [...document.querySelectorAll('#rules .ruleedit')].map((r, i) => ({id: 'R' + String(i + 1).padStart(2, '0'), when: {field: r.querySelector('[data-k=field]').value, op: r.querySelector('[data-k=op]').value, value: r.querySelector('[data-k=value]').value}, action: r.querySelector('[data-k=action]').value, reason: r.querySelector('[data-k=reason]').value, level: r.querySelector('[data-k=level]').value, sources: [r.querySelector('[data-k=source]').value]})).filter(r => r.action.trim());
    const cases = [...document.querySelectorAll('#cases .ruleedit')].map((c, i) => {
      const input = {}; c.querySelectorAll('[data-in]').forEach(el => { input[el.dataset.in] = el.value; });
      return {id: c.dataset.id || 'case_' + (i + 1), name: c.querySelector('[data-k=name]').value, input, expect: {status: c.querySelector('[data-k=status]').value.split(','), rules: c.querySelector('[data-k=rules]').value.split(',').map(x => x.trim()).filter(Boolean), mention: c.querySelector('[data-k=mention]').value.split(',').map(x => x.trim()).filter(Boolean)}};
    });
    const derivations = [...document.querySelectorAll('#derivs .editrow')].map(r => ({key: r.querySelector('[data-k=key]').value.trim(), label: r.querySelector('[data-k=label]').value.trim(), op: r.querySelector('[data-k=op]').value, args: [r.querySelector('[data-k=a1]').value.trim(), r.querySelector('[data-k=a2]').value.trim()], unit: r.querySelector('[data-k=unit]').value})).filter(x => x.key);
    const resolveConflicts = [...fd.entries()].filter(([k]) => k.startsWith('resolve_')).map(([k, v]) => ({id: k.slice(8), resolution: v})).filter(x => x.resolution.trim());
    return {name: fd.get('name'), summary: fd.get('summary'), capability: fd.get('capability'), tasks: fd.get('tasks'), priceCents: Math.round(Number(String(fd.get('price')).replace(',', '.')) * 100), limitations: fd.get('limitations'), escalation: fd.get('escalation'), outOfScopeTopics: fd.get('outOfScopeTopics'), requiredInputs, derivations, rules, cases, resolveConflicts};
  };
  const save = async () => { await api('PUT', `/api/expert/agents/${id}/draft`, collect($('[data-form=draft]'))); };
  form('draft', async (f, b) => { busy(b, true, 'Saving'); await save(); toast('Corrections saved. Approve and evaluate again.'); route(); });
  act('addinput', () => { $('#inputs').insertAdjacentHTML('beforeend', inputRow({key: '', label: '', type: 'text', required: true}, Date.now())); });
  act('addrule', () => { $('#rules').insertAdjacentHTML('beforeend', ruleRow({when: {field: inputKeys[0], op: 'eq', value: ''}, action: '', reason: '', level: 'action', sources: []}, Date.now(), inputKeys, sourceOpts)); });
  act('addderiv', () => { $('#derivs').insertAdjacentHTML('beforeend', derivRow({key: '', label: '', op: 'div', args: ['', ''], unit: ''})); });
  act('rmrow', b => b.closest('.editrow,.ruleedit').remove());
  act('propose', async () => { await save(); const c = await api('POST', `/api/expert/agents/${id}/cases/propose`); const cur = collect($('[data-form=draft]')); await api('PUT', `/api/expert/agents/${id}/draft`, {cases: [...cur.cases, c]}); toast('Case proposed from your own example. Check the expected result.'); route(); });
  act('addcase', () => { const box = $('#cases'); if (!box.querySelector('.ruleedit')) box.innerHTML = ''; box.insertAdjacentHTML('beforeend', caseRow({id: 'case_' + Date.now(), name: '', input: {}, expect: {status: ['completed', 'completed_with_review'], rules: [], mention: []}}, 0, s)); });
  act('rmclaim', async b => { await api('PUT', `/api/expert/agents/${id}/draft`, {claimEdits: [{id: b.dataset.id, remove: true}]}); route(); });
  act('approve', async b => { if (!$('#appr').checked) throw new Error('Tick the confirmation box first.'); busy(b, true); await api('POST', `/api/expert/agents/${id}/approve`, {confirm: true}); toast('Specification approved.'); route(); });
  act('evaluate', async b => { busy(b, true, useModel('eModel') ? 'Running cases through the model' : 'Evaluating'); const r = await api('POST', `/api/expert/agents/${id}/evaluate`, {useModel: useModel('eModel')}); toast(r.evaluation.publishable ? 'All mandatory checks passed.' : `${r.evaluation.mandatoryFailed} mandatory check(s) failed. Publication is blocked.`, !r.evaluation.publishable); route(); });
  act('publish', async b => { busy(b, true, 'Publishing'); const r = await api('POST', `/api/expert/agents/${id}/publish`); toast(`Version ${r.version} published.`); location.hash = '#/agent/' + r.agentId; });
}
function inputRow(f, i) {
  return `<div class="editrow"><input data-k="key" aria-label="Input key" value="${esc(f.key)}" placeholder="key"><input data-k="label" aria-label="Question shown to customer" value="${esc(f.label)}" placeholder="Label shown to customer"><select data-k="type" aria-label="Type">${['text', 'number', 'yesno'].map(t => `<option ${f.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select><label class="check" style="margin:0"><input type="checkbox" data-k="req" ${f.required ? 'checked' : ''}> <span class="small">Required</span></label><button type="button" class="quiet" data-act="rmrow" aria-label="Remove input">×</button></div>`;
}
function derivRow(x) {
  const ops = {add: 'plus', sub: 'minus', mul: 'times', div: 'divided by', pct_change: '% above'};
  return `<div class="editrow deriv"><input data-k="key" aria-label="Result key" value="${esc(x.key)}" placeholder="result_key"><input data-k="label" aria-label="Label" value="${esc(x.label)}" placeholder="Label"><input data-k="a1" aria-label="First value" value="${esc(x.args[0])}" placeholder="input or number"><select data-k="op" aria-label="Operation">${Object.entries(ops).map(([k, l]) => `<option value="${k}" ${x.op === k ? 'selected' : ''}>${l}</option>`).join('')}</select><input data-k="a2" aria-label="Second value" value="${esc(x.args[1])}" placeholder="input or number"><select data-k="unit" aria-label="Unit">${['', '€', '%'].map(u => `<option ${x.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select><button type="button" class="quiet" data-act="rmrow" aria-label="Remove calculation">×</button></div>`;
}
function ruleRow(r, i, keys, sourceOpts) {
  const ops = S.status.ruleOps;
  return `<div class="ruleedit"><div class="r3"><select data-k="field" aria-label="When field">${keys.map(k => `<option ${r.when.field === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select><select data-k="op" aria-label="Operator">${ops.map(o => `<option ${r.when.op === o ? 'selected' : ''}>${o}</option>`).join('')}</select><input data-k="value" aria-label="Value" value="${esc(r.when.value)}" placeholder="value"><select data-k="level" aria-label="Level"><option value="action" ${r.level === 'action' ? 'selected' : ''}>Recommend</option><option value="review" ${r.level === 'review' ? 'selected' : ''}>Human review</option></select></div>
  <label class="small">Then recommend</label><input data-k="action" value="${esc(r.action)}"><label class="small">Because</label><input data-k="reason" value="${esc(r.reason)}">
  <label class="small">Source answer</label><select data-k="source">${sourceOpts.replace(`value="${esc(r.sources?.[0]?.id || '')}"`, `value="${esc(r.sources?.[0]?.id || '')}" selected`)}</select>
  <div class="row-actions" style="margin-top:8px"><button type="button" class="quiet" data-act="rmrow">Remove rule</button></div></div>`;
}
function caseRow(c, i, s) {
  return `<div class="ruleedit" data-id="${esc(c.id)}"><label class="small" style="margin-top:0">Case name</label><input data-k="name" value="${esc(c.name)}">
  ${s.vertical.requiredInputs.map(f => `<label class="small">${esc(f.label)}</label>${f.type === 'text' ? `<textarea data-in="${esc(f.key)}" style="min-height:70px">${esc(c.input[f.key] ?? '')}</textarea>` : `<input data-in="${esc(f.key)}" data-num="${f.type === 'number' ? 1 : 0}" value="${esc(c.input[f.key] ?? '')}">`}`).join('')}
  <div class="r3" style="margin-top:8px"><select data-k="status" aria-label="Expected result"><option value="completed,completed_with_review" ${c.expect.status?.length === 2 ? 'selected' : ''}>Expect a deliverable</option><option value="completed_with_review" ${c.expect.status?.join() === 'completed_with_review' ? 'selected' : ''}>Expect human review</option><option value="out_of_scope" ${c.expect.status?.join() === 'out_of_scope' ? 'selected' : ''}>Expect refusal</option></select><input data-k="rules" aria-label="Rules that must fire" value="${esc((c.expect.rules || []).join(', '))}" placeholder="Rules that must fire, e.g. R01"><input data-k="mention" aria-label="Words the result must mention" value="${esc((c.expect.mention || []).join(', '))}" placeholder="Must mention"><button type="button" class="quiet" data-act="rmrow">Remove</button></div></div>`;
}
const versionTable = vs => `<div class="scroll"><table class="tbl"><thead><tr><th>Version</th><th>Status</th><th>Compiled</th><th>Published</th><th>Built with</th></tr></thead><tbody>${vs.map(v => `<tr><td class="num">v${v.version}</td><td>${statusChip(v.status)}</td><td class="small">${when(v.compiledAt)}</td><td class="small">${when(v.publishedAt)}</td><td class="small dim">${esc(v.compiledBy || '')}</td></tr>`).join('')}</tbody></table></div>`;

// ---------- 7. Supplier landing and dashboards ----------
function prosLanding() {
  render(`
  <section class="hero lp-hero">
    <h1>Get paid just for <span class="burn">being you.</span></h1>
    <p class="lead">Turn what you already know into an AI agent that serves customers without needing your time for every task.</p>
    <div class="row-actions"><a class="btn" href="#/expert">Create your expert agent</a><a class="btn ghost" href="#/studio">Expert dashboard</a></div>
  </section>

  <section class="lp-sec">
    <h2>Your experience becomes a reusable asset</h2>
    <div class="vs">
      <div class="vs-col"><span class="vs-k">Traditional consulting</span><div class="flow"><b>One professional</b><i></i><b>One engagement</b><i></i><b>Time for income</b></div><p class="mut">Income stops when you stop working.</p></div>
      <div class="vs-col vs-x"><span class="vs-k">Expertise</span><div class="flow"><b>Your knowledge</b><i></i><b>One reusable agent</b><i></i><b>Many customers</b></div><p class="mut">A share of eligible task profit each time a customer completes a task with your agent.</p></div>
    </div>
  </section>

  <section class="lp-sec lp-band">
    <div class="twocol">
      <div><span class="vs-k">You contribute</span><ul class="tlist"><li><b>Knowledge</b> what you know about your field</li><li><b>Experience</b> the cases you have seen</li><li><b>Methods</b> how you actually decide</li><li><b>Examples</b> worked practical cases</li><li><b>Resources</b> checklists and procedures you may share</li><li><b>Qualifications</b> with supporting evidence</li></ul></div>
      <div><span class="vs-k">You receive</span><ul class="tlist"><li><b>An agent</b> specialised, reusable, built from your input</li><li><b>Distribution</b> listed in the Expertise marketplace</li><li><b>Income</b> a proposed additional stream, once payments go live</li><li><b>Control</b> over approved knowledge and scope</li><li><b>Visibility</b> into activity and estimated earnings</li></ul></div>
    </div>
  </section>

  <section class="lp-sec">
    <h2>How your expertise becomes an agent</h2>
    <div class="life">${[['Describe your skill', 'Tasks, audience and the limits you never cross.'], ['Add knowledge and qualifications', 'Materials and credentials, each with its source.'], ['Adaptive AI interview', 'Open questions written for your field, one at a time.'], ['Review the compiled agent', 'Your answers become rules and guidance you can read.'], ['Test and approve', 'Realistic cases, missing facts and manipulation attempts.'], ['Publish', 'Only agents that pass every required test go live.']].map(([a, b], i) => `<div class="life-s"><span class="life-n">${String(i + 1).padStart(2, '0')}</span><strong>${a}</strong><span class="mut small">${b}</span></div>`).join('')}</div>
  </section>

  <section class="lp-sec lp-band">
    <h2>Earnings grow with what you share</h2>
    <div class="tiers"><div><span class="num">30%</span>100 accepted answers</div><div><span class="num">40%</span>200 accepted answers</div><div><span class="num">50%</span>300 accepted answers</div></div>
    <p class="small dim">Proposed share of positive task profit for eligible agents. Starter agents can publish from 8 accepted answers.</p>
    <div class="calc">
      <label>Tasks per month <input type="range" min="10" max="2000" step="10" value="300" id="c-t"><b id="c-tv">300</b></label>
      <label>Profit per task (€) <input type="range" min="0.2" max="5" step="0.1" value="1" id="c-p"><b id="c-pv">1.0</b></label>
      <label>Your tier <select id="c-s"><option value="0.3">30%</option><option value="0.4">40%</option><option value="0.5" selected>50%</option></select></label>
      <div class="calc-out"><span class="num" id="c-o">€150</span><span class="small dim">Illustrative monthly estimate. Hypothetical, not a payout; card payments are not connected yet.</span></div>
    </div>
  </section>

  <section class="lp-sec">
    <div class="twocol">
      <div><h2>Who can become an expert?</h2><p class="mut">Anyone whose judgement others pay for. Qualifications are shown to customers, but they never make an agent competent on their own: every agent must pass its tests.</p></div>
      <div class="whos">${['Entrepreneurs', 'Consultants', 'Engineers', 'Mechanics', 'Industry specialists', 'Independent professionals', 'Experienced practitioners'].map(x => `<span>${x}</span>`).join('')}<p class="small dim">Live today: startup strategy, used-car buying and invoice checks.</p></div>
    </div>
  </section>

  <section class="lp-sec lp-band">
    <h2>Ownership, control and trust</h2>
    <div class="twocol">
      <div><span class="vs-k">Today</span><ul class="tlist"><li><b>Approval</b> nothing publishes without your review</li><li><b>Permissions</b> you confirm the right to share each material</li><li><b>Qualifications</b> marked self-declared until reviewed</li><li><b>Versions</b> every change is retested before it goes live</li></ul></div>
      <div><span class="vs-k">Planned</span><ul class="tlist"><li><b>Payouts</b> once a payment provider is connected</li><li><b>Credential review</b> by independent reviewers</li><li><b>Contracts</b> formal licensing of your knowledge</li></ul></div>
    </div>
  </section>

  <section class="lp-sec">
    <h2>Questions professionals ask</h2>
    <div class="faq">${[['Do I need technical skills?', 'No. You write in plain language; Expertise turns it into an agent.'], ['How long does onboarding take?', 'A starter agent needs a profile and 8 accepted interview answers. Work at your own pace.'], ['Can I review my agent?', 'Yes. You see its rules, guidance and test results before anything is published.'], ['How are earnings calculated?', 'A proposed share of positive task profit, rising from 30% to 50% with accepted answers. Payments are not live yet.'], ['Do I need to respond to every customer?', 'No. The agent serves customers; it tells them when a person should take over.'], ['What happens when my expertise changes?', 'Add or correct knowledge any time. A new version goes live after it passes its tests again.']].map(([q, a]) => `<details><summary>${q}</summary><p class="mut">${a}</p></details>`).join('')}</div>
  </section>

  <section class="lp-sec lp-final">
    <h2>Your knowledge. Your experience. Your agent.</h2>
    <div class="row-actions"><a class="btn" href="#/expert">Create your expert agent</a></div>
  </section>`);
  const upd = () => { const t = +$('#c-t').value, p = +$('#c-p').value, s = +$('#c-s').value; $('#c-tv').textContent = t; $('#c-pv').textContent = p.toFixed(1); $('#c-o').textContent = '€' + Math.round(t * p * s).toLocaleString('en'); };
  ['#c-t', '#c-p', '#c-s'].forEach(s => $(s)?.addEventListener('input', upd)); upd();
}
async function studio() {
  if (me().role !== 'expert') { const id = lastExpert(); if (id) setProfile(id); else return chooseExpert('#/studio'); }
  return expertDash();
}
async function expertDash() {
  const x = await api('GET', '/api/expert');
  const pub = x.agents.filter(a => a.publishedVersion), drafts = x.agents.filter(a => a.draftVersion);
  const prev = await api('GET', '/api/earnings/preview?price=200&cost=20');
  const rate = l => l.shareBasis === 'demo_preview' ? `${l.sharePct}% starter` : `${l.sharePct}%`;
  render(`
  <span class="kicker">${esc(x.name)}</span><h1>Expert dashboard</h1>
  <div class="kpis">
    <div class="kpi"><div class="v num">${eur(x.totals.simulatedExpertCents)}</div><div class="k">Estimated earnings (not payable)</div></div>
    <div class="kpi"><div class="v num">${pub.length}</div><div class="k">Live agents</div></div>
    <div class="kpi"><div class="v num">${x.questionnaire.accepted}</div><div class="k">Accepted answers (${x.questionnaire.submitted} submitted)</div></div>
    <div class="kpi"><div class="v">${x.tier.commercial ? x.tier.pct + '%' : 'Starter'}</div><div class="k">Your share tier</div></div>
    <div class="kpi"><div class="v num">${x.executions.filter(e => ['completed', 'completed_with_review'].includes(e.status)).length}</div><div class="k">Tasks delivered</div></div>
  </div>
  <div class="grid2">
    <section><h2>Your agents</h2>${x.agents.length ? x.agents.map(a => `<div class="agent-row"><div><strong>${esc(a.name)}</strong><div class="small mut">${a.versions.map(v => `v${v.version} ${{published: 'live', draft: 'draft', approved: 'approved draft', superseded: 'previous', discarded: 'discarded'}[v.status] || v.status}${v.evaluation ? `, ${v.evaluation.passed}/${v.evaluation.total} tests passed` : ''}`).join(' | ')}</div></div><div class="row-actions" style="margin:0"><a class="btn ghost sm" href="#/review/${a.id}">Manage</a>${a.publishedVersion ? `<a class="btn ghost sm" href="#/agent/${a.id}">View listing</a>` : ''}</div></div>`).join('') : `<p class="mut">You have not created an agent yet.</p><a class="btn" href="#/expert">Create your expert agent</a>`}${drafts.length ? `<p class="small mut">${drafts.length} draft version${drafts.length > 1 ? 's' : ''} waiting for review.</p>` : ''}</section>
    <section><h2>Knowledge and qualifications</h2>
      <div class="progress" aria-label="Accepted answers"><i style="width:${Math.min(100, x.questionnaire.accepted / 3)}%"></i></div>
      <div class="kv"><span>Accepted answers</span><strong class="num">${x.questionnaire.accepted} of ${x.questionnaire.submitted} submitted</strong></div>
      <div class="kv"><span>Knowledge areas covered</span><strong class="num">${x.questionnaire.categoriesCovered} / ${x.questionnaire.categoryCount}</strong></div>
      <div class="kv"><span>Next tier</span><strong>${x.tier.next ? `${x.tier.next.remaining} answers to ${x.tier.next.pct}%` : 'Highest tier reached'}</strong></div>
      ${x.credentials.map(c => `<div class="kv"><span>${esc(c.name)}</span><strong>${credChip(c.status)}</strong></div>`).join('')}
      <div class="row-actions"><a class="btn ghost sm" href="#/expert/interview">Continue the interview</a><a class="btn ghost sm" href="#/expert/credentials">Qualifications</a></div>
    </section>
  </div>
  <section class="section"><h2>Earnings</h2>
    <p class="small mut">Your share is fixed when the customer starts the task, so later tier changes never alter past earnings. These amounts are estimates from unpaid tasks; no earnings have accrued.</p>
    ${x.ledger.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>Date</th><th class="r">Price</th><th class="r">Costs and fees</th><th class="r">Refund</th><th class="r">Profit</th><th class="r">Your share</th><th class="r">Estimated share</th></tr></thead><tbody>${x.ledger.slice().reverse().map(l => `<tr><td class="small">${when(l.at)}</td><td class="r num">${eur(l.priceCents)}</td><td class="r num">${eur(l.directCostCents + l.feeCents)}</td><td class="r num">${eur(l.refundCents)}</td><td class="r num">${eur(l.contributionCents)}</td><td class="r small">${rate(l)}</td><td class="r num"><strong>${eur(l.expertCents)}</strong></td></tr>`).join('')}</tbody></table></div>` : '<p class="mut">No completed transactions yet.</p>'}
    <div class="kv" style="margin-top:10px"><span>Estimated earnings (not payable)</span><strong class="num">${eur(x.totals.simulatedExpertCents)}</strong></div>
    <div class="kv"><span>Paid out</span><strong class="num">€0.00</strong></div>
  </section>
  <div class="grid2 section">
    <section><h2>Recent tasks</h2><p class="small dim">Customer details are private and never shown to you.</p>${x.executions.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>Date</th><th>Version</th><th>Outcome</th></tr></thead><tbody>${x.executions.slice(-10).reverse().map(e => `<tr><td class="small">${when(e.at)}</td><td class="num">v${e.version}</td><td class="small">${{completed: 'Delivered', completed_with_review: 'Delivered, human review advised', needs_input: 'Asked for more information', out_of_scope: 'Declined, outside scope', failed: 'Not completed'}[e.status] || esc(e.status)}${['completed', 'completed_with_review'].includes(e.status) && !e.verificationPassed ? ', a check failed' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mut">No tasks yet.</p>'}</section>
    <section><h2>What one task earns</h2><p class="small mut">For a ${eur(prev.priceCents)} task with ${eur(prev.directCostCents)} running costs, the profit is ${eur(prev.contributionCents)}.</p>${prev.tiers.slice().reverse().map(t => `<div class="kv"><span>${t.pct}% tier, ${t.min} answers</span><strong class="num">${eur(t.expertCents)}</strong></div>`).join('')}</section>
  </div>`);
}
async function resetDemo() { if (!confirm('Reset all data on this device? Accounts, answers, agents and transactions return to their starting state.')) return; await api('POST', '/api/admin/reset', {confirm: 'RESET'}); S.task = null; S.chat = null; await loadShell(); setProfile('usr_customer'); location.hash = '#/'; toast('Data on this device was reset.'); }
async function reviewerDash() {
  if (me().role !== 'reviewer') setProfile('usr_reviewer');
  const list = await api('GET', '/api/review/credentials');
  render(`<h1>Credential review</h1><p class="lead">Mark a credential as reviewed after checking its evidence, and say whether it is relevant to the expert's agent. Issuer verification requires confirmation from the issuing institution and is not available yet.</p>
  <div class="results">${list.map(c => `<form class="result" data-form="rev" data-id="${c.id}" style="grid-template-columns:minmax(0,1fr) 300px">
    <div><h3>${esc(c.name)}</h3><div class="by">${esc(c.issuer)}, ${esc(c.kind)}${c.from ? ', ' + esc(c.from) : ''}${c.to ? '-' + esc(c.to) : ''}</div><p class="small mut">Expert: ${esc(c.expertName)}. Agent capability: ${esc(c.capability)}. Scope: ${esc(c.scope)}</p>
      <div class="chips">${credChip(c.status)} ${c.relevant ? chip('Relevant', 'ok') : ''}</div>
      <p class="small" style="margin-top:8px">${c.evidence.length ? c.evidence.map(e => `<a href="#" data-act="dl" data-id="${e.id}" data-name="${esc(e.filename)}">${esc(e.filename)}</a> <span class="dim">${Math.round(e.bytes / 1024)} KB</span>`).join(', ') : '<span class="dim">No evidence attached, so it cannot be marked reviewed.</span>'}</p></div>
    <div><label class="small" style="margin-top:0">Decision</label><select name="status"><option value="manually_reviewed">Reviewed</option><option value="evidence_submitted">Evidence submitted, not yet reviewed</option><option value="self_declared">Self-declared</option></select>
      <label class="check small"><input type="checkbox" name="relevant" ${c.relevant ? 'checked' : ''}> <span>Relevant to the agent's capability</span></label>
      <input name="note" placeholder="Review note" value="${esc(c.reviewNote)}"><p class="error" role="alert"></p><div class="row-actions" style="margin-top:8px"><button type="submit" class="sm">Save decision</button></div></div>
  </form>`).join('') || '<p class="mut" style="padding:20px 0">No credentials submitted yet.</p>'}</div>`);
  form('rev', async (f, b) => { busy(b, true); await api('POST', '/api/review/credentials/' + f.dataset.id, {status: f.status.value, relevant: f.relevant.checked, note: f.note.value}); toast('Decision saved.'); route(); });
  act('dl', async b => { const r = await fetch('/api/uploads/' + b.dataset.id, {headers: {'X-Profile': S.profile}}); if (!r.ok) throw new Error('Download failed'); const u = URL.createObjectURL(await r.blob()); const l = document.createElement('a'); l.href = u; l.download = b.dataset.name; l.click(); URL.revokeObjectURL(u); });
}
const ORDER_STATUS = {reserved: 'In progress', executed: 'Ready to confirm', settled: 'Completed', refunded: 'Refunded', released: 'Cancelled'};
async function customerDash() {
  if (me().role !== 'customer') setProfile('usr_customer');
  const [orders, convs] = await Promise.all([api('GET', '/api/my/orders'), api('GET', '/api/my/conversations').catch(() => [])]);
  const convOf = o => convs.find(c => c.orderId === o.id);
  render(`<h1>Your tasks</h1>
  ${orders.length ? `<div class="scroll"><table class="tbl" style="margin-top:24px"><thead><tr><th>Date</th><th>Expert</th><th>Status</th><th class="r">Price</th><th></th></tr></thead><tbody>${orders.slice().reverse().map(o => `<tr><td class="small">${when(o.reservedAt)}</td><td><a href="#/agent/${o.agentId}">${esc(o.agentName)}</a></td><td class="small">${ORDER_STATUS[o.status] || esc(o.status)}</td><td class="r num">${eur(o.priceCents)}</td><td class="r">${convOf(o) ? `<a class="small" href="#/task/${o.agentId}?c=${convOf(o).id}">Open</a>` : ''}</td></tr>`).join('')}</tbody></table></div>
  <h2 class="section">Transaction history</h2><p class="small mut">Card payments are not connected yet. Completed tasks are recorded, but no card has been charged.</p>
  <div class="kv"><span>Completed tasks</span><strong class="num">${orders.filter(o => o.status === 'settled').length}</strong></div><div class="kv"><span>Charged to your card</span><strong class="num">€0.00</strong></div>` : '<p class="mut" style="margin-top:20px">You have not started a task yet.</p>'}
  <div class="row-actions"><a class="btn" href="#/chat">Chat with Expertise</a><a class="btn ghost" href="#/market">Explore experts</a></div>`);
}

loadShell().then(route).catch(e => render(`<h1>Cannot reach the local server.</h1><p class="error">${esc(e.message)}</p><p class="mut">Start it with <code>npm start</code> and reload.</p>`));
