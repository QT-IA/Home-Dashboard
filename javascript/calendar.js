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
  return `${ev.title || ''}|${ev.timeLabel || ''}|${ev.location || ''}|${ev.source || ''}|${ev.calendarName || ''}|${ev.alertAtIso || ''}`;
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

const CALENDAR_ALERT_CHECK_MS = 15000;
const CALENDAR_FIRED_ALERTS_KEY = 'home_dashboard_fired_calendar_alerts';
const _firedAlertKeys = new Set();
let _audioCtx = null;

try {
  const savedFired = JSON.parse(localStorage.getItem(CALENDAR_FIRED_ALERTS_KEY) || '[]');
  if (Array.isArray(savedFired)) {
    savedFired.slice(-200).forEach((k) => _firedAlertKeys.add(String(k)));
  }
} catch (_) {}

function _persistFiredAlert(key) {
  _firedAlertKeys.add(key);
  try {
    localStorage.setItem(
      CALENDAR_FIRED_ALERTS_KEY,
      JSON.stringify(Array.from(_firedAlertKeys).slice(-200))
    );
  } catch (_) {}
}

function _playCalendarChime() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!_audioCtx) _audioCtx = new AudioContextClass();
    if (_audioCtx.state === 'suspended') {
      _audioCtx.resume().catch(() => {});
    }

    const compressor = _audioCtx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-12, _audioCtx.currentTime);
    compressor.ratio.setValueAtTime(6, _audioCtx.currentTime);
    compressor.connect(_audioCtx.destination);

    // Nouvelle mélodie un peu plus longue (~2,2 s) : montée puis double impulsion finale
    const sequence = [
      { freq: 659.25, start: 0.00, dur: 0.22 }, // E5
      { freq: 783.99, start: 0.25, dur: 0.22 }, // G5
      { freq: 1046.50, start: 0.50, dur: 0.28 }, // C6
      { freq: 1318.51, start: 0.82, dur: 0.34 }, // E6
      { freq: 1046.50, start: 1.24, dur: 0.22 }, // C6
      { freq: 1318.51, start: 1.50, dur: 0.22 }, // E6
      { freq: 1567.98, start: 1.76, dur: 0.42 }, // G6 (finale tenue)
    ];

    const now = _audioCtx.currentTime;

    sequence.forEach((step) => {
      const osc = _audioCtx.createOscillator();
      const gain = _audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(step.freq, now + step.start);

      gain.gain.setValueAtTime(0.001, now + step.start);
      gain.gain.exponentialRampToValueAtTime(1.0, now + step.start + 0.02);
      gain.gain.setValueAtTime(0.95, now + step.start + Math.max(0.03, step.dur - 0.05));
      gain.gain.exponentialRampToValueAtTime(0.001, now + step.start + step.dur);

      osc.connect(gain);
      gain.connect(compressor);
      osc.start(now + step.start);
      osc.stop(now + step.start + step.dur + 0.02);
    });
  } catch (_) {}
}

function _unlockCalendarAudio() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!_audioCtx) _audioCtx = new AudioContextClass();
    if (_audioCtx.state === 'suspended') {
      _audioCtx.resume().catch(() => {});
    }
  } catch (_) {}
}

function _showCalendarAlertBanner(ev, minsBefore) {
  if (!document.body) return;
  const existing = document.getElementById('calendar-live-alert-banner');
  if (existing) existing.remove();

  const banner = document.createElement('div');
  banner.id = 'calendar-live-alert-banner';
  banner.className = 'calendar-alert-banner';

  const labelMins = minsBefore != null ? `dans ${Math.round(minsBefore)} min` : 'bientôt';
  banner.innerHTML = `
    <div class="calendar-alert-banner__icon">
      <i data-lucide="bell-ring" style="width:16px;height:16px;"></i>
    </div>
    <div style="min-width:0;flex:1;">
      <div class="calendar-alert-banner__eyebrow">Rappel • ${labelMins}</div>
      <div class="calendar-alert-banner__title">${ev.title || 'Événement'}</div>
    </div>
    <button type="button" class="calendar-alert-banner__close" aria-label="Fermer">✕</button>
  `;

  banner.querySelector('button')?.addEventListener('click', () => banner.remove());
  document.body.appendChild(banner);
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
  setTimeout(() => banner.remove(), 15000);
}

function checkCalendarAlerts() {
  const nowMs = Date.now();
  const graceWindowMs = 180000; // Déclenche si l'heure d'alerte est atteinte jusqu'à 180s après

  if (!isCalendarAlertEnabled()) return;

  for (const ev of _calendarEvents) {
    const alarmsList = Array.isArray(ev.alarms) && ev.alarms.length
      ? ev.alarms
      : (ev.alertAtIso ? [{ alertAtIso: ev.alertAtIso, minutesBefore: ev.alarmMinutesBefore }] : []);

    for (const al of alarmsList) {
      if (!al?.alertAtIso) continue;
      const alertMs = Date.parse(al.alertAtIso);
      if (Number.isNaN(alertMs)) continue;

      const delta = nowMs - alertMs;
      if (delta >= 0 && delta <= graceWindowMs) {
        const key = `${ev.id}::${al.alertAtIso}`;
        if (_firedAlertKeys.has(key)) continue;

        _persistFiredAlert(key);
        _playCalendarChime();
        _showCalendarAlertBanner(ev, al.minutesBefore);
      }
    }
  }
}

const CALENDAR_ALERT_ENABLED_KEY = 'home_dashboard_calendar_alert_enabled';

function isCalendarAlertEnabled() {
  try {
    const raw = localStorage.getItem(CALENDAR_ALERT_ENABLED_KEY);
    return raw === null ? true : raw === 'true';
  } catch (_) {
    return true;
  }
}

function setCalendarAlertEnabled(enabled) {
  try {
    localStorage.setItem(CALENDAR_ALERT_ENABLED_KEY, String(Boolean(enabled)));
  } catch (_) {}
  syncCalendarAlertButtons();
}

function toggleCalendarAlertSound() {
  setCalendarAlertEnabled(!isCalendarAlertEnabled());
}

function syncCalendarAlertButtons() {
  const enabled = isCalendarAlertEnabled();
  const pairs = [
    ['calendar-alert-toggle', 'calendar-alert-icon'],
    ['perso-calendar-alert-toggle', 'perso-calendar-alert-icon'],
  ];

  pairs.forEach(([btnId, iconId]) => {
    const btn = document.getElementById(btnId);
    const icon = document.getElementById(iconId);
    if (btn) {
      btn.setAttribute('aria-pressed', String(enabled));
      btn.classList.toggle('opacity-50', !enabled);
      btn.title = enabled
        ? 'Alertes calendrier (5 min) activées — cliquer pour couper'
        : 'Alertes calendrier (5 min) coupées — cliquer pour activer';
    }
    if (icon) {
      icon.setAttribute('data-lucide', enabled ? 'volume-2' : 'volume-x');
    }
  });

  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.addEventListener('pointerdown', _unlockCalendarAudio, { once: true });
  document.addEventListener('keydown', _unlockCalendarAudio, { once: true });
  renderCalendarWidget();
  syncCalendarAlertButtons();
  _observeCalendarSizeChanges();
  fetchLiveCalendar().then(() => checkCalendarAlerts());
  checkCalendarAlerts();
  setInterval(fetchLiveCalendar, CALENDAR_POLL_MS);
  setInterval(checkCalendarAlerts, CALENDAR_ALERT_CHECK_MS);
});