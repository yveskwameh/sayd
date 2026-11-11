// The chosen theme before the page draws (a file, not inline, so the content policy can forbid inline scripts).
try { const t = new URLSearchParams(location.search).get('theme') || localStorage.getItem('theme'); if (t) document.documentElement.dataset.theme = t } catch {}
