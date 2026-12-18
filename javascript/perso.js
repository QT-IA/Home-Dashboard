(function () {
    const PERSO_CAL_URL = 'http://127.0.0.1:5006/api/calendar';
    const PERSO_BRING_URL = 'http://127.0.0.1:5005/api/bring';
    const PERSO_TODO_URL = 'http://127.0.0.1:5007/api/todo';

    const PERSO_CAL_CACHE = 'home_dashboard_calendar';
    const PERSO_BRING_CACHE = 'home_dashboard_bring_cache';
    const PERSO_TODO_CACHE = 'home_dashboard_todo';
    const PERSO_POLL_MS = 60000;

    const _calState = {
        mode: 'month', // 'month' | 'week' | 'agenda'
        sourceFilter: 'all', // 'all' | 'google' | 'icloud'
        cursorDate: _startOfDay(new Date()),
        selectedDateKey: _toDateKey(new Date()),
        events: []
    };

    const _bringPerso = {
        lists: [],
        activeListUuid: '',
        activeListName: 'Courses',
        items: [],
        error: '',
        editingKey: ''
    };

    let _todoPerso = [];
    let _todoError = '';
    let _persoTodoFilter = 'all'; // 'all' | 'high' | 'due'
    let _editingTodoId = '';

    function _startOfDay(d) {
        const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        copy.setHours(0, 0, 0, 0);
        return copy;
    }

    function _toDateKey(d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    function _parseEventDate(ev) {
        if (!ev) return null;
        if (ev.startIso) {
            const dt = new Date(ev.startIso);
            if (!Number.isNaN(dt.getTime())) return dt;
        }
        return null;
    }

    function _escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function _refreshLucide() {
        if (typeof renderIcons === 'function') {
            renderIcons();
        } else if (window.lucide && typeof window.lucide.createIcons === 'function') {
            window.lucide.createIcons();
        }
    }

    function _loadInitialCaches() {
        try {
            const calCached = JSON.parse(localStorage.getItem(PERSO_CAL_CACHE) || 'null');
            if (Array.isArray(calCached?.events)) _calState.events = calCached.events;
        } catch (_) { }

        try {
            const bringCached = JSON.parse(localStorage.getItem(PERSO_BRING_CACHE) || 'null');
            if (bringCached && Array.isArray(bringCached.items)) {
                _bringPerso.lists = bringCached.lists || [];
                _bringPerso.activeListUuid = bringCached.activeListUuid || '';
                _bringPerso.activeListName = bringCached.activeListName || 'Courses';
                _bringPerso.items = bringCached.items;
            }
            const savedUuid = localStorage.getItem('home_dashboard_bring_list_uuid');
            if (savedUuid) _bringPerso.activeListUuid = savedUuid;
        } catch (_) { }

        try {
            const todoCached = JSON.parse(
                localStorage.getItem(PERSO_TODO_CACHE) ||
                localStorage.getItem('home_dashboard_todo_cache') ||
                'null'
            );
            if (Array.isArray(todoCached?.tasks)) _todoPerso = todoCached.tasks;
            else if (Array.isArray(todoCached)) _todoPerso = todoCached;
        } catch (_) { }
    }

    function _setupPersoBackButtonHover() {
        const backBtn = document.getElementById('perso-back-btn');
        if (!backBtn) return;

        const applyHover = () => {
            const styles = getComputedStyle(document.documentElement);
            const fg = styles.getPropertyValue('--badge-calendar-fg').trim();
            if (fg) {
                backBtn.style.borderColor = fg;
            }
        };

        const clearHover = () => {
            backBtn.style.borderColor = '';
        };

        backBtn.addEventListener('mouseenter', applyHover);
        backBtn.addEventListener('mouseleave', clearHover);
        backBtn.addEventListener('focus', applyHover);
        backBtn.addEventListener('blur', clearHover);
    }

    // =========================================================
    // AGENDA STYLE CALENDRIER OUTLOOK
    // =========================================================
    function _getFilteredCalendarEvents() {
        return (_calState.events || []).filter((ev) => {
            if (_calState.sourceFilter === 'all') return true;
            return String(ev.source || '').toLowerCase() === _calState.sourceFilter;
        });
    }

    function _groupEventsByDay(events) {
        const map = new Map();
        events.forEach((ev) => {
            const dt = _parseEventDate(ev);
            if (!dt) return;
            const key = _toDateKey(dt);
            if (!map.has(key)) map.set(key, []);
            map.get(key).push({ ...ev, _dt: dt });
        });
        map.forEach((list) => list.sort((a, b) => a._dt - b._dt));
        return map;
    }

    function _buildCalendarDays() {
        const days = [];
        if (_calState.mode === 'week') {
            const cur = new Date(_calState.cursorDate);
            const weekday = (cur.getDay() + 6) % 7;
            const monday = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() - weekday);
            for (let i = 0; i < 7; i++) {
                days.push(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
            }
            return days;
        }

        const year = _calState.cursorDate.getFullYear();
        const month = _calState.cursorDate.getMonth();
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);
        const startOffset = (firstDay.getDay() + 6) % 7;

        const gridStart = new Date(year, month, 1 - startOffset);
        const totalCells = Math.ceil((startOffset + lastDay.getDate()) / 7) * 7;

        for (let i = 0; i < totalCells; i++) {
            days.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
        }
        return days;
    }

    function _updateCalendarPeriodLabel() {
        const labelEl = document.getElementById('perso-cal-period-label');
        if (!labelEl) return;

        if (_calState.mode === 'week') {
            const days = _buildCalendarDays();
            const first = days[0];
            const last = days[days.length - 1];
            labelEl.textContent = `${first.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} – ${last.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}`;
            return;
        }

        if (_calState.mode === 'agenda') {
            labelEl.textContent = 'Tous les événements à venir';
            return;
        }

        labelEl.textContent = _calState.cursorDate.toLocaleDateString('fr-FR', {
            month: 'long',
            year: 'numeric'
        });
    }

    function _updateCalendarButtonsState() {
        document.querySelectorAll('.perso-cal-view-btn').forEach((btn) => {
            const v = btn.getAttribute('data-cal-view');
            btn.className = v === _calState.mode
                ? 'perso-cal-view-btn badge-calendar px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition'
                : 'perso-cal-view-btn px-3 py-1 rounded-lg text-xs font-bold text-subtle cursor-pointer transition';
        });

        document.querySelectorAll('.perso-cal-src-btn').forEach((btn) => {
            const f = btn.getAttribute('data-cal-source');
            const active = f === _calState.sourceFilter;

            if (f === 'google') {
                btn.className = `perso-cal-src-btn cal-source-badge cal-source-badge--google px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition ${active ? 'ring-2 ring-current opacity-100' : 'opacity-75 hover:opacity-100'}`;
            } else if (f === 'icloud') {
                btn.className = `perso-cal-src-btn cal-source-badge cal-source-badge--icloud px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition ${active ? 'ring-2 ring-current opacity-100' : 'opacity-75 hover:opacity-100'}`;
            } else {
                btn.className = active
                    ? 'perso-cal-src-btn badge-calendar px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition'
                    : 'perso-cal-src-btn px-2.5 py-1 rounded-lg text-xs font-bold text-subtle cursor-pointer transition';
            }
        });
    }

    function renderPersoCalendar() {
        const stageEl = document.getElementById('perso-calendar-stage');
        const subEl = document.getElementById('perso-cal-subtitle');
        if (!stageEl) return;

        _updateCalendarPeriodLabel();
        _updateCalendarButtonsState();

        const filtered = _getFilteredCalendarEvents();
        if (subEl) {
            subEl.textContent = `${filtered.length} événement(s) • Google & iCloud`;
        }

        const byDay = _groupEventsByDay(filtered);
        const todayKey = _toDateKey(new Date());

        if (_calState.mode === 'agenda') {
            const sorted = filtered
                .map((ev) => ({ ...ev, _dt: _parseEventDate(ev) }))
                .filter((ev) => ev._dt)
                .sort((a, b) => a._dt - b._dt);

            const isScrollable = sorted.length > 8;
            const listContainerClass = isScrollable
                ? 'space-y-1.5 max-h-[340px] overflow-y-auto pr-1'
                : 'space-y-1.5';

            const countBanner = isScrollable
                ? `<div class="text-[11px] font-bold text-subtle mb-1.5 flex items-center justify-between px-1">
                       <span>${sorted.length} événements • Liste déroulante</span>
                       <span>Faites défiler</span>
                   </div>`
                : '';

            stageEl.innerHTML = sorted.length
                ? `<div class="sub-card p-2.5 sm:p-3">${countBanner}<div class="${listContainerClass}">${sorted.map((ev) => {
                    const isIcloud = String(ev.source).toLowerCase() === 'icloud';
                    const badgeCls = isIcloud ? 'cal-source-badge--icloud' : 'cal-source-badge--google';
                    return `
                        <button type="button" onclick="selectPersoCalendarDay('${_toDateKey(ev._dt)}')"
                            class="sub-card w-full px-3 py-2 flex items-center justify-between gap-3 text-left cursor-pointer hover:opacity-95 transition">
                            <div class="min-w-0">
                                <div class="text-xs sm:text-sm font-extrabold truncate">${_escapeHtml(ev.title || 'Événement')}</div>
                                <div class="text-[11px] text-subtle truncate">${_escapeHtml(ev.timeLabel || '')}</div>
                            </div>
                            <span class="cal-source-badge ${badgeCls} px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0">
                                ${_escapeHtml(isIcloud ? 'iCloud' : 'Google')}
                            </span>
                        </button>
                    `;
                }).join('')}</div></div>`
                : `<div class="sub-card p-5 text-xs font-semibold text-subtle text-center">Aucun événement à afficher.</div>`;

            _renderSelectedDayPanel(byDay);
            _refreshLucide();
            return;
        }

       const days = _buildCalendarDays();
        const activeMonth = _calState.cursorDate.getMonth();
        const isWeek = _calState.mode === 'week';

        const headerHtml = `
            <div class="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-[11px] font-extrabold uppercase tracking-wider text-subtle pb-1.5">
                ${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d) => `<div>${d}</div>`).join('')}
            </div>
        `;

        const cellsHtml = days.map((d) => {
            const key = _toDateKey(d);
            const dayEvents = byDay.get(key) || [];
            const isToday = key === todayKey;
            const isSelected = key === _calState.selectedDateKey;
            const isOtherMonth = !isWeek && d.getMonth() !== activeMonth;

            const minH = isWeek ? 'min-h-[120px]' : 'min-h-[64px] sm:min-h-[74px]';
            const dimClass = isOtherMonth ? 'opacity-45' : '';
            const selectedStyle = isSelected
                ? 'border-color: var(--badge-calendar-fg); box-shadow: 0 0 0 2px var(--badge-calendar-bg);'
                : '';

            const maxChips = isWeek ? 4 : 2;
            const chipsHtml = dayEvents.slice(0, maxChips).map((ev) => {
                const isIcloud = String(ev.source).toLowerCase() === 'icloud';
                const badgeCls = isIcloud ? 'cal-source-badge--icloud' : 'cal-source-badge--google';
                return `
                    <div class="cal-source-badge ${badgeCls} px-1.5 py-0.5 rounded-md text-[9.5px] font-bold truncate leading-tight">
                        ${_escapeHtml(ev.title || 'Événement')}
                    </div>
                `;
            }).join('');

            const extra = dayEvents.length - maxChips;
            const moreHtml = extra > 0
                ? `<div class="text-[9.5px] font-extrabold text-subtle px-1 leading-tight">+${extra}</div>`
                : '';

            return `
                <button type="button" onclick="selectPersoCalendarDay('${key}')"
                    style="${selectedStyle}"
                    class="sub-card ${minH} ${dimClass} p-1.5 flex flex-col items-stretch text-left cursor-pointer hover:opacity-95 transition">
                    <div class="flex items-center justify-between gap-1 mb-0.5">
                        <span class="${isToday ? 'badge-calendar w-5 h-5 rounded-full font-extrabold text-[11px]' : 'text-xs font-bold px-1 leading-none'}">
                            ${d.getDate()}
                        </span>
                        ${dayEvents.length ? `<span class="text-[9.5px] font-extrabold opacity-75 leading-none">${dayEvents.length}</span>` : ''}
                    </div>
                    <div class="space-y-1 min-w-0">
                        ${chipsHtml}
                        ${moreHtml}
                    </div>
                </button>
            `;
        }).join('');

        stageEl.innerHTML = `<div class="sub-card p-2.5 sm:p-3">${headerHtml}<div class="grid grid-cols-7 gap-1 sm:gap-1.5">${cellsHtml}</div></div>`;

        _renderSelectedDayPanel(byDay);
        _refreshLucide();
    }

    function _renderSelectedDayPanel(byDayMap) {
        const detailEl = document.getElementById('perso-cal-detail-content');
        if (!detailEl) return;

        const [y, m, d] = _calState.selectedDateKey.split('-').map(Number);
        const selDate = new Date(y, (m || 1) - 1, d || 1);
        const heading = selDate.toLocaleDateString('fr-FR', {
            weekday: 'long',
            day: 'numeric',
            month: 'long'
        });

        const events = byDayMap.get(_calState.selectedDateKey) || [];

        if (!events.length) {
            detailEl.innerHTML = `
                <div class="font-extrabold text-main capitalize mb-1">${_escapeHtml(heading)}</div>
                <div>Aucun événement prévu ce jour.</div>
            `;
            return;
        }

        detailEl.innerHTML = `
            <div class="font-extrabold text-main capitalize mb-2">${_escapeHtml(heading)} (${events.length})</div>
            <div class="space-y-2.5">
                ${events.map((ev) => {
                    const isIcloud = String(ev.source).toLowerCase() === 'icloud';
                    const badgeCls = isIcloud ? 'cal-source-badge--icloud' : 'cal-source-badge--google';
                    return `
                        <div class="sub-card p-3 space-y-1.5">
                            <div class="flex items-start justify-between gap-2">
                                <div class="font-extrabold text-main text-xs sm:text-sm">${_escapeHtml(ev.title || 'Événement')}</div>
                                <span class="cal-source-badge ${badgeCls} px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0">
                                    ${_escapeHtml(isIcloud ? 'iCloud' : 'Google')}
                                </span>
                            </div>
                            <div class="text-[11px] font-semibold text-subtle">${_escapeHtml(ev.timeLabel || '')}</div>
                            ${ev.location ? `<div class="text-[11px] text-subtle truncate">${_escapeHtml(ev.location)}</div>` : ''}
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    }

    window.setPersoCalView = function (view) {
        if (!['month', 'week', 'agenda'].includes(view)) return;
        _calState.mode = view;
        renderPersoCalendar();
    };

    window.setPersoCalSource = function (source) {
        if (!['all', 'google', 'icloud'].includes(source)) return;
        _calState.sourceFilter = source;
        renderPersoCalendar();
    };

    window.shiftPersoCalPeriod = function (delta) {
        const cur = new Date(_calState.cursorDate);
        if (_calState.mode === 'week') {
            _calState.cursorDate = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + delta * 7);
        } else {
            _calState.cursorDate = new Date(cur.getFullYear(), cur.getMonth() + delta, 1);
        }
        renderPersoCalendar();
    };

    window.resetPersoCalPeriod = function () {
        const now = new Date();
        _calState.cursorDate = _startOfDay(now);
        _calState.selectedDateKey = _toDateKey(now);
        renderPersoCalendar();
    };

    window.selectPersoCalendarDay = function (key) {
        _calState.selectedDateKey = key;
        const [y, m, d] = key.split('-').map(Number);
        if (y && m && d) _calState.cursorDate = new Date(y, m - 1, d);
        renderPersoCalendar();
    };

    window.refreshPersoCalendar = async function () {
        if (typeof dashboardState !== 'undefined' && dashboardState.networkOnline === false) return;
        try {
            const res = await fetch(PERSO_CAL_URL, { cache: 'no-store' });
            if (!res.ok) return;
            const data = await res.json();
            const list = Array.isArray(data?.events) ? data.events : (Array.isArray(data) ? data : null);
            if (list) {
                _calState.events = list;
                try { localStorage.setItem(PERSO_CAL_CACHE, JSON.stringify({ events: _calState.events })); } catch (_) { }
                renderPersoCalendar();
            }
        } catch (_) { }
    };

    // =========================================================
    // BRING!
    // =========================================================
    function _getBringKey(item) {
        return String(item?.itemId || item?.uuid || item?.id || item?.name || '');
    }

    function _applyBringData(data) {
        if (!data) return;
        if (data.ok === false) {
            _bringPerso.error = data.error || 'Erreur Bring!';
            return;
        }
        _bringPerso.error = '';
        if (Array.isArray(data.lists)) _bringPerso.lists = data.lists;
        if (data.activeListUuid) {
            _bringPerso.activeListUuid = data.activeListUuid;
            try { localStorage.setItem('home_dashboard_bring_list_uuid', data.activeListUuid); } catch (_) { }
        }
        if (data.activeListName) _bringPerso.activeListName = data.activeListName;
        if (Array.isArray(data.items)) _bringPerso.items = data.items;

        try {
            localStorage.setItem(PERSO_BRING_CACHE, JSON.stringify({
                lists: _bringPerso.lists,
                activeListUuid: _bringPerso.activeListUuid,
                activeListName: _bringPerso.activeListName,
                items: _bringPerso.items
            }));
        } catch (_) { }
    }

    function renderPersoBring() {
        const subEl = document.getElementById('perso-bring-subtitle');
        const listPickerEl = document.getElementById('perso-bring-list-picker');
        const containerEl = document.getElementById('perso-bring-items');
        if (!containerEl) return;

        const items = Array.isArray(_bringPerso.items) ? _bringPerso.items : [];
        if (subEl) {
            const txt = items.length ? `${items.length} article${items.length > 1 ? 's' : ''}` : 'Liste vide';
            subEl.textContent = `${_bringPerso.activeListName || 'Bring!'} • ${txt}`;
        }

        if (listPickerEl) {
            listPickerEl.innerHTML = _bringPerso.lists.length > 1
                ? `<select onchange="onPersoBringListChange(this.value)" class="theme-pill px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer">
                    ${_bringPerso.lists.map((l) => `<option value="${_escapeHtml(l.uuid)}" ${l.uuid === _bringPerso.activeListUuid ? 'selected' : ''}>${_escapeHtml(l.name)}</option>`).join('')}
                   </select>`
                : '';
        }

        if (!items.length) {
            containerEl.innerHTML = `<div class="sub-card p-4 text-xs font-semibold text-subtle text-center">${_escapeHtml(_bringPerso.error || 'Aucun article à acheter.')}</div>`;
            return;
        }

        containerEl.innerHTML = items.map((it) => {
            const key = _getBringKey(it);
            const safeKey = _escapeHtml(key);
            const safeCheckId = _escapeHtml(String(it.itemId || it.name || ''));
            const safeName = _escapeHtml(String(it.name || ''));
            const safeSpec = _escapeHtml(String(it.spec || ''));

            if (_bringPerso.editingKey === key) {
                return `
                    <form onsubmit="savePersoBringEdit(event, '${safeKey}')" class="sub-card w-full px-3 py-2 flex flex-wrap items-center gap-2">
                        <input id="perso-bring-edit-name" type="text" value="${safeName}" class="theme-pill flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg text-xs font-bold outline-none" />
                        <input id="perso-bring-edit-spec" type="text" value="${safeSpec}" class="theme-pill w-24 px-2.5 py-1.5 rounded-lg text-xs font-semibold outline-none" />
                        <button type="submit" class="badge-bring px-2.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer">OK</button>
                        <button type="button" onclick="cancelPersoBringEdit(event)" class="theme-pill px-2 py-1.5 rounded-lg text-xs font-bold cursor-pointer">✕</button>
                    </form>
                `;
            }

            return `
                <div onclick="checkPersoBringItem('${safeCheckId}')" class="sub-card w-full px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer group hover:opacity-95 transition">
                    <div class="flex items-center gap-3 min-w-0 flex-1">
                        <span class="badge-bring w-6 h-6 rounded-lg flex items-center justify-center shrink-0">
                            <span class="w-2.5 h-2.5 rounded-sm opacity-0 group-hover:opacity-75 transition-opacity" style="background-color: currentColor;"></span>
                        </span>
                        <span class="text-xs sm:text-sm font-extrabold truncate">${safeName}</span>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        ${it.spec ? `<span class="badge-bring px-2.5 py-0.5 rounded-lg text-[11px] font-bold">${safeSpec}</span>` : ''}
                        <button type="button" onclick="startPersoBringEdit(event, '${safeKey}')" title="Modifier" class="theme-pill p-1.5 rounded-lg text-subtle cursor-pointer">
                            <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        _refreshLucide();
    }

    window.fetchBringList = async function (force = false) {
        if (typeof dashboardState !== 'undefined' && dashboardState.networkOnline === false) return;
        try {
            const params = new URLSearchParams();
            if (_bringPerso.activeListUuid) params.set('list_uuid', _bringPerso.activeListUuid);
            if (force) params.set('refresh', '1');
            const qs = params.toString() ? `?${params.toString()}` : '';
            const res = await fetch(`${PERSO_BRING_URL}${qs}`, { cache: 'no-store' });
            const data = await res.json();
            _applyBringData(data);
            renderPersoBring();
        } catch (_) {
            _bringPerso.error = 'Service Bring! hors ligne (port 5005)';
            renderPersoBring();
        }
    };

    window.onPersoBringListChange = function (uuid) {
        _bringPerso.activeListUuid = uuid;
        try { localStorage.setItem('home_dashboard_bring_list_uuid', uuid); } catch (_) { }
        window.fetchBringList(true);
    };

    window.addBringItemFromForm = async function (event) {
        if (event) event.preventDefault();
        const nameEl = document.getElementById('bring-new-item-input');
        const specEl = document.getElementById('bring-new-spec-input');
        const name = nameEl ? nameEl.value.trim() : '';
        const spec = specEl ? specEl.value.trim() : '';
        if (!name) return;

        try {
            const res = await fetch(`${PERSO_BRING_URL}/add`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ list_uuid: _bringPerso.activeListUuid, name, spec })
            });
            const data = await res.json();
            _applyBringData(data);
            if (nameEl) nameEl.value = '';
            if (specEl) specEl.value = '';
            renderPersoBring();
        } catch (_) { }
    };

    window.checkPersoBringItem = async function (itemId) {
        if (!itemId) return;
        try {
            const res = await fetch(`${PERSO_BRING_URL}/complete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ list_uuid: _bringPerso.activeListUuid, item_id: itemId })
            });
            const data = await res.json();
            _applyBringData(data);
            renderPersoBring();
        } catch (_) { }
    };

    window.startPersoBringEdit = function (event, key) {
        if (event) event.stopPropagation();
        _bringPerso.editingKey = String(key);
        renderPersoBring();
    };

    window.cancelPersoBringEdit = function (event) {
        if (event) event.stopPropagation();
        _bringPerso.editingKey = '';
        renderPersoBring();
    };

    window.savePersoBringEdit = async function (event, key) {
        if (event) { event.preventDefault(); event.stopPropagation(); }
        const idx = _bringPerso.items.findIndex((it) => _getBringKey(it) === String(key));
        if (idx === -1) return;
        const current = _bringPerso.items[idx];
        const nextName = (document.getElementById('perso-bring-edit-name')?.value || '').trim();
        const nextSpec = (document.getElementById('perso-bring-edit-spec')?.value || '').trim();
        if (!nextName) return;

        _bringPerso.items[idx] = { ...current, name: nextName, spec: nextSpec };
        _bringPerso.editingKey = '';
        renderPersoBring();

        try {
            await fetch(`${PERSO_BRING_URL}/update`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    list_uuid: _bringPerso.activeListUuid,
                    item_id: current.itemId || current.id || current.name,
                    old_name: current.name,
                    name: nextName,
                    spec: nextSpec
                })
            });
        } catch (_) { }
    };

    // =========================================================
    // TODOIST
    // =========================================================
    function _getFilteredTodo() {
        return (_todoPerso || []).filter((t) => {
            if (_persoTodoFilter === 'high') return t.importance === 'high' || t.priority >= 4;
            if (_persoTodoFilter === 'due') return Boolean(t.dueLabel || t.due);
            return true;
        });
    }

    function renderPersoTodo() {
        const subEl = document.getElementById('perso-todo-subtitle');
        const containerEl = document.getElementById('perso-todo-tasks');
        if (!containerEl) return;

        document.querySelectorAll('.perso-todo-filter-btn').forEach((btn) => {
            const f = btn.getAttribute('data-todo-filter');
            btn.className = f === _persoTodoFilter
                ? 'perso-todo-filter-btn badge-todo px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition'
                : 'perso-todo-filter-btn px-2.5 py-1 rounded-lg text-xs font-bold text-subtle cursor-pointer transition';
        });

        const tasks = _getFilteredTodo();
        if (subEl) {
            if (_todoError && !_todoPerso.length) subEl.textContent = _todoError;
            else subEl.textContent = tasks.length ? `${tasks.length} tâche(s)` : 'Aucune tâche';
        }

        if (!tasks.length) {
            containerEl.innerHTML = `<div class="sub-card p-4 text-xs font-semibold text-subtle text-center">${_escapeHtml(_todoError || 'Aucune tâche à faire.')}</div>`;
            return;
        }

        containerEl.innerHTML = tasks.map((t) => {
            const id = _escapeHtml(String(t.id));
            const title = _escapeHtml(String(t.title || t.content || 'Tâche'));
            const dueDate = _escapeHtml(String(t.dueDate || ''));
            const due = _escapeHtml(String(t.dueLabel || t.due?.string || t.due?.date || ''));
            const isHigh = t.importance === 'high' || t.priority >= 4;

            if (_editingTodoId === String(t.id)) {
                return `
                    <form onsubmit="savePersoTodoEdit(event, '${id}')" class="sub-card w-full px-3 py-2 flex flex-wrap items-center gap-2">
                        <input id="perso-todo-edit-title" type="text" value="${title}" class="theme-pill flex-1 min-w-[120px] px-2.5 py-1.5 rounded-lg text-xs font-bold outline-none" />
                        <button type="submit" class="badge-todo px-2.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer">OK</button>
                        <button type="button" onclick="cancelPersoTodoEdit(event)" class="theme-pill px-2 py-1.5 rounded-lg text-xs font-bold cursor-pointer">✕</button>
                    </form>
                `;
            }

            return `
                <div onclick="completePersoTodo('${id}')" class="sub-card w-full px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer group hover:opacity-95 transition">
                    <div class="flex items-center gap-3 min-w-0 flex-1">
                        <span class="badge-todo w-6 h-6 rounded-lg flex items-center justify-center shrink-0">
                            <span class="w-2.5 h-2.5 rounded-sm opacity-0 group-hover:opacity-75 transition-opacity" style="background-color: currentColor;"></span>
                        </span>
                        <div class="min-w-0">
                            <div class="text-xs sm:text-sm font-extrabold truncate">${title}</div>
                            ${due ? `<div class="text-xs text-subtle truncate">${due}</div>` : ''}
                        </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        ${isHigh ? `<span class="badge-todo px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0">Important</span>` : ''}
                        <button type="button" onclick="togglePersoTodoImportance(event, '${id}', ${isHigh})"
                            title="${isHigh ? 'Retirer l’importance' : 'Marquer comme important'}"
                            class="todo-action-btn ${isHigh ? 'is-active' : ''}">
                            <i data-lucide="flag" class="w-3.5 h-3.5"></i>
                        </button>
                        <button type="button" onclick="openPersoTodoDatePicker(event, '${id}')"
                            title="${dueDate ? `Échéance : ${dueDate}` : 'Définir une échéance'}"
                            class="todo-action-btn ${dueDate ? 'is-active' : ''}">
                            <i data-lucide="calendar" class="w-3.5 h-3.5"></i>
                        </button>
                        <input id="perso-todo-date-${id}" type="date" value="${dueDate}" class="sr-only"
                            onchange="savePersoTodoDue(event, '${id}', this.value)" />
                        ${dueDate ? `
                        <button type="button" onclick="clearPersoTodoDue(event, '${id}')"
                            title="Supprimer l’échéance"
                            class="todo-action-btn">✕</button>` : ''}
                        <button type="button" onclick="startPersoTodoEdit(event, '${id}')"
                            title="Modifier la tâche"
                            class="todo-action-btn">
                            <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        _refreshLucide();
    }

    async function _patchPersoTodo(taskId, patch) {
        try {
            await fetch(`${PERSO_TODO_URL}/${encodeURIComponent(taskId)}/update`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(patch)
            });
            await window.fetchLiveTodo();
        } catch (_) { }
    }

    window.startPersoTodoEdit = function (event, id) {
        if (event) event.stopPropagation();
        _editingTodoId = String(id);
        renderPersoTodo();
    };

    window.cancelPersoTodoEdit = function (event) {
        if (event) event.stopPropagation();
        _editingTodoId = '';
        renderPersoTodo();
    };

    window.savePersoTodoEdit = async function (event, id) {
        if (event) { event.preventDefault(); event.stopPropagation(); }
        const nextTitle = (document.getElementById('perso-todo-edit-title')?.value || '').trim();
        if (!nextTitle) return;
        _editingTodoId = '';
        await _patchPersoTodo(id, { title: nextTitle });
    };

    window.togglePersoTodoImportance = function (event, id, isCurrentlyHigh) {
        if (event) event.stopPropagation();
        _patchPersoTodo(id, { importance: isCurrentlyHigh ? 'normal' : 'high' });
    };

    window.openPersoTodoDatePicker = function (event, id) {
        if (event) event.stopPropagation();
        const input = document.getElementById(`perso-todo-date-${id}`);
        if (!input) return;
        if (typeof input.showPicker === 'function') input.showPicker();
        else input.click();
    };

    window.savePersoTodoDue = function (event, id, value) {
        if (event) event.stopPropagation();
        _patchPersoTodo(id, { dueDate: value || '' });
    };

    window.clearPersoTodoDue = function (event, id) {
        if (event) event.stopPropagation();
        _patchPersoTodo(id, { dueDate: '' });
    };

    window.setPersoTodoFilter = function (filter) {
        if (!['all', 'high', 'due'].includes(filter)) return;
        _persoTodoFilter = filter;
        renderPersoTodo();
    };

    window.fetchLiveTodo = async function () {
        if (typeof dashboardState !== 'undefined' && dashboardState.networkOnline === false) return;
        try {
            const res = await fetch(PERSO_TODO_URL, { cache: 'no-store' });
            if (!res.ok) {
                _todoError = `Erreur Todoist (${res.status})`;
                renderPersoTodo();
                return;
            }
            const data = await res.json();
            const list = Array.isArray(data?.tasks) ? data.tasks : (Array.isArray(data) ? data : null);
            if (list) {
                _todoError = '';
                _todoPerso = list;
                try {
                    localStorage.setItem(PERSO_TODO_CACHE, JSON.stringify({ tasks: _todoPerso }));
                } catch (_) { }
                renderPersoTodo();
            }
        } catch (_) {
            _todoError = 'Service Todoist hors ligne (port 5007)';
            renderPersoTodo();
        }
    };

    window.completePersoTodo = async function (taskId) {
        if (!taskId) return;
        _todoPerso = _todoPerso.filter((t) => String(t.id) !== String(taskId));
        renderPersoTodo();
        try {
            await fetch(`${PERSO_TODO_URL}/${encodeURIComponent(taskId)}/complete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            await window.fetchLiveTodo();
        } catch (_) { }
    };

    document.addEventListener('DOMContentLoaded', () => {
        const todoForm = document.getElementById('perso-todo-add-form');
        if (todoForm) {
            todoForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const inputEl = document.getElementById('perso-todo-add-input');
                const title = inputEl ? inputEl.value.trim() : '';
                if (!title) return;
                try {
                    const res = await fetch(PERSO_TODO_URL, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ title })
                    });
                    if (res.ok) {
                        if (inputEl) inputEl.value = '';
                        await window.fetchLiveTodo();
                    }
                } catch (_) { }
            });
        }

        _setupPersoBackButtonHover();
        _loadInitialCaches();
        renderPersoCalendar();
        renderPersoBring();
        renderPersoTodo();

        window.refreshPersoCalendar();
        window.fetchBringList(false);
        window.fetchLiveTodo();

        setInterval(() => {
            window.refreshPersoCalendar();
            window.fetchBringList(false);
            window.fetchLiveTodo();
        }, PERSO_POLL_MS);
    });
})();