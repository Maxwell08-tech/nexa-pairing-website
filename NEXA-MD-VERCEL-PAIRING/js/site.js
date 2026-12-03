/**
 * NEXA-MD public website - shared helpers (no frameworks, no inline scripts: the CSP forbids them).
 * Every piece of text that comes from the server is inserted with textContent, never as HTML.
 */

const NS = 'http://www.w3.org/2000/svg';
const KEY = 'nexa_access';

export function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
        if (v === false || v == null) continue;
        if (k === 'class') el.className = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== false && kid != null) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
}

// ───── config & API ─────
let cfgPromise = null;
export function loadConfig() {
    cfgPromise ||= fetch('/config.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    return cfgPromise;
}

export async function apiBase() {
    const cfg = await loadConfig();
    return String(cfg.apiUrl || '').replace(/\/+$/, '');
}

export const saved = {
    get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } },
    set(value) { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* private mode */ } },
    clear() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
};

export class ApiError extends Error {
    constructor(message, status, code, retryAfter) { super(message); this.status = status; this.code = code; this.retryAfter = retryAfter; }
}

export async function api(method, path, { body, token } = {}) {
    const base = await apiBase();
    let res;
    try {
        res = await fetch(`${base}${path}`, {
            method,
            headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: body !== undefined ? JSON.stringify(body) : undefined,
            cache: 'no-store'
        });
    } catch {
        throw new ApiError('Cannot reach the Nexa MD server. Check your connection and try again.', 0, 'network');
    }
    let data = null;
    try { data = await res.json(); } catch { /* not json */ }
    if (!res.ok || !data || data.ok === false) {
        throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, data?.code, Number(res.headers.get('Retry-After')) || 0);
    }
    return data;
}

/**
 * Live state via Server-Sent Events. EventSource cannot send an Authorization header, so the stream is read
 * with fetch(). If the stream drops it reconnects with backoff and polls /status in the meantime.
 * Returns stop().
 */
export function watchState(token, onState, onLink = () => {}) {
    let stopped = false;
    let ctrl = null;
    let delay = 1000;
    let poll = null;

    const startPolling = () => {
        if (poll) return;
        poll = setInterval(async () => {
            try { onState(await api('GET', '/api/public/status', { token })); } catch (err) { if (err.status === 401) { stop(); onState({ state: 'disconnected', message: 'Access key is no longer valid.', invalid: true }); } }
        }, 4000);
    };
    const stopPolling = () => { if (poll) { clearInterval(poll); poll = null; } };

    async function connect() {
        if (stopped) return;
        ctrl = new AbortController();
        try {
            const res = await fetch(`${await apiBase()}/api/public/stream`, { headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal, cache: 'no-store' });
            if (res.status === 401) { onState({ state: 'disconnected', message: 'Access key is no longer valid.', invalid: true }); stop(); return; }
            if (!res.ok || !res.body) throw new Error('stream refused');
            onLink(true); stopPolling(); delay = 1000;
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buf = '';
            for (;;) {
                const { value, done } = await reader.read();
                if (done) break;
                buf += decoder.decode(value, { stream: true });
                let i;
                while ((i = buf.indexOf('\n\n')) !== -1) {
                    const block = buf.slice(0, i); buf = buf.slice(i + 2);
                    const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
                    if (data) { try { onState(JSON.parse(data)); } catch { /* ignore malformed */ } }
                }
            }
        } catch { /* fall through to retry */ }
        if (stopped) return;
        onLink(false); startPolling();
        setTimeout(connect, delay);
        delay = Math.min(delay * 2, 15000);
    }
    function stop() { stopped = true; ctrl?.abort(); stopPolling(); }
    connect();
    return stop;
}

// ───── UI helpers ─────
export function toast(message, kind = '') {
    let box = document.getElementById('toasts');
    if (!box) { box = h('div', { id: 'toasts', class: 'toasts', 'aria-live': 'polite' }); document.body.append(box); }
    const t = h('div', { class: `toast ${kind}`, role: kind === 'bad' ? 'alert' : 'status' }, message);
    box.append(t);
    setTimeout(() => t.remove(), 4500);
}

export async function copy(text, label = 'Copied to clipboard') {
    try { await navigator.clipboard.writeText(text); toast(label, 'ok'); }
    catch {
        const ta = h('textarea', { class: 'sr-hidden' }, text);
        document.body.append(ta); ta.select();
        try { document.execCommand('copy'); toast(label, 'ok'); } catch { toast('Copy failed - select the text and copy it manually.', 'bad'); }
        ta.remove();
    }
}

export function confirmDialog({ title, text, confirmLabel = 'Confirm', danger = false }) {
    return new Promise((resolve) => {
        const dlg = h('dialog', { 'aria-labelledby': 'dlg-title' },
            h('h3', { id: 'dlg-title' }, title), h('p', { class: 'muted' }, text),
            h('div', { class: 'btn-row' },
                h('button', { class: 'btn', type: 'button', onclick: () => dlg.close('no') }, 'Cancel'),
                h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, type: 'button', onclick: () => dlg.close('yes') }, confirmLabel)));
        dlg.addEventListener('close', () => { resolve(dlg.returnValue === 'yes'); dlg.remove(); });
        document.body.append(dlg);
        dlg.showModal();
    });
}

export const STATE_LABEL = { initializing: 'Initializing', waiting: 'Waiting for pairing', connected: 'Connected', disconnected: 'Disconnected', failed: 'Failed' };

export function statusBadge(state) {
    const el = h('span', { class: 'status', 'data-state': state || 'disconnected', role: 'status' }, h('span', { class: 'dot' }), h('span', { class: 'label' }, STATE_LABEL[state] || 'Disconnected'));
    return el;
}
export function setBadge(el, state) {
    el.dataset.state = state;
    el.querySelector('.label').textContent = STATE_LABEL[state] || state;
}

export function fmtDuration(sec) {
    sec = Math.max(0, Math.floor(sec));
    const d = Math.floor(sec / 86400), hr = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
    return d ? `${d}d ${hr}h` : hr ? `${hr}h ${m}m` : m ? `${m}m ${sec % 60}s` : `${sec}s`;
}

export function logo() {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 64 64'); svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', 'M32 5l21 12v30L32 59 11 47V17z');
    p.setAttribute('fill', 'none'); p.setAttribute('stroke', '#00f2ff'); p.setAttribute('stroke-width', '4'); p.setAttribute('stroke-linejoin', 'round');
    const n = document.createElementNS(NS, 'path');
    n.setAttribute('d', 'M22 44V22l20 20V20');
    n.setAttribute('fill', 'none'); n.setAttribute('stroke', '#2f6bff'); n.setAttribute('stroke-width', '5'); n.setAttribute('stroke-linecap', 'round'); n.setAttribute('stroke-linejoin', 'round');
    svg.append(p, n);
    return svg;
}

// ───── page chrome ─────
const PAGES = [['/', 'Home'], ['/pair.html', 'Pair'], ['/features.html', 'Features'], ['/bot.html', 'About'], ['/docs.html', 'How to pair'], ['/dashboard.html', 'My dashboard']];

export async function chrome(active) {
    const cfg = await loadConfig();
    const name = cfg.botName || 'Nexa MD';
    const menu = h('nav', { class: 'links', id: 'menu', 'aria-label': 'Main' }, PAGES.map(([href, label]) => h('a', { href, 'aria-current': href === active ? 'page' : false }, label)));
    const burger = h('button', { class: 'burger', type: 'button', 'aria-label': 'Menu', 'aria-expanded': 'false', 'aria-controls': 'menu', onclick: () => { const open = menu.classList.toggle('open'); burger.setAttribute('aria-expanded', String(open)); } }, '☰');
    document.body.prepend(h('header', { class: 'nav' }, h('div', { class: 'wrap' }, h('a', { class: 'brand', href: '/' }, logo(), h('span', {}, name)), menu, burger)));
    document.body.append(h('footer', {}, h('div', { class: 'wrap' }, h('span', {}, `© ${new Date().getFullYear()} ${name}. Not affiliated with WhatsApp or Meta.`), h('span', {}, h('a', { href: '/docs.html' }, 'Docs'), ' · ', h('a', { href: '/features.html' }, 'Features'), ' · ', h('a', { href: '/admin/' }, 'Admin')))));
    document.body.prepend(h('canvas', { id: 'bg', 'aria-hidden': 'true' }));
    drawBackground();
    // Announcement + maintenance banner
    try {
        const pub = await api('GET', '/api/public/config');
        const top = document.querySelector('header.nav');
        if (pub.maintenance) top.after(h('div', { class: 'banner warn', role: 'status' }, 'Maintenance: new pairings are paused. Connected accounts keep working.'));
        if (pub.announcement) top.after(h('div', { class: 'banner', role: 'status' }, pub.announcement));
        return pub;
    } catch { return null; }
}

function drawBackground() {
    const canvas = document.getElementById('bg');
    if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    let w, hgt, pts;
    const resize = () => {
        w = canvas.width = innerWidth; hgt = canvas.height = innerHeight;
        pts = Array.from({ length: Math.min(70, Math.floor(w * hgt / 22000)) }, () => ({ x: Math.random() * w, y: Math.random() * hgt, vx: (Math.random() - .5) * .3, vy: (Math.random() - .5) * .3 }));
    };
    resize(); addEventListener('resize', resize);
    (function tick() {
        ctx.clearRect(0, 0, w, hgt);
        for (const p of pts) {
            p.x += p.vx; p.y += p.vy;
            if (p.x < 0 || p.x > w) p.vx *= -1;
            if (p.y < 0 || p.y > hgt) p.vy *= -1;
            ctx.fillStyle = 'rgba(0,242,255,.55)'; ctx.fillRect(p.x, p.y, 2, 2);
        }
        for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
            const dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y, d = dx * dx + dy * dy;
            if (d < 14000) { ctx.strokeStyle = `rgba(0,242,255,${.14 * (1 - d / 14000)})`; ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[j].x, pts[j].y); ctx.stroke(); }
        }
        if (!document.hidden) requestAnimationFrame(tick); else setTimeout(tick, 500);
    })();
}
