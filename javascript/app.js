/* =========================================================
   INITIALISATION GLOBALE, HORLOGE, THÈME & DOCK MACOS
   ========================================================= */

function updateClock() {
    const now = new Date();
    const timeEl = document.getElementById('clock-time');
    const secEl = document.getElementById('clock-seconds');
    const dateEl = document.getElementById('clock-date');

    if (timeEl) {
        timeEl.textContent = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }
    if (secEl) {
        secEl.textContent = String(now.getSeconds()).padStart(2, '0');
    }
    if (dateEl) {
        dateEl.textContent = now.toLocaleDateString('fr-FR', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        });
    }
}

function syncThemeButton() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const icon = document.getElementById('theme-icon');
    const label = document.getElementById('theme-label');

    if (icon && label) {
        if (current === 'dark') {
            icon.setAttribute('data-lucide', 'sun');
            icon.className = 'w-4 h-4 text-amber-400';
            label.textContent = 'Mode Clair';
        } else {
            icon.setAttribute('data-lucide', 'moon');
            icon.className = 'w-4 h-4 text-indigo-500';
            label.textContent = 'Mode Sombre';
        }
    }
    renderIcons();
}

function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch (e) { }
    syncThemeButton();
}

/* Génère la barre de navigation Dock façon macOS / PC en bas de toutes les pages */
function renderMacOSDock() {
    const dockContainer = document.getElementById('macos-dock-container');
    if (!dockContainer) return;

    const path = window.location.pathname;
    const isLights = path.includes('lights.html');
    const isMusic = path.includes('music.html');
    const isOutside = path.includes('outside.html');
    const isPerso = path.includes('perso.html');
    const isHome =
        path.endsWith('index.html') ||
        path.endsWith('/') ||
        (!isLights && !isMusic && !isOutside && !isPerso);

    let savedApp = 'deezer';
    try {
        const s = localStorage.getItem('home_dashboard_music_app');
        if (s === 'soundcloud' || s === 'deezer') savedApp = s;
    } catch (e) { }

    const musicColorClass = savedApp === 'deezer' ? 'text-violet-600 dark:text-violet-400' : 'text-orange-500';
    const musicActiveClass = savedApp === 'deezer' ? 'active bg-violet-600/20 text-violet-600 dark:text-violet-400' : 'active bg-orange-500/20 text-orange-500';

    dockContainer.innerHTML = `
    <div class="macos-dock">
      <a href="./index.html" class="dock-item dock-home ${isHome ? 'active' : 'theme-pill'}" title="Accueil">
        <i data-lucide="layout-grid" class="w-6 h-6 dock-icon-home"></i>
      </a>

      <div class="dock-separator"></div>

      <a href="./lights.html" class="dock-item dock-lights ${isLights ? 'active' : 'theme-pill'}" title="Lumières">
        <i data-lucide="lightbulb" class="w-6 h-6 dock-icon-lights"></i>
      </a>

      <a href="./music.html" class="dock-item ${isMusic ? musicActiveClass : `theme-pill ${musicColorClass}`}" title="Musique">
        <i data-lucide="headphones" class="w-6 h-6"></i>
      </a>

      <a href="./outside.html" class="dock-item dock-weather ${isOutside ? 'active' : 'theme-pill'}" title="Météo & Transports">
        <i data-lucide="cloud-sun" class="w-6 h-6 dock-icon-weather"></i>
      </a>

      <a href="./perso.html" class="dock-item ${isPerso ? 'active' : 'theme-pill'}" style="${isPerso ? 'background: var(--badge-calendar-bg); color: var(--badge-calendar-fg);' : 'color: var(--badge-calendar-fg);'}" title="Agenda, Courses & Todoist">
        <i data-lucide="calendar-check" class="w-6 h-6"></i>
      </a>
    </div>
  `;

    renderIcons();
}

function initDashboard() {
    fetchLiveWeather();
    fetchLiveTransport();
    renderMacOSDock();
    syncThemeButton();
    updateClock();
    setInterval(updateClock, 1000);
    setInterval(fetchLiveWeather, 600000);
    if (typeof fetchLiveTransport === 'function') {
        setInterval(refreshMetroTimes, 60000);
    }

    if (typeof refreshLightsUI === 'function') refreshLightsUI();
    if (typeof initMusicModule === 'function') {
        initMusicModule();
    } else if (typeof renderMusicUI === 'function') {
        renderMusicUI();
    }
    if (typeof renderMetroWidgets === 'function') renderMetroWidgets();
    if (typeof renderWeatherForecast === 'function') renderWeatherForecast();
    renderIcons();
}

(function syncDetailsHoverWithWidgetBadge() {
    function _resolveBadgeAccentColor(badgeEl) {
        if (!badgeEl) return '';
        const cs = getComputedStyle(badgeEl);

        const borderCol = cs.borderTopColor;
        if (
            borderCol &&
            borderCol !== 'rgba(0, 0, 0, 0)' &&
            borderCol !== 'transparent'
        ) {
            return borderCol;
        }

        if (
            cs.color &&
            cs.color !== 'rgba(0, 0, 0, 0)' &&
            cs.color !== 'transparent'
        ) {
            return cs.color;
        }

        return cs.backgroundColor || '';
    }

    function applyDetailsHoverColors() {
        const sections = document.querySelectorAll('section[data-widget-id]');
        sections.forEach((section) => {
            const widgetId = section.getAttribute('data-widget-id');
            const linkEl = section.querySelector('[data-details-link]');
            if (!widgetId || !linkEl) return;

            const badgeEl =
                section.querySelector(`.badge-${widgetId}`) ||
                section.querySelector('[class*="badge-"]');

            const accent = _resolveBadgeAccentColor(badgeEl);
            if (accent) {
                linkEl.style.setProperty('--details-hover-border', accent);
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', applyDetailsHoverColors);
    } else {
        applyDetailsHoverColors();
    }

    if (typeof MutationObserver !== 'undefined') {
        const attrObserver = new MutationObserver(applyDetailsHoverColors);
        attrObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-theme', 'data-ui-theme']
        });
    }

    window.applyDetailsHoverColors = applyDetailsHoverColors;
})();

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDashboard);
} else {
    initDashboard();
}