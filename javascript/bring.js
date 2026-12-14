const BRING_LOCAL_URL = 'http://127.0.0.1:5005/api/bring';
const BRING_LIST_STORAGE_KEY = 'home_dashboard_bring_list_uuid';
const BRING_CACHE_STORAGE_KEY = 'home_dashboard_bring_cache';

let _bringState = {
    loading: false,
    loadingAction: '', // '' | 'add' | 'complete' | 'background'
    error: '',
    lists: [],
    activeListUuid: '',
    activeListName: 'Courses',
    items: []
};

try {
    const cached = JSON.parse(localStorage.getItem(BRING_CACHE_STORAGE_KEY) || 'null');
    if (cached && Array.isArray(cached.items)) {
        _bringState = { ..._bringState, ...cached, loading: false };
    }
    const savedUuid = localStorage.getItem(BRING_LIST_STORAGE_KEY);
    if (savedUuid) {
        _bringState.activeListUuid = savedUuid;
    }
} catch (_) { }

function _saveBringCache() {
    try {
        localStorage.setItem(
            BRING_CACHE_STORAGE_KEY,
            JSON.stringify({
                lists: _bringState.lists,
                activeListUuid: _bringState.activeListUuid,
                activeListName: _bringState.activeListName,
                items: _bringState.items
            })
        );
    } catch (_) { }
}

function _applyBringPayload(data) {
    if (!data) return;
    if (data.ok === false) {
        _bringState.error = data.error || 'Erreur Bring!';
        return;
    }
    _bringState.error = '';
    if (Array.isArray(data.lists)) _bringState.lists = data.lists;
    if (data.activeListUuid) {
        _bringState.activeListUuid = data.activeListUuid;
        try {
            localStorage.setItem(BRING_LIST_STORAGE_KEY, data.activeListUuid);
        } catch (_) { }
    }
    if (data.activeListName) _bringState.activeListName = data.activeListName;
    if (Array.isArray(data.items)) _bringState.items = data.items;
    _saveBringCache();
}

async function fetchBringList(force = false, action = 'background') {
    if (typeof dashboardState !== 'undefined' && dashboardState.networkOnline === false) return;
    _bringState.loading = true;
    _bringState.loadingAction = action;
    renderBringWidget();

    try {
        const params = new URLSearchParams();
        if (_bringState.activeListUuid) params.set('list_uuid', _bringState.activeListUuid);
        if (force) params.set('refresh', '1');
        const qs = params.toString() ? `?${params.toString()}` : '';

        const res = await fetch(`${BRING_LOCAL_URL}${qs}`, { cache: 'no-store' });
        const data = await res.json();
        _applyBringPayload(data);
    } catch (_) {
        _bringState.error = 'Service Bring! hors ligne (port 5005)';
    } finally {
        _bringState.loading = false;
        _bringState.loadingAction = '';
        renderBringWidget();
    }
}

async function addBringItemFromForm(event) {
    if (event) event.preventDefault();
    const inputEl = document.getElementById('bring-new-item-input');
    const specEl = document.getElementById('bring-new-spec-input');
    const name = inputEl ? inputEl.value.trim() : '';
    const spec = specEl ? specEl.value.trim() : '';
    if (!name) return;

    _bringState.loading = true;
    _bringState.loadingAction = 'add';
    renderBringWidget();

    try {
        const res = await fetch(`${BRING_LOCAL_URL}/add`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                list_uuid: _bringState.activeListUuid,
                name,
                spec
            })
        });
        const data = await res.json();
        _applyBringPayload(data);
        if (inputEl) inputEl.value = '';
        if (specEl) specEl.value = '';
    } catch (_) {
        _bringState.error = "Impossible d'ajouter l'article.";
    } finally {
        _bringState.loading = false;
        _bringState.loadingAction = '';
        renderBringWidget();
    }
}

async function checkBringItem(itemId) {
    if (!itemId) return;
    _bringState.loading = true;
    _bringState.loadingAction = 'complete';
    renderBringWidget();

    try {
        const res = await fetch(`${BRING_LOCAL_URL}/complete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                list_uuid: _bringState.activeListUuid,
                item_id: itemId
            })
        });
        const data = await res.json();
        _applyBringPayload(data);
    } catch (_) {
        _bringState.error = "Impossible de cocher l'article.";
    } finally {
        _bringState.loading = false;
        _bringState.loadingAction = '';
        renderBringWidget();
    }
}

function onBringListChange(newUuid) {
    _bringState.activeListUuid = newUuid;
    try {
        localStorage.setItem(BRING_LIST_STORAGE_KEY, newUuid);
    } catch (_) { }
    fetchBringList(true);
}

function renderBringWidget() {
    const container = document.getElementById('bring-widget-body');
    const subEl = document.getElementById('bring-subtitle');
    if (!container) return;

    const section = document.querySelector('[data-widget-id="bring"]');
    const isBlock = section?.getAttribute('data-view-mode') === 'block';
    const items = Array.isArray(_bringState.items) ? _bringState.items : [];

    if (subEl) {
        const countTxt = items.length ? `${items.length} article${items.length > 1 ? 's' : ''}` : 'Liste vide';
        subEl.textContent = `${_bringState.activeListName || 'Bring!'} • ${countTxt}`;
    }

    const listSelectHtml =
        _bringState.lists.length > 1
            ? `<select onchange="onBringListChange(this.value)"
                class="theme-pill px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer">
                ${_bringState.lists
                .map(
                    (l) =>
                        `<option value="${l.uuid}" ${l.uuid === _bringState.activeListUuid ? 'selected' : ''}>${l.name}</option>`
                )
                .join('')}
               </select>`
            : '';

    let statusBadgeHtml = '';
    if (_bringState.loading && _bringState.loadingAction === 'add') {
        statusBadgeHtml = `
            <span class="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>Ajout</span>
            </span>
        `;
    } else if (_bringState.loading && _bringState.loadingAction === 'complete') {
        statusBadgeHtml = `
            <span class="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                <i data-lucide="minus" class="w-3.5 h-3.5"></i>
                <span>Suppression</span>
            </span>
        `;
    }

    const visibleItems = items;

    const scrollBoxClass = isBlock
        ? 'max-h-[156px] overflow-y-auto pr-1'
        : 'max-h-[120px] overflow-y-auto pr-1';

    const itemsHtml = visibleItems.length
        ? `<div class="${scrollBoxClass}">
            <div class="${isBlock ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : 'space-y-2'}">
                ${visibleItems
            .map((it) => {
                const safeId = String(it.itemId || it.name).replace(/"/g, '&quot;');
                return `
                            <button type="button" onclick="checkBringItem('${safeId}')"
                                title="Marquer comme acheté"
                                class="sub-card w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left hover:border-teal-500/60 cursor-pointer">
                                <div class="flex items-center gap-2.5 min-w-0">
                                    <span class="w-4 h-4 rounded-md border border-teal-500/60 flex items-center justify-center shrink-0"></span>
                                    <span class="text-xs sm:text-sm font-bold truncate">${it.name}</span>
                                </div>
                                ${it.spec
                        ? `<span class="theme-pill px-2 py-0.5 rounded-lg text-[11px] font-semibold text-subtle shrink-0">${it.spec}</span>`
                        : ''
                    }
                            </button>
                        `;
            })
            .join('')}
            </div>
           </div>`
        : `<div class="sub-card p-4 text-xs font-semibold text-subtle text-center">
            ${_bringState.error || 'Aucun article à acheter pour le moment.'}
           </div>`;

    const extraSubNote = '';

    const quickAddHtml = `
        <form onsubmit="addBringItemFromForm(event)" class="flex items-center gap-2.5 pt-0.5">
            <input id="bring-new-item-input" type="text" placeholder="Ajouter un article..."
                class="sub-card flex-1 min-w-0 px-3.5 py-2.5 sm:py-3 text-xs sm:text-sm font-semibold outline-none focus:border-teal-500" />
            ${isBlock
            ? `<input id="bring-new-spec-input" type="text" placeholder="Qté / note"
                        class="sub-card w-32 sm:w-44 px-3.5 py-2.5 sm:py-3 text-xs sm:text-sm font-semibold outline-none focus:border-teal-500" />`
            : ''
        }
            <button type="submit" title="Ajouter"
                class="px-4 py-2.5 sm:py-3 rounded-xl text-sm font-extrabold text-white bg-teal-600 hover:bg-teal-500 cursor-pointer shrink-0">
                +
            </button>
        </form>
    `;

    container.innerHTML = `
        <div class="space-y-3 my-auto">
            ${listSelectHtml || statusBadgeHtml
            ? `<div class="flex items-center justify-between gap-2">
                        ${listSelectHtml || '<span></span>'}
                        ${statusBadgeHtml}
                       </div>`
            : ''
        }
            ${itemsHtml}
            ${extraSubNote}
            ${quickAddHtml}
        </div>
    `;

    if (typeof renderIcons === 'function') {
        renderIcons();
    } else if (window.lucide && typeof window.lucide.createIcons === 'function') {
        window.lucide.createIcons();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    renderBringWidget();
    fetchBringList(false, 'background');
    setInterval(() => fetchBringList(false, 'background'), 60000);
});