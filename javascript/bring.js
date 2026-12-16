const BRING_LOCAL_URL = 'http://127.0.0.1:5005/api/bring';
const BRING_LIST_STORAGE_KEY = 'home_dashboard_bring_list_uuid';
const BRING_CACHE_STORAGE_KEY = 'home_dashboard_bring_cache';

let _bringState = {
    loading: false,
    loadingAction: '', // '' | 'add' | 'complete' | 'update' | 'background'
    error: '',
    lists: [],
    activeListUuid: '',
    activeListName: 'Courses',
    items: [],
    editingItemKey: '',
    editName: '',
    editSpec: ''
};

let _bringLastLayoutMode = null;

function _getBringItemKey(item) {
    return String(item?.itemId || item?.uuid || item?.id || item?.name || '');
}

try {
    const cached = JSON.parse(localStorage.getItem(BRING_CACHE_STORAGE_KEY) || 'null');
    if (cached && Array.isArray(cached.items)) {
        _bringState = {
            ..._bringState,
            ...cached,
            loading: false,
            editingItemKey: '',
            editName: '',
            editSpec: ''
        };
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
    const btnEl = document.getElementById('bring-add-btn');
    const name = inputEl ? inputEl.value.trim() : '';
    const spec = specEl ? specEl.value.trim() : '';
    if (!name) return;

    if (inputEl) inputEl.disabled = true;
    if (specEl) specEl.disabled = true;
    if (btnEl) btnEl.disabled = true;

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
        if (inputEl) inputEl.disabled = false;
        if (specEl) specEl.disabled = false;
        if (btnEl) btnEl.disabled = false;
        _bringState.loading = false;
        _bringState.loadingAction = '';
        renderBringWidget();
        if (inputEl) inputEl.focus();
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

function startEditBringItem(event, itemKey) {
    if (event) event.stopPropagation();
    const target = (_bringState.items || []).find((it) => _getBringItemKey(it) === String(itemKey));
    if (!target) return;

    _bringState.editingItemKey = String(itemKey);
    _bringState.editName = String(target.name || '');
    _bringState.editSpec = String(target.spec || '');
    _bringState.error = '';
    renderBringWidget();

    setTimeout(() => {
        const nameInput = document.getElementById('bring-edit-name-input');
        if (nameInput) nameInput.focus();
    }, 0);
}

function cancelEditBringItem(event) {
    if (event) event.stopPropagation();
    _bringState.editingItemKey = '';
    _bringState.editName = '';
    _bringState.editSpec = '';
    renderBringWidget();
}

async function saveBringItemEdit(event, itemKey) {
    if (event) event.preventDefault();
    if (event) event.stopPropagation();

    const nameInput = document.getElementById('bring-edit-name-input');
    const specInput = document.getElementById('bring-edit-spec-input');
    const nextName = nameInput ? nameInput.value.trim() : String(_bringState.editName || '').trim();
    const nextSpec = specInput ? specInput.value.trim() : String(_bringState.editSpec || '').trim();

    if (!nextName) return;

    const idx = (_bringState.items || []).findIndex((it) => _getBringItemKey(it) === String(itemKey));
    if (idx === -1) return;

    const currentItem = _bringState.items[idx];
    const updatedItem = {
        ...currentItem,
        name: nextName,
        spec: nextSpec
    };

    const previousItems = [..._bringState.items];
    _bringState.items[idx] = updatedItem;
    _bringState.editingItemKey = '';
    _bringState.editName = '';
    _bringState.editSpec = '';
    _bringState.loading = true;
    _bringState.loadingAction = 'update';
    _saveBringCache();
    renderBringWidget();

    try {
        const res = await fetch(`${BRING_LOCAL_URL}/update`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                list_uuid: _bringState.activeListUuid,
                item_id: currentItem.itemId || currentItem.id || currentItem.name,
                old_name: currentItem.name,
                name: nextName,
                spec: nextSpec
            })
        });

        if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data?.items)) {
                _applyBringPayload(data);
            }
        }
    } catch (_) {
        _bringState.items = previousItems.map((it, i) => (i === idx ? updatedItem : it));
        _saveBringCache();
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

function _applyBringScrollThreshold(listEl, visibleLimit, totalCount) {
    if (!listEl) return;
    if (totalCount <= visibleLimit) {
        listEl.style.maxHeight = '';
        listEl.style.overflowY = '';
        listEl.style.paddingRight = '';
        return;
    }

    listEl.style.overflowY = 'auto';
    listEl.style.paddingRight = '4px';

    requestAnimationFrame(() => {
        const targetChild = listEl.children[visibleLimit - 1];
        if (!targetChild) return;
        const maxH = targetChild.offsetTop + targetChild.offsetHeight;
        if (maxH > 0) {
            listEl.style.maxHeight = `${maxH}px`;
        }
    });
}

function renderBringWidget() {
    const container = document.getElementById('bring-widget-body');
    const subEl = document.getElementById('bring-subtitle');
    const section = document.getElementById('bring') || document.querySelector('[data-widget-id="bring"]');
    if (!container) return;

    const isBlock = section?.getAttribute('data-view-mode') === 'block';
    const visibleLimit = isBlock ? 6 : 3;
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
            <span class="badge-bring inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>Ajout</span>
            </span>
        `;
    } else if (_bringState.loading && _bringState.loadingAction === 'complete') {
        statusBadgeHtml = `
            <span class="badge-bring inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold">
                <i data-lucide="check" class="w-3.5 h-3.5"></i>
                <span>Coché</span>
            </span>
        `;
    } else if (_bringState.loading && _bringState.loadingAction === 'update') {
        statusBadgeHtml = `
            <span class="badge-bring inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold">
                <i data-lucide="check" class="w-3.5 h-3.5"></i>
                <span>Mise à jour</span>
            </span>
        `;
    }

    const listGridClass = isBlock
        ? 'relative grid grid-cols-1 md:grid-cols-2 gap-2.5 content-start'
        : 'relative space-y-2';

    const itemsHtml = items.length
        ? `<div id="bring-items-list" class="${listGridClass}">
            ${items
            .map((it) => {
                const itemKey = _getBringItemKey(it);
                const safeKey = itemKey.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
                const safeCheckId = String(it.itemId || it.name).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
                const safeName = String(it.name || '').replace(/"/g, '&quot;');
                const safeSpec = String(it.spec || '').replace(/"/g, '&quot;');
                const isEditing = _bringState.editingItemKey === itemKey;

                if (isEditing) {
                    return `
                        <form onsubmit="saveBringItemEdit(event, '${safeKey}')"
                            class="sub-card w-full px-3 py-2 flex flex-wrap items-center gap-2">
                            <input id="bring-edit-name-input" type="text" value="${safeName}" placeholder="Article"
                                class="theme-pill flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg text-xs font-bold outline-none" />
                            <input id="bring-edit-spec-input" type="text" value="${safeSpec}" placeholder="Qté / note"
                                class="theme-pill w-24 sm:w-28 px-2.5 py-1.5 rounded-lg text-xs font-semibold outline-none" />
                            <div class="flex items-center gap-1 shrink-0">
                                <button type="submit" title="Enregistrer"
                                    class="badge-bring px-2.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer hover:opacity-90">
                                    OK
                                </button>
                                <button type="button" onclick="cancelEditBringItem(event)" title="Annuler"
                                    class="theme-pill px-2 py-1.5 rounded-lg text-xs font-bold cursor-pointer hover:opacity-80">
                                    ✕
                                </button>
                            </div>
                        </form>
                    `;
                }

                return `
                    <div onclick="checkBringItem('${safeCheckId}')"
                        class="sub-card w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer group hover:opacity-95 transition-all">
                        <div class="flex items-center gap-3 min-w-0 flex-1">
                            <button type="button"
                                onclick="event.stopPropagation(); checkBringItem('${safeCheckId}')"
                                title="Marquer comme acheté"
                                aria-label="Marquer ${safeName} comme acheté"
                                class="badge-bring w-6 h-6 rounded-lg flex items-center justify-center shrink-0 cursor-pointer transition-all">
                                <span data-check-dot="true"
                                    class="w-2.5 h-2.5 rounded-sm transition-opacity opacity-0 group-hover:opacity-75"
                                    style="background-color: currentColor;"></span>
                            </button>
                            <span class="text-xs sm:text-sm font-extrabold truncate">${it.name}</span>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            ${it.spec
                                ? `<span class="badge-bring px-2.5 py-0.5 rounded-lg text-[11px] font-bold">${it.spec}</span>`
                                : ''
                            }
                            <button type="button"
                                onclick="startEditBringItem(event, '${safeKey}')"
                                onmouseenter="this.classList.remove('theme-pill', 'text-subtle'); this.classList.add('badge-bring');"
                                onmouseleave="this.classList.remove('badge-bring'); this.classList.add('theme-pill', 'text-subtle');"
                                title="Modifier nom ou quantité"
                                class="theme-pill p-1.5 rounded-lg text-subtle cursor-pointer transition-colors">
                                <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                            </button>
                        </div>
                    </div>
                `;
            })
            .join('')}
           </div>`
        : `<div class="sub-card p-4 text-xs font-semibold text-subtle text-center">
            ${_bringState.error || 'Aucun article à acheter pour le moment.'}
           </div>`;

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
        </div>
    `;

    const listEl = document.getElementById('bring-items-list');
    _applyBringScrollThreshold(listEl, visibleLimit, items.length);
    _bringLastLayoutMode = isBlock;

    if (typeof renderIcons === 'function') {
        renderIcons();
    } else if (window.lucide && typeof window.lucide.createIcons === 'function') {
        window.lucide.createIcons();
    }
}

function _observeBringSizeChanges() {
    const sectionEl = document.getElementById('bring') || document.querySelector('[data-widget-id="bring"]');
    if (!sectionEl || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => {
        const isBlock = sectionEl.getAttribute('data-view-mode') === 'block';
        if (isBlock !== _bringLastLayoutMode) renderBringWidget();
    });
    obs.observe(sectionEl, { attributes: true, attributeFilter: ['data-view-mode'] });
}

document.addEventListener('DOMContentLoaded', () => {
    renderBringWidget();
    _observeBringSizeChanges();
    fetchBringList(false, 'background');
    window.addEventListener('resize', renderBringWidget);
    setInterval(() => fetchBringList(false, 'background'), 60000);
});