(function () {
    const MAIN_ORDER_KEY = 'home_dashboard_index_order';
    const OUTSIDE_ORDER_KEY = 'home_dashboard_outside_order';
    const LONG_PRESS_MS = 420;

    const drag = {
        timer: null,
        armed: null,
        active: null,
        container: null,
        isSubBlock: false,
        startX: 0,
        startY: 0,
        moved: false
    };

    function getMain() {
        return document.querySelector('main.space-y-6');
    }

    function getOutsideGrid() {
        return document.querySelector('.outside-grid');
    }

    function saveContainerOrder(container, attrName, storageKey) {
        if (!container) return;
        const ids = Array.from(container.children)
            .map((el) => el.getAttribute(attrName))
            .filter(Boolean);
        localStorage.setItem(storageKey, JSON.stringify(ids));
    }

    function restoreContainerOrder(container, attrName, storageKey) {
        if (!container) return;
        const raw = localStorage.getItem(storageKey);
        if (!raw) return;

        try {
            const ids = JSON.parse(raw);
            if (!Array.isArray(ids)) return;
            const map = new Map(
                Array.from(container.children).map((el) => [el.getAttribute(attrName), el])
            );
            ids.forEach((id) => {
                const el = map.get(id);
                if (el) container.appendChild(el);
            });
        } catch (_) {
            // Ignore les données invalides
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
        drag.active = null;
        drag.container = null;
        drag.isSubBlock = false;
        drag.moved = false;
    }

    function updateSubBlocks(clientX, clientY) {
        const grid = getOutsideGrid();
        const active = drag.active;
        if (!grid || !active) return;

        const children = Array.from(grid.children);
        const other = children.find((el) => el !== active);
        if (!other) return;

        const rect = other.getBoundingClientRect();
        const sideBySide = Math.abs(active.getBoundingClientRect().top - rect.top) < 60;

        const shouldSwap = sideBySide
            ? (grid.firstElementChild === active && clientX > rect.left + rect.width * 0.55) ||
              (grid.lastElementChild === active && clientX < rect.left + rect.width * 0.45)
            : (grid.firstElementChild === active && clientY > rect.top + rect.height * 0.55) ||
              (grid.lastElementChild === active && clientY < rect.top + rect.height * 0.45);

        if (shouldSwap) {
            if (grid.firstElementChild === active) {
                grid.appendChild(active);
            } else {
                grid.insertBefore(active, other);
            }
            animateShift(other);
        }
    }

    function updateMainBlocks(clientY) {
        const main = getMain();
        const active = drag.active;
        if (!main || !active) return;

        const siblings = Array.from(main.children).filter((el) => el !== active);
        for (const target of siblings) {
            const rect = target.getBoundingClientRect();
            const midY = rect.top + rect.height / 2;
            if (clientY < midY) {
                if (active.nextElementSibling !== target) {
                    main.insertBefore(active, target);
                    animateShift(target);
                }
                return;
            }
        }

        const last = siblings[siblings.length - 1];
        if (last && main.lastElementChild !== active) {
            main.appendChild(active);
            animateShift(last);
        }
    }

    function armItem(item, container, isSubBlock, e) {
        if (e.button !== undefined && e.button !== 0) return;
        if (e.target.closest('a, button, input, select, textarea')) return;

        // Empêche le parent (.outside-grid ou main) de recevoir aussi l'appui long
        e.stopPropagation();

        resetDrag();
        drag.startX = e.clientX;
        drag.startY = e.clientY;

        drag.timer = setTimeout(() => {
            drag.armed = item;
            drag.container = container;
            drag.isSubBlock = isSubBlock;
            item.classList.add('drag-armed');
            item.style.touchAction = 'none';
        }, LONG_PRESS_MS);
    }

    function bindDraggableGroup(container, attrName, isSubBlock) {
        if (!container) return;

        Array.from(container.children).forEach((item) => {
            if (!item.getAttribute(attrName)) return;

            item.addEventListener('pointerdown', (e) => {
                armItem(item, container, isSubBlock, e);
            });

            item.addEventListener('click', (e) => {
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

        drag.active = drag.armed;
        drag.moved = true;
        drag.active.classList.add('drag-lifting');

        if (drag.isSubBlock) {
            updateSubBlocks(e.clientX, e.clientY);
        } else {
            updateMainBlocks(e.clientY);
        }
    });

    function finishDrag() {
        if (drag.active && drag.container) {
            if (drag.isSubBlock) {
                saveContainerOrder(getOutsideGrid(), 'data-sub-block-id', OUTSIDE_ORDER_KEY);
            } else {
                saveContainerOrder(getMain(), 'data-block-id', MAIN_ORDER_KEY);
            }
        }
        resetDrag();
    }

    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', resetDrag);

    document.addEventListener('DOMContentLoaded', () => {
        const main = getMain();
        const outside = getOutsideGrid();

        restoreContainerOrder(main, 'data-block-id', MAIN_ORDER_KEY);
        restoreContainerOrder(outside, 'data-sub-block-id', OUTSIDE_ORDER_KEY);

        // Sous-blocs (#weather et #transport) d'abord, puis grands blocs de <main>
        bindDraggableGroup(outside, 'data-sub-block-id', true);
        bindDraggableGroup(main, 'data-block-id', false);
    });
})();