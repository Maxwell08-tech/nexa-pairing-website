import { chrome, api, watchState, saved, toast, confirmDialog, statusBadge, setBadge, fmtDuration, h } from './site.js';

await chrome('/dashboard.html');
const $ = (id) => document.getElementById(id);
const badge = statusBadge('disconnected');
$('badge-slot').append(badge);
let token = saved.get()?.token || null;
let stop = null;
let startedAt = 0;
let onlineSince = 0;

function showOnly(id) { for (const x of ['login', 'app', 'gone']) $(x).classList.toggle('hidden', x !== id); }

function applyState(s) {
    if (s.invalid) { saved.clear(); token = null; stop?.(); showOnly('login'); $('lerr').textContent = 'That access key is no longer valid.'; return; }
    setBadge(badge, s.state);
    $('num').textContent = s.number ? `+${s.number}` : '';
    $('sid').textContent = s.sessionId || '';
    $('lasterr').textContent = s.state === 'connected' ? '' : (s.message || '');
}

async function load() {
    try {
        const me = await api('GET', '/api/public/me', { token });
        if (!me.exists) { showOnly('gone'); return; }
        showOnly('app');
        applyState(me);
        $('ver').textContent = me.botVersion;
        $('cmds').textContent = `${me.commands.active} of ${me.commands.total}`;
        $('since').textContent = me.connectedAt ? new Date(me.connectedAt).toLocaleString() : '-';
        onlineSince = me.onlineSince || 0;
        tickUp();
        buildSettings(me);
    } catch (e) {
        if (e.status === 401) { saved.clear(); token = null; showOnly('login'); } else toast(e.message, 'bad');
    }
}

function tickUp() { $('up').textContent = onlineSince ? fmtDuration((Date.now() - onlineSince) / 1000) : 'Not online'; }
setInterval(tickUp, 1000);

function buildSettings(me) {
    const box = $('fields');
    box.replaceChildren();
    for (const f of me.settingsSchema) {
        const id = `f-${f.key}`;
        const val = me.settings[f.key];
        if (f.type === 'bool') {
            box.append(h('div', { class: 'switch-row' }, h('div', {}, h('label', { for: id, class: 'flush' }, f.label), h('div', { class: 'help flush' }, f.help)),
                h('input', { id, type: 'checkbox', 'data-key': f.key, checked: val === 'true' })));
        } else if (f.type === 'enum') {
            box.append(h('div', { class: 'field' }, h('label', { for: id }, f.label), h('select', { id, 'data-key': f.key }, f.options.map((o) => h('option', { value: o, selected: o === val }, o))), h('div', { class: 'help' }, f.help)));
        } else {
            const tag = f.key === 'AUTO_REPLY_MSG' ? 'textarea' : 'input';
            const el = h(tag, { id, 'data-key': f.key, maxlength: f.max, type: f.type === 'int' ? 'number' : 'text', min: f.min, max: f.type === 'int' ? f.max : undefined, autocomplete: 'off' });
            el.value = val;
            box.append(h('div', { class: 'field' }, h('label', { for: id }, f.label), el, h('div', { class: 'help' }, f.help)));
        }
    }
}

$('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const values = {};
    for (const el of $('fields').querySelectorAll('[data-key]')) values[el.dataset.key] = el.type === 'checkbox' ? String(el.checked) : el.value;
    try { await api('PUT', '/api/public/me/settings', { token, body: { values } }); toast('Settings saved', 'ok'); } catch (err) { toast(err.message, 'bad'); }
});

async function action(label, fn) {
    try { const r = await fn(); if (r) applyState(r); toast(label, 'ok'); } catch (e) { toast(e.message, 'bad'); }
}
$('reconnect').addEventListener('click', () => action('Reconnecting…', () => api('POST', '/api/public/me/reconnect', { token, body: {} })));
$('disconnect').addEventListener('click', async () => {
    if (await confirmDialog({ title: 'Disconnect this session?', text: 'The bot stops answering until you reconnect. Your login stays saved.', confirmLabel: 'Disconnect' })) {
        action('Disconnected', () => api('POST', '/api/public/me/disconnect', { token, body: {} }));
    }
});
$('delete').addEventListener('click', async () => {
    if (!await confirmDialog({ title: 'Delete this session?', text: 'This logs the bot out of your WhatsApp and erases the stored login. You will need to pair again.', confirmLabel: 'Delete session', danger: true })) return;
    try { await api('DELETE', '/api/public/me', { token, body: { confirm: true } }); stop?.(); saved.clear(); token = null; toast('Session deleted', 'ok'); showOnly('gone'); } catch (e) { toast(e.message, 'bad'); }
});
$('signout').addEventListener('click', () => { stop?.(); saved.clear(); token = null; showOnly('login'); toast('Signed out of this device', 'ok'); });

$('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('lerr').textContent = '';
    const t = $('tok').value.trim();
    if (!/^nxs_[A-Za-z0-9_-]{40,60}$/.test(t)) { $('lerr').textContent = 'That does not look like an access key.'; return; }
    try {
        const me = await api('GET', '/api/public/me', { token: t });
        saved.set({ token: t, number: me.number });
        token = t; $('tok').value = '';
        await start();
    } catch (err) { $('lerr').textContent = err.status === 401 ? 'That access key is not valid.' : err.message; }
});

async function start() {
    await load();
    if (token) { stop?.(); stop = watchState(token, (s) => { applyState(s); if (s.state === 'connected' || s.state === 'disconnected') load(); }, (up) => $('live').classList.toggle('off', !up)); }
}

if (token) await start(); else showOnly('login');
