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

function _todoSignature(t) {
    return `${t.title || ''}|${t.dueLabel || ''}|${t.importance || ''}`;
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

function _buildTodoCardNode(t) {
    const card = document.createElement('div');
    card.setAttribute('role', 'option');
    card.className = 'sub-card px-3.5 py-2.5 flex items-center justify-between gap-3 transition-all cursor-pointer group hover:opacity-95';
    card.dataset.taskId = String(t.id);
    card.dataset.taskSig = _todoSignature(t);

    const leftGroup = document.createElement('div');
    leftGroup.className = 'flex items-center gap-3 min-w-0 flex-1';

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.title = 'Terminer la tâche';
    checkBtn.setAttribute('aria-label', `Terminer ${t.title || 'la tâche'}`);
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

    if (t.importance === 'high') {
        const badge = document.createElement('span');
        badge.className = 'badge-todo px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0';
        badge.textContent = 'Important';
        card.appendChild(badge);
    }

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

    _todoTasks.forEach((t, idx) => {
        const id = String(t.id);
        const sig = _todoSignature(t);
        let node = existingById.get(id);
        if (!node || node.dataset.taskSig !== sig) {
            node = _buildTodoCardNode(t);
        }
        const currentAtIdx = listEl.children[idx] || null;
        if (currentAtIdx !== node) listEl.insertBefore(node, currentAtIdx);
    });

    _applyScrollThreshold(listEl, visibleLimit, _todoTasks.length);
    _todoLastLayoutMode = isBlock;
}

async function fetchLiveTodo() {
    if (typeof dashboardState !== 'undefined' && dashboardState.networkOnline === false) {
        renderTodoWidget();
        return;
    }
    try {
        const res = await fetch(TODO_API_URL, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!Array.isArray(data?.tasks)) return;

        const prevSig = JSON.stringify(_todoTasks.map((t) => `${t.id}:${_todoSignature(t)}`));
        const nextSig = JSON.stringify(data.tasks.map((t) => `${t.id}:${_todoSignature(t)}`));
        if (prevSig !== nextSig) {
            _todoTasks = data.tasks;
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