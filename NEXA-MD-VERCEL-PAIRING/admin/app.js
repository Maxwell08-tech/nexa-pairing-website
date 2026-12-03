/* NEXA-MD dashboard (vanilla JS, no dependencies). All text is inserted with textContent. */
'use strict';

const NS = 'http://www.w3.org/2000/svg';
const state = { csrf: null, user: null, version: '', timers: [], route: '' };

// ───────────── tiny DOM helpers ─────────────
function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
        if (v === false || v == null) continue;
        if (k === 'class') el.className = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else if (k === 'checked' || k === 'disabled' || k === 'required' || k === 'hidden') el[k] = !!v;
        else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
        if (kid == null || kid === false) continue;
        el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
}

const ICONS = {
    overview: 'M4 13h6V4H4zm0 7h6v-5H4zm10 0h6v-9h-6zm0-16v5h6V4z',
    sessions: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm5 15.5a1 1 0 1 0 0 .01zM8 6h8v9H8z',
    pair: 'M10.6 13.4a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M13.4 10.6a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
    commands: 'M8 9l-4 3 4 3M16 9l4 3-4 3M13.5 6l-3 12',
    settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 13a7.5 7.5 0 0 0 0-2l2-1.5-2-3.4-2.3.9a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.3-.9-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.5 2 3.4 2.3-.9c.5.4 1.1.7 1.7 1l.4 2.5h4l.4-2.5c.6-.3 1.2-.6 1.7-1l2.3.9 2-3.4z',
    monitor: 'M3 12h4l3-8 4 16 3-8h4',
    apikeys: 'M14 10a4 4 0 1 0-3.5 4L14 17.5V20h3v-2h2v-2.5l-5.1-5.1',
    account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c0-3.3 3.6-6 8-6s8 2.7 8 6'
};

function icon(name) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', ICONS[name]);
    svg.append(p);
    return svg;
}

function logo() {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 64 64');
    svg.setAttribute('aria-hidden', 'true');
    const defs = document.createElementNS(NS, 'defs');
    const g = document.createElementNS(NS, 'linearGradient');
    g.setAttribute('id', 'lg'); g.setAttribute('x1', '0'); g.setAttribute('y1', '0'); g.setAttribute('x2', '1'); g.setAttribute('y2', '1');
    for (const [o, c] of [['0', '#7c5cff'], ['1', '#22d3ee']]) {
        const s = document.createElementNS(NS, 'stop'); s.setAttribute('offset', o); s.setAttribute('stop-color', c); g.append(s);
    }
    defs.append(g); svg.append(defs);
    for (const d of ['M32 6l20 11.5v29L32 58 12 46.5v-29z', 'M23 42V22l18 20V22']) {
        const p = document.createElementNS(NS, 'path');
        p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'url(#lg)');
        p.setAttribute('stroke-width', d.startsWith('M32') ? '4' : '5'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
        svg.append(p);
    }
    return svg;
}

const brand = () => h('div', { class: 'brand' }, logo(), h('b', {}, 'NEXA ', h('span', {}, 'MD')));

// ───────────── API + feedback ─────────────
async function api(method, url, body) {
    const headers = {};
    const opts = { method, headers, credentials: 'same-origin' };
    if (body !== undefined || method !== 'GET') {
        headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body ?? {});
    }
    if (state.csrf) headers['X-CSRF-Token'] = state.csrf;
    let res;
    try { res = await fetch(url, opts); } catch { throw new Error('Cannot reach the Nexa MD server'); }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && state.user) { state.user = null; boot(); throw new Error('Session expired. Sign in again.'); }
    if (!res.ok || data.ok === false) {
        const err = new Error(data.error || `Request failed (${res.status})`);
        err.status = res.status; err.data = data;
        throw err;
    }
    return data;
}

function toast(message, kind = 'ok') {
    const t = h('div', { class: `toast ${kind}`, role: 'status' }, message);
    document.getElementById('toasts').append(t);
    setTimeout(() => t.remove(), kind === 'bad' ? 6000 : 3500);
}

function clearTimers() { state.timers.forEach((t) => clearInterval(t)); state.timers = []; }
function every(ms, fn) { state.timers.push(setInterval(fn, ms)); }

function confirmDialog({ title, text, confirmLabel = 'Confirm', danger = false, checkbox }) {
    return new Promise((resolve) => {
        const box = checkbox ? h('input', { type: 'checkbox', checked: checkbox.checked }) : null;
        const dlg = h('dialog', {});
        const form = h('form', { method: 'dialog' },
            h('h2', {}, title),
            h('p', { class: 'muted' }, text),
            checkbox && h('label', { class: 'check' }, box, h('span', {}, checkbox.label)),
            h('div', { class: 'btn-row' },
                h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, value: 'ok' }, confirmLabel),
                h('button', { class: 'btn ghost', value: 'cancel' }, 'Cancel')));
        dlg.append(form);
        dlg.addEventListener('close', () => { resolve(dlg.returnValue === 'ok' ? { ok: true, checked: box ? box.checked : false } : { ok: false }); dlg.remove(); });
        document.body.append(dlg);
        dlg.showModal();
    });
}

function fmtDuration(sec) {
    const d = Math.floor(sec / 86400), hr = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
    if (d) return `${d}d ${hr}h`;
    if (hr) return `${hr}h ${m}m`;
    return `${m}m ${Math.floor(sec % 60)}s`;
}
function fmtAgo(ts) {
    if (!ts) return 'never';
    const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    return `${Math.floor(s / 86400)} d ago`;
}
const fmtBytes = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const STATUS = {
    open: ['ok', 'Connected'], connecting: ['warn', 'Connecting'], reconnecting: ['warn', 'Reconnecting'], pairing: ['warn', 'Pairing'],
    stopped: ['', 'Stopped'], logged_out: ['bad', 'Logged out'], replaced: ['bad', 'Replaced'], error: ['bad', 'Error'], disconnected: ['bad', 'Disconnected']
};
const statusPill = (s) => { const [cls, label] = STATUS[s] || ['', s]; return h('span', { class: `pill ${cls}` }, label); };

// ───────────── auth screens ─────────────
function authScreen({ title, lead, fields, submitLabel, onSubmit }) {
    const errorBox = h('p', { class: 'error small', role: 'alert' });
    const inputs = {};
    const form = h('form', { class: 'auth-card', novalidate: true, autocomplete: 'on' },
        brand(), h('div', {}, h('h1', { class: 'hidden' }, title), h('p', { class: 'lead' }, lead)),
        fields.map((f) => {
            inputs[f.name] = h('input', { type: f.type, name: f.name, id: `f-${f.name}`, autocomplete: f.autocomplete, inputmode: f.inputmode, required: true, maxlength: f.max || 200 });
            return h('div', { class: 'field' }, h('label', { for: `f-${f.name}` }, f.label), inputs[f.name], f.help && h('span', { class: 'help' }, f.help));
        }),
        errorBox,
        h('button', { class: 'btn primary', type: 'submit' }, submitLabel));
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorBox.textContent = '';
        const btn = form.querySelector('button'); btn.disabled = true;
        try { await onSubmit(Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value]))); }
        catch (err) { errorBox.textContent = err.message; btn.disabled = false; }
    });
    return h('main', { class: 'auth' }, form);
}

function renderLogin() {
    mount(authScreen({
        title: 'Sign in', lead: 'Sign in to manage your WhatsApp bot.', submitLabel: 'Sign in',
        fields: [
            { name: 'username', label: 'Username', type: 'text', autocomplete: 'username', max: 32 },
            { name: 'password', label: 'Password', type: 'password', autocomplete: 'current-password' }
        ],
        onSubmit: async (v) => { const r = await api('POST', '/api/auth/login', v); state.csrf = r.csrfToken; state.user = r.username; boot(); }
    }));
}

function renderSetup() {
    mount(authScreen({
        title: 'Create admin account', lead: 'Welcome to Nexa MD. Create the dashboard admin account.', submitLabel: 'Create account',
        fields: [
            { name: 'setupCode', label: 'Setup code', type: 'text', autocomplete: 'off', help: 'Printed in the terminal where Nexa MD is running.', max: 64 },
            { name: 'username', label: 'Username', type: 'text', autocomplete: 'username', max: 32 },
            { name: 'password', label: 'Password (10+ characters)', type: 'password', autocomplete: 'new-password' }
        ],
        onSubmit: async (v) => { const r = await api('POST', '/api/auth/setup', v); state.csrf = r.csrfToken; state.user = r.username; boot(); }
    }));
}

// ───────────── shell ─────────────
const NAV = [
    ['overview', 'Overview'], ['sessions', 'Sessions'], ['pair', 'Pair'], ['customers', 'Customers & payments'], ['pairings', 'Pairing history'], ['notices', 'Notice Center'], ['monitor', 'Monitor'], ['commands', 'Commands'], ['settings', 'Settings'], ['apikeys', 'API keys'], ['account', 'Account']
];

function renderShell() {
    const navLinks = (cls) => NAV.map(([id, label]) => h('a', { class: cls, href: `#/${id}`, 'data-route': id }, icon(id), h('span', {}, label)));
    const main = h('main', { class: 'main', id: 'view', tabindex: '-1' });
    const shell = h('div', { class: 'shell' },
        h('aside', { class: 'side' }, brand(), navLinks('nav'), h('div', { class: 'spacer' }),
            h('p', { class: 'muted small' }, `Nexa MD v${state.version}`)),
        h('div', {},
            h('div', { class: 'topbar' }, brand(), h('span', { class: 'muted small' }, `Signed in as ${state.user}`)),
            main),
        h('nav', { class: 'tabbar', 'aria-label': 'Main' }, navLinks('tab')));
    mount(shell);
    route();
}

function mount(node) { clearTimers(); const app = document.getElementById('app'); app.className = ''; app.replaceChildren(node); }

function setActive(id) {
    document.querySelectorAll('[data-route]').forEach((a) => {
        if (a.dataset.route === id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
}

function pageTitle(title, sub) { return h('div', { class: 'page-title' }, h('h1', {}, title), sub && h('p', {}, sub)); }

function route() {
    if (!state.user) return;
    const id = (location.hash.match(/^#\/([a-z]+)/) || [])[1] || 'overview';
    const view = VIEWS[id] ? id : 'overview';
    clearTimers();
    setActive(view);
    const el = document.getElementById('view');
    if (!el) return;
    el.replaceChildren();
    window.scrollTo(0, 0);
    VIEWS[view](el).catch((err) => el.replaceChildren(h('div', { class: 'card' }, h('p', { class: 'error' }, err.message))));
}

// ───────────── views ─────────────
async function viewOverview(el) {
    const body = h('div', { class: 'stack' });
    el.append(pageTitle('Overview', 'Live status of your bot.'), body);

    async function load() {
        const d = await api('GET', '/api/overview');
        const sessions = (await api('GET', '/api/sessions')).sessions;
        const stat = (label, value) => h('div', { class: 'card stat' }, h('span', { class: 'label' }, label), h('span', { class: 'value' }, value));
        body.replaceChildren(
            h('div', { class: 'grid stats' },
                stat('Connected', `${d.sessions.live} / ${d.sessions.total}`),
                stat('Messages', d.messages.toLocaleString()),
                stat('Commands run', d.commandsRun.toLocaleString()),
                stat('Uptime', fmtDuration(d.uptimeSec))),
            h('div', { class: 'grid two' },
                h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Accounts'), h('a', { href: '#/sessions' }, 'Manage')),
                    sessions.length ? sessions.map((s) => h('div', { class: 'row' },
                        h('div', { class: 'grow' }, h('div', { class: 'name mono' }, `+${s.number}`), h('div', { class: 'muted small' }, s.name || 'No name yet')),
                        statusPill(s.status)))
                        : h('div', { class: 'empty' }, h('p', {}, 'No WhatsApp account linked yet.'), h('a', { class: 'btn primary', href: '#/pair' }, 'Pair an account'))),
                h('div', { class: 'card' }, h('h2', { class: 'card-head' }, 'Bot'),
                    h('dl', { class: 'kv' },
                        h('dt', {}, 'Name'), h('dd', {}, d.botName),
                        h('dt', {}, 'Prefix'), h('dd', { class: 'mono' }, d.prefix),
                        h('dt', {}, 'Mode'), h('dd', {}, d.mode),
                        h('dt', {}, 'Commands'), h('dd', {}, `${d.commands.enabled} of ${d.commands.total} enabled`),
                        h('dt', {}, 'Plugins'), h('dd', {}, String(d.commands.plugins)))),
                h('div', { class: 'card' }, h('h2', { class: 'card-head' }, 'Most used commands'),
                    d.topCommands.length ? d.topCommands.map((c) => h('div', { class: 'row' }, h('span', { class: 'mono' }, `${d.prefix}${c.name}`), h('span', { class: 'muted' }, `${c.uses} uses`)))
                        : h('p', { class: 'muted' }, 'No commands used yet.')),
                h('div', { class: 'card' }, h('h2', { class: 'card-head' }, 'System'),
                    h('dl', { class: 'kv' },
                        h('dt', {}, 'Node.js'), h('dd', {}, d.node),
                        h('dt', {}, 'Platform'), h('dd', {}, d.platform),
                        h('dt', {}, 'Database'), h('dd', {}, `${d.database.driver} · ${fmtBytes(d.database.sizeBytes)}`),
                        h('dt', {}, 'Memory'), h('dd', {}, `${d.memory.rssMb} MB`)))));
    }
    await load();
    every(10000, () => load().catch(() => {}));
}

async function viewSessions(el) {
    const list = h('div', { class: 'stack' });
    const search = h('input', { type: 'search', placeholder: 'Search number or name', 'aria-label': 'Search sessions', autocomplete: 'off' });
    const statusFilter = h('select', { 'aria-label': 'Filter by status' }, [['', 'All statuses'], ['open', 'Connected'], ['reconnecting', 'Reconnecting'], ['stopped', 'Stopped'], ['logged_out', 'Logged out'], ['pairing', 'Pairing']].map(([v, l]) => h('option', { value: v }, l)));
    search.addEventListener('input', () => load().catch(() => {}));
    statusFilter.addEventListener('change', () => load().catch(() => {}));
    const importBox = h('div', { class: 'card hidden' });
    const importBtn = h('button', { class: 'btn', onclick: () => importBox.classList.toggle('hidden') }, 'Import session');
    el.append(pageTitle('Sessions', 'Every linked WhatsApp account.'),
        h('div', { class: 'btn-row' }, h('a', { class: 'btn primary', href: '#/pair' }, 'Pair new account'), importBtn),
        h('div', { class: 'btn-row' }, search, statusFilter),
        importBox, h('div', { class: 'stack' }, list));

    const ta = h('textarea', { placeholder: 'Paste a Nexa-MD! or Shehbaz-MD! session string', 'aria-label': 'Session string', spellcheck: 'false', autocomplete: 'off' });
    importBox.append(h('h2', { class: 'card-head' }, 'Import an existing session'),
        h('p', { class: 'muted small' }, 'For migrating from Shehbaz-MD. The string is stored encrypted and is never shown again.'), ta,
        h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', onclick: async (e) => {
            e.target.disabled = true;
            try { await api('POST', '/api/sessions/import', { session: ta.value }); ta.value = ''; importBox.classList.add('hidden'); toast('Session imported'); await load(); }
            catch (err) { toast(err.message, 'bad'); } finally { e.target.disabled = false; }
        } }, 'Import')));

    async function act(label, fn) {
        try { await fn(); toast(label); await load(); } catch (err) { toast(err.message, 'bad'); }
    }

    async function load() {
        const all = (await api('GET', '/api/sessions')).sessions;
        const q = search.value.trim().toLowerCase();
        const sessions = all.filter((x) => (!statusFilter.value || x.status === statusFilter.value) && (!q || x.number.includes(q) || String(x.name || '').toLowerCase().includes(q)));
        if (all.length && !sessions.length) { list.replaceChildren(h('div', { class: 'card empty' }, h('p', {}, 'No session matches your search.'))); return; }
        if (!sessions.length) {
            list.replaceChildren(h('div', { class: 'card empty' }, h('p', {}, 'No sessions yet.'), h('a', { class: 'btn primary', href: '#/pair' }, 'Pair your first account')));
            return;
        }
        list.replaceChildren(...sessions.map((s) => h('div', { class: 'card session' },
            h('div', { class: 'session-head' }, h('div', {}, h('div', { class: 'num mono' }, `+${s.number}`), h('div', { class: 'muted small' }, s.name || 'No name yet')), statusPill(s.status)),
            h('dl', { class: 'kv small' },
                h('dt', {}, 'Last activity'), h('dd', {}, fmtAgo(s.lastSeen)),
                h('dt', {}, 'Online for'), h('dd', {}, s.connectedSince ? fmtDuration((Date.now() - s.connectedSince) / 1000) : '—'),
                h('dt', {}, 'Auto-start'), h('dd', {}, s.autoStart ? 'Yes' : 'No')),
            s.lastError && h('p', { class: 'err' }, s.lastError),
            h('div', { class: 'btn-row' },
                s.status !== 'logged_out' && h('button', { class: 'btn sm', onclick: () => act('Reconnecting…', () => api('POST', `/api/sessions/${s.number}/reconnect`)) }, 'Reconnect'),
                s.status !== 'stopped' && s.status !== 'logged_out' && h('button', { class: 'btn sm', onclick: () => act('Session stopped', () => api('POST', `/api/sessions/${s.number}/stop`)) }, 'Stop'),
                s.status === 'logged_out' && h('a', { class: 'btn sm primary', href: '#/pair' }, 'Pair again'),
                h('button', { class: 'btn sm danger', onclick: async () => {
                    const r = await confirmDialog({
                        title: `Delete +${s.number}?`, text: 'This erases the saved login from this device. You will need to pair again to use this number.',
                        confirmLabel: 'Delete', danger: true, checkbox: { label: 'Also log this device out of WhatsApp', checked: true }
                    });
                    if (r.ok) act('Session deleted', () => api('DELETE', `/api/sessions/${s.number}`, { unlink: r.checked }));
                } }, 'Delete')))));
    }
    await load();
    every(5000, () => load().catch(() => {}));
}


async function viewCustomers(el) {
    const wrap = h('div', { class: 'stack' });
    el.append(pageTitle('Customers & payments', 'Review customer IDs and manually activate subscriptions after confirming payment.'), wrap);
    async function load() {
        const { customers } = await api('GET', '/api/customers');
        const counts = { pending: 0, active: 0, expired: 0, suspended: 0 };
        customers.forEach((c) => { counts[c.state] = (counts[c.state] || 0) + 1; });
        const stats = h('div', { class: 'grid' }, ...Object.entries(counts).map(([k,v]) => h('div', { class: 'card stat' }, h('span', { class: 'label' }, k), h('span', { class: 'value' }, String(v)))));
        const cards = customers.length ? customers.map((c) => {
            const days = h('input', { type: 'number', min: '1', max: '3650', value: '30', inputmode: 'numeric', 'aria-label': 'Subscription days' });
            const amount = h('input', { type: 'number', min: '0', max: '10000000', value: '0', inputmode: 'numeric', 'aria-label': 'Amount paid in KSh' });
            const ref = h('input', { type: 'text', maxlength: '100', placeholder: 'M-Pesa transaction code (optional)', 'aria-label': 'Payment reference' });
            const stateClass = c.state === 'active' ? 'ok' : c.state === 'pending' ? 'warn' : 'bad';
            const action = async (path, body = {}) => { try { await api('POST', `/api/customers/${encodeURIComponent(c.customerId)}/${path}`, body); toast('Customer updated'); load(); } catch (e) { toast(e.message, 'bad'); } };
            const controls = h('div', { class: 'stack' });
            if (c.state === 'pending' || c.state === 'expired' || c.state === 'active') {
                controls.append(h('div', { class: 'grid' }, h('div', { class: 'field' }, h('label', {}, 'Days to add'), days), h('div', { class: 'field' }, h('label', {}, 'Amount paid (KSh)'), amount)));
                controls.append(h('div', { class: 'field' }, h('label', {}, 'Payment reference'), ref));
                controls.append(h('button', { class: 'btn primary', onclick: () => action('activate', { days: Number(days.value), amountKes: Number(amount.value), paymentReference: ref.value, plan: `${days.value} days` }) }, c.state === 'active' ? 'Extend subscription' : 'Activate after payment'));
            }
            if (c.state === 'active') controls.append(h('button', { class: 'btn danger sm', onclick: () => action('suspend') }, 'Suspend access'));
            if (c.state === 'suspended') controls.append(h('button', { class: 'btn primary sm', onclick: () => action('unsuspend') }, 'Unsuspend'));
            if (c.state !== 'pending') controls.append(h('button', { class: 'btn ghost sm', onclick: () => action('deactivate') }, 'Deactivate'));
            const expiry = c.expiresAt ? new Date(c.expiresAt).toLocaleString() : 'Not activated';
            return h('article', { class: 'card stack' },
                h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'name mono' }, c.customerId), h('div', { class: 'muted small' }, `+${c.phone} · ${c.name || 'WhatsApp customer'}`)), h('span', { class: `pill ${stateClass}` }, c.state.toUpperCase())),
                h('div', { class: 'muted small' }, `Connection: ${c.connectionStatus} · Expires: ${expiry}`),
                c.paymentReference && h('div', { class: 'muted small' }, `Payment ref: ${c.paymentReference}`), controls);
        }) : [h('div', { class: 'card empty' }, 'No customers yet. New pairings will appear here.')];
        wrap.replaceChildren(stats, h('div', { class: 'stack' }, ...cards));
    }
    await load();
    every(15000, () => load().catch(() => {}));
}

async function viewPair(el) {
    const panel = h('div', { class: 'stack' });
    el.append(pageTitle('Pair an account', 'Link a WhatsApp number with a pairing code.'), panel);
    let poll = null;
    const stopPoll = () => { if (poll) { clearInterval(poll); poll = null; } };

    function form(errorText) {
        stopPoll();
        const input = h('input', { type: 'tel', inputmode: 'numeric', id: 'pair-number', placeholder: '254712345678', autocomplete: 'off', maxlength: 20, required: true });
        const err = h('p', { class: 'error small', role: 'alert' }, errorText || '');
        const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Get pairing code');
        const f = h('form', { class: 'card stack', novalidate: true },
            h('div', { class: 'field' }, h('label', { for: 'pair-number' }, 'WhatsApp number'), input,
                h('span', { class: 'help' }, 'Country code first, digits only. No + or spaces needed.')),
            err, btn);
        f.addEventListener('submit', async (e) => {
            e.preventDefault(); err.textContent = ''; btn.disabled = true; btn.textContent = 'Requesting…';
            try { const r = await api('POST', '/api/sessions/pair', { number: input.value }); waiting(r.number, r.code, r.expiresAt); }
            catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = 'Get pairing code'; }
        });
        panel.replaceChildren(f);
        input.focus();
    }

    function waiting(number, code, expiresAt) {
        const total = Math.max(1, expiresAt - Date.now());
        const fill = h('i', {});
        const timeLeft = h('span', { class: 'muted small' });
        const copy = h('button', { class: 'btn sm', onclick: () => navigator.clipboard?.writeText(code.replace(/-/g, '')).then(() => toast('Code copied')).catch(() => toast('Copy not available', 'bad')) }, 'Copy code');
        panel.replaceChildren(
            h('div', { class: 'card stack' },
                h('div', { class: 'code-box' }, h('span', { class: 'muted small' }, `Pairing code for +${number}`), h('div', { class: 'code', 'aria-live': 'polite' }, code),
                    h('div', { class: 'bar' }, fill), timeLeft, h('div', {}, copy)),
                h('ol', { class: 'steps' },
                    h('li', {}, 'Open ', h('b', {}, 'WhatsApp'), ' on the phone with this number.'),
                    h('li', {}, 'Go to ', h('b', {}, 'Settings → Linked devices → Link a device'), '.'),
                    h('li', {}, 'Choose ', h('b', {}, 'Link with phone number instead'), ' and type the code above.')),
                h('div', { class: 'btn-row' }, h('button', { class: 'btn danger sm', onclick: async () => { stopPoll(); await api('POST', `/api/sessions/pair/${number}/cancel`).catch(() => {}); form(); } }, 'Cancel'))));
        const tick = () => {
            const left = Math.max(0, expiresAt - Date.now());
            fill.style.setProperty('--p', String(Math.round((left / total) * 100)));
            timeLeft.textContent = `Expires in ${Math.ceil(left / 1000)}s`;
        };
        tick();
        stopPoll();
        poll = setInterval(async () => {
            tick();
            try {
                const s = await api('GET', `/api/sessions/pair/${number}`);
                if (s.state === 'connected') { stopPoll(); done(number); }
                else if (s.state === 'failed') { stopPoll(); form(s.message || 'Pairing failed. Try again.'); }
                else if (s.state === 'none' || (s.state === 'waiting' && expiresAt < Date.now())) { stopPoll(); form('The code expired. Request a new one.'); }
            } catch { /* transient; next tick retries */ }
        }, 2000);
        state.timers.push(poll);
    }

    function done(number) {
        toast('Account linked');
        panel.replaceChildren(h('div', { class: 'card empty' },
            h('h2', {}, `+${number} is connected`), h('p', {}, 'Send .ping or .menu from any chat to try it.'),
            h('a', { class: 'btn primary', href: '#/sessions' }, 'View sessions')));
    }

    form();
}

async function viewCommands(el) {
    const { commands, plugins } = await api('GET', '/api/commands');
    let query = '', category = 'all';
    const listEl = h('div', { class: 'card' });
    const chipsEl = h('div', { class: 'chips', role: 'group', 'aria-label': 'Category filter' });
    const pluginsEl = h('div', { class: 'card' });
    const search = h('input', { type: 'search', placeholder: 'Search commands', 'aria-label': 'Search commands', autocomplete: 'off' });
    search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); draw(); });

    async function toggle(url, enabled, apply) {
        try { await api('POST', url, { enabled }); apply(); draw(); drawPlugins(); } catch (err) { toast(err.message, 'bad'); draw(); }
    }
    function drawPlugins() {
        pluginsEl.replaceChildren(h('h2', { class: 'card-head' }, 'Plugins'), ...plugins.map((p) => {
            const own = commands.filter((c) => c.plugin === p.name);
            const on = own.some((c) => c.enabled);
            return h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'name' }, p.name), h('div', { class: 'muted small' }, `${own.filter((c) => c.enabled).length}/${own.length} commands on`)),
                h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: on, 'aria-label': `Toggle plugin ${p.name}`, onchange: (e) => toggle(`/api/plugins/${encodeURIComponent(p.name)}`, e.target.checked, () => own.forEach((c) => { c.enabled = e.target.checked; })) }), h('span', {})));
        }));
    }
    function draw() {
        const cats = ['all', ...new Set(commands.map((c) => c.category))];
        chipsEl.replaceChildren(...cats.map((c) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(c === category), onclick: () => { category = c; draw(); } }, c)));
        const shown = commands.filter((c) => (category === 'all' || c.category === category) && (!query || c.name.includes(query) || c.aliases.some((a) => a.toLowerCase().includes(query)) || c.description.toLowerCase().includes(query)));
        listEl.replaceChildren(shown.length ? shown.map((c) => h('div', { class: 'row' },
            h('div', { class: 'grow' }, h('div', { class: 'name mono' }, c.name, c.args && h('span', { class: 'muted' }, ` ${c.args}`)),
                h('div', { class: 'muted small' }, c.description || '—'),
                c.aliases.length > 0 && h('div', { class: 'alias' }, `aliases: ${c.aliases.join(', ')}`),
                h('div', { class: 'alias' }, `${c.plugin} · ${c.category} · ${c.uses} uses`)),
            h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: c.enabled, 'aria-label': `Toggle ${c.name}`, onchange: (e) => toggle(`/api/commands/${encodeURIComponent(c.name)}`, e.target.checked, () => { c.enabled = e.target.checked; }) }), h('span', {}))))
            : h('p', { class: 'muted' }, 'No commands match.'));
    }
    el.append(pageTitle('Commands & plugins', `${commands.length} commands from ${plugins.length} plugins. Disabled commands stay silent for everyone.`),
        h('div', { class: 'stack' }, search, chipsEl, listEl, pluginsEl));
    draw(); drawPlugins();
}

async function viewSettings(el) {
    const { schema, values } = await api('GET', '/api/settings');
    const draft = { ...values };
    const dirty = () => schema.some((s) => draft[s.key] !== values[s.key]);
    const save = h('button', { class: 'btn primary', disabled: true }, 'Save changes');
    const reset = h('button', { class: 'btn ghost', disabled: true }, 'Discard');
    const update = () => { save.disabled = reset.disabled = !dirty(); };
    const errors = {};
    const groups = [...new Set(schema.map((s) => s.group))];

    function control(s) {
        const id = `s-${s.key}`;
        if (s.type === 'bool') {
            return h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', { for: id, class: 'name' }, s.label), h('div', { class: 'muted small' }, s.help)),
                h('label', { class: 'switch' }, h('input', { id, type: 'checkbox', checked: draft[s.key] === 'true', onchange: (e) => { draft[s.key] = e.target.checked ? 'true' : 'false'; update(); } }), h('span', {})));
        }
        let input;
        if (s.type === 'enum') input = h('select', { id }, s.options.map((o) => h('option', { value: o, selected: draft[s.key] === o }, o)));
        else if (s.multiline) input = h('textarea', { id, maxlength: s.max }, draft[s.key]);
        else input = h('input', { id, type: s.type === 'int' ? 'number' : s.type === 'url' ? 'url' : 'text', inputmode: s.type === 'int' ? 'numeric' : s.type === 'numbers' ? 'tel' : undefined, maxlength: s.max, min: s.min, max: s.type === 'int' ? s.max : undefined, value: draft[s.key], autocomplete: 'off' });
        input.addEventListener('input', () => { draft[s.key] = input.value; update(); });
        input.addEventListener('change', () => { draft[s.key] = input.value; update(); });
        return h('div', { class: 'field row-field' }, h('label', { for: id }, s.label), input, h('span', { class: 'help' }, s.help), h('span', { class: 'error', id: `e-${s.key}` }));
    }

    save.addEventListener('click', async () => {
        const changed = Object.fromEntries(schema.filter((s) => draft[s.key] !== values[s.key]).map((s) => [s.key, draft[s.key]]));
        document.querySelectorAll('[id^="e-"]').forEach((n) => { n.textContent = ''; });
        save.disabled = true;
        try {
            const r = await api('PUT', '/api/settings', { values: changed });
            Object.assign(values, r.values); Object.assign(draft, r.values);
            toast('Settings saved'); update();
        } catch (err) {
            for (const [k, msg] of Object.entries(err.data?.errors || {})) { const n = document.getElementById(`e-${k}`); if (n) n.textContent = msg; }
            toast(err.message, 'bad'); save.disabled = false;
        }
    });
    reset.addEventListener('click', () => viewSettingsReload());
    const viewSettingsReload = () => route();

    el.append(pageTitle('Settings', 'Saved to the local database. Changes apply to every session right away.'),
        h('div', { class: 'stack' }, groups.map((g) => h('div', { class: 'card' }, h('h2', { class: 'card-head' }, g), schema.filter((s) => s.group === g).map(control))),
            h('div', { class: 'save-bar' }, reset, save)));
}

async function viewMonitor(el) {
    const gauges = h('div', { class: 'grid' });
    const controls = h('div', { class: 'card stack' });
    const history = h('div', { class: 'card' });
    const logBox = h('pre', { class: 'logbox mono small', tabindex: '0', 'aria-label': 'Server log' });
    const levelSel = h('select', { 'aria-label': 'Log level' }, [['', 'All levels'], ['error', 'Errors'], ['warn', 'Warnings'], ['info', 'Info'], ['ok', 'OK']].map(([v, l]) => h('option', { value: v }, l)));
    const stat = (label, value, sub) => h('div', { class: 'card stat' }, h('span', { class: 'label' }, label), h('span', { class: 'value' }, value), sub && h('span', { class: 'muted small' }, sub));
    const fmtTime = (t) => new Date(t).toLocaleTimeString();

    async function loadSystem() {
        const sys = await api('GET', '/api/system');
        const { values } = await api('GET', '/api/settings');
        gauges.replaceChildren(
            stat('Health', sys.health === 'healthy' ? 'Healthy' : 'Degraded', `${sys.sessionsWithErrors} session(s) with errors`),
            stat('CPU', `${sys.cpu.usagePct}%`, `${sys.cpu.cores} cores · load ${sys.cpu.load.join(' / ')}`),
            stat('RAM', `${sys.ram.usedMb} / ${sys.ram.totalMb} MB`, `bot uses ${sys.ram.botMb} MB`),
            stat('Uptime', fmtDuration(sys.uptimeSec), `host ${fmtDuration(sys.hostUptimeSec)}`),
            stat('Database', `${(sys.database.sizeBytes / 1048576).toFixed(1)} MB`, sys.database.driver));
        const maint = values.MAINTENANCE_MODE === 'true';
        const toggle = h('button', { class: `btn ${maint ? 'primary' : 'danger'}`, onclick: async () => {
            const r = await confirmDialog({
                title: maint ? 'Turn maintenance off?' : 'Turn maintenance on?',
                text: maint ? 'The public site will accept new pairings again.' : 'The public site stops accepting new pairings. Connected sessions keep working.',
                confirmLabel: maint ? 'Turn off' : 'Turn on', danger: !maint
            });
            if (!r.ok) return;
            try { await api('PUT', '/api/settings', { values: { MAINTENANCE_MODE: maint ? 'false' : 'true' } }); toast(maint ? 'Maintenance off' : 'Maintenance on'); loadSystem(); } catch (err) { toast(err.message, 'bad'); }
        } }, maint ? 'Turn maintenance off' : 'Turn maintenance on');
        const note = h('textarea', { maxlength: 300, 'aria-label': 'Announcement', placeholder: 'Announcement shown on every public page (empty = none)' }, values.ANNOUNCEMENT || '');
        const saveNote = h('button', { class: 'btn', onclick: async () => {
            try { await api('PUT', '/api/settings', { values: { ANNOUNCEMENT: note.value } }); toast(note.value.trim() ? 'Announcement published' : 'Announcement cleared'); } catch (err) { toast(err.message, 'bad'); }
        } }, 'Save announcement');
        controls.replaceChildren(h('h2', { class: 'card-head' }, 'Platform controls'),
            h('p', { class: 'muted small' }, `Maintenance mode is ${maint ? 'ON' : 'off'}. Pairing limits and the maximum number of sessions are in Settings → Platform.`),
            h('div', { class: 'btn-row' }, toggle), note, h('div', { class: 'btn-row' }, saveNote));
    }

    async function loadHistory() {
        const { history: rows } = await api('GET', '/api/pair-history');
        history.replaceChildren(h('h2', { class: 'card-head' }, 'Pairing history'),
            rows.length ? rows.slice(0, 30).map((r) => h('div', { class: 'row' }, h('div', { class: 'grow' }, h('span', { class: 'mono' }, `+${r.number}`), ' ', h('span', { class: 'muted small' }, `${r.method} · ${new Date(r.at).toLocaleString()}`), r.detail && h('div', { class: 'muted small' }, r.detail)),
                h('span', { class: `pill ${r.result === 'connected' ? 'ok' : r.result === 'failed' ? 'bad' : 'warn'}` }, r.result)))
                : h('p', { class: 'muted' }, 'No pairing attempts yet.'));
    }

    async function loadLogs() {
        const q = levelSel.value ? `?level=${levelSel.value}` : '';
        const { logs } = await api('GET', `/api/logs${q}`);
        const stick = logBox.scrollTop + logBox.clientHeight >= logBox.scrollHeight - 30;
        logBox.textContent = logs.length ? logs.map((l) => `${fmtTime(l.at)} ${l.level.toUpperCase().padEnd(5)} ${l.text}`).join('\n') : 'No log lines yet.';
        if (stick) logBox.scrollTop = logBox.scrollHeight;
    }
    levelSel.addEventListener('change', () => loadLogs().catch(() => {}));

    el.append(pageTitle('Monitoring', 'Server health, platform controls, pairing history and logs.'),
        h('div', { class: 'stack' }, gauges, controls, history, h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, 'Server log'), levelSel), logBox)));
    await Promise.all([loadSystem(), loadHistory(), loadLogs()]);
    every(5000, () => { loadSystem().catch(() => {}); loadLogs().catch(() => {}); });
    every(15000, () => loadHistory().catch(() => {}));
}

async function viewApiKeys(el) {
    const { keys } = await api('GET', '/api/apikeys');
    const rows = keys.map((k) => {
        const input = h('input', { type: 'password', id: `k-${k.name}`, autocomplete: 'off', spellcheck: 'false', placeholder: k.configured ? 'Enter a new key to replace it' : 'Paste key' });
        const status = h('span', { class: k.configured ? 'ok small' : 'muted small' }, k.configured ? `Configured (${k.source})` : 'Not configured');
        const save = h('button', { class: 'btn primary', type: 'button' }, 'Save');
        save.addEventListener('click', async () => {
            if (!input.value.trim()) return;
            save.disabled = true;
            try { await api('PUT', `/api/apikeys/${encodeURIComponent(k.name)}`, { value: input.value }); input.value = ''; toast(`${k.label} key saved`); route(); }
            catch (err) { toast(err.message, 'bad'); save.disabled = false; }
        });
        const actions = [save];
        if (k.source === 'dashboard') {
            const del = h('button', { class: 'btn danger', type: 'button' }, 'Remove');
            del.addEventListener('click', async () => { try { await api('DELETE', `/api/apikeys/${encodeURIComponent(k.name)}`); toast('Key removed'); route(); } catch (err) { toast(err.message, 'bad'); } });
            actions.push(del);
        }
        return h('div', { class: 'field row-field' }, h('label', { for: `k-${k.name}` }, k.label, ' ', status), input, h('span', { class: 'help' }, k.help), h('div', { class: 'row' }, actions));
    });
    el.append(pageTitle('API keys', 'Keys are encrypted in the local database and are never shown again after saving. Commands that need a missing key tell the user it is not configured.'),
        h('div', { class: 'stack' }, h('div', { class: 'card' }, rows)));
}

async function viewPairings(el) {
    const body = h('div', { class: 'stack' });
    el.append(pageTitle('Pairing history', 'New pairing attempts and their latest result.'), body);
    async function load() {
        const data = await api('GET', '/api/pair-history');
        if (!data.history.length) body.replaceChildren(h('div', { class: 'card empty' }, h('p', {}, 'No pairing attempts recorded yet.')));
        else body.replaceChildren(...data.history.map((item) => h('div', { class: 'card row' },
            h('div', { class: 'grow' }, h('div', { class: 'name mono' }, `+${item.number}`), h('div', { class: 'muted small' }, `${item.method.toUpperCase()} · ${new Date(item.at).toLocaleString()}`), item.detail && h('div', { class: 'muted small' }, item.detail)),
            statusPill(item.result === 'connected' ? 'open' : item.result === 'started' ? 'pairing' : 'error'))));
    }
    await load(); every(7000, () => load().catch(() => {}));
}

async function viewNotices(el) {
    const message = h('textarea', { rows: '5', maxlength: '1500', placeholder: 'Write a maintenance update or announcement…', 'aria-label': 'Announcement message' });
    const result = h('p', { class: 'muted small' });
    const history = h('div', { class: 'stack' });
    const send = h('button', { class: 'btn primary', onclick: async () => {
        const text = message.value.trim();
        if (!text) { toast('Write an announcement first.', 'bad'); return; }
        const confirmation = await confirmDialog({ title: 'Send announcement?', text: 'This sends the message through every currently connected NEXA MD WhatsApp session to that account’s own chat. Send only operational, expected notices.' , confirmLabel: 'Send notice' });
        if (!confirmation.ok) return;
        send.disabled = true;
        try { const r = await api('POST', '/api/notices', { message: text }); result.textContent = `Finished: ${r.delivered} delivered, ${r.failed} failed, ${r.attempted} attempted.`; message.value = ''; toast('Notice broadcast completed'); await load(); }
        catch (err) { toast(err.message, 'bad'); } finally { send.disabled = false; }
    } }, 'Send to connected accounts');
    el.append(pageTitle('Notice Center', 'Send a short operational notice to currently connected accounts.'),
        h('div', { class: 'card stack' }, h('h2', {}, 'New announcement'), h('p', { class: 'muted small' }, 'Messages are sent from each linked WhatsApp account to its own chat. This is not a customer opt-in mailing system; use it only for notices customers expect.'), message, h('div', { class: 'btn-row' }, send), result),
        pageTitle('Notice history', 'Recent broadcast results.'), history);
    async function load() {
        const data = await api('GET', '/api/notices');
        history.replaceChildren(...(data.notices || []).map((n) => h('div', { class: 'card' },
            h('div', { class: 'row' }, h('strong', {}, `Notice #${n.id}`), h('span', { class: 'muted small' }, new Date(n.at).toLocaleString())),
            h('p', {}, n.body), h('p', { class: 'muted small' }, `${n.delivered}/${n.attempted} delivered · ${n.failed} failed`))));
        if (!data.notices?.length) history.replaceChildren(h('div', { class: 'card empty' }, 'No announcements sent yet.'));
    }
    await load();
}

async function viewAccount(el) {
    const err = h('p', { class: 'error small', role: 'alert' });
    const cur = h('input', { type: 'password', id: 'cur', autocomplete: 'current-password' });
    const nw = h('input', { type: 'password', id: 'new', autocomplete: 'new-password' });
    const form = h('form', { class: 'card stack', novalidate: true },
        h('h2', {}, 'Change password'),
        h('div', { class: 'field' }, h('label', { for: 'cur' }, 'Current password'), cur),
        h('div', { class: 'field' }, h('label', { for: 'new' }, 'New password'), nw, h('span', { class: 'help' }, 'At least 10 characters. Other devices are signed out.')),
        err, h('button', { class: 'btn primary', type: 'submit' }, 'Update password'));
    form.addEventListener('submit', async (e) => {
        e.preventDefault(); err.textContent = '';
        try { await api('POST', '/api/auth/password', { currentPassword: cur.value, newPassword: nw.value }); cur.value = nw.value = ''; toast('Password updated'); }
        catch (ex) { err.textContent = ex.message; }
    });
    el.append(pageTitle('Account', `Signed in as ${state.user}.`), h('div', { class: 'stack' }, form,
        h('div', { class: 'card' }, h('button', { class: 'btn danger', onclick: async () => { await api('POST', '/api/auth/logout').catch(() => {}); state.user = null; state.csrf = null; boot(); } }, 'Sign out'))));
}

const VIEWS = { overview: viewOverview, sessions: viewSessions, pair: viewPair, customers: viewCustomers, pairings: viewPairings, notices: viewNotices, monitor: viewMonitor, commands: viewCommands, settings: viewSettings, apikeys: viewApiKeys, account: viewAccount };

// ───────────── boot ─────────────
async function boot() {
    try {
        const s = await fetch('/api/auth/state', { credentials: 'same-origin' }).then((r) => r.json());
        state.version = s.version || '';
        if (s.authenticated) { state.user = s.username; state.csrf = s.csrfToken; renderShell(); }
        else if (s.setupRequired) renderSetup();
        else renderLogin();
    } catch {
        document.getElementById('app').replaceChildren(h('div', { class: 'auth' }, h('div', { class: 'auth-card' }, brand(), h('p', { class: 'lead' }, 'Cannot reach the Nexa MD server.'), h('button', { class: 'btn primary', onclick: () => boot() }, 'Retry'))));
    }
}

window.addEventListener('hashchange', route);
boot();
