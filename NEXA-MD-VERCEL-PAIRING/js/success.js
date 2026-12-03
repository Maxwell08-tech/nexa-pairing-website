import { chrome, api, watchState, saved, copy, h } from './site.js';
const pub = await chrome('/pair.html');
const $ = (id) => document.getElementById(id);
const auth = saved.get();

function none() { $('spin').classList.add('hidden'); $('none').classList.remove('hidden'); $('title').textContent = 'Nothing to show'; }

if (!auth?.token) none();
else {
    if (pub) $('menuCmd').textContent = `${pub.prefix}menu`;
    let stop = null;
    const finish = (state) => {
        if (state.state === 'connected') {
            stop?.();
            $('spin').classList.add('hidden');
            $('title').textContent = 'You are connected!';
            $('lead').textContent = `+${auth.number} is now linked to ${pub?.botName || 'Nexa MD'}.`;
            if (state.customer?.customerId) {
                $('card').append(h('p', { class: 'lead' }, `Your NEXA customer ID: ${state.customer.customerId}`), h('p', { class: 'muted small' }, 'Send this ID with your payment confirmation to the administrator. Your subscription starts after payment is approved.'));
            }
            $('key').value = auth.token;
            $('done').classList.remove('hidden');
        } else if (state.invalid || state.state === 'failed' || (state.state === 'disconnected' && !state.message?.includes('Reconnect'))) {
            stop?.();
            $('spin').classList.add('hidden');
            $('title').textContent = 'Not connected yet';
            $('lead').textContent = state.message || 'The link was not completed.';
            $('card').append(h('a', { class: 'btn primary', href: '/pair.html' }, 'Try again'));
        } else {
            $('title').textContent = 'Finishing the link…';
            $('lead').textContent = 'Waiting for WhatsApp to confirm.';
        }
    };
    stop = watchState(auth.token, finish);
    $('copyKey').addEventListener('click', () => copy(auth.token, 'Access key copied'));
}
