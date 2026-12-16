/* =========================================================
   GESTION DES LUMINAIRES IKEA (VARMBLIXT + 3× KAJPLATS)
   ========================================================= */

const COLOR_PALETTE = ['#ff6b00', '#fde047', '#ffffff', '#38bdf8', '#a855f7', '#f43f5e'];

function getVarmblixtLightTheme() {
  const isLightMode = document.documentElement.getAttribute('data-theme') !== 'dark';
  const v = dashboardState.lights.varmblixt;
  const isWhite = String(v.color || '').toLowerCase() === '#ffffff';

  if (isLightMode && isWhite) {
    return {
      isWhiteInLight: true,
      cardStyle:
        'background: linear-gradient(135deg, rgba(241, 245, 249, 0.95) 0%, rgba(226, 232, 240, 0.6) 100%); border-color: rgba(100, 116, 139, 0.45); box-shadow: 0 4px 14px rgba(15, 23, 42, 0.06);',
      lampBg: '#f8fafc',
      lampBorder: '#64748b',
      ringBorder: '#334155',
      statusColor: '#334155'
    };
  }

  return {
    isWhiteInLight: false,
    cardStyle: v.on
      ? `background: linear-gradient(135deg, ${v.color}22 0%, ${v.color}08 100%); border-color: ${v.color}66;`
      : '',
    lampBg: v.on ? `${v.color}28` : 'transparent',
    lampBorder: v.on ? v.color : 'rgba(148,163,184,0.4)',
    ringBorder: v.on ? v.color : '#94a3b8',
    statusColor: v.on ? v.color : '#94a3b8'
  };
}

function renderLightsOverview() {
  const container = document.getElementById('lights-overview-container');
  if (!container) return;

  const v = dashboardState.lights.varmblixt;
  const group = dashboardState.lights.kajplatsGroup;
  const activeBulbs = group.bulbs.filter(b => b.on).length;
  const groupOn = activeBulbs > 0;
  const avgBrightness = group.bulbs[0].brightness;

  const vt = getVarmblixtLightTheme();
  const varmStyle = v.on ? vt.cardStyle : (vt.isWhiteInLight ? 'border-color: rgba(100, 116, 139, 0.35);' : '');
  const kajStyle = groupOn
    ? `background: linear-gradient(135deg, rgba(245, 158, 11, 0.16) 0%, rgba(245, 158, 11, 0.04) 100%); border-color: rgba(245, 158, 11, 0.45);`
    : '';

  container.innerHTML = `
    <!-- Carte VARMBLIXT -->
    <div style="${varmStyle}" class="sub-card p-4 sm:p-5 flex flex-col justify-between gap-4 ${dashboardState.rainAlert ? 'rain-alert-pulse border-sky-500' : ''}">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-11 h-11 rounded-full flex items-center justify-center shrink-0 border-2"
               style="background:${v.on ? vt.lampBg : 'transparent'}; border-color:${v.on ? vt.lampBorder : 'rgba(148,163,184,0.4)'}">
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
        ${COLOR_PALETTE.map(c => {
          const isSelected = v.color === c;
          const borderCol = isSelected ? '#0f172a' : (c.toLowerCase() === '#ffffff' ? 'rgba(100,116,139,0.45)' : 'transparent');
          return `
            <button onclick="setVarmblixtColor('${c}')" class="w-7 h-7 rounded-full border-2 cursor-pointer transition transform hover:scale-110"
                    style="background:${c}; border-color:${borderCol}"></button>
          `;
        }).join('')}
      </div>
    </div>

    <!-- Carte Luminaire 3× KAJPLATS -->
    <div style="${kajStyle}" class="sub-card p-4 sm:p-5 flex flex-col justify-between gap-4">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-11 h-11 rounded-2xl bg-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
            <i data-lucide="lamp-ceiling" class="w-6 h-6"></i>
          </div>
          <div class="truncate">
            <div class="font-extrabold text-base truncate">3× KAJPLATS</div>
            <div class="text-xs text-amber-500 font-semibold">${activeBulbs}/3 allumées • ${avgBrightness}%</div>
          </div>
        </div>
        <button onclick="toggleAllKajplats()" class="w-12 h-7 rounded-full p-1 transition cursor-pointer shrink-0 ${groupOn ? 'bg-emerald-500' : 'bg-slate-400/50'}">
          <div class="w-5 h-5 rounded-full bg-white shadow transform transition ${groupOn ? 'translate-x-5' : 'translate-x-0'}"></div>
        </button>
      </div>

      <div class="grid grid-cols-3 gap-2">
        ${group.bulbs.map(b => `
          <button onclick="toggleSingleKajplats(${b.id})" class="py-2 px-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${b.on ? 'bg-amber-500/20 border-amber-400 text-main' : 'opacity-50 border-slate-400/30'}">
            Spot ${b.id}
          </button>
        `).join('')}
      </div>

      <div>
        <div class="flex justify-between text-xs text-subtle mb-1.5">
          <span>Luminosité rail</span>
          <span class="font-bold text-main">${avgBrightness}%</span>
        </div>
        <input type="range" min="5" max="100" value="${avgBrightness}" oninput="setKajplatsGroupBrightness(this.value)" class="touch-slider" />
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
    const activeBulbs = group.bulbs.filter(b => b.on).length;

    const isLightMode = document.documentElement.getAttribute('data-theme') !== 'dark';
    const isWhiteLight = isLightMode && String(v.color || '').toLowerCase() === '#ffffff';

    const lampBg = !v.on
      ? 'transparent'
      : isWhiteLight
        ? '#f1f5f9'
        : `${v.color}22`;

    const lampOuterBorder = !v.on
      ? '#94a3b8'
      : isWhiteLight
        ? '#64748b'
        : v.color;

    const lampInnerBorder = !v.on
      ? '#94a3b8'
      : isWhiteLight
        ? '#334155'
        : v.color;

    container.innerHTML = `
    <!-- PANNEAU DÉTAILLÉ VARMBLIXT -->
    <section class="glass-card p-6 space-y-5 ${dashboardState.rainAlert ? 'rain-alert-pulse border-sky-500' : ''}"
             style="${isWhiteLight ? 'border-color: rgba(100, 116, 139, 0.45);' : ''}">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3.5">
          <div class="w-14 h-14 rounded-full flex items-center justify-center border-2"
               style="background:${lampBg}; border-color:${lampOuterBorder}; ${isWhiteLight && v.on ? 'box-shadow: 0 0 0 3px rgba(148, 163, 184, 0.25);' : ''}">
            <div class="w-6 h-6 rounded-full border-4" style="border-color:${lampInnerBorder}"></div>
          </div>
          <div>
            <h2 class="text-xl font-extrabold">${v.name}</h2>
            <p class="text-xs text-subtle">${v.subtitle}</p>
          </div>
        </div>
        <button onclick="toggleVarmblixt()" class="w-14 h-8 rounded-full p-1 transition cursor-pointer ${v.on ? 'bg-emerald-500' : 'bg-slate-400/50'}">
          <div class="w-6 h-6 rounded-full bg-white shadow transform transition ${v.on ? 'translate-x-6' : 'translate-x-0'}"></div>
        </button>
      </div>

      <div class="sub-card p-4 space-y-4">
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
            ${COLOR_PALETTE.map(c => {
              const isSelected = v.color === c;
              const borderCol = isSelected
                ? '#3b82f6'
                : (c.toLowerCase() === '#ffffff' ? 'rgba(100, 116, 139, 0.55)' : 'rgba(148, 163, 184, 0.4)');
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
    <section class="glass-card p-6 space-y-5">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3.5">
          <div class="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500">
            <i data-lucide="lamp-ceiling" class="w-7 h-7"></i>
          </div>
          <div>
            <h2 class="text-xl font-extrabold">${group.name}</h2>
            <p class="text-xs text-subtle">${activeBulbs} sur 3 ampoules allumées</p>
          </div>
        </div>
        <button onclick="toggleAllKajplats()" class="w-14 h-8 rounded-full p-1 transition cursor-pointer ${activeBulbs > 0 ? 'bg-emerald-500' : 'bg-slate-400/50'}">
          <div class="w-6 h-6 rounded-full bg-white shadow transform transition ${activeBulbs > 0 ? 'translate-x-6' : 'translate-x-0'}"></div>
        </button>
      </div>

      <!-- Contrôle individuel des 3 ampoules -->
      <div class="space-y-3">
        ${group.bulbs.map(b => `
          <div class="sub-card p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <button onclick="toggleSingleKajplats(${b.id})" class="w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer border ${b.on ? 'bg-amber-500/20 border-amber-400 text-amber-500' : 'opacity-50 border-slate-400/40'}">
                <i data-lucide="lightbulb" class="w-4 h-4"></i>
              </button>
              <div>
                <div class="font-bold text-sm">${b.name}</div>
                <div class="text-[11px] text-subtle">${b.on ? `Allumée • ${b.brightness}%` : 'Éteinte'}</div>
              </div>
            </div>

            <div class="flex items-center gap-2 flex-1 max-w-[200px]">
              <input type="range" min="5" max="100" value="${b.brightness}" oninput="setSingleKajplatsBrightness(${b.id}, this.value)" class="touch-slider" />
              <span class="text-xs font-bold w-9 text-right">${b.brightness}%</span>
            </div>

            <div class="flex items-center gap-1.5">
              ${['#fde047', '#ffffff', '#ff6b00', '#38bdf8'].map(c => {
                const isSelected = b.color === c;
                const borderCol = isSelected
                  ? '#3b82f6'
                  : (c.toLowerCase() === '#ffffff' ? 'rgba(100, 116, 139, 0.55)' : 'rgba(148, 163, 184, 0.4)');
                return `
                  <button onclick="setSingleKajplatsColor(${b.id}, '${c}')" class="w-6 h-6 rounded-full border cursor-pointer"
                          style="background:${c}; border-color:${borderCol}"></button>
                `;
              }).join('')}
            </div>
          </div>
        `).join('')}
      </div>
    </section>
  `;

    renderIcons();
}

function refreshLightsUI() {
    renderLightsOverview();
    renderLightsDetailed();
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
        v.on = true; v.brightness = 100; v.color = '#ffffff';
        bulbs.forEach(b => { b.on = true; b.brightness = 100; b.color = '#ffffff'; });
    } else if (scene === 'varmblixt') {
        v.on = true; v.brightness = 85; v.color = '#ff6b00';
        bulbs.forEach(b => { b.on = false; });
    } else if (scene === 'cinema') {
        v.on = true; v.brightness = 30; v.color = '#a855f7';
        bulbs.forEach((b, idx) => { b.on = idx === 1; b.brightness = 20; b.color = '#38bdf8'; });
    } else if (scene === 'off') {
        v.on = false;
        bulbs.forEach(b => { b.on = false; });
    }
    refreshLightsUI();
}

function setSleepTimer(minutes) {
    dashboardState.sleepTimerMinutes = minutes;
    const label = document.getElementById('sleep-timer-status');
    if (label) {
        label.textContent = minutes > 0 ? `Dans ${minutes} min` : 'Inactif';
    }
}