/* =========================================================
   MÉTÉO PARIS 20E, RÉSEAUX RATP & VELIB' EN TEMPS RÉEL
   ========================================================= */

// Météo
function decodeWeatherCode(code) {
  if (code === 0) return { label: 'Ciel dégagé', icon: 'sun', stateClass: 'weather-state-clear' };
  if (code <= 2) return { label: 'Éclaircies', icon: 'cloud-sun', stateClass: 'weather-state-clear' };
  if (code === 3) return { label: 'Couvert', icon: 'cloud', stateClass: 'weather-state-cloudy' };
  if (code >= 45 && code <= 48) return { label: 'Brume / Brouillard', icon: 'cloud-fog', stateClass: 'weather-state-cloudy' };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return { label: 'Pluie / Averses', icon: 'cloud-rain', stateClass: 'weather-state-rain' };
  if (code >= 71 && code <= 77) return { label: 'Neige', icon: 'snowflake', stateClass: 'weather-state-snow' };
  if (code >= 95) return { label: 'Orages', icon: 'cloud-lightning', stateClass: 'weather-state-storm' };
  return { label: 'Variable', icon: 'cloud-sun', stateClass: 'weather-state-clear' };
}

function renderWeatherFromApi(data) {
  if (!data || !data.current) return;
  const cur = data.current;
  const info = decodeWeatherCode(cur.weather_code);

  const tempEl = document.getElementById('weather-temp');
  const descEl = document.getElementById('weather-desc');
  const descDetailEl = document.getElementById('weather-desc-detail');
  const extraEl = document.getElementById('weather-extra');
  const humEl = document.getElementById('weather-humidity');
  const windEl = document.getElementById('weather-wind');
  const rainProbEl = document.getElementById('weather-rain-prob');

  const allWeatherStates = [
    'weather-state-clear',
    'weather-state-cloudy',
    'weather-state-rain',
    'weather-state-snow',
    'weather-state-storm'
  ];

  const bannerEl = document.getElementById('weather-current-banner');
  const bannerTextEl = document.getElementById('weather-current-banner-text');
  const bannerIconEl = document.getElementById('weather-current-banner-icon');
  const pillEl = document.getElementById('weather-current-pill');

  if (bannerEl) {
    bannerEl.classList.remove(...allWeatherStates);
    bannerEl.classList.add(info.stateClass);
    bannerEl.removeAttribute('style');
  }
  if (bannerTextEl) {
    bannerTextEl.textContent = info.label;
  }
  if (bannerIconEl) {
    bannerIconEl.setAttribute('data-lucide', info.icon);
    bannerIconEl.className = 'w-5 h-5 weather-banner-icon';
  }
  if (pillEl) {
    if (cur.apparent_temperature !== undefined && cur.apparent_temperature !== null) {
      pillEl.classList.remove('hidden');
      pillEl.textContent = `Ressenti : ${Math.round(cur.apparent_temperature)}°C`;
    } else {
      pillEl.classList.add('hidden');
    }
  }

  if (tempEl) tempEl.textContent = `${Math.round(cur.temperature_2m)}°C`;
  if (descEl) descEl.textContent = info.label;
  if (descDetailEl) descDetailEl.textContent = `${info.label} • Paris 20e`;
  if (extraEl) {
    extraEl.textContent =
      `Ressenti ${Math.round(cur.apparent_temperature)}°C • ` +
      `Humidité ${Math.round(cur.relative_humidity_2m)}% • ` +
      `Vent ${Math.round(cur.wind_speed_10m)} km/h`;
  }
  if (humEl) humEl.textContent = `${Math.round(cur.relative_humidity_2m)}%`;
  if (windEl) windEl.textContent = `${Math.round(cur.wind_speed_10m)} km/h`;

  // Créneaux horaires sur index.html (3 créneaux en sous-bloc, 5 en bloc agrandi)
  const hourlySlots = document.getElementById('weather-hourly-slots');
  if (hourlySlots && data.hourly && Array.isArray(data.hourly.time)) {
    const weatherSection = document.getElementById('weather');
    const isWeatherBlock = weatherSection?.getAttribute('data-view-mode') === 'block';
    const offsets = isWeatherBlock ? [2, 5, 8, 11, 14] : [2, 5, 8];

    hourlySlots.className = isWeatherBlock
      ? 'grid grid-cols-3 sm:grid-cols-5 gap-3 text-center'
      : 'grid grid-cols-3 gap-2.5 text-center';

    const nowHour = new Date().getHours();
    const startIdx = Math.max(
      0,
      data.hourly.time.findIndex(t => Number(t.slice(11, 13)) >= nowHour)
    );

    const items = offsets
      .map(off => {
        const idx = startIdx + off;
        if (!data.hourly.time[idx]) return null;
        const hLabel = `${Number(data.hourly.time[idx].slice(11, 13))}h`;
        const hTemp = Math.round(data.hourly.temperature_2m[idx]);
        const hInfo = decodeWeatherCode(data.hourly.weather_code[idx]);
        return `
          <div class="sub-card hourly-slot-card px-3.5 py-3 flex flex-col items-center justify-center">
            <div class="text-xs text-subtle hourly-slot-time">${hLabel}</div>
            <div class="font-bold text-sm my-1 hourly-slot-temp">${hTemp}°</div>
            <i data-lucide="${hInfo.icon}" class="w-4 h-4 mx-auto hourly-weather-icon ${hInfo.stateClass}"></i>
          </div>
        `;
      })
      .filter(Boolean);

    if (items.length) hourlySlots.innerHTML = items.join('');
  }

  // Prévisions multi-jours sur outside.html
  const forecastContainer = document.getElementById('weather-forecast-days');
  if (forecastContainer && data.daily && Array.isArray(data.daily.time)) {
    if (rainProbEl && Array.isArray(data.daily.precipitation_probability_max)) {
      rainProbEl.textContent = `${data.daily.precipitation_probability_max[0] ?? 0}%`;
    }

    const dayRows = data.daily.time.slice(1, 5).map((isoDate, i) => {
      const idx = i + 1;
      const dObj = new Date(`${isoDate}T12:00:00`);
      const dayName = dObj.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });
      const wInfo = decodeWeatherCode(data.daily.weather_code[idx]);
      const minT = Math.round(data.daily.temperature_2m_min[idx]);
      const maxT = Math.round(data.daily.temperature_2m_max[idx]);

      return `
        <div class="sub-card p-3 flex items-center justify-between">
          <div class="flex items-center gap-3">
            <i data-lucide="${wInfo.icon}" class="w-5 h-5 forecast-weather-icon ${wInfo.stateClass}"></i>
            <div>
              <div class="font-bold text-xs capitalize">${dayName}</div>
              <div class="text-[11px] text-subtle">${wInfo.label}</div>
            </div>
          </div>
          <div class="text-xs font-extrabold">
            <span class="text-subtle mr-1.5">${minT}°</span>
            <span>${maxT}°</span>
          </div>
        </div>
      `;
    });

    forecastContainer.innerHTML = dayRows.join('');
  }

  if (typeof window.evaluateRainFromWeather === 'function') {
  window.evaluateRainFromWeather(data);
  }

  renderIcons();
}

async function fetchLiveWeather() {
  if (!dashboardState.networkOnline) return;

  const directUrl =
  'https://api.open-meteo.com/v1/forecast?latitude=48.8565&longitude=2.3982' +
  '&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,wind_speed_10m,weather_code' +
  '&minutely_15=precipitation,rain' +
  '&hourly=temperature_2m,precipitation_probability,weather_code' +
  '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
  '&timezone=Europe%2FParis';

  const localUrl = 'http://127.0.0.1:5001/api/weather';

  for (const url of [directUrl, localUrl]) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      renderWeatherFromApi(data);
      return;
    } catch (err) {
      // Essaie la source suivante
    }
  }
}

function renderWeatherForecast() {
  fetchLiveWeather();
}

// Transports
let _transportFetchInFlight = false;

function naturalCompare(a, b) {
  const pa = String(a || '').toLowerCase().split(/(\d+)/);
  const pb = String(b || '').toLowerCase().split(/(\d+)/);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const sa = pa[i] ?? '';
    const sb = pb[i] ?? '';
    if (sa === sb) continue;
    const na = /^\d+$/.test(sa) ? Number(sa) : null;
    const nb = /^\d+$/.test(sb) ? Number(sb) : null;
    if (na !== null && nb !== null) return na - nb;
    return sa.localeCompare(sb, 'fr');
  }
  return 0;
}

function passageMinutesValue(label) {
  if (!label || label === '--') return 999999;
  const low = String(label).toLowerCase();
  if (low.includes('approche') || low.includes('quai')) return 0;
  const m = low.match(/(\d+)/);
  return m ? Number(m[1]) : 999998;
}

function sortDeparturesList(departures) {
  if (!Array.isArray(departures)) return [];
  return departures.map((d) => {
    const times = Array.isArray(d.times) ? [...d.times] : [];
    times.sort((t1, t2) => passageMinutesValue(t1) - passageMinutesValue(t2));
    return { ...d, times };
  });
}

function getTrafficBadgeStyle(level) {
  if (level === 'disrupted') {
    return {
      dotClass: 'bg-rose-500',
      textClass: 'text-rose-600 dark:text-rose-400'
    };
  }
  if (level === 'slow') {
    return {
      dotClass: 'bg-amber-500',
      textClass: 'text-amber-600 dark:text-amber-400'
    };
  }
  return {
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-600 dark:text-emerald-400'
  };
}

function getBottomBlueSpinnerHtml(label = 'Chargement des passages...') {
  return `
    <div class="col-span-full flex items-center justify-center gap-2.5 py-2.5 text-xs font-bold text-blue-600 dark:text-blue-400">
      <span class="w-5 h-5 rounded-full border-2 border-blue-600 border-t-transparent animate-spin inline-block"></span>
      <span>${label}</span>
    </div>
  `;
}

async function fetchLiveTransport(stopRef = '', stationName = '') {
  if (!dashboardState.networkOnline || _transportFetchInFlight) return;

  _transportFetchInFlight = true;
  dashboardState.transportLoading = true;
  renderMetroWidgets();

  const catalog = dashboardState.transportCatalog || {};
  const defaultRef = catalog.default_selection?.stopRef || '';
  const targetRef = stopRef || defaultRef;
  const targetStation = stationName || catalog.default_selection?.station || '';

  const params = new URLSearchParams();
  if (targetRef) params.set('stop_ref', targetRef);
  if (targetStation) params.set('station', targetStation);
  const query = params.toString() ? `?${params.toString()}` : '';
  const url = `http://127.0.0.1:5002/api/transport${query}`;

  try {
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (data.types && data.lines) {
        dashboardState.transportCatalog = data;
      }
      if (Array.isArray(data.departures)) {
        dashboardState.metro = sortDeparturesList(data.departures);
      }

      const sel = dashboardState.transportSelector;
      if (!sel.type && data.default_selection?.type) {
        sel.type = data.default_selection.type;
        sel.line = data.default_selection.line || '';
        sel.station = data.default_selection.station || '';
      }
    }
  } catch (err) {
    // Conserve l'affichage courant en cas d'erreur réseau ponctuelle
  } finally {
    dashboardState.transportLoading = false;
    _transportFetchInFlight = false;
    renderMetroWidgets();
  }
}

function applyDefaultTransportIfEmpty() {
  const sel = dashboardState.transportSelector;
  const def = dashboardState.transportCatalog?.default_selection;
  if (!sel.type && def?.type) {
    sel.type = def.type;
    sel.line = def.line || '';
    sel.station = def.station || '';
  }
}

function getActiveLineMeta() {
  const catalog = dashboardState.transportCatalog || {};
  const sel = dashboardState.transportSelector || {};
  const typesList = Array.isArray(catalog.types) ? catalog.types : [];
  const typeKey = sel.type || catalog.default_selection?.type || 'metro';
  const typeMeta = typesList.find((t) => t.id === typeKey);
  const typeLabel = typeMeta?.label || 'Métro';

  const linesMap = catalog.lines?.[typeKey] || {};
  const lineNames = Object.keys(linesMap).sort(naturalCompare);
  const lineName = lineNames.includes(sel.line) ? sel.line : '';
  const lineObj = lineName ? linesMap[lineName] : null;

  const stations = Array.isArray(lineObj?.stations) ? lineObj.stations : [];
  const stationObj =
    stations.find((s) => (typeof s === 'string' ? s : s.name) === sel.station) || null;
  const stationName = stationObj
    ? typeof stationObj === 'string'
      ? stationObj
      : stationObj.name
    : '';
  const stopRef =
    stationObj && typeof stationObj === 'object'
      ? Array.isArray(stationObj.stopRefs) && stationObj.stopRefs.length
        ? stationObj.stopRefs.join(',')
        : stationObj.stopRef || ''
      : catalog.default_selection?.stopRef || '';

  return {
    typeKey,
    typeLabel,
    lineNames,
    lineName,
    lineObj,
    stations,
    station: stationName,
    stopRef,
    color: lineObj?.color || '#2563eb',
    textColor: lineObj?.textColor || '#ffffff',
    code: lineObj?.code || '2'
  };
}

function initTransportSelector() {
  const typeSelect = document.getElementById('select-transport-type');
  const lineSelect = document.getElementById('select-transport-line');
  const stationSelect = document.getElementById('select-transport-station');
  if (!typeSelect || !lineSelect || !stationSelect) return;

  const catalog = dashboardState.transportCatalog || {};
  const sel = dashboardState.transportSelector;
  const meta = getActiveLineMeta();

  const typesList = Array.isArray(catalog.types) ? catalog.types : [];
  if (typesList.length) {
    typeSelect.innerHTML = typesList
      .map((t) => `<option value="${t.id}" ${t.id === meta.typeKey ? 'selected' : ''}>${t.label}</option>`)
      .join('');
  }
  typeSelect.value = meta.typeKey;

  const lineSelected = Boolean(meta.lineName && meta.lineObj);
  lineSelect.disabled = !meta.typeKey || meta.lineNames.length === 0;
  lineSelect.innerHTML =
    `<option value="">-- Choisir une ligne --</option>` +
    meta.lineNames
      .map((l) => `<option value="${l}" ${l === meta.lineName ? 'selected' : ''}>${l}</option>`)
      .join('');

  stationSelect.disabled = !lineSelected;
  if (!lineSelected) {
    stationSelect.innerHTML = `<option value="">-- Choisir d'abord une ligne --</option>`;
  } else {
    stationSelect.innerHTML =
      `<option value="">-- Choisir une station / arrêt --</option>` +
      meta.stations
        .map((s) => {
          const name = typeof s === 'string' ? s : s.name;
          return `<option value="${name}" ${name === meta.station ? 'selected' : ''}>${name}</option>`;
        })
        .join('');
  }

  const accent = meta.color || '#2563eb';
  const onAccent = meta.textColor || '#ffffff';
  const selectStyle = `border-color: ${accent}; box-shadow: 0 0 0 2px ${accent}26;`;
  typeSelect.setAttribute('style', `border-color: ${accent};`);
  lineSelect.setAttribute('style', selectStyle);
  stationSelect.setAttribute('style', stationSelect.disabled ? 'opacity: 0.55;' : selectStyle);

  const selectorBox = stationSelect.closest('.sub-card');
  if (selectorBox) {
    selectorBox.setAttribute(
      'style',
      `border-color: ${accent}66; background: linear-gradient(135deg, ${accent}14 0%, transparent 65%);`
    );
  }

  const badge = document.getElementById('transport-header-badge');
  const headerStation = document.getElementById('transport-header-station');
  const headerSub = document.getElementById('transport-header-sub');

  const departures = Array.isArray(dashboardState.metro) ? dashboardState.metro : [];
  const isLoading = Boolean(dashboardState.transportLoading);
  const trafficLevel = isLoading
    ? 'slow'
    : catalog.traffic_level || (departures.length ? 'ok' : 'disrupted');
  const trafficLabel = isLoading
    ? 'Actualisation en cours...'
    : catalog.traffic_status ||
      (departures.length ? 'Trafic normal sur la ligne' : 'Aucun passage temps réel');
  const tStyle = getTrafficBadgeStyle(trafficLevel);

  if (badge) {
    badge.textContent = meta.code || '2';
    badge.setAttribute('style', `background-color: ${accent}; color: ${onAccent};`);
  }
  if (headerStation) {
    const prefix = meta.typeKey === 'metro' ? 'Station' : 'Arrêt';
    const stName = meta.station || catalog.default_selection?.station || 'Alexandre Dumas';
    headerStation.textContent = `${prefix} ${stName}`;
  }
  if (headerSub) {
    headerSub.className = `text-xs font-semibold flex items-center gap-1.5 ${tStyle.textClass}`;
    headerSub.innerHTML = `
      <span class="w-2 h-2 rounded-full inline-block ${tStyle.dotClass}"></span>
      <span>${meta.typeLabel}${meta.lineName ? ` • ${meta.lineName}` : ''} — ${trafficLabel}</span>
    `;
  }
}

function onTransportTypeChange(newType) {
  const sel = dashboardState.transportSelector;
  sel.type = newType;
  sel.line = '';
  sel.station = '';
  dashboardState.metro = [];
  renderMetroWidgets();
}

function onTransportLineChange(newLine) {
  const sel = dashboardState.transportSelector;
  sel.line = newLine;
  sel.station = '';
  dashboardState.metro = [];
  renderMetroWidgets();
}

function onTransportStationChange(newStation) {
  dashboardState.transportSelector.station = newStation;
  renderMetroWidgets();
  refreshMetroTimes();
}

function resetTransportSelection() {
  const def = dashboardState.transportCatalog?.default_selection;
  dashboardState.transportSelector = {
    type: def?.type || 'metro',
    line: def?.line || 'Ligne 2',
    station: def?.station || 'Alexandre Dumas'
  };
  renderMetroWidgets();
  refreshMetroTimes();
}

function renderMetroWidgets() {
  applyDefaultTransportIfEmpty();
  initTransportSelector();

  const meta = getActiveLineMeta();
  const accent = meta.color || '#2563eb';
  const onAccentText = meta.textColor || '#ffffff';
  const departures = sortDeparturesList(dashboardState.metro);
  const isLoading = Boolean(dashboardState.transportLoading);
  const trafficLevel = isLoading
    ? 'slow'
    : dashboardState.transportCatalog?.traffic_level || (departures.length ? 'ok' : 'disrupted');
  const trafficLabel = isLoading
    ? 'Chargement des passages...'
    : dashboardState.transportCatalog?.traffic_status ||
      (departures.length ? 'Trafic normal sur la ligne' : 'Aucun passage temps réel');
  const tStyle = getTrafficBadgeStyle(trafficLevel);

  const homeBadge = document.getElementById('home-transport-badge');
  const homeTitle = document.getElementById('home-transport-title');
  const homeSub = document.getElementById('home-transport-sub');

  const transportSection = document.getElementById('transport');
  const isTransportBlock = transportSection?.getAttribute('data-view-mode') === 'block';
  const hasSecondLine =
    isTransportBlock &&
    Array.isArray(_charonneLine9Departures) &&
    _charonneLine9Departures.length > 0;

  if (homeBadge && homeTitle && homeSub) {
    const contentEl = homeBadge.querySelector('.transport-badge-content') || homeBadge;
    const lineCode = meta.code || '2';
    const nextStateKey = hasSecondLine ? 'multi-metro' : `line-${lineCode}`;

    if (homeBadge.dataset.badgeState !== nextStateKey) {
      homeBadge.dataset.badgeState = nextStateKey;

      if (hasSecondLine) {
        homeBadge.removeAttribute('style');
        homeBadge.classList.remove('is-line-number');
        contentEl.innerHTML = `<i data-lucide="train-front" class="w-5 h-5"></i>`;
      } else {
        homeBadge.classList.add('is-line-number');
        homeBadge.setAttribute('style', `background-color: ${accent}; color: ${onAccentText};`);
        contentEl.textContent = lineCode;
      }
    }

    if (hasSecondLine) {
      homeTitle.textContent = 'Métros • Alexandre Dumas & Charonne';
    } else {
      const displayStation =
        meta.station ||
        dashboardState.transportCatalog?.default_selection?.station ||
        'Alexandre Dumas';
      const displayLine =
        meta.lineName ||
        dashboardState.transportCatalog?.default_selection?.line ||
        'Ligne 2';
      homeTitle.textContent = `${displayLine} • ${displayStation}`;
    }

    homeSub.className = `text-xs sm:text-sm font-medium ${tStyle.textClass}`;
    homeSub.textContent = trafficLabel;
  }

  const overviewList = document.getElementById('metro-overview-list');
  if (overviewList) {
    const transportSection = document.getElementById('transport');
    const isTransportBlock = transportSection?.getAttribute('data-view-mode') === 'block';

    if (isTransportBlock && !_charonneLine9Departures.length && !_charonneFetchInFlight) {
      fetchCharonneLine9Departures();
    }

    const renderLineGroup = (list, lineAccent, lineText, headerBadge, headerLabel) => {
      if (!list.length) return '';
      const headerHtml = isTransportBlock
        ? `<div class="col-span-full flex items-center gap-2 pt-1">
             <span class="w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center"
                   style="background-color: ${lineAccent}; color: ${lineText};">${headerBadge}</span>
             <span class="text-xs font-extrabold">${headerLabel}</span>
           </div>`
        : '';

      return headerHtml + list
        .map((m) => {
          const times = Array.isArray(m.times) ? m.times : [];
          return `
            <div class="sub-card p-3.5 flex flex-col justify-between gap-2">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold" style="color: ${lineAccent};">Direction</span>
                <span class="text-[11px] px-2 py-0.5 rounded-full font-bold ${tStyle.dotClass}/15 ${tStyle.textClass}">
                  ${m.affluence || 'Temps réel'}
                </span>
              </div>
              <div class="font-extrabold text-base">${m.direction}</div>
              <div class="flex items-center gap-2 mt-1">
                <span class="px-2.5 py-1 rounded-lg font-extrabold text-xs" style="background-color: ${lineAccent}; color: ${lineText};">${times[0] || '--'}</span>
                ${times[1] ? `<span class="theme-pill px-2.5 py-1 rounded-lg font-bold text-xs">${times[1]}</span>` : ''}
              </div>
            </div>
          `;
        })
        .join('');
    };

    const meta9 = isTransportBlock ? findCharonneLine9Meta() : null;
    const line2Html = renderLineGroup(
      departures,
      accent,
      onAccentText,
      meta.code || '2',
      `${meta.lineName || 'Ligne 2'} • ${meta.station || 'Alexandre Dumas'}`
    );
    const line9Html = isTransportBlock && meta9
      ? renderLineGroup(
          _charonneLine9Departures,
          meta9.color,
          meta9.textColor,
          meta9.code,
          `${meta9.lineName} • ${meta9.station}`
        )
      : '';

    const combinedHtml = line2Html + line9Html;
    overviewList.innerHTML = combinedHtml
      ? combinedHtml + (isLoading ? getBottomBlueSpinnerHtml() : '')
      : (isLoading
          ? getBottomBlueSpinnerHtml()
          : `<div class="sub-card p-4 text-xs font-semibold text-subtle col-span-full">
               ${dashboardState.transportCatalog?.error || 'Aucun passage en temps réel disponible.'}
             </div>`);
  }

  const detailedList = document.getElementById('metro-detailed-list');
  if (detailedList) {
    if (!dashboardState.transportSelector.line && !isLoading) {
      detailedList.innerHTML = `
        <div class="sub-card p-5 text-center text-xs font-semibold text-subtle">
          Sélectionnez une <strong>ligne</strong> pour afficher les stations disponibles.
        </div>
      `;
    } else if (!dashboardState.transportSelector.station && !isLoading) {
      detailedList.innerHTML = `
        <div class="sub-card p-5 text-center text-xs font-semibold text-subtle">
          Choisissez maintenant une <strong>station / arrêt</strong> sur <strong>${meta.lineName}</strong> pour voir les prochains passages.
        </div>
      `;
    } else {
      const detailCardsHtml = departures.length
        ? departures
            .map((m) => {
              const times = Array.isArray(m.times) ? m.times : [];
              return `
                <div class="sub-card p-4 space-y-3" style="border-color: ${accent}44;">
                  <div class="flex items-center justify-between">
                    <div>
                      <div class="text-xs font-bold uppercase tracking-wider" style="color: ${accent};">Direction</div>
                      <div class="text-lg font-extrabold">${m.direction}</div>
                      <div class="text-xs text-subtle">${m.terminus || ''}</div>
                    </div>
                    <span class="theme-pill px-2.5 py-1 rounded-lg text-xs font-semibold">${m.affluence || 'Temps réel'}</span>
                  </div>
                  <div class="grid grid-cols-3 gap-2">
                    ${times
                      .map(
                        (t, idx) => `
                          <div class="p-2.5 rounded-xl text-center ${idx === 0 ? 'font-extrabold shadow-sm' : 'theme-pill font-bold'}"
                               style="${idx === 0 ? `background-color: ${accent}; color: ${onAccentText};` : ''}">
                            <div class="text-[10px] opacity-85">Passage ${idx + 1}</div>
                            <div class="text-sm">${t}</div>
                          </div>
                        `
                      )
                      .join('')}
                  </div>
                </div>
              `;
            })
            .join('')
        : (isLoading
            ? ''
            : `<div class="sub-card p-5 text-center text-xs font-semibold text-subtle">
                 ${dashboardState.transportCatalog?.error || 'Aucun passage en temps réel reçu pour cet arrêt.'}
               </div>`);

      detailedList.innerHTML = detailCardsHtml + (isLoading ? getBottomBlueSpinnerHtml() : '');
    }
  }
  renderIcons();
}

function refreshMetroTimes() {
  const meta = getActiveLineMeta();
  fetchLiveTransport(meta.stopRef || '', meta.station || '');
}

let _charonneLine9Departures = [];
let _charonneFetchInFlight = false;

function findCharonneLine9Meta() {
  const catalog = dashboardState.transportCatalog || {};
  const metroLines = catalog.lines?.metro || {};
  const lineKey = Object.keys(metroLines).find((k) => /\b9\b/.test(k)) || '';
  const lineObj = lineKey ? metroLines[lineKey] : null;
  const stations = Array.isArray(lineObj?.stations) ? lineObj.stations : [];
  const stationObj = stations.find((s) => {
    const name = typeof s === 'string' ? s : s.name;
    return String(name || '').toLowerCase().includes('charonne');
  });

  if (!lineObj || !stationObj) return null;

  const stopRef = typeof stationObj === 'object'
    ? (Array.isArray(stationObj.stopRefs) && stationObj.stopRefs.length
        ? stationObj.stopRefs.join(',')
        : stationObj.stopRef || '')
    : '';

  return {
    lineName: lineKey,
    code: lineObj.code || '9',
    color: lineObj.color || '#d5c900',
    textColor: lineObj.textColor || '#1e293b',
    station: typeof stationObj === 'string' ? stationObj : stationObj.name,
    stopRef
  };
}

async function fetchCharonneLine9Departures() {
  if (!dashboardState.networkOnline || _charonneFetchInFlight) return;
  const meta9 = findCharonneLine9Meta();
  if (!meta9 || !meta9.stopRef) return;

  _charonneFetchInFlight = true;
  try {
    const params = new URLSearchParams({
      stop_ref: meta9.stopRef,
      station: meta9.station
    });
    const res = await fetch(`http://127.0.0.1:5002/api/transport?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.departures)) {
        _charonneLine9Departures = sortDeparturesList(data.departures);
      }
    }
  } catch (_) {
    // Conserve les passages deja charges
  } finally {
    _charonneFetchInFlight = false;
    renderMetroWidgets();
  }
}

// Velib
const VELIB_LOCAL_URL = 'http://127.0.0.1:5004/api/velib';
const VELIB_STORAGE_KEY = 'home_dashboard_velib_cache_v1';

let _velibFetchInFlight = false;
let _velibStationsData = [];

try {
  const savedVelib = JSON.parse(localStorage.getItem(VELIB_STORAGE_KEY) || 'null');
  if (Array.isArray(savedVelib?.stations) && savedVelib.stations.length) {
    _velibStationsData = savedVelib.stations;
  }
} catch (_) {
  // Ignore si localStorage est indisponible ou vide
}

function renderVelibWidgets() {
  const stations = _velibStationsData;

  const velibSection = document.getElementById('velib');
  const isVelibBlockMode = velibSection?.getAttribute('data-view-mode') === 'block';
  const overviewLimit = isVelibBlockMode ? 4 : 2;

  const homeSub = document.getElementById('home-velib-sub');
  if (homeSub && stations.length) {
    const first = stations[0];
    homeSub.textContent = `Plus proche : ${first.name} (${first.distanceM} m)`;
  }

  const overviewList = document.getElementById('velib-overview-list');
  if (overviewList) {
    if (!stations.length) {
      overviewList.innerHTML = `
        <div class="sub-card p-4 text-xs font-semibold text-subtle text-center col-span-full w-full">
          Chargement des stations Velib...
        </div>
      `;
    } else {
      overviewList.innerHTML = stations
        .slice(0, overviewLimit)
        .map((s) => `
          <div class="sub-card p-3.5 flex flex-col justify-between gap-2.5">
            <div class="flex items-center justify-between gap-2">
              <span class="font-extrabold text-sm truncate">${s.name}</span>
              <span class="text-[11px] font-bold text-subtle shrink-0">${s.distanceM} m</span>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span class="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                ${s.totalBikes} velos
              </span>
              <span class="theme-pill px-2.5 py-1 rounded-lg text-[11px] inline-flex items-center gap-1">
                <i data-lucide="zap" class="w-3.5 h-3.5 text-sky-500"></i>
                <span>${s.electric}</span>
              </span>
              <span class="theme-pill px-2.5 py-1 rounded-lg text-[11px] inline-flex items-center gap-1">
                <i data-lucide="wrench" class="w-3.5 h-3.5 text-subtle"></i>
                <span>${s.mechanical}</span>
              </span>
              <span class="theme-pill px-2.5 py-1 rounded-lg text-[11px] inline-flex items-center gap-1">
                <i data-lucide="parking-square" class="w-3.5 h-3.5 text-emerald-500"></i>
                <span>${s.docksFree} places</span>
              </span>
            </div>
          </div>
        `)
        .join('');
    }
  }

  const detailedList = document.getElementById('velib-detailed-list');
  if (detailedList) {
    if (!stations.length) {
      detailedList.innerHTML = `
        <div class="sub-card p-5 text-center text-xs font-semibold text-subtle col-span-full w-full">
          Chargement des details Velib...
        </div>
      `;
    } else {
      detailedList.innerHTML = stations
        .slice(0, 4)
        .map((s) => {
          const statusLabel =
            s.isRenting && s.isReturning
              ? 'En service'
              : s.isRenting
                ? 'Location seule'
                : 'Hors service';
          const statusClass =
            s.isRenting && s.isReturning
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-amber-600 dark:text-amber-400';

          return `
            <div class="sub-card p-4 space-y-3">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <div class="font-extrabold text-sm sm:text-base">${s.name}</div>
                  <div class="text-xs text-subtle">${s.distanceM} m • ${s.capacity} bornettes au total</div>
                </div>
                <span class="text-xs font-bold ${statusClass}">${statusLabel}</span>
              </div>
              <div class="grid grid-cols-3 gap-2 text-center text-xs">
                <div class="p-2.5 rounded-xl theme-pill">
                  <div class="text-[10px] text-subtle inline-flex items-center justify-center gap-1">
                    <i data-lucide="wrench" class="w-3 h-3"></i>
                    <span>Mecaniques</span>
                  </div>
                  <div class="font-extrabold text-sm mt-0.5">${s.mechanical}</div>
                </div>
                <div class="p-2.5 rounded-xl theme-pill">
                  <div class="text-[10px] text-subtle inline-flex items-center justify-center gap-1">
                    <i data-lucide="zap" class="w-3 h-3 text-sky-500"></i>
                    <span>Electriques</span>
                  </div>
                  <div class="font-extrabold text-sm mt-0.5 text-sky-500">${s.electric}</div>
                </div>
                <div class="p-2.5 rounded-xl theme-pill">
                  <div class="text-[10px] text-subtle inline-flex items-center justify-center gap-1">
                    <i data-lucide="parking-square" class="w-3 h-3 text-emerald-500"></i>
                    <span>Places libres</span>
                  </div>
                  <div class="font-extrabold text-sm mt-0.5 text-emerald-500">${s.docksFree}</div>
                </div>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }

  if (typeof renderIcons === 'function') {
    renderIcons();
  } else if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

async function fetchLiveVelib() {
  if (_velibFetchInFlight) return;
  _velibFetchInFlight = true;

  try {
    const res = await fetch(VELIB_LOCAL_URL, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.stations) && data.stations.length) {
        _velibStationsData = data.stations;
        try {
          localStorage.setItem(VELIB_STORAGE_KEY, JSON.stringify({ stations: _velibStationsData }));
        } catch (_) {}
      }
    }
  } catch (_) {
    // Garde les donnees deja affichees en cas d'erreur reseau ponctuelle
  } finally {
    _velibFetchInFlight = false;
    renderVelibWidgets();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  renderVelibWidgets();
  fetchLiveVelib();
  setInterval(fetchLiveVelib, 60000);
});