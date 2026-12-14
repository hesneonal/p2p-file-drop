// ── DARK MODE TOGGLE (sama persis dengan personal site) ──
const skyBtn = document.getElementById('sky-toggle');
const body   = document.body;

if (localStorage.getItem('dark') === 'true') body.classList.add('dark');

skyBtn.addEventListener('click', () => {
  const isDark = body.classList.contains('dark');
  if (!isDark) {
    skyBtn.classList.add('blowing');
    setTimeout(() => {
      skyBtn.classList.remove('blowing');
      body.classList.add('dark');
      localStorage.setItem('dark', 'true');
    }, 420);
  } else {
    body.classList.remove('dark');
    localStorage.setItem('dark', 'false');
  }
});


// ── URL SHORTENER ──
const API_URL = 'api.php';
const BASE_URL = window.location.origin + window.location.pathname.replace(/index\.html$/, '');

const urlInput    = document.getElementById('url-input');
const aliasInput  = document.getElementById('alias-input');
const shortenBtn  = document.getElementById('shorten-btn');
const statusEl    = document.getElementById('form-status');
const resultBox   = document.getElementById('result-box');
const resultLink  = document.getElementById('result-link');
const copyBtn     = document.getElementById('copy-btn');
const linksListEl = document.getElementById('links-list');

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function formatDate(isoString) {
  return new Date(isoString).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

// ── Buat link pendek ──
async function shortenUrl() {
  const url   = urlInput.value.trim();
  const alias = aliasInput.value.trim();

  if (!url) {
    statusEl.textContent = 'URL wajib diisi ya.';
    return;
  }

  shortenBtn.disabled    = true;
  shortenBtn.textContent = 'memproses...';
  statusEl.textContent   = '';
  resultBox.style.display = 'none';

  try {
    const res = await fetch(API_URL, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ url, alias }),
    });

    const json = await res.json();

    if (!res.ok || !json.success) {
      statusEl.textContent = json.error || 'Gagal membuat link pendek.';
      return;
    }

    const shortUrl = BASE_URL + json.alias;
    resultLink.href = shortUrl;
    resultLink.textContent = shortUrl;
    resultBox.style.display = 'block';

    urlInput.value   = '';
    aliasInput.value = '';
    statusEl.textContent = 'berhasil! link pendek siap dipakai 🎉';

    loadLinks();

  } catch (err) {
    statusEl.textContent = 'ada yang salah, coba lagi ya.';
    console.error('[Shortener] Error:', err);
  } finally {
    shortenBtn.disabled    = false;
    shortenBtn.textContent = 'pendekin →';
  }
}

// ── Salin ke clipboard ──
copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(resultLink.href);
    copyBtn.textContent = 'tersalin!';
    setTimeout(() => { copyBtn.textContent = 'salin'; }, 1500);
  } catch {
    statusEl.textContent = 'gagal menyalin, salin manual ya.';
  }
});

// ── Load daftar semua link ──
async function loadLinks() {
  linksListEl.innerHTML = '<div class="links-loading">memuat daftar link...</div>';
  try {
    const res  = await fetch(API_URL + '?action=list&t=' + Date.now());
    const json = await res.json();

    if (!json.success || !json.data.length) {
      linksListEl.innerHTML = '<div class="links-loading">belum ada link. bikin yang pertama! 👋</div>';
      return;
    }

    linksListEl.innerHTML = json.data.map(link => {
      const shortUrl = BASE_URL + link.alias;
      return `
        <div class="link-item">
          <div class="link-info">
            <a href="${escapeHtml(shortUrl)}" class="link-alias" target="_blank" rel="noopener noreferrer">/${escapeHtml(link.alias)}</a>
            <div class="link-original" title="${escapeHtml(link.original_url)}">${escapeHtml(link.original_url)}</div>
          </div>
          <div class="link-meta">
            <span class="link-clicks">${link.clicks} klik</span>
          </div>
        </div>`;
    }).join('');

  } catch (err) {
    linksListEl.innerHTML = '<div class="links-loading">gagal memuat daftar link.</div>';
    console.error('[Shortener] Load error:', err);
  }
}

shortenBtn.addEventListener('click', shortenUrl);
urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') shortenUrl(); });
aliasInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') shortenUrl(); });

loadLinks();
