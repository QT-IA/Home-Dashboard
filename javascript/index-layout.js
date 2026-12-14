(function () {
    const LAYOUT_STORAGE_KEY = 'home_dashboard_layout';
    const LONG_PRESS_MS = 420;
    const MAX_PER_ROW = 2;

    const drag = {
        timer: null,
        armed: null,
        mode: null, // 'row' | 'widget'
        startX: 0,
        startY: 0,
        moved: false
    };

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

    function getWidgetAlign(w) {
        return w.getAttribute('data-col-align') === 'right' ? 'right' : 'left';
    }

    function setWidgetAlign(w, align) {
        w.setAttribute('data-col-align', align === 'right' ? 'right' : 'left');
    }

    function syncRowGrid(row) {
        const widgets = getRowWidgets(row);
        const count = widgets.length;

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
        });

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
            localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify({ rows: rowsData, modes, aligns }));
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
                const rWidgets = getRowWidgets(r);
                return rWidgets.length === 1 && (rWidgets[0].getAttribute('data-view-mode') || 'sub') === 'sub';
            });
            if (targetRow) {
                targetRow.appendChild(widget);
                parentRow.remove();
            }
        }

        syncAllRows();
        saveLayout();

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

        const rows = getRows();
        const sourceRow = widget.parentElement;
        if (!sourceRow) return;

        for (const targetRow of rows) {
            const rect = targetRow.getBoundingClientRect();
            if (clientY >= rect.top - 12 && clientY <= rect.bottom + 12) {
                const rowWidgets = getRowWidgets(targetRow);
                const midX = rect.left + rect.width / 2;

                // 1. Même ligne : échange gauche/droite ou alignement gauche/droite si seul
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

                // 2. Autre ligne avec place (< 2 widgets) : rejoint et s'aligne à gauche ou à droite
                if (rowWidgets.length < MAX_PER_ROW) {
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

                // 3. Autre ligne déjà pleine (2 widgets) : échange avec le widget ciblé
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

        const siblings = getRows().filter((r) => r !== row);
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

    function bindSizeButtons() {
        document.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-toggle-size]');
            if (!btn) return;
            e.preventDefault();
            e.stopPropagation();
            toggleWidgetSize(btn.getAttribute('data-toggle-size'));
        });
    }

    function bindInteractions() {
        document.querySelectorAll('[data-widget-id]').forEach((widget) => {
            widget.addEventListener('pointerdown', (e) => {
                if (e.button !== undefined && e.button !== 0) return;
                if (e.target.closest('a, button, input, select, textarea')) return;
                e.stopPropagation();

                resetDrag();
                drag.startX = e.clientX;
                drag.startY = e.clientY;
                const row = widget.closest('.dashboard-row');
                const viewMode = widget.getAttribute('data-view-mode') || 'sub';
                const isStandaloneBlock = row && getRowWidgets(row).length === 1 && viewMode === 'block';

                drag.timer = setTimeout(() => {
                    drag.armed = isStandaloneBlock ? row : widget;
                    drag.mode = isStandaloneBlock ? 'row' : 'widget';
                    drag.armed.classList.add('drag-armed');
                    drag.armed.style.touchAction = 'none';
                }, LONG_PRESS_MS);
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

        drag.moved = true;
        drag.armed.classList.add('drag-lifting');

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

    document.addEventListener('DOMContentLoaded', () => {
        restoreLayout();
        bindSizeButtons();
        bindInteractions();
    });
})();