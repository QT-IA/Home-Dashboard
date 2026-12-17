const CALENDAR_API_URL = 'http://127.0.0.1:5006/api/calendar';
const CALENDAR_CACHE_KEY = 'home_dashboard_calendar';
const CALENDAR_POLL_MS = 60000;

let _calendarEvents = [];
let _lastLayoutMode = null;

try {
  const cached = JSON.parse(localStorage.getItem(CALENDAR_CACHE_KEY) || 'null');
  if (Array.isArray(cached?.events)) _calendarEvents = cached.events;
} catch (_) {}

function _eventSignature(ev) {
  return `${ev.title || ''}|${ev.timeLabel || ''}|${ev.location || ''}|${ev.source || ''}|${ev.calendarName || ''}`;
}

function _buildEventCardNode(ev) {
  const card = document.createElement('div');
  card.className = 'sub-card p-3.5 flex items-center justify-between gap-3 transition-colors';
  card.dataset.eventId = String(ev.id);
  card.dataset.eventSig = _eventSignature(ev);

  const isIcloud = ev.source === 'icloud';
  const platformLabel = isIcloud ? 'iCloud' : 'Google';
  const calName = (ev.calendarName || '').trim();
  const badgeText = calName ? `${platformLabel} • ${calName}` : platformLabel;
  const sourceBadgeClass = isIcloud
    ? 'cal-source-badge cal-source-badge--icloud'
    : 'cal-source-badge cal-source-badge--google';

  const left = document.createElement('div');
  left.className = 'min-w-0';

  const titleEl = document.createElement('div');
  titleEl.className = 'font-extrabold text-sm truncate';
  titleEl.textContent = ev.title || 'Événement';

  const metaEl = document.createElement('div');
  metaEl.className = 'text-xs text-subtle truncate';
  metaEl.textContent = ev.location ? `${ev.timeLabel || ''} • ${ev.location}` : (ev.timeLabel || '');

  left.append(titleEl, metaEl);

  const badge = document.createElement('span');
  badge.className = `px-2.5 py-1 rounded-lg text-[11px] font-bold truncate max-w-[45%] shrink-0 ${sourceBadgeClass}`;
  badge.textContent = badgeText;

  card.append(left, badge);
  return card;
}

function renderCalendarWidget() {
  const listEl = document.getElementById('calendar-events-list');
  const subEl = document.getElementById('calendar-subtitle');
  const sectionEl = document.getElementById('calendar');
  if (!listEl) return;

  const isBlock = sectionEl?.getAttribute('data-view-mode') === 'block';
  const limit = isBlock ? 6 : 3;
  const visibleEvents = _calendarEvents.slice(0, limit);

  const nextSubText = _calendarEvents.length
    ? `${_calendarEvents.length} événement(s) à venir • Google & iCloud`
    : 'Aucun événement à venir';
  if (subEl && subEl.textContent !== nextSubText) {
    subEl.textContent = nextSubText;
  }

  const nextGridClass = isBlock
    ? 'grid grid-cols-1 md:grid-cols-2 gap-3 my-auto'
    : 'space-y-2.5 my-auto';
  if (listEl.className !== nextGridClass) {
    listEl.className = nextGridClass;
  }

  if (!visibleEvents.length) {
    listEl.querySelectorAll('[data-calendar-loading]').forEach((el) => el.remove());
    const emptyEl = listEl.querySelector('[data-calendar-empty="true"]');
    if (!emptyEl) {
      listEl.replaceChildren();
      const div = document.createElement('div');
      div.dataset.calendarEmpty = 'true';
      div.className = 'sub-card p-4 text-xs font-semibold text-subtle';
      div.textContent = 'Aucun événement prévu prochainement.';
      listEl.appendChild(div);
    }
    _lastLayoutMode = isBlock;
    return;
  }

  listEl.querySelectorAll('[data-calendar-loading], [data-calendar-empty]').forEach((el) => el.remove());

  const existingByKey = new Map();
  Array.from(listEl.children).forEach((el) => {
    if (el.dataset.renderKey) {
      existingByKey.set(el.dataset.renderKey, el);
    } else {
      el.remove();
    }
  });

  const desiredKeys = new Set(visibleEvents.map((e, idx) => `${idx}:${String(e.id)}`));
  existingByKey.forEach((node, key) => {
    if (!desiredKeys.has(key)) node.remove();
  });

  visibleEvents.forEach((ev, idx) => {
    const renderKey = `${idx}:${String(ev.id)}`;
    const sig = _eventSignature(ev);
    let node = existingByKey.get(renderKey);

    if (!node || node.dataset.eventSig !== sig) {
      node = _buildEventCardNode(ev);
      node.dataset.renderKey = renderKey;
    }

    const currentAtIdx = listEl.children[idx] || null;
    if (currentAtIdx !== node) {
      listEl.insertBefore(node, currentAtIdx);
    }
  });

  _lastLayoutMode = isBlock;
}

async function fetchLiveCalendar() {
  if (typeof dashboardState !== 'undefined' && dashboardState.networkOnline === false) {
    renderCalendarWidget();
    return;
  }

  try {
    const res = await fetch(CALENDAR_API_URL, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (!Array.isArray(data?.events)) return;

    const prevSig = JSON.stringify(_calendarEvents.map((e) => `${e.id}:${_eventSignature(e)}`));
    const nextSig = JSON.stringify(data.events.map((e) => `${e.id}:${_eventSignature(e)}`));

    if (prevSig !== nextSig) {
      _calendarEvents = data.events;
      try {
        localStorage.setItem(CALENDAR_CACHE_KEY, JSON.stringify({ events: _calendarEvents }));
      } catch (_) {}
      renderCalendarWidget();
    }
  } catch (_) {
    // Garde l'affichage existant sans interruption en cas d'erreur réseau ponctuelle
  }
}

// Observe le changement de taille (sous-bloc / bloc) sans recharger les données
function _observeCalendarSizeChanges() {
  const sectionEl = document.getElementById('calendar');
  if (!sectionEl || typeof MutationObserver === 'undefined') return;
  const observer = new MutationObserver(() => {
    const isBlock = sectionEl.getAttribute('data-view-mode') === 'block';
    if (isBlock !== _lastLayoutMode) {
      renderCalendarWidget();
    }
  });
  observer.observe(sectionEl, { attributes: true, attributeFilter: ['data-view-mode'] });
}

document.addEventListener('DOMContentLoaded', () => {
  renderCalendarWidget();
  _observeCalendarSizeChanges();
  fetchLiveCalendar();
  setInterval(fetchLiveCalendar, CALENDAR_POLL_MS);
});