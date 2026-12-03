import { chrome, api, ApiError, watchState, saved, copy, toast, statusBadge, setBadge, h } from './site.js';
import { drawQr } from './qr.js';

await chrome('/pair.html');
const $ = (id) => document.getElementById(id);
const form = $('form'), panel = $('panel'), input = $('number'), err = $('err'), go = $('go');
const badge = statusBadge('initializing');
$('badge-slot').append(badge);

let method = 'code';
let token = null;
let stop = null;
let tick = null;
let lastQr = '';

for (const tab of document.querySelectorAll('[role="tab"]')) {
    tab.addEventListener('click', () => {
        method = tab.dataset.method;
        document.querySelectorAll('[role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
        go.textContent = method === 'qr' ? 'Generate QR code' : 'Generate pairing code';
    });
}

const prior = saved.get();
if (prior?.number) input.value = prior.number;

function show(which) {
    $('working').classList.toggle('hidden', which !== 'working');
    $('codeBox').classList.toggle('hidden', which !== 'code');
    $('qrBox').classList.toggle('hidden', which !== 'qr');
    $('howCode').classList.toggle('hidden', which === 'qr');
    $('howQr').classList.toggle('hidden', which !== 'qr');
}

function countdown(expiresAt) {
    clearInterval(tick);
    const out = $('expiry');
    const update = () => {
        const left = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
        out.textContent = left ? `Expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Expired. Generate a new one.';
        if (!left) clearInterval(tick);
    };
    update();
    tick = setInterval(update, 1000);
}

function render(state) {
    if (state.invalid) return;
    const s = state.state === 'waiting' ? 'waiting' : state.state;
    setBadge(badge, s);
    $('perr').textContent = '';
    if (s === 'connected') {
        stop?.(); clearInterval(tick);
        location.href = '/success.html';
        return;
    }
    if (s === 'waiting') {
        if (state.method === 'qr' && state.qr) {
            show('qr');
            if (state.qr !== lastQr) { lastQr = state.qr; drawQr($('qr'), state.qr, { size: 300 }); }
        } else if (state.code) {
            show('code');
            $('code').textContent = state.code;
        }
        if (state.expiresAt) countdown(state.expiresAt);
        return;
    }
    clearInterval(tick);
    $('expiry').textContent = '';
    if (s === 'failed' || s === 'disconnected') {
        show('none');
        $('perr').textContent = state.message || (s === 'failed' ? 'Pairing failed. Generate a new code and try again.' : 'The link was closed. Generate a new code.');
    } else {
        show('working');
    }
}

async function start() {
    err.textContent = '';
    const number = input.value.replace(/\D/g, '');
    if (number.length < 8 || number.length > 15) { err.textContent = 'Enter your number with country code, digits only (for example 254700000001).'; input.focus(); return; }
    go.disabled = true; $('regen').disabled = true;
    stop?.(); stop = null; lastQr = '';
    try {
        const existing = saved.get();
        const res = await api('POST', '/api/public/pair', { body: { number, method }, token: existing?.number === number ? existing.token : undefined });
        token = res.token;
        saved.set({ token, number: res.number });
        form.classList.add('hidden'); panel.classList.remove('hidden');
        setBadge(badge, 'waiting');
        render({ state: 'waiting', method: res.method, code: res.code, qr: res.qr, expiresAt: res.expiresAt });
        stop = watchState(token, render, (up) => { $('live').classList.toggle('off', !up); });
    } catch (e) {
        const wait = e instanceof ApiError && e.retryAfter ? ` Try again in ${Math.ceil(e.retryAfter / 60)} min.` : '';
        const msg = e.message + (e.status === 429 ? wait : '');
        if (panel.classList.contains('hidden')) err.textContent = msg; else $('perr').textContent = msg;
        toast(msg, 'bad');
    } finally {
        go.disabled = false; $('regen').disabled = false;
    }
}

form.addEventListener('submit', (e) => { e.preventDefault(); start(); });
$('regen').addEventListener('click', () => { show('working'); start(); });
$('copyBtn').addEventListener('click', () => copy($('code').textContent.replace(/\s/g, ''), 'Pairing code copied'));
$('cancel').addEventListener('click', () => {
    stop?.(); clearInterval(tick);
    panel.classList.add('hidden'); form.classList.remove('hidden');
});
