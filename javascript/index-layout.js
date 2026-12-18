(function () {
    const LAYOUT_STORAGE_KEY = 'home_dashboard_layout';
    const LONG_PRESS_MS = 420;
    const MAX_PER_ROW = 2;

    const WIDGET_META = {
        lights: { label: 'Éclairage', icon: 'lightbulb', color: 'text-amber-500' },
        music: { label: 'Musique', icon: 'headphones', color: 'text-violet-500' },
        weather: { label: 'Météo', icon: 'cloud-sun', color: 'text-sky-500' },
        transport: { label: 'Métros', icon: 'train-front', color: 'text-blue-500' },
        velib: { label: "Vélib'", icon: 'bike', color: 'text-emerald-500' },
        bring: { label: 'Bring!', icon: 'shopping-cart', color: 'text-teal-500' },
        calendar: { label: 'Agenda', icon: 'calendar', color: 'text-indigo-500' },
        todo: { label: 'Todoist', icon: 'check-square', color: 'text-blue-600' },
        timer: { label: 'Minuteur', icon: 'timer', color: 'text-lime-500' },
        tv: { label: 'Télé TCL', icon: 'tv', color: 'text-sky-500' }
    };

    let isEditMode = false;
    let hiddenWidgets = new Set();

    const drag = {
        timer: null,
        armed: null,
        mode: null, // 'row' | 'widget'
        startX: 0,
        startY: 0,
        moved: false
    };

    const UI_THEME_STORAGE_KEY = 'home_dashboard_ui_theme';

    const UI_THEMES = [
        {
            id: 'classic',
            label: 'Classique',
            swatches: ['#38bdf8', '#e2e8f0', '#0f172a']
        },
        {
            id: 'wood-forest',
            label: 'Vert / Orange / Bois',
            swatches: ['#16a34a', '#f97316', '#92400e']
        },
        {
            id: 'amber-dusk',
            label: 'Ambre & Crépuscule',
            swatches: ['#f59e0b', '#fb7185', '#4c1d95']
        },
        {
            id: 'cyber-neon',
            label: 'Néon / Cyber',
            swatches: ['#22d3ee', '#a855f7', '#091326']
        }
    ];

    function getActiveUiTheme() {
        try {
            const saved = localStorage.getItem(UI_THEME_STORAGE_KEY);
            if (UI_THEMES.some((t) => t.id === saved)) return saved;
        } catch (_) {}
        return document.documentElement.getAttribute('data-ui-theme') || 'classic';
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

    function syncTransportHeaderForVisibleLines() {
        if (typeof window.renderMetroWidgets === 'function') {
            window.renderMetroWidgets();
            return;
        }

        const transportWidget = document.querySelector('[data-widget-id="transport"]');
        if (!transportWidget) return;

        const badge = transportWidget.querySelector('#home-transport-badge');
        const titleEl = transportWidget.querySelector('#home-transport-title');
        if (!badge || !titleEl) return;

        const viewMode = transportWidget.getAttribute('data-view-mode') || 'sub';
        const contentEl = badge.querySelector('.transport-badge-content') || badge;

        if (viewMode !== 'block') {
            badge.dataset.badgeState = 'line-2';
            badge.classList.add('is-line-number');
            contentEl.innerHTML = '2';
            titleEl.textContent = 'Ligne 2 • Alexandre Dumas';
        }
    }

    function getMain() {
        return document.querySelector('main.space-y-6');
    }

    function getRows() {
        const main = getMain();
        return main ? Array.from(main.querySelectorAll(':scope > .dashboard-row')) : [];
    }

    function getRowWidgets(row) {
        return Array.from(row.querySelectorAll(':scope > [data-widget-id]'));
    }

    function getVisibleRowWidgets(row) {
        return getRowWidgets(row).filter((w) => !hiddenWidgets.has(w.getAttribute('data-widget-id')));
    }

    function getWidgetAlign(w) {
        return w.getAttribute('data-col-align') === 'right' ? 'right' : 'left';
    }

    function setWidgetAlign(w, align) {
        w.setAttribute('data-col-align', align === 'right' ? 'right' : 'left');
    }

    function ensureWidgetEditControls(w) {
        const id = w.getAttribute('data-widget-id');
        const toggleSizeBtn = w.querySelector('[data-toggle-size]');
        if (!toggleSizeBtn) return;

        const actionsGroup = toggleSizeBtn.parentElement;
        if (!actionsGroup) return;

        // Bouton agrandir/réduire : visible uniquement en mode édition (ou laisse-le toujours visible en retirant hidden)
        toggleSizeBtn.classList.toggle('hidden', !isEditMode);

        // Bouton masquer le bloc
        let hideBtn = actionsGroup.querySelector('[data-hide-widget]');
        if (!hideBtn) {
            hideBtn = document.createElement('button');
            hideBtn.type = 'button';
            hideBtn.setAttribute('data-hide-widget', id);
            hideBtn.title = 'Masquer ce bloc';
            hideBtn.className =
                'theme-pill p-2 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer hover:border-rose-400 text-rose-500';
            hideBtn.innerHTML = `<i data-lucide="eye-off" class="w-4 h-4"></i>`;
            actionsGroup.insertBefore(hideBtn, toggleSizeBtn);
        }
        hideBtn.classList.toggle('hidden', !isEditMode);

        // Badge poignée glisser-déposer en mode édition
        let dragBadge = actionsGroup.querySelector('[data-drag-handle]');
        if (!dragBadge) {
            dragBadge = document.createElement('span');
            dragBadge.setAttribute('data-drag-handle', id);
            dragBadge.title = 'Maintenir et glisser pour déplacer';
            dragBadge.className =
                'px-2 py-2 rounded-xl text-xs font-bold bg-sky-500/15 text-sky-500 border border-sky-500/30 flex items-center gap-1 select-none';
            dragBadge.innerHTML = `<i data-lucide="grip-vertical" class="w-4 h-4"></i>`;
            actionsGroup.insertBefore(dragBadge, hideBtn);
        }
        dragBadge.classList.toggle('hidden', !isEditMode);
    }

    function renderEditVisibilityBar() {
        const bar = document.getElementById('edit-widgets-visibility-bar');
        if (!bar) return;

        const allWidgets = Array.from(document.querySelectorAll('[data-widget-id]'));
        bar.innerHTML = allWidgets
            .map((w) => {
                const id = w.getAttribute('data-widget-id');
                const meta = WIDGET_META[id] || { label: id, icon: 'box', color: 'text-sky-500' };
                const isVisible = !hiddenWidgets.has(id);
                const mode = w.getAttribute('data-view-mode') || 'sub';
                const modeLabel = mode === 'block' ? 'Grand' : 'Petit';

                return `
                    <button type="button" onclick="toggleWidgetVisibility('${id}')"
                        class="edit-widget-pill ${isVisible ? 'is-visible' : 'is-hidden'}">
                        <i data-lucide="${isVisible ? 'eye' : 'eye-off'}" class="w-3.5 h-3.5 edit-widget-eye ${
                            isVisible ? '' : 'opacity-70'
                        }"></i>
                        <i data-lucide="${meta.icon}" class="w-3.5 h-3.5 edit-widget-icon--${id}"></i>
                        <span>${meta.label}</span>
                        ${
                            isVisible
                                ? `<span class="edit-size-badge">${modeLabel}</span>`
                                : `<span class="text-[10px] opacity-75">(masqué)</span>`
                        }
                    </button>
                `;
            })
            .join('');
    }

    function syncRowGrid(row) {
        const allWidgets = getRowWidgets(row);
        allWidgets.forEach((w) => {
            const id = w.getAttribute('data-widget-id');
            w.classList.toggle('widget-hidden-by-user', hiddenWidgets.has(id));
            ensureWidgetEditControls(w);
        });

        const widgets = getVisibleRowWidgets(row);
        const count = widgets.length;

        row.classList.toggle('hidden', count === 0);
        row.classList.remove('grid-cols-1', 'lg:grid-cols-2');
        row.classList.add('grid-cols-1', 'lg:grid-cols-2');

        widgets.forEach((w) => {
            const viewMode = w.getAttribute('data-view-mode') || 'sub';
            const isSub = viewMode === 'sub';
            const align = getWidgetAlign(w);

            w.classList.remove(
                'lg:w-1/2',
                'lg:col-start-1',
                'lg:col-start-2',
                'lg:col-span-2'
            );

            if (count === 1 && isSub) {
                w.classList.add(align === 'right' ? 'lg:col-start-2' : 'lg:col-start-1');
            } else if (count === 1 && viewMode === 'block') {
                w.classList.add('lg:col-span-2');
            }

            const btn = w.querySelector('[data-toggle-size]');
            if (btn) {
                btn.title = viewMode === 'block' ? 'Réduire en petit bloc' : 'Agrandir en grand bloc';
                btn.innerHTML = `<i data-lucide="${viewMode === 'block' ? 'minimize-2' : 'maximize-2'}" class="w-4 h-4"></i>`;
            }

            const detailsLink = w.querySelector('[data-details-link]');
            const detailsLabel = w.querySelector('[data-details-label]');
            if (detailsLink) {
                if (detailsLabel) {
                    detailsLabel.style.display = isSub ? 'none' : '';
                    detailsLabel.classList.toggle('hidden', isSub);
                }
                detailsLink.classList.toggle('p-2.5', isSub);
                detailsLink.classList.toggle('px-3.5', !isSub);
                detailsLink.classList.toggle('py-2', !isSub);
            }

            if (w.dataset.widgetId === 'music') {
                const extra = w.querySelector('[data-music-extra-controls]');
                if (extra) {
                    extra.style.display = isSub ? 'none' : '';
                    extra.classList.toggle('hidden', isSub);
                }
                const coverPlayBtn = w.querySelector('[data-cover-play-btn]');
                if (coverPlayBtn) {
                    coverPlayBtn.style.display = isSub ? 'flex' : 'none';
                }
                w.querySelectorAll('[data-music-tab-label]').forEach((lbl) => {
                    lbl.style.display = isSub ? 'none' : '';
                    lbl.classList.toggle('hidden', isSub);
                });
                w.querySelectorAll('[data-music-app-tabs] button').forEach((tabBtn) => {
                    tabBtn.classList.toggle('px-2.5', isSub);
                    tabBtn.classList.toggle('py-1.5', isSub);
                    tabBtn.classList.toggle('px-3.5', !isSub);
                    tabBtn.classList.toggle('py-2', !isSub);
                });
            }

            if (w.dataset.widgetId === 'lights' && typeof window.renderLightsOverview === 'function') {
                window.renderLightsOverview();
            }   
        });

        renderEditVisibilityBar();
        syncTransportHeaderForVisibleLines();

        if (typeof window.renderIcons === 'function') {
            window.renderIcons();
        } else if (window.lucide && typeof window.lucide.createIcons === 'function') {
            window.lucide.createIcons();
        }
    }

    function syncAllRows() {
        const main = getMain();
        if (!main) return;

        getRows().forEach((row) => {
            if (getRowWidgets(row).length === 0) {
                row.remove();
            }
        });

        getRows().forEach((row) => {
            const widgets = getRowWidgets(row);
            if (widgets.length > MAX_PER_ROW) {
                const overflow = widgets.slice(MAX_PER_ROW);
                overflow.forEach((extraWidget) => {
                    const newRow = document.createElement('div');
                    newRow.className = 'dashboard-row grid grid-cols-1 lg:grid-cols-2 gap-6';
                    newRow.setAttribute('data-row-id', `row-${extraWidget.dataset.widgetId}-${Date.now()}`);
                    newRow.appendChild(extraWidget);
                    row.insertAdjacentElement('afterend', newRow);
                });
            }
        });

        getRows().forEach(syncRowGrid);
        renderEditThemesBar();
    }

    function saveLayout() {
        const rowsData = getRows().map((row) => ({
            id: row.getAttribute('data-row-id') || '',
            widgets: getRowWidgets(row).map((w) => w.getAttribute('data-widget-id'))
        }));

        const modes = {};
        const aligns = {};
        document.querySelectorAll('[data-widget-id]').forEach((w) => {
            const id = w.getAttribute('data-widget-id');
            modes[id] = w.getAttribute('data-view-mode') || 'sub';
            aligns[id] = getWidgetAlign(w);
        });

        try {
            localStorage.setItem(
                LAYOUT_STORAGE_KEY,
                JSON.stringify({
                    rows: rowsData,
                    modes,
                    aligns,
                    hidden: Array.from(hiddenWidgets)
                })
            );
        } catch (_) {}
    }

    function restoreLayout() {
        const main = getMain();
        if (!main) return;

        let saved = null;
        try {
            saved = JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) || 'null');
        } catch (_) {
            saved = null;
        }

        if (saved && Array.isArray(saved.hidden)) {
            hiddenWidgets = new Set(saved.hidden);
        } else {
            hiddenWidgets = new Set();
        }

        if (!saved || !Array.isArray(saved.rows) || !saved.rows.length) {
            syncAllRows();
            return;
        }

        const widgetMap = new Map();
        document.querySelectorAll('[data-widget-id]').forEach((w) => {
            const id = w.getAttribute('data-widget-id');
            widgetMap.set(id, w);
            if (saved.modes && saved.modes[id]) {
                w.setAttribute('data-view-mode', saved.modes[id]);
            }
            if (saved.aligns && saved.aligns[id]) {
                setWidgetAlign(w, saved.aligns[id]);
            }
        });

        const placed = new Set();
        const fragment = document.createDocumentFragment();

        saved.rows.forEach((rCfg, idx) => {
            if (!Array.isArray(rCfg.widgets)) return;
            const validWidgets = rCfg.widgets
                .slice(0, MAX_PER_ROW)
                .map((id) => widgetMap.get(id))
                .filter((el) => el && !placed.has(el.getAttribute('data-widget-id')));

            if (!validWidgets.length) return;

            const rowEl = document.createElement('div');
            rowEl.className = 'dashboard-row grid grid-cols-1 lg:grid-cols-2 gap-6';
            rowEl.setAttribute('data-row-id', rCfg.id || `row-${idx}`);
            validWidgets.forEach((w) => {
                placed.add(w.getAttribute('data-widget-id'));
                rowEl.appendChild(w);
            });
            fragment.appendChild(rowEl);
        });

        widgetMap.forEach((w, id) => {
            if (!placed.has(id)) {
                const rowEl = document.createElement('div');
                rowEl.className = 'dashboard-row grid grid-cols-1 lg:grid-cols-2 gap-6';
                rowEl.setAttribute('data-row-id', `row-${id}`);
                rowEl.appendChild(w);
                fragment.appendChild(rowEl);
            }
        });

        main.innerHTML = '';
        main.appendChild(fragment);
        syncAllRows();
        renderEditThemesBar();
    }

    function rerenderWidgetContent(widgetId) {
        if (widgetId === 'velib' && typeof window.renderVelibWidgets === 'function') {
            window.renderVelibWidgets();
        }
        if (widgetId === 'weather' && typeof window.renderWeatherForecast === 'function') {
            window.renderWeatherForecast();
        }
        if (widgetId === 'transport' && typeof window.renderMetroWidgets === 'function') {
            window.renderMetroWidgets();
        }
        if (widgetId === 'bring' && typeof window.renderBringWidget === 'function') {
            window.renderBringWidget();
        }
    }

    function toggleWidgetVisibility(widgetId) {
        const widget = document.querySelector(`[data-widget-id="${widgetId}"]`);
        if (!widget) return;

        if (hiddenWidgets.has(widgetId)) {
            hiddenWidgets.delete(widgetId);
            const viewMode = widget.getAttribute('data-view-mode') || 'sub';
            const parentRow = widget.parentElement;

            // Si le bloc réaffiché est en mode 'sub', essaie de le placer à côté d'un autre bloc 'sub' seul
            if (viewMode === 'sub' && parentRow && getVisibleRowWidgets(parentRow).length === 1) {
                const targetRow = getRows().find((r) => {
                    if (r === parentRow) return false;
                    const vis = getVisibleRowWidgets(r);
                    return vis.length === 1 && (vis[0].getAttribute('data-view-mode') || 'sub') === 'sub';
                });
                if (targetRow && getRowWidgets(targetRow).length < MAX_PER_ROW) {
                    targetRow.appendChild(widget);
                    if (getRowWidgets(parentRow).length === 0) parentRow.remove();
                }
            }
        } else {
            hiddenWidgets.add(widgetId);
        }

        syncAllRows();
        saveLayout();
        rerenderWidgetContent(widgetId);
    }

    function toggleWidgetSize(widgetId) {
        const widget = document.querySelector(`[data-widget-id="${widgetId}"]`);
        if (!widget) return;

        const current = widget.getAttribute('data-view-mode') || 'sub';
        const next = current === 'block' ? 'sub' : 'block';
        widget.setAttribute('data-view-mode', next);

        const parentRow = widget.parentElement;
        if (next === 'block' && parentRow && getRowWidgets(parentRow).length > 1) {
            const newRow = document.createElement('div');
            newRow.className = 'dashboard-row grid grid-cols-1 lg:grid-cols-2 gap-6';
            newRow.setAttribute('data-row-id', `row-${widgetId}-${Date.now()}`);
            newRow.appendChild(widget);
            parentRow.insertAdjacentElement('beforebegin', newRow);
        } else if (next === 'sub' && parentRow && getRowWidgets(parentRow).length === 1) {
            const targetRow = getRows().find((r) => {
                if (r === parentRow) return false;
                const rWidgets = getVisibleRowWidgets(r);
                return (
                    rWidgets.length === 1 &&
                    getRowWidgets(r).length < MAX_PER_ROW &&
                    (rWidgets[0].getAttribute('data-view-mode') || 'sub') === 'sub'
                );
            });
            if (targetRow) {
                targetRow.appendChild(widget);
                parentRow.remove();
            }
        }

        syncAllRows();
        saveLayout();
        rerenderWidgetContent(widgetId);
    }

    function toggleDashboardEditMode(forceState) {
        isEditMode = typeof forceState === 'boolean' ? forceState : !isEditMode;

        document.body.classList.toggle('dashboard-editing', isEditMode);

        const btn = document.getElementById('btn-edit-mode');
        const label = document.getElementById('edit-mode-label');
        const icon = document.getElementById('edit-mode-icon');
        const toolbar = document.getElementById('edit-mode-toolbar');

        if (btn) btn.setAttribute('aria-pressed', isEditMode ? 'true' : 'false');
        if (btn) {
            btn.setAttribute('aria-pressed', isEditMode ? 'true' : 'false');
            btn.classList.toggle('hidden', isEditMode);
        }
        if (label) label.textContent = 'Éditer';
        if (icon) icon.setAttribute('data-lucide', isEditMode ? 'check' : 'layout-template');
        if (toolbar) toolbar.classList.toggle('hidden', !isEditMode);

        syncAllRows();
    }

    function resetDashboardLayout() {
        try {
            localStorage.removeItem(LAYOUT_STORAGE_KEY);
            localStorage.removeItem(UI_THEME_STORAGE_KEY);
        } catch (_) {}
        window.location.reload();
    }

    function animateShift(el) {
        if (!el) return;
        el.classList.remove('drag-shift');
        void el.offsetWidth;
        el.classList.add('drag-shift');
        setTimeout(() => el.classList.remove('drag-shift'), 280);
    }

    function clearTimer() {
        if (drag.timer) {
            clearTimeout(drag.timer);
            drag.timer = null;
        }
    }

    function resetDrag() {
        clearTimer();
        if (drag.armed) {
            drag.armed.classList.remove('drag-armed', 'drag-lifting');
            drag.armed.style.touchAction = '';
        }
        drag.armed = null;
        drag.mode = null;
        drag.moved = false;
    }

    function moveWidgetAtPoint(clientX, clientY) {
        const widget = drag.armed;
        if (!widget) return;

        const rows = getRows().filter((r) => !r.classList.contains('hidden'));
        const sourceRow = widget.parentElement;
        if (!sourceRow) return;

        for (const targetRow of rows) {
            const rect = targetRow.getBoundingClientRect();
            if (clientY >= rect.top - 12 && clientY <= rect.bottom + 12) {
                const rowWidgets = getVisibleRowWidgets(targetRow);
                const midX = rect.left + rect.width / 2;

                if (targetRow === sourceRow) {
                    if (rowWidgets.length === 2) {
                        const first = rowWidgets[0];
                        const second = rowWidgets[1];
                        if (widget === first && clientX > midX) {
                            targetRow.appendChild(first);
                            animateShift(second);
                            syncRowGrid(targetRow);
                        } else if (widget === second && clientX < midX) {
                            targetRow.insertBefore(second, first);
                            animateShift(first);
                            syncRowGrid(targetRow);
                        }
                    } else if (rowWidgets.length === 1 && (widget.getAttribute('data-view-mode') || 'sub') === 'sub') {
                        const nextAlign = clientX >= midX ? 'right' : 'left';
                        if (getWidgetAlign(widget) !== nextAlign) {
                            setWidgetAlign(widget, nextAlign);
                            syncRowGrid(targetRow);
                        }
                    }
                    return;
                }

                if (getRowWidgets(targetRow).length < MAX_PER_ROW) {
                    const targetAlign = clientX < midX ? 'left' : 'right';
                    setWidgetAlign(widget, targetAlign);
                    if (targetAlign === 'left' && rowWidgets[0]) {
                        targetRow.insertBefore(widget, rowWidgets[0]);
                    } else {
                        targetRow.appendChild(widget);
                    }
                    animateShift(targetRow);
                    syncAllRows();
                    return;
                }

                if (rowWidgets.length === MAX_PER_ROW && (widget.getAttribute('data-view-mode') || 'sub') === 'sub') {
                    const targetWidget = clientX < midX ? rowWidgets[0] : rowWidgets[1];
                    if (targetWidget && targetWidget !== widget && (targetWidget.getAttribute('data-view-mode') || 'sub') === 'sub') {
                        const sourceIndex = Array.from(sourceRow.children).indexOf(widget);
                        const targetIndex = Array.from(targetRow.children).indexOf(targetWidget);

                        sourceRow.insertBefore(targetWidget, sourceRow.children[sourceIndex] || null);
                        targetRow.insertBefore(widget, targetRow.children[targetIndex] || null);

                        animateShift(targetWidget);
                        syncAllRows();
                    }
                }
                return;
            }
        }
    }

    function moveRowAtPoint(clientY) {
        const row = drag.armed;
        const main = getMain();
        if (!row || !main) return;

        const siblings = getRows().filter((r) => r !== row && !r.classList.contains('hidden'));
        for (const target of siblings) {
            const rect = target.getBoundingClientRect();
            const midY = rect.top + rect.height / 2;
            if (clientY < midY) {
                if (row.nextElementSibling !== target) {
                    main.insertBefore(row, target);
                    animateShift(target);
                }
                return;
            }
        }

        const last = siblings[siblings.length - 1];
        if (last && main.lastElementChild !== row) {
            main.appendChild(row);
            animateShift(last);
        }
    }

    function bindActionButtons() {
        document.addEventListener('click', (e) => {
            const sizeBtn = e.target.closest('[data-toggle-size]');
            if (sizeBtn) {
                e.preventDefault();
                e.stopPropagation();
                toggleWidgetSize(sizeBtn.getAttribute('data-toggle-size'));
                return;
            }

            const hideBtn = e.target.closest('[data-hide-widget]');
            if (hideBtn) {
                e.preventDefault();
                e.stopPropagation();
                toggleWidgetVisibility(hideBtn.getAttribute('data-hide-widget'));
            }

            const themeBtn = e.target.closest('[data-ui-theme-choice]');
            if (themeBtn) {
                e.preventDefault();
                e.stopPropagation();
                applyUiTheme(themeBtn.getAttribute('data-ui-theme-choice'));
                return;
            }
        });
    }

    function bindInteractions() {
        document.querySelectorAll('[data-widget-id]').forEach((widget) => {
            widget.addEventListener('pointerdown', (e) => {
                if (!isEditMode) return;
                if (e.button !== undefined && e.button !== 0) return;
                if (e.target.closest('a, button, input, select, textarea')) return;
                e.stopPropagation();

                resetDrag();
                drag.startX = e.clientX;
                drag.startY = e.clientY;
                const row = widget.closest('.dashboard-row');
                const viewMode = widget.getAttribute('data-view-mode') || 'sub';
                const isStandaloneBlock = row && getVisibleRowWidgets(row).length === 1 && viewMode === 'block';

                const armTarget = () => {
                    drag.armed = isStandaloneBlock ? row : widget;
                    drag.mode = isStandaloneBlock ? 'row' : 'widget';
                    drag.armed.classList.add('drag-armed');
                    drag.armed.style.touchAction = 'none';
                };

                // En mode édition : prise immédiate (ou léger délai sur tactile pour éviter les faux mouvements)
                if (e.pointerType === 'touch') {
                    drag.timer = setTimeout(armTarget, 140);
                } else {
                    armTarget();
                }
            });

            widget.addEventListener('click', (e) => {
                if (drag.moved) {
                    e.preventDefault();
                    e.stopPropagation();
                    drag.moved = false;
                }
            }, true);
        });
    }

    window.addEventListener('pointermove', (e) => {
        if (!drag.armed) {
            if (drag.timer) {
                const dx = Math.abs(e.clientX - drag.startX);
                const dy = Math.abs(e.clientY - drag.startY);
                if (dx > 12 || dy > 12) {
                    clearTimer();
                }
            }
            return;
        }

        const dx = Math.abs(e.clientX - drag.startX);
        const dy = Math.abs(e.clientY - drag.startY);
        if (dx > 5 || dy > 5) {
            drag.moved = true;
            drag.armed.classList.add('drag-lifting');
        }

        if (!drag.moved) return;

        if (drag.mode === 'row') {
            moveRowAtPoint(e.clientY);
        } else {
            moveWidgetAtPoint(e.clientX, e.clientY);
        }
    });

    window.addEventListener('pointerup', () => {
        if (drag.armed && drag.moved) {
            syncAllRows();
            saveLayout();
        }
        resetDrag();
    });

    window.addEventListener('pointercancel', resetDrag);

    window.toggleDashboardEditMode = toggleDashboardEditMode;
    window.toggleWidgetVisibility = toggleWidgetVisibility;
    window.resetDashboardLayout = resetDashboardLayout;
    window.applyUiTheme = applyUiTheme;

    document.addEventListener('DOMContentLoaded', () => {
        restoreLayout();
        bindActionButtons();
        bindInteractions();
    });
})();