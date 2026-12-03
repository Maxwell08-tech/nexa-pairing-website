import { chrome } from './site.js';
const pub = await chrome('/');
if (pub) {
    const set = (id, v) => { document.getElementById(id).textContent = String(v); };
    set('s-conn', pub.stats.connected); set('s-total', pub.stats.total); set('s-cmd', pub.stats.commands); set('s-slots', pub.stats.slotsLeft);
}
