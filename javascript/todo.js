const TODO_API_URL = 'http://127.0.0.1:5007/api/todo';
const TODO_CACHE_KEY = 'home_dashboard_todo';
const TODO_POLL_MS = 60000;

let _todoTasks = [];
let _todoLastLayoutMode = null;

try {
    const cached = JSON.parse(localStorage.getItem(TODO_CACHE_KEY) || 'null');
    if (Array.isArray(cached?.tasks)) _todoTasks = cached.tasks;
} catch (_) { }

function _saveTodoCache() {
    try {
        localStorage.setItem(TODO_CACHE_KEY, JSON.stringify({ tasks: _todoTasks }));
    } catch (_) { }
}

let _editingTodoId = '';

function _todoSignature(t, isBlock = false) {
    return `${t.title || ''}|${t.dueDate || ''}|${t.dueLabel || ''}|${t.importance || ''}|${isBlock ? 'B' : 'S'}|${_editingTodoId === String(t.id) ? 'E' : ''}`;
}

async function updateTodoTask(taskId, patch) {
    if (!taskId) return false;
    try {
        const res = await fetch(`${TODO_API_URL}/${encodeURIComponent(taskId)}/update`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.ok === false) {
            console.warn('Todoist update failed:', res.status, data);
            return false;
        }

        const seenIds = new Set();
        _todoTasks = _todoTasks.reduce((acc, t) => {
            const id = String(t.id);
            if (seenIds.has(id)) return acc;
            seenIds.add(id);

            if (id !== String(taskId)) {
                acc.push(t);
                return acc;
            }

            const next = { ...t };
            if (typeof patch.title === 'string') next.title = patch.title;
            if (patch.importance === 'high') {
                next.importance = 'high';
                next.priority = 4;
            } else if (patch.importance === 'normal') {
                next.importance = 'normal';
                next.priority = 1;
            }
            if ('dueDate' in patch) {
                next.dueDate = patch.dueDate || '';
                next.dueLabel = next.dueDate ? `Échéance ${next.dueDate}` : '';
            }
            acc.push(next);
            return acc;
        }, []);

        _saveTodoCache();
        renderTodoWidget();

        await fetchLiveTodo({ force: true });
        setTimeout(() => {
            fetchLiveTodo({ force: true });
        }, 600);
        return true;
    } catch (err) {
        console.warn('Todoist update error:', err);
        return false;
    }
}

async function completeTodoTask(taskId, cardEl, checkBtn) {
    if (!taskId || cardEl?.dataset.completing === 'true') return;
    cardEl.dataset.completing = 'true';
    cardEl.style.opacity = '0.55';
    if (checkBtn) {
        checkBtn.disabled = true;
        const dot = checkBtn.querySelector('[data-check-dot]');
        if (dot) dot.style.opacity = '1';
    }

    try {
        const res = await fetch(`${TODO_API_URL}/${encodeURIComponent(taskId)}/complete`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        _todoTasks = _todoTasks.filter((t) => String(t.id) !== String(taskId));
        _saveTodoCache();
        renderTodoWidget();
        fetchLiveTodo();
    } catch (_) {
        delete cardEl.dataset.completing;
        cardEl.style.opacity = '1';
        if (checkBtn) {
            checkBtn.disabled = false;
            const dot = checkBtn.querySelector('[data-check-dot]');
            if (dot) dot.style.opacity = '0';
        }
    }
}

async function addTodoTask(title) {
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) return false;

    const res = await fetch(TODO_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: cleanTitle }),
    });
    if (!res.ok) return false;

    await fetchLiveTodo();
    return true;
}

function _buildTodoCardNode(t, isBlock) {
    const id = String(t.id);
    const isEditing = _editingTodoId === id;

    if (isEditing) {
        const form = document.createElement('form');
        form.className = 'sub-card px-3 py-2 flex flex-wrap items-center gap-2';
        form.dataset.taskId = id;
        form.dataset.taskSig = _todoSignature(t, isBlock);

        const titleInput = document.createElement('input');
        titleInput.type = 'text';
        titleInput.value = t.title || '';
        titleInput.placeholder = 'Titre de la tâche';
        titleInput.className = 'theme-pill flex-1 min-w-[120px] px-2.5 py-1.5 rounded-lg text-xs font-bold outline-none';

        const okBtn = document.createElement('button');
        okBtn.type = 'submit';
        okBtn.className = 'badge-todo px-2.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer';
        okBtn.textContent = 'OK';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'theme-pill px-2 py-1.5 rounded-lg text-xs font-bold cursor-pointer';
        cancelBtn.textContent = '✕';
        cancelBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            _editingTodoId = '';
            renderTodoWidget();
        });

        const actions = document.createElement('div');
        actions.className = 'flex items-center gap-1.5 shrink-0';

        const isHigh = t.importance === 'high' || t.priority >= 4;
        if (isHigh) {
            const badge = document.createElement('span');
            badge.className = 'badge-todo px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0';
            badge.textContent = 'Important';
            actions.appendChild(badge);
        }

        const flagBtn = document.createElement('button');
        flagBtn.type = 'button';
        flagBtn.title = isHigh ? 'Retirer l’importance' : 'Marquer comme important';
        flagBtn.className = `todo-action-btn ${isHigh ? 'is-active' : ''}`;
        flagBtn.innerHTML = '<i data-lucide="flag" class="w-3.5 h-3.5"></i>';
        flagBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            updateTodoTask(id, { importance: isHigh ? 'normal' : 'high' });
        });
        actions.appendChild(flagBtn);

        const dateInput = document.createElement('input');
        dateInput.type = 'date';
        dateInput.value = t.dueDate || '';
        dateInput.className = 'sr-only';
        dateInput.addEventListener('change', (e) => {
            e.stopPropagation();
            updateTodoTask(id, { dueDate: dateInput.value });
        });

        const dueBtn = document.createElement('button');
        dueBtn.type = 'button';
        dueBtn.title = t.dueDate ? `Échéance : ${t.dueDate}` : 'Définir une échéance';
        dueBtn.className = `todo-action-btn ${t.dueDate ? 'is-active' : ''}`;
        dueBtn.innerHTML = '<i data-lucide="calendar" class="w-3.5 h-3.5"></i>';
        dueBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (typeof dateInput.showPicker === 'function') dateInput.showPicker();
            else dateInput.click();
        });
        actions.append(dueBtn, dateInput);

        if (t.dueDate) {
            const clearDueBtn = document.createElement('button');
            clearDueBtn.type = 'button';
            clearDueBtn.title = 'Supprimer l’échéance';
            clearDueBtn.className = 'todo-action-btn';
            clearDueBtn.textContent = '✕';
            clearDueBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                updateTodoTask(id, { dueDate: '' });
            });
            actions.appendChild(clearDueBtn);
        }

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            const nextTitle = titleInput.value.trim();
            if (!nextTitle) return;
            _editingTodoId = '';
            await updateTodoTask(id, { title: nextTitle });
        });

        form.append(titleInput, actions, okBtn, cancelBtn);
        setTimeout(() => titleInput.focus(), 0);
        return form;
    }

    const card = document.createElement('div');
    card.setAttribute('role', 'option');
    card.className = 'sub-card px-3.5 py-2.5 flex items-center justify-between gap-2 transition-all cursor-pointer group hover:opacity-95';
    card.dataset.taskId = id;
    card.dataset.taskSig = _todoSignature(t, isBlock);

    const leftGroup = document.createElement('div');
    leftGroup.className = 'flex items-center gap-3 min-w-0 flex-1';

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.title = 'Terminer la tâche';
    checkBtn.className = 'badge-todo w-6 h-6 rounded-lg flex items-center justify-center shrink-0 cursor-pointer transition-all';

    const dot = document.createElement('span');
    dot.dataset.checkDot = 'true';
    dot.className = 'w-2.5 h-2.5 rounded-sm transition-opacity opacity-0 group-hover:opacity-75';
    dot.style.backgroundColor = 'currentColor';
    checkBtn.appendChild(dot);

    const textBox = document.createElement('div');
    textBox.className = 'min-w-0';

    const titleEl = document.createElement('div');
    titleEl.className = 'font-extrabold text-sm truncate';
    titleEl.textContent = t.title || 'Tâche';
    textBox.appendChild(titleEl);

    if (t.dueLabel) {
        const metaEl = document.createElement('div');
        metaEl.className = 'text-xs text-subtle truncate';
        metaEl.textContent = t.dueLabel;
        textBox.appendChild(metaEl);
    }

    leftGroup.append(checkBtn, textBox);
    card.appendChild(leftGroup);

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-1.5 shrink-0';

    const isHigh = t.importance === 'high' || t.priority >= 4;
    if (isHigh) {
        const badge = document.createElement('span');
        badge.className = 'badge-todo px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0';
        badge.textContent = 'Important';
        actions.appendChild(badge);
    }

    // Boutons drapeau & échéance : uniquement en mode agrandi (block)
    if (isBlock) {
        const flagBtn = document.createElement('button');
        flagBtn.type = 'button';
        flagBtn.title = isHigh ? 'Retirer l’importance' : 'Marquer comme important';
        flagBtn.className = `todo-action-btn ${isHigh ? 'is-active' : ''}`;
        flagBtn.innerHTML = '<i data-lucide="flag" class="w-3.5 h-3.5"></i>';
        flagBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            updateTodoTask(id, { importance: isHigh ? 'normal' : 'high' });
        });
        actions.appendChild(flagBtn);

        const dateInput = document.createElement('input');
        dateInput.type = 'date';
        dateInput.value = t.dueDate || '';
        dateInput.className = 'sr-only';
        dateInput.addEventListener('change', (e) => {
            e.stopPropagation();
            updateTodoTask(id, { dueDate: dateInput.value });
        });

        const dueBtn = document.createElement('button');
        dueBtn.type = 'button';
        dueBtn.title = t.dueDate ? `Échéance : ${t.dueDate}` : 'Définir une échéance';
        dueBtn.className = `todo-action-btn ${t.dueDate ? 'is-active' : ''}`;
        dueBtn.innerHTML = '<i data-lucide="calendar" class="w-3.5 h-3.5"></i>';
        dueBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (typeof dateInput.showPicker === 'function') dateInput.showPicker();
            else dateInput.click();
        });
        actions.append(dueBtn, dateInput);
    }

    // Bouton crayon : toujours visible
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.title = 'Modifier la tâche';
    editBtn.className = 'todo-action-btn';
    editBtn.innerHTML = '<i data-lucide="pencil" class="w-3.5 h-3.5"></i>';
    editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        _editingTodoId = id;
        renderTodoWidget();
    });
    actions.appendChild(editBtn);

    card.appendChild(actions);
    card.addEventListener('click', () => completeTodoTask(t.id, card, checkBtn));
    return card;
}

function _applyScrollThreshold(listEl, visibleLimit, totalCount) {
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

function renderTodoWidget() {
    const listEl = document.getElementById('todo-tasks-list');
    const subEl = document.getElementById('todo-subtitle');
    const sectionEl = document.getElementById('todo');
    if (!listEl) return;

    const isBlock = sectionEl?.getAttribute('data-view-mode') === 'block';
    const visibleLimit = isBlock ? 6 : 3;

    const nextSub = _todoTasks.length
        ? `${_todoTasks.length} tâche(s) à faire`
        : 'Aucune tâche en cours';
    if (subEl && subEl.textContent !== nextSub) subEl.textContent = nextSub;

    const nextListClass = isBlock
        ? 'relative grid grid-cols-1 md:grid-cols-2 gap-2.5 my-auto content-start'
        : 'relative space-y-2 my-auto';
    if (listEl.className !== nextListClass) listEl.className = nextListClass;

    if (!_todoTasks.length) {
        listEl.querySelectorAll('[data-todo-loading]').forEach((el) => el.remove());
        if (!listEl.querySelector('[data-todo-empty="true"]')) {
            listEl.replaceChildren();
            const empty = document.createElement('div');
            empty.dataset.todoEmpty = 'true';
            empty.className = 'sub-card p-4 text-xs font-semibold text-subtle';
            empty.textContent = 'Aucune tâche à faire.';
            listEl.appendChild(empty);
        }
        _applyScrollThreshold(listEl, visibleLimit, 0);
        _todoLastLayoutMode = isBlock;
        return;
    }

    listEl.querySelectorAll('[data-todo-loading], [data-todo-empty]').forEach((el) => el.remove());

    const existingById = new Map();
    Array.from(listEl.children).forEach((el) => {
        if (el.dataset.taskId) existingById.set(el.dataset.taskId, el);
        else el.remove();
    });

    const desiredIds = new Set(_todoTasks.map((t) => String(t.id)));
    existingById.forEach((node, id) => {
        if (!desiredIds.has(id)) node.remove();
    });

    const nextNodes = _todoTasks.map((t) => {
        const id = String(t.id);
        const sig = _todoSignature(t, isBlock);
        const existing = existingById.get(id);
        if (existing && existing.dataset.taskSig === sig) {
            return existing;
        }
        if (existing) existing.remove();
        return _buildTodoCardNode(t, isBlock);
    });

    listEl.replaceChildren(...nextNodes);

    _applyScrollThreshold(listEl, visibleLimit, _todoTasks.length);
    _todoLastLayoutMode = isBlock;

    if (typeof renderIcons === 'function') {
        renderIcons();
    } else if (window.lucide && typeof window.lucide.createIcons === 'function') {
        window.lucide.createIcons();
    }
}

async function fetchLiveTodo(options = {}) {
    const { force = false } = options;
    if (typeof dashboardState !== 'undefined' && dashboardState.networkOnline === false) {
        renderTodoWidget();
        return;
    }
    try {
        const res = await fetch(TODO_API_URL, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!Array.isArray(data?.tasks)) return;

        const seen = new Set();
        const dedupedTasks = data.tasks.filter((t) => {
            const id = String(t.id);
            if (seen.has(id)) return false;
            seen.add(id);
            return true;
        });

        const isBlock = document.getElementById('todo')?.getAttribute('data-view-mode') === 'block';
        const prevSig = JSON.stringify(_todoTasks.map((t) => `${t.id}:${_todoSignature(t, isBlock)}`));
        const nextSig = JSON.stringify(dedupedTasks.map((t) => `${t.id}:${_todoSignature(t, isBlock)}`));

        if (force || prevSig !== nextSig || _todoTasks.length !== dedupedTasks.length) {
            _todoTasks = dedupedTasks;
            _saveTodoCache();
            renderTodoWidget();
        }
    } catch (_) { }
}

function _bindTodoAddForm() {
    const form = document.getElementById('todo-add-form');
    const input = document.getElementById('todo-add-input');
    const btn = document.getElementById('todo-add-btn');
    if (!form || !input) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = input.value.trim();
        if (!title) return;

        input.disabled = true;
        if (btn) btn.disabled = true;

        const ok = await addTodoTask(title);
        if (ok) input.value = '';

        input.disabled = false;
        if (btn) btn.disabled = false;
        input.focus();
    });
}

function _observeTodoSizeChanges() {
    const sectionEl = document.getElementById('todo');
    if (!sectionEl || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => {
        const isBlock = sectionEl.getAttribute('data-view-mode') === 'block';
        if (isBlock !== _todoLastLayoutMode) renderTodoWidget();
    });
    obs.observe(sectionEl, { attributes: true, attributeFilter: ['data-view-mode'] });
}

document.addEventListener('DOMContentLoaded', () => {
    renderTodoWidget();
    _bindTodoAddForm();
    _observeTodoSizeChanges();
    fetchLiveTodo();
    setInterval(fetchLiveTodo, TODO_POLL_MS);
    window.addEventListener('resize', renderTodoWidget);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) fetchLiveTodo();
    });
});