import { chrome } from './site.js';
const pub = await chrome('/bot.html');
if (pub) {
    document.getElementById('ver').textContent = pub.version;
    document.getElementById('prefix').textContent = pub.prefix;
    document.getElementById('cmds').textContent = pub.stats.commands;
    document.getElementById('online').textContent = pub.stats.connected;
}
