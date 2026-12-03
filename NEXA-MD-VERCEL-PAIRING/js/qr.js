/**
 * Minimal QR Code encoder (byte mode, error correction level L, versions 1-16).
 * Dependency-free so it can run under the strict CSP; used to draw WhatsApp login QR codes.
 * qrMatrix(text) -> boolean[][]  (true = dark module, without quiet zone)
 */

// [ecCodewordsPerBlock, blocksInGroup1, dataCodewordsGroup1, blocksInGroup2, dataCodewordsGroup2] for level L
const L_TABLE = {
    1: [7, 1, 19, 0, 0], 2: [10, 1, 34, 0, 0], 3: [15, 1, 55, 0, 0], 4: [20, 1, 80, 0, 0], 5: [26, 1, 108, 0, 0],
    6: [18, 2, 68, 0, 0], 7: [20, 2, 78, 0, 0], 8: [24, 2, 97, 0, 0], 9: [30, 2, 116, 0, 0], 10: [18, 2, 68, 2, 69],
    11: [20, 4, 81, 0, 0], 12: [24, 2, 92, 2, 93], 13: [26, 4, 107, 0, 0], 14: [30, 3, 115, 1, 116],
    15: [22, 5, 87, 1, 88], 16: [24, 5, 98, 1, 99]
};
const ALIGN = {
    2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46],
    10: [6, 28, 50], 11: [6, 30, 54], 12: [6, 32, 58], 13: [6, 34, 62], 14: [6, 26, 46, 66], 15: [6, 26, 48, 70], 16: [6, 26, 50, 74]
};

const EXP = new Array(512), LOG = new Array(256);
(() => {
    let x = 1;
    for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();
const gmul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
        const next = new Array(poly.length + 1).fill(0);
        for (let j = 0; j < poly.length; j++) {
            next[j] ^= poly[j];
            next[j + 1] ^= gmul(poly[j], EXP[i]);
        }
        poly = next;
    }
    return poly;
}

function rsRemainder(data, degree) {
    const gen = rsGenerator(degree);
    const res = new Array(degree).fill(0);
    for (const byte of data) {
        const factor = byte ^ res.shift();
        res.push(0);
        for (let i = 0; i < degree; i++) res[i] ^= gmul(gen[i + 1], factor);
    }
    return res;
}

function capacity(v) {
    const [, b1, d1, b2, d2] = L_TABLE[v];
    return b1 * d1 + b2 * d2;
}

function utf8(text) {
    return Array.from(new TextEncoder().encode(text));
}

function buildCodewords(bytes, version) {
    const total = capacity(version);
    const bits = [];
    const push = (value, len) => { for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
    push(0b0100, 4);
    push(bytes.length, version <= 9 ? 8 : 16);
    for (const b of bytes) push(b, 8);
    push(0, Math.min(4, total * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let pad = 0xec; data.length < total; pad ^= 0xec ^ 0x11) data.push(pad);

    const [ecLen, b1, d1, b2, d2] = L_TABLE[version];
    const blocks = [];
    let offset = 0;
    for (let i = 0; i < b1 + b2; i++) {
        const size = i < b1 ? d1 : d2;
        const chunk = data.slice(offset, offset + size);
        offset += size;
        blocks.push({ data: chunk, ec: rsRemainder(chunk, ecLen) });
    }
    const out = [];
    const maxData = Math.max(d1, b2 ? d2 : 0);
    for (let i = 0; i < maxData; i++) for (const b of blocks) if (i < b.data.length) out.push(b.data[i]);
    for (let i = 0; i < ecLen; i++) for (const b of blocks) out.push(b.ec[i]);
    return out;
}

function bch(value, poly, bitsLen) {
    let v = value << bitsLen;
    const polyLen = poly.toString(2).length;
    for (let i = (value.toString(2).length + bitsLen) - polyLen; i >= 0; i--) {
        if ((v >>> (i + polyLen - 1)) & 1) v ^= poly << i;
    }
    return v;
}

const MASKS = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
];

function penalty(m) {
    const n = m.length;
    let score = 0;
    for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < n; i++) {
            let run = 1;
            for (let j = 1; j < n; j++) {
                const a = pass ? m[j][i] : m[i][j], b = pass ? m[j - 1][i] : m[i][j - 1];
                if (a === b) { run++; if (run === 5) score += 3; else if (run > 5) score++; } else run = 1;
            }
        }
    }
    for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) {
        const v = m[r][c];
        if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
    }
    const pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    const rev = [...pat].reverse();
    const at = (get) => {
        for (let i = 0; i < n; i++) for (let j = 0; j <= n - 11; j++) {
            let a = true, b = true;
            for (let k = 0; k < 11; k++) {
                const v = get(i, j + k) ? 1 : 0;
                if (v !== pat[k]) a = false;
                if (v !== rev[k]) b = false;
                if (!a && !b) break;
            }
            if (a) score += 40;
            if (b) score += 40;
        }
    };
    at((i, j) => m[i][j]);
    at((i, j) => m[j][i]);
    let dark = 0;
    for (const row of m) for (const v of row) if (v) dark++;
    score += Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
    return score;
}

export function qrMatrix(text) {
    const bytes = utf8(String(text));
    let version = 0;
    for (let v = 1; v <= 16; v++) {
        const lenBits = v <= 9 ? 8 : 16;
        if (4 + lenBits + bytes.length * 8 <= capacity(v) * 8) { version = v; break; }
    }
    if (!version) throw new Error('Text is too long for the QR encoder');

    const n = 17 + 4 * version;
    const modules = Array.from({ length: n }, () => new Array(n).fill(false));
    const reserved = Array.from({ length: n }, () => new Array(n).fill(false));
    const set = (r, c, v, res = true) => { modules[r][c] = v; if (res) reserved[r][c] = true; };

    const finder = (r0, c0) => {
        for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
            const rr = r0 + r, cc = c0 + c;
            if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
            const dark = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6)) || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
            set(rr, cc, dark);
        }
    };
    finder(0, 0); finder(0, n - 7); finder(n - 7, 0);

    for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }

    const centers = ALIGN[version] || [];
    for (const r of centers) for (const c of centers) {
        // Skip only the three corners that hold finder patterns; centres on the timing lines are valid.
        if ((r <= 8 && c <= 8) || (r <= 8 && c >= n - 9) || (r >= n - 9 && c <= 8)) continue;
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
            set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
    }

    set(n - 8, 8, true); // dark module
    for (let i = 0; i < 9; i++) { reserved[8][i] = true; reserved[i][8] = true; }
    for (let i = 0; i < 8; i++) { reserved[8][n - 1 - i] = true; reserved[n - 1 - i][8] = true; }
    if (version >= 7) for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { reserved[i][n - 11 + j] = true; reserved[n - 11 + j][i] = true; }

    // data placement (zig-zag)
    const codewords = buildCodewords(bytes, version);
    const dataBits = [];
    for (const cw of codewords) for (let i = 7; i >= 0; i--) dataBits.push((cw >>> i) & 1);
    const place = () => {
        let idx = 0, up = true;
        for (let col = n - 1; col > 0; col -= 2) {
            if (col === 6) col--;
            for (let step = 0; step < n; step++) {
                const r = up ? n - 1 - step : step;
                for (let k = 0; k < 2; k++) {
                    const c = col - k;
                    if (reserved[r][c]) continue;
                    modules[r][c] = idx < dataBits.length ? dataBits[idx++] === 1 : false;
                }
            }
            up = !up;
        }
    };
    place();

    const drawFormat = (m, mask) => {
        const data = (0b01 << 3) | mask; // level L = 01
        const bitsVal = ((data << 10) | bch(data, 0x537, 10)) ^ 0x5412;
        const bit = (i) => ((bitsVal >>> i) & 1) === 1;
        for (let i = 0; i <= 5; i++) m[i][8] = bit(i);
        m[7][8] = bit(6); m[8][8] = bit(7); m[8][7] = bit(8);
        for (let i = 9; i < 15; i++) m[8][14 - i] = bit(i);
        for (let i = 0; i < 8; i++) m[8][n - 1 - i] = bit(i);
        for (let i = 8; i < 15; i++) m[n - 15 + i][8] = bit(i);
        m[n - 8][8] = true;
    };
    const drawVersion = (m) => {
        if (version < 7) return;
        const bitsVal = (version << 12) | bch(version, 0x1f25, 12);
        for (let i = 0; i < 18; i++) {
            const b = ((bitsVal >>> i) & 1) === 1;
            const a = Math.floor(i / 3), c = (i % 3) + n - 11;
            m[a][c] = b; m[c][a] = b;
        }
    };

    let best = null, bestScore = Infinity;
    for (let mask = 0; mask < 8; mask++) {
        const m = modules.map((row) => row.slice());
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!reserved[r][c] && MASKS[mask](r, c)) m[r][c] = !m[r][c];
        drawFormat(m, mask);
        drawVersion(m);
        const s = penalty(m);
        if (s < bestScore) { bestScore = s; best = m; }
    }
    return best;
}

/** Draw a QR matrix to a canvas (dark modules in `dark`, light background). */
export function drawQr(canvas, text, { size = 280, dark = '#000000', light = '#ffffff', quiet = 4 } = {}) {
    const m = qrMatrix(text);
    const cells = m.length + quiet * 2;
    const scale = Math.max(1, Math.floor(size / cells));
    const px = cells * scale;
    canvas.width = canvas.height = px;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = light; ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = dark;
    for (let r = 0; r < m.length; r++) for (let c = 0; c < m.length; c++) if (m[r][c]) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
}
