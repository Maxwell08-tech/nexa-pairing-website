try { document.documentElement.dataset.theme = localStorage.getItem('nexa-theme') || 'dark'; } catch { document.documentElement.dataset.theme = 'dark'; }
