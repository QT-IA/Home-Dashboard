const TV_API_URL = 'http://127.0.0.1:5008/api/tv/launch';

const TV_APPS = [
    { id: 'netflix',  label: 'Netflix',      mark: 'N',  accent: '#e50914' },
    { id: 'canal',    label: 'Canal+',       mark: 'C+', accent: '#111827' },
    { id: 'prime',    label: 'Prime Vidéo',  mark: '▶',  accent: '#00a8e1' },
    { id: 'disney',   label: 'Disney+',      mark: 'D+', accent: '#2563eb' },
    { id: 'youtube',  label: 'YouTube',      mark: '▷',  accent: '#ff0000' }
];

function renderTvWidget() {
    const grid = document.getElementById('tv-apps-grid');
    if (!grid) return;

    grid.innerHTML = TV_APPS.map((app) => `
        <button type="button" data-tv-app="${app.id}"
            style="--tv-app-accent: ${app.accent};"
            class="tv-app-btn sub-card p-3 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all hover:-translate-y-0.5 active:scale-95">
            <span class="tv-app-icon" aria-hidden="true">${app.mark}</span>
            <span class="text-[11px] font-extrabold truncate max-w-full">${app.label}</span>
        </button>
    `).join('');

    grid.querySelectorAll('[data-tv-app]').forEach((btn) => {
        btn.addEventListener('click', () => launchTvApp(btn.dataset.tvApp, btn));
    });
}

async function launchTvApp(appId, btnEl) {
    const subEl = document.getElementById('tv-subtitle');
    const app = TV_APPS.find((a) => a.id === appId);
    if (!app) return;

    btnEl.disabled = true;
    btnEl.classList.add('is-launching');
    if (subEl) subEl.textContent = `Allumage & lancement de ${app.label}...`;

    try {
        const res = await fetch(TV_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ app: appId, wakeIfOff: true })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (subEl) subEl.textContent = `${app.label} lancée sur TCL 43P618`;
    } catch (_) {
        if (subEl) subEl.textContent = `API TV indisponible (${app.label})`;
    } finally {
        setTimeout(() => {
            btnEl.disabled = false;
            btnEl.classList.remove('is-launching');
        }, 1200);
    }
}

document.addEventListener('DOMContentLoaded', renderTvWidget);