(function () {
    if (typeof window.toggleDashboardEditMode === 'function') return;

    const LAYOUT_STORAGE_KEY = 'home_dashboard_layout';
    const UI_THEME_STORAGE_KEY = 'home_dashboard_ui_theme';

    const UI_THEMES = [
        { id: 'classic', label: 'Classique', swatches: ['#38bdf8', '#e2e8f0', '#0f172a'] },
        { id: 'wood-forest', label: 'Vert / Orange / Bois', swatches: ['#16a34a', '#f97316', '#92400e'] },
        { id: 'amber-dusk', label: 'Ambre & Crépuscule', swatches: ['#f59e0b', '#fb7185', '#4c1d95'] },
        { id: 'cyber-neon', label: 'Néon / Cyber', swatches: ['#22d3ee', '#a855f7', '#091326'] }
    ];

    let isEditMode = false;

    function getActiveUiTheme() {
        try {
            const saved = localStorage.getItem(UI_THEME_STORAGE_KEY);
            if (UI_THEMES.some((t) => t.id === saved)) return saved;
        } catch (_) {}
        return document.documentElement.getAttribute('data-ui-theme') || 'classic';
    }

    function renderEditThemesBar() {
        const bar = document.getElementById('edit-themes-bar');
        if (!bar) return;

        const current = getActiveUiTheme();
        bar.innerHTML = UI_THEMES.map((theme) => {
            const active = current === theme.id;
            const dotsHtml = theme.swatches
                .map((c) => `<span class="theme-swatch-dot" style="background-color: ${c};"></span>`)
                .join('');

            return `
                <button type="button" data-ui-theme-choice="${theme.id}"
                    aria-pressed="${active ? 'true' : 'false'}"
                    class="edit-theme-chip ${active ? 'is-active' : ''}">
                    <span class="theme-swatch-dots">${dotsHtml}</span>
                    <span>${theme.label}</span>
                </button>
            `;
        }).join('');
    }

    function applyUiTheme(themeId, persist = true) {
        const valid = UI_THEMES.some((t) => t.id === themeId) ? themeId : 'classic';
        document.documentElement.setAttribute('data-ui-theme', valid);
        if (persist) {
            try {
                localStorage.setItem(UI_THEME_STORAGE_KEY, valid);
            } catch (_) {}
        }
        renderEditThemesBar();
        if (typeof window.renderIcons === 'function') {
            window.renderIcons();
        } else if (window.lucide && typeof window.lucide.createIcons === 'function') {
            window.lucide.createIcons();
        }
    }

    function toggleDashboardEditMode(forceState) {
        isEditMode = typeof forceState === 'boolean' ? forceState : !isEditMode;
        document.body.classList.toggle('dashboard-editing', isEditMode);

        const btn = document.getElementById('btn-edit-mode');
        const label = document.getElementById('edit-mode-label');
        const icon = document.getElementById('edit-mode-icon');
        const toolbar = document.getElementById('edit-mode-toolbar');

        if (btn) {
            btn.setAttribute('aria-pressed', isEditMode ? 'true' : 'false');
            btn.classList.toggle('hidden', isEditMode);
        }
        if (label) label.textContent = 'Éditer';
        if (icon) icon.setAttribute('data-lucide', isEditMode ? 'check' : 'layout-template');
        if (toolbar) toolbar.classList.toggle('hidden', !isEditMode);

        renderEditThemesBar();
        if (typeof window.renderIcons === 'function') {
            window.renderIcons();
        } else if (window.lucide && typeof window.lucide.createIcons === 'function') {
            window.lucide.createIcons();
        }
    }

    function resetDashboardLayout() {
        try {
            localStorage.removeItem(LAYOUT_STORAGE_KEY);
            localStorage.removeItem(UI_THEME_STORAGE_KEY);
        } catch (_) {}
        window.location.reload();
    }

    document.addEventListener('click', (e) => {
        const themeBtn = e.target.closest('[data-ui-theme-choice]');
        if (!themeBtn) return;
        e.preventDefault();
        e.stopPropagation();
        applyUiTheme(themeBtn.getAttribute('data-ui-theme-choice'));
    });

    document.addEventListener('DOMContentLoaded', () => {
        renderEditThemesBar();
    });

    window.toggleDashboardEditMode = toggleDashboardEditMode;
    window.resetDashboardLayout = resetDashboardLayout;
    window.applyUiTheme = applyUiTheme;
})();