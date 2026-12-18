/* =========================================================
   GESTION DES LUMINAIRES IKEA (VARMBLIXT + 3× KAJPLATS)
   ========================================================= */

const VARMBLIXT_PALETTE = [
  '#fff3d6', // 1. Blanc chaud / ambré doux
  '#ffffff', // 2. Blanc neutre
  '#e0f2fe', // 3. Blanc froid / glacé
  '#ff6b00', // Orange Varmblixt
  '#facc15', // Jaune doré
  '#38bdf8', // Bleu ciel
  '#a855f7', // Violet / lavande
  '#fb7185'  // Rose / corail
];

const KAJPLATS_PALETTE = [
  '#fef3c7', // Blanc chaud Kajplats
  '#ffffff', // Blanc neutre
  '#bae6fd', // Blanc froid
  '#f97316', // Orange chaud
  '#fde047', // Jaune
  '#c084fc'  // Violet doux
];

const LIGHTS_STORAGE_KEY = 'home_dashboard_lights_state_v1';

function saveLightsStateToLocal() {
  try {
    if (!dashboardState?.lights) return;
    localStorage.setItem(LIGHTS_STORAGE_KEY, JSON.stringify(dashboardState.lights));
  } catch (_) {}
}

function loadLightsStateFromLocal() {
  try {
    const raw = localStorage.getItem(LIGHTS_STORAGE_KEY);
    if (!raw || !dashboardState?.lights) return;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return;

    if (saved.varmblixt && dashboardState.lights.varmblixt) {
      Object.assign(dashboardState.lights.varmblixt, {
        on: typeof saved.varmblixt.on === 'boolean' ? saved.varmblixt.on : dashboardState.lights.varmblixt.on,
        brightness: Number.isFinite(Number(saved.varmblixt.brightness))
          ? Number(saved.varmblixt.brightness)
          : dashboardState.lights.varmblixt.brightness,
        color: typeof saved.varmblixt.color === 'string'
          ? saved.varmblixt.color
          : dashboardState.lights.varmblixt.color
      });
    }

    if (Array.isArray(saved.kajplatsGroup?.bulbs) && Array.isArray(dashboardState.lights.kajplatsGroup?.bulbs)) {
      dashboardState.lights.kajplatsGroup.bulbs.forEach((bulb) => {
        const match = saved.kajplatsGroup.bulbs.find((sb) => sb.id === bulb.id);
        if (match) {
          bulb.on = typeof match.on === 'boolean' ? match.on : bulb.on;
          bulb.brightness = Number.isFinite(Number(match.brightness))
            ? Number(match.brightness)
            : bulb.brightness;
          bulb.color = typeof match.color === 'string' ? match.color : bulb.color;
        }
      });
    }
  } catch (_) {}
}

function getPaleColorLightModeStyle(cleanHex) {
  if (cleanHex === '#fff3d6' || cleanHex === '#fef3c7') {
    return {
      cardBg: 'linear-gradient(135deg, rgba(254, 243, 199, 0.85) 0%, rgba(255, 251, 235, 0.65) 100%)',
      cardBorder: 'rgba(217, 119, 6, 0.55)',
      badgeBg: 'rgba(254, 243, 199, 0.95)',
      badgeBorder: '#d97706',
      iconColor: '#b45309',
      ringColor: '#b45309',
      textColor: '#92400e',
      shadow: '0 4px 14px rgba(217, 119, 6, 0.12)'
    };
  }
  if (cleanHex === '#e0f2fe' || cleanHex === '#bae6fd') {
    return {
      cardBg: 'linear-gradient(135deg, rgba(224, 242, 254, 0.9) 0%, rgba(240, 249, 255, 0.7) 100%)',
      cardBorder: 'rgba(2, 132, 199, 0.52)',
      badgeBg: 'rgba(224, 242, 254, 0.95)',
      badgeBorder: '#0284c7',
      iconColor: '#0369a1',
      ringColor: '#0369a1',
      textColor: '#075985',
      shadow: '0 4px 14px rgba(2, 132, 199, 0.12)'
    };
  }
  // #ffffff en mode clair
  return {
    cardBg: 'linear-gradient(135deg, rgba(241, 245, 249, 0.95) 0%, rgba(226, 232, 240, 0.65) 100%)',
    cardBorder: 'rgba(100, 116, 139, 0.5)',
    badgeBg: '#f1f5f9',
    badgeBorder: '#64748b',
    iconColor: '#334155',
    ringColor: '#334155',
    textColor: '#334155',
    shadow: '0 4px 14px rgba(15, 23, 42, 0.08)'
  };
}

function getLightColorVisual(hex, isOn, isLightMode) {
  const clean = String(hex || '#fde047').toLowerCase();
  const isPale = ['#ffffff', '#fff3d6', '#fef3c7', '#e0f2fe', '#bae6fd'].includes(clean);

  if (!isOn) {
    return {
      bg: 'transparent',
      border: 'rgba(148, 163, 184, 0.35)',
      iconColor: '#94a3b8',
      ringColor: '#94a3b8',
      textColor: '#94a3b8',
      cardStyle: ''
    };
  }

  if (isLightMode && isPale) {
    const pale = getPaleColorLightModeStyle(clean);
    return {
      bg: pale.badgeBg,
      border: pale.badgeBorder,
      iconColor: pale.iconColor,
      ringColor: pale.ringColor,
      textColor: pale.textColor,
      cardStyle: `background: ${pale.cardBg}; border-color: ${pale.cardBorder}; box-shadow: ${pale.shadow};`
    };
  }

  return {
    bg: `${hex}2e`,
    border: hex,
    iconColor: hex,
    ringColor: hex,
    textColor: hex,
    cardStyle: `background: linear-gradient(135deg, ${hex}24 0%, ${hex}0c 100%); border-color: ${hex}77; box-shadow: 0 4px 16px ${hex}1f;`
  };
}

function getVarmblixtLightTheme() {
  const isLightMode = document.documentElement.getAttribute('data-theme') !== 'dark';
  const v = dashboardState.lights.varmblixt;
  const vis = getLightColorVisual(v.color, v.on, isLightMode);
  const clean = String(v.color || '').toLowerCase();
  const isPaleInLight = isLightMode && ['#ffffff', '#fff3d6', '#e0f2fe'].includes(clean);

  return {
    isPaleInLight,
    cardStyle: v.on ? vis.cardStyle : (isPaleInLight ? `border-color: ${vis.border};` : ''),
    lampBg: vis.bg,
    lampBorder: vis.border,
    ringBorder: vis.ringColor,
    statusColor: vis.textColor
  };
}

function getKajplatsGroupVisual(group, isLightMode) {
  const bulbs = Array.isArray(group?.bulbs) ? group.bulbs : [];
  const activeBulbs = bulbs.filter(b => b.on);
  const countOn = activeBulbs.length;

  const avgBrightness = countOn > 0
    ? Math.round(activeBulbs.reduce((acc, b) => acc + Number(b.brightness || 0), 0) / countOn)
    : 0;

  if (countOn === 0) {
    return {
      activeBulbs,
      countOn,
      avgBrightness,
      cardStyle: '',
      badgeBg: 'rgba(148, 163, 184, 0.14)',
      badgeColor: '#94a3b8',
      statusColor: '#94a3b8'
    };
  }

  const uniqueColors = [...new Set(activeBulbs.map(b => String(b.color || '#fde047').toLowerCase()))];
  const primaryHex = uniqueColors[0];
  const vis = getLightColorVisual(primaryHex, true, isLightMode);

  let cardStyle = vis.cardStyle;
  if (uniqueColors.length > 1) {
    const stops = uniqueColors
      .map((hex, i) => {
        const pct = Math.round((i / (uniqueColors.length - 1)) * 100);
        return `${hex}${isLightMode ? '38' : '2e'} ${pct}%`;
      })
      .join(', ');
    cardStyle = `background: linear-gradient(135deg, ${stops}); border-color: ${uniqueColors[0]}88; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);`;
  }

  return {
    activeBulbs,
    countOn,
    avgBrightness,
    cardStyle,
    badgeBg: vis.bg,
    badgeColor: vis.iconColor,
    statusColor: vis.textColor
  };
}

function renderLightsOverview() {
  const container = document.getElementById('lights-overview-container');
  if (!container) return;

  const v = dashboardState.lights.varmblixt;
  const group = dashboardState.lights.kajplatsGroup;
  const isLightMode = document.documentElement.getAttribute('data-theme') !== 'dark';

  const vt = getVarmblixtLightTheme();
  const varmStyle = vt.cardStyle;

  const kg = getKajplatsGroupVisual(group, isLightMode);
  const groupOn = kg.countOn > 0;
  const sliderValue = kg.countOn > 0 ? kg.avgBrightness : (group.bulbs[0]?.brightness ?? 50);

  const lightsSection = document.querySelector('[data-widget-id="lights"]');
  const isCompactLights = lightsSection?.getAttribute('data-view-mode') === 'sub';

  container.innerHTML = `
    <!-- Carte VARMBLIXT -->
    <div style="${varmStyle}" class="sub-card p-4 sm:p-5 flex flex-col justify-between gap-4 ${dashboardState.rainAlert ? 'rain-alert-pulse border-sky-500' : ''}">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-11 h-11 rounded-full flex items-center justify-center shrink-0 border-2"
               style="background:${v.on ? vt.lampBg : 'transparent'}; border-color:${v.on ? vt.lampBorder : 'rgba(148,163,184,0.4)'}; ${vt.isPaleInLight && v.on ? 'box-shadow: 0 0 0 3px rgba(100, 116, 139, 0.18);' : ''}">
            <div class="w-5 h-5 rounded-full border-4" style="border-color:${v.on ? vt.ringBorder : '#94a3b8'}"></div>
          </div>
          <div class="truncate">
            <div class="font-extrabold text-base truncate">${v.name}</div>
            <div class="text-xs font-semibold" style="color:${v.on ? vt.statusColor : '#94a3b8'}">
              ${v.on ? `Allumée • ${v.brightness}%` : 'Éteinte'}
            </div>
          </div>
        </div>
        <button onclick="toggleVarmblixt()" class="w-12 h-7 rounded-full p-1 transition cursor-pointer shrink-0 ${v.on ? 'bg-emerald-500' : 'bg-slate-400/50'}">
          <div class="w-5 h-5 rounded-full bg-white shadow transform transition ${v.on ? 'translate-x-5' : 'translate-x-0'}"></div>
        </button>
      </div>

      <div>
        <div class="flex justify-between text-xs text-subtle mb-1.5">
          <span>Intensité du halo</span>
          <span class="font-bold text-main">${v.brightness}%</span>
        </div>
        <input type="range" min="5" max="100" value="${v.brightness}" oninput="setVarmblixtBrightness(this.value)" class="touch-slider" />
      </div>

      <div class="flex items-center justify-between gap-1.5">
        ${VARMBLIXT_PALETTE.map(c => {
          const isSelected = String(v.color || '').toLowerCase() === c.toLowerCase();
          const isLightSwatch = ['#ffffff', '#fff3d6', '#fef3c7', '#e0f2fe', '#bae6fd'].includes(c.toLowerCase());
          const borderCol = isSelected
            ? '#0f172a'
            : (isLightSwatch ? 'rgba(100, 116, 139, 0.55)' : 'transparent');
          return `
            <button onclick="setVarmblixtColor('${c}')" class="w-7 h-7 rounded-full border-2 cursor-pointer transition transform hover:scale-110"
                    style="background:${c}; border-color:${borderCol}"></button>
          `;
        }).join('')}
      </div>
    </div>

    <!-- Carte Luminaire 3× KAJPLATS -->
    <div style="${kg.cardStyle}" class="sub-card p-4 sm:p-5 flex flex-col justify-between gap-4">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <div class="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border transition"
               style="background:${kg.badgeBg}; border-color:${groupOn ? kg.statusColor : 'rgba(148,163,184,0.35)'}; color:${kg.badgeColor};">
            <i data-lucide="lamp-ceiling" class="w-6 h-6"></i>
          </div>
          <div class="min-w-0">
            <div class="font-extrabold text-sm sm:text-base truncate">3× KAJPLATS</div>
            <div class="text-xs font-semibold truncate" style="color:${kg.statusColor}">
              ${kg.countOn}/3 • ${kg.avgBrightness}%
            </div>
          </div>
        </div>
        <button onclick="toggleAllKajplats()" class="w-12 h-7 rounded-full p-1 transition cursor-pointer shrink-0 ${groupOn ? 'bg-emerald-500' : 'bg-slate-400/50'}">
          <div class="w-5 h-5 rounded-full bg-white shadow transform transition ${groupOn ? 'translate-x-5' : 'translate-x-0'}"></div>
        </button>
      </div>

      <div class="grid grid-cols-3 gap-1.5 sm:gap-2">
        ${group.bulbs.map(b => {
          const bVis = getLightColorVisual(b.color, b.on, isLightMode);
          const isPaleSwatch = ['#ffffff', '#fff3d6', '#fef3c7', '#e0f2fe', '#bae6fd'].includes(String(b.color || '').toLowerCase());
          const dotBorder = isLightMode && isPaleSwatch ? '#64748b' : 'rgba(15, 23, 42, 0.2)';
          return `
            <button onclick="toggleSingleKajplats(${b.id})"
                    class="py-2 px-1.5 sm:px-2 rounded-xl border text-[11px] sm:text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1 min-w-0 leading-tight ${b.on ? '' : 'opacity-50'}"
                    style="${b.on ? `background:${bVis.bg}; border-color:${bVis.border}; color:${bVis.textColor};` : 'border-color: rgba(148,163,184,0.35);'}">
              <span class="w-2 h-2 rounded-full shrink-0" style="background:${b.color}; border: 1px solid ${dotBorder};"></span>
              ${isCompactLights
                ? `<span class="tabular-nums whitespace-nowrap text-[10px]">${b.id}•<span class="text-[9px] opacity-80">${b.brightness}%</span></span>`
                : `<span class="truncate">Spot ${b.id}</span><span class="opacity-75 text-[10px] tabular-nums shrink-0">${b.brightness}%</span>`
              }
            </button>
          `;
        }).join('')}
      </div>

      <div>
        <div class="flex justify-between text-xs text-subtle mb-1.5">
          <span>Luminosité rail</span>
          <span class="font-bold text-main">${kg.avgBrightness}%</span>
        </div>
        <input type="range" min="5" max="100" value="${sliderValue}" oninput="setKajplatsGroupBrightness(this.value)" class="touch-slider" />
      </div>
    </div>
  `;

  renderIcons();
}

function renderLightsDetailed() {
    const container = document.getElementById('lights-detailed-container');
    if (!container) return;

    const v = dashboardState.lights.varmblixt;
    const group = dashboardState.lights.kajplatsGroup;
    const isLightMode = document.documentElement.getAttribute('data-theme') !== 'dark';

    const vt = getVarmblixtLightTheme();
    const kg = getKajplatsGroupVisual(group, isLightMode);
    const groupOn = kg.countOn > 0;

    // Contraste fort entre la carte Varmblixt et son sous-bloc intérieur
    const vSubCardStyle = !v.on
      ? ''
      : isLightMode
        ? `background: rgba(255, 255, 255, 0.88); border-color: ${vt.lampBorder}; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 2px 8px rgba(15, 23, 42, 0.04);`
        : `background: rgba(15, 23, 42, 0.55); border-color: ${v.color}66; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);`;

    // Contraste des sous-cartes des ampoules par rapport au bloc principal Kajplats
    const getBulbRowStyle = (b) => {
      const bClean = String(b.color || '#fde047').toLowerCase();
      const bIsPale = ['#ffffff', '#fff3d6', '#fef3c7', '#e0f2fe', '#bae6fd'].includes(bClean);
      if (!b.on) {
        return 'opacity: 0.68;';
      }
      if (isLightMode) {
        const borderCol = bIsPale ? getPaleColorLightModeStyle(bClean).cardBorder : `${b.color}77`;
        return `background: rgba(255, 255, 255, 0.86); border-color: ${borderCol}; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);`;
      }
      return `background: rgba(15, 23, 42, 0.52); border-color: ${b.color}66;`;
    };

    const getBulbBadgeStyle = (b) => {
      const bClean = String(b.color || '#fde047').toLowerCase();
      const bIsPale = ['#ffffff', '#fff3d6', '#fef3c7', '#e0f2fe', '#bae6fd'].includes(bClean);
      if (!b.on) {
        return {
          box: 'background: rgba(148, 163, 184, 0.14); border-color: rgba(148, 163, 184, 0.35); color: #94a3b8;',
          icon: '#94a3b8'
        };
      }
      if (isLightMode && bIsPale) {
        const pale = getPaleColorLightModeStyle(bClean);
        return {
          box: `background: ${pale.badgeBg}; border-color: ${pale.badgeBorder}; color: ${pale.iconColor};`,
          icon: pale.iconColor
        };
      }
      return {
        box: `background: ${b.color}2b; border-color: ${b.color}; color: ${isLightMode ? '#0f172a' : b.color};`,
        icon: b.color
      };
    };

    container.innerHTML = `
    <!-- PANNEAU DÉTAILLÉ VARMBLIXT -->
    <section class="glass-card p-6 space-y-5 ${dashboardState.rainAlert ? 'rain-alert-pulse border-sky-500' : ''}"
             style="${vt.cardStyle}">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3.5">
          <div class="w-14 h-14 rounded-full flex items-center justify-center border-2"
               style="background:${v.on ? vt.lampBg : 'transparent'}; border-color:${v.on ? vt.lampBorder : '#94a3b8'}; ${vt.isPaleInLight && v.on ? 'box-shadow: 0 0 0 3px rgba(100, 116, 139, 0.22);' : ''}">
            <div class="w-6 h-6 rounded-full border-4" style="border-color:${v.on ? vt.ringBorder : '#94a3b8'}"></div>
          </div>
          <div>
            <h2 class="text-xl font-extrabold">${v.name}</h2>
            <p class="text-xs font-semibold transition-colors" style="color:${v.on ? vt.statusColor : '#94a3b8'}">${v.subtitle}</p>
          </div>
        </div>
        <button onclick="toggleVarmblixt()" class="w-14 h-8 rounded-full p-1 transition cursor-pointer ${v.on ? 'bg-emerald-500' : 'bg-slate-400/50'}">
          <div class="w-6 h-6 rounded-full bg-white shadow transform transition ${v.on ? 'translate-x-6' : 'translate-x-0'}"></div>
        </button>
      </div>

      <div class="sub-card p-4 space-y-4 transition" style="${vSubCardStyle}">
        <div>
          <div class="flex justify-between text-xs font-bold mb-2">
            <span>Intensité lumineuse</span>
            <span>${v.brightness}%</span>
          </div>
          <input type="range" min="5" max="100" value="${v.brightness}" oninput="setVarmblixtBrightness(this.value)" class="touch-slider" />
        </div>

        <div>
          <div class="flex justify-between text-xs font-bold mb-2">
            <span>Couleur du halo</span>
            <span class="uppercase font-mono text-subtle">${v.color}</span>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            ${VARMBLIXT_PALETTE.map(c => {
              const isSelected = String(v.color || '').toLowerCase() === c.toLowerCase();
              const isLightSwatch = ['#ffffff', '#fff3d6', '#fef3c7', '#e0f2fe', '#bae6fd'].includes(c.toLowerCase());
              const borderCol = isSelected
                ? '#3b82f6'
                : (isLightSwatch ? 'rgba(100, 116, 139, 0.55)' : 'rgba(148, 163, 184, 0.4)');
              return `
                <button onclick="setVarmblixtColor('${c}')" class="w-9 h-9 rounded-full border-2 cursor-pointer transition transform hover:scale-110"
                        style="background:${c}; border-color:${borderCol}"></button>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    </section>

    <!-- PANNEAU DÉTAILLÉ 3× KAJPLATS -->
    <section class="glass-card p-6 space-y-5 transition" style="${kg.cardStyle}">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3.5">
          <div class="w-14 h-14 rounded-2xl border flex items-center justify-center transition"
               style="background:${kg.badgeBg}; border-color:${groupOn ? kg.statusColor : 'rgba(148, 163, 184, 0.35)'}; color:${kg.badgeColor};">
            <i data-lucide="lamp-ceiling" class="w-7 h-7"></i>
          </div>
          <div>
            <h2 class="text-xl font-extrabold">${group.name}</h2>
            <p class="text-xs font-semibold" style="color:${groupOn ? kg.statusColor : ''}">${kg.countOn} sur 3 ampoules allumées</p>
          </div>
        </div>
        <button onclick="toggleAllKajplats()" class="w-14 h-8 rounded-full p-1 transition cursor-pointer ${groupOn ? 'bg-emerald-500' : 'bg-slate-400/50'}">
          <div class="w-6 h-6 rounded-full bg-white shadow transform transition ${groupOn ? 'translate-x-6' : 'translate-x-0'}"></div>
        </button>
      </div>

      <!-- Contrôle individuel des 3 ampoules -->
      <div class="space-y-3">
        ${group.bulbs.map(b => {
          const bulbVis = getLightColorVisual(b.color, b.on, isLightMode);
          const badge = getBulbBadgeStyle(b);
          return `
          <div class="sub-card p-3.5 flex flex-wrap items-center justify-between gap-3 transition" style="${getBulbRowStyle(b)}">
            <div class="flex items-center gap-3">
              <button onclick="toggleSingleKajplats(${b.id})"
                      class="w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer border-2 transition hover:scale-105"
                      style="${badge.box}">
                <i data-lucide="lightbulb" class="w-4 h-4" style="color: ${badge.icon};"></i>
              </button>
              <div>
                <div class="font-bold text-sm">${b.name}</div>
                <div class="text-[11px] font-semibold" style="color:${b.on ? bulbVis.textColor : '#94a3b8'}">${b.on ? `Allumée • ${b.brightness}%` : 'Éteinte'}</div>
              </div>
            </div>

            <div class="flex items-center gap-2 flex-1 max-w-[200px]">
              <input type="range" min="5" max="100" value="${b.brightness}" oninput="setSingleKajplatsBrightness(${b.id}, this.value)" class="touch-slider" />
              <span class="text-xs font-bold w-9 text-right">${b.brightness}%</span>
            </div>

            <div class="flex items-center gap-1.5">
              ${KAJPLATS_PALETTE.map(c => {
                const isSelected = String(b.color || '').toLowerCase() === c.toLowerCase();
                const isLightSwatch = ['#ffffff', '#fff3d6', '#fef3c7', '#e0f2fe', '#bae6fd'].includes(c.toLowerCase());
                const borderCol = isSelected
                  ? '#3b82f6'
                  : (isLightSwatch ? 'rgba(100, 116, 139, 0.55)' : 'rgba(148, 163, 184, 0.4)');
                return `
                  <button onclick="setSingleKajplatsColor(${b.id}, '${c}')" class="w-6 h-6 rounded-full border cursor-pointer transition transform hover:scale-110"
                          style="background:${c}; border-color:${borderCol}"></button>
                `;
              }).join('')}
            </div>
          </div>
        `;
        }).join('')}
      </div>
    </section>
  `;

    renderIcons();
}

function areAllLightsOff() {
    const vOn = Boolean(dashboardState?.lights?.varmblixt?.on);
    const bulbs = Array.isArray(dashboardState?.lights?.kajplatsGroup?.bulbs)
        ? dashboardState.lights.kajplatsGroup.bulbs
        : [];
    const anyBulbOn = bulbs.some((b) => Boolean(b.on));
    return !vOn && !anyBulbOn;
}

function toggleVarmblixt() {
    dashboardState.lights.varmblixt.on = !dashboardState.lights.varmblixt.on;
    refreshLightsUI();
}

function setVarmblixtBrightness(val) {
    dashboardState.lights.varmblixt.brightness = Number(val);
    dashboardState.lights.varmblixt.on = true;
    refreshLightsUI();
}

function setVarmblixtColor(hex) {
    dashboardState.lights.varmblixt.color = hex;
    dashboardState.lights.varmblixt.on = true;
    refreshLightsUI();
}

function toggleAllKajplats() {
    const anyOn = dashboardState.lights.kajplatsGroup.bulbs.some(b => b.on);
    dashboardState.lights.kajplatsGroup.bulbs.forEach(b => (b.on = !anyOn));
    refreshLightsUI();
}

function toggleSingleKajplats(id) {
    const bulb = dashboardState.lights.kajplatsGroup.bulbs.find(b => b.id === id);
    if (bulb) bulb.on = !bulb.on;
    refreshLightsUI();
}

function setKajplatsGroupBrightness(val) {
    dashboardState.lights.kajplatsGroup.bulbs.forEach(b => {
        b.brightness = Number(val);
        b.on = true;
    });
    refreshLightsUI();
}

function setSingleKajplatsBrightness(id, val) {
    const bulb = dashboardState.lights.kajplatsGroup.bulbs.find(b => b.id === id);
    if (bulb) {
        bulb.brightness = Number(val);
        bulb.on = true;
    }
    refreshLightsUI();
}

function setSingleKajplatsColor(id, hex) {
    const bulb = dashboardState.lights.kajplatsGroup.bulbs.find(b => b.id === id);
    if (bulb) {
        bulb.color = hex;
        bulb.on = true;
    }
    refreshLightsUI();
}

function applyScene(scene) {
    const v = dashboardState.lights.varmblixt;
    const bulbs = dashboardState.lights.kajplatsGroup.bulbs;

    if (scene === 'day') {
        v.on = true;
        v.brightness = 100;
        v.color = '#ffffff';
        bulbs.forEach((b) => {
            b.on = true;
            b.brightness = 100;
            b.color = '#ffffff';
        });
    } else if (scene === 'varmblixt') {
        v.on = true;
        v.brightness = 85;
        v.color = '#ff6b00';
        bulbs.forEach((b) => {
            b.on = true;
            b.brightness = 80;
            b.color = '#f97316';
        });
    } else if (scene === 'cinema') {
        v.on = true;
        v.brightness = 35;
        v.color = '#a855f7';
        const cinemaKajplatsColors = ['#38bdf8', '#c084fc', '#38bdf8'];
        bulbs.forEach((b, idx) => {
            b.on = true;
            b.brightness = 25;
            b.color = cinemaKajplatsColors[idx % cinemaKajplatsColors.length];
        });
    } else if (scene === 'focus') {
        v.on = true;
        v.brightness = 90;
        v.color = '#e0f2fe';
        bulbs.forEach((b) => {
            b.on = true;
            b.brightness = 85;
            b.color = '#bae6fd';
        });
    } else if (scene === 'cocoon') {
        v.on = true;
        v.brightness = 45;
        v.color = '#fff3d6';
        bulbs.forEach((b, idx) => {
            b.on = idx < 2;
            b.brightness = 40;
            b.color = '#fef3c7';
        });
    } else if (scene === 'party') {
        v.on = true;
        v.brightness = 80;
        v.color = '#fb7185';
        const partyColors = ['#facc15', '#c084fc', '#38bdf8'];
        bulbs.forEach((b, idx) => {
            b.on = true;
            b.brightness = 75;
            b.color = partyColors[idx % partyColors.length];
        });
    } else if (scene === 'forest') {
        v.on = true;
        v.brightness = 70;
        v.color = '#ff6b00';
        const forestColors = ['#15803d', '#f97316', '#166534'];
        bulbs.forEach((b, idx) => {
            b.on = true;
            b.brightness = idx === 1 ? 65 : 55;
            b.color = forestColors[idx % forestColors.length];
        });
    } else if (scene === 'off') {
        v.on = false;
        bulbs.forEach((b) => {
            b.on = false;
        });
    }

    refreshLightsUI();
}

let _sleepTimerTimeoutId = null;
let _sleepTimerIntervalId = null;
let _sleepTimerEndsAt = null;
let _sleepTimerTotalMs = 0;

function _clearSleepTimers() {
    if (_sleepTimerTimeoutId) {
        clearTimeout(_sleepTimerTimeoutId);
        _sleepTimerTimeoutId = null;
    }
    if (_sleepTimerIntervalId) {
        clearInterval(_sleepTimerIntervalId);
        _sleepTimerIntervalId = null;
    }
    _sleepTimerEndsAt = null;
    _sleepTimerTotalMs = 0;
}

function _formatRemainingTime(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const hours = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;

    if (hours > 0) {
        return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function updateScenesCountPill() {
    const pill = document.getElementById('scenes-count-pill');
    const scenesCard = document.getElementById('scenes-card');
    if (!pill || !scenesCard) return;

    const sceneButtons = Array.from(scenesCard.querySelectorAll('.scene-btn'))
        .filter(btn => !btn.classList.contains('scene-btn-off'));
    const count = sceneButtons.length;
    pill.textContent = `${count} scène${count > 1 ? 's' : ''}`;
}

function _getThemeAccentHex() {
    const badge = document.getElementById('sleep-timer-badge') || document.querySelector('.badge-lights');
    if (badge) {
        const computedColor = getComputedStyle(badge).color;
        if (computedColor && computedColor !== 'rgba(0, 0, 0, 0)') {
            return computedColor;
        }
    }
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    return isDark ? '#fbbf24' : '#d97706';
}

function _updateSleepTimerUI(options = {}) {
    const { resetToZero = false } = options;
    const cardEl = document.getElementById('sleep-timer-card');
    const label = document.getElementById('sleep-timer-status');
    const countdownEl = document.getElementById('sleep-timer-countdown');
    const progressEl = document.getElementById('sleep-timer-progress');
    const accentColor = _getThemeAccentHex();

    if (!_sleepTimerEndsAt || _sleepTimerTotalMs <= 0) {
        if (cardEl) cardEl.classList.remove('is-timer-active');
        if (label) {
            label.textContent = 'Inactif';
            label.style.color = '';
        }
        if (countdownEl) {
            countdownEl.textContent = resetToZero ? '00:00' : '--:--';
            countdownEl.style.color = '';
        }
        if (progressEl) progressEl.style.width = '0%';
        return;
    }

    const remainingMs = Math.max(0, _sleepTimerEndsAt - Date.now());
    const remainingMin = Math.max(1, Math.ceil(remainingMs / 60000));
    const pct = Math.max(0, Math.min(100, (remainingMs / _sleepTimerTotalMs) * 100));

    if (cardEl) cardEl.classList.add('is-timer-active');
    if (label) {
        label.textContent = remainingMs > 0 ? `Extinction dans ${remainingMin} min` : 'Inactif';
        label.style.color = accentColor;
    }
    if (countdownEl) {
        countdownEl.textContent = _formatRemainingTime(remainingMs);
        countdownEl.style.color = accentColor;
    }
    if (progressEl) {
        progressEl.style.width = `${pct}%`;
    }
}

function updateSleepTimerControlsState() {
    const allOff = areAllLightsOff();
    const presetButtons = document.querySelectorAll('.sleep-timer-preset-btn');
    presetButtons.forEach((btn) => {
        btn.disabled = allOff;
        btn.setAttribute('aria-disabled', allOff ? 'true' : 'false');
    });

    const label = document.getElementById('sleep-timer-status');
    if (label && !_sleepTimerEndsAt) {
        label.textContent = allOff ? 'Lumières éteintes' : 'Inactif';
    }
}

function refreshLightsUI() {
    saveLightsStateToLocal();
    renderLightsOverview();
    renderLightsDetailed();
    updateScenesCountPill();

    if (_sleepTimerEndsAt && areAllLightsOff()) {
        _clearSleepTimers();
        dashboardState.sleepTimerMinutes = 0;
        _updateSleepTimerUI({ resetToZero: true });
    } else {
        _updateSleepTimerUI();
    }

    updateSleepTimerControlsState();
}

function setSleepTimer(minutes) {
    const mins = Number(minutes) || 0;
    if (mins > 0 && areAllLightsOff()) {
        updateSleepTimerControlsState();
        return;
    }

    dashboardState.sleepTimerMinutes = mins;
    _clearSleepTimers();

    if (mins <= 0) {
        _updateSleepTimerUI();
        updateSleepTimerControlsState();
        return;
    }

    const delayMs = mins * 60 * 1000;
    _sleepTimerTotalMs = delayMs;
    _sleepTimerEndsAt = Date.now() + delayMs;
    _updateSleepTimerUI();
    updateSleepTimerControlsState();

    _sleepTimerIntervalId = setInterval(() => {
        _updateSleepTimerUI();
    }, 1000);

    _sleepTimerTimeoutId = setTimeout(() => {
        _clearSleepTimers();
        dashboardState.sleepTimerMinutes = 0;
        applyScene('off');
        _updateSleepTimerUI({ resetToZero: true });
        updateSleepTimerControlsState();
    }, delayMs);
}

document.addEventListener('DOMContentLoaded', () => {
    loadLightsStateFromLocal();
    refreshLightsUI();
});

window.addEventListener('pageshow', () => {
    loadLightsStateFromLocal();
    refreshLightsUI();
});