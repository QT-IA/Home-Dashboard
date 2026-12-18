(function () {
    const STORAGE_RAIN_KEY = 'home_dashboard_rain_alert';
    const WIFI_CONFIG_KEY = 'home_dashboard_wifi_qr_config';
    const NETWORK_LABEL = localStorage.getItem('home_dashboard_net_name') || 'WI-FI';

    const state = {
        rainAlert: localStorage.getItem(STORAGE_RAIN_KEY) === 'true',
        hasRain: false,
        pingMs: null,
        online: navigator.onLine,
        isFlashingFrame: false
    };

    function findVarmblixtFrame() {
        const direct = document.querySelector('#varmblixt-card, [data-lamp="varmblixt"], [data-light="varmblixt"]');
        if (direct) return direct;

        const candidates = document.querySelectorAll('.glass-card, .sub-card, article, section');
        for (const el of candidates) {
            if (/varmblixt/i.test(el.textContent || '')) return el;
        }
        return null;
    }

    function flashVarmblixtFrameBlue() {
        if (!state.rainAlert || !state.hasRain || state.isFlashingFrame) return;
        const frame = findVarmblixtFrame();
        if (!frame) return;

        state.isFlashingFrame = true;
        frame.classList.remove('varmblixt-rain-flash');
        void frame.offsetWidth;
        frame.classList.add('varmblixt-rain-flash');

        setTimeout(() => {
            frame.classList.remove('varmblixt-rain-flash');
            state.isFlashingFrame = false;
        }, 2800);
    }

    function renderRainAlert() {
        const btn = document.getElementById('btn-rain-alert');
        const label = document.getElementById('rain-alert-label');
        if (btn) btn.setAttribute('aria-pressed', String(state.rainAlert));
        if (label) label.textContent = state.rainAlert ? 'Alerte Pluie • Actif' : 'Alerte Pluie';
        if (state.rainAlert && state.hasRain) flashVarmblixtFrameBlue();
    }

    function setNetworkIconColor(isOnline) {
        const icon = document.getElementById('network-icon');
        if (!icon) return;
        icon.classList.remove('text-emerald-500', 'text-rose-500');
        icon.classList.add(isOnline ? 'text-emerald-500' : 'text-rose-500');
    }

    function getWifiConfig() {
        try {
            const raw = localStorage.getItem(WIFI_CONFIG_KEY);
            const parsed = raw ? JSON.parse(raw) : {};
            return {
                ssid: parsed.ssid || localStorage.getItem('home_dashboard_net_name') || 'MonWiFi',
                password: parsed.password || '',
                security: parsed.security || 'WPA',
                hidden: Boolean(parsed.hidden)
            };
        } catch (_) {
            return { ssid: 'MonWiFi', password: '', security: 'WPA', hidden: false };
        }
    }

    function escapeWifiField(value) {
        return String(value || '').replace(/([\\;,:"])/g, '\\$1');
    }

    function buildWifiQrPayload(cfg) {
        const type = cfg.security === 'nopass' ? 'nopass' : cfg.security;
        const ssid = escapeWifiField(cfg.ssid);
        const pass = type === 'nopass' ? '' : escapeWifiField(cfg.password);
        const hidden = cfg.hidden ? 'true' : 'false';
        return `WIFI:T:${type};S:${ssid};P:${pass};H:${hidden};;`;
    }

    function renderNetworkBadge() {
        const badge = document.getElementById('network-badge');
        const title = document.getElementById('network-title');
        const sub = document.getElementById('network-sub');
        if (!badge || !title || !sub) return;

        if (typeof dashboardState !== 'undefined') dashboardState.networkOnline = state.online;
        const activeLabel = getWifiConfig().ssid || NETWORK_LABEL;

        if (!state.online) {
            title.textContent = 'Hors connexion';
            sub.textContent = 'Aucune connexion détectée';
            badge.className = 'px-4 py-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-3 transition-colors duration-200 cursor-pointer text-left';
            setNetworkIconColor(false);
            return;
        }

        const pingText = state.pingMs !== null ? `${state.pingMs} ms` : 'mesure...';
        title.textContent = `${activeLabel} • Actif`;
        sub.textContent = `Ping : ${pingText}`;
        badge.className = 'theme-pill px-4 py-2.5 rounded-2xl text-xs flex items-center gap-3 transition-colors duration-200 cursor-pointer text-left';
        setNetworkIconColor(true);
    }

    async function checkRealNetwork() {
        if (!navigator.onLine) {
            state.online = false;
            state.pingMs = null;
            renderNetworkBadge();
            return;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const start = performance.now();

        try {
            await fetch(`https://1.1.1.1/cdn-cgi/trace?t=${Date.now()}`, {
                method: 'GET',
                cache: 'no-store',
                mode: 'no-cors',
                signal: controller.signal
            });
            state.pingMs = Math.max(1, Math.round(performance.now() - start));
            state.online = true;
        } catch (_) {
            state.online = false;
            state.pingMs = null;
        } finally {
            clearTimeout(timer);
            renderNetworkBadge();
        }
    }

    function ensureWifiModal() {
        let modal = document.getElementById('wifi-qr-modal');
        if (modal) return modal;

        modal = document.createElement('div');
        modal.id = 'wifi-qr-modal';
        modal.className = 'fixed inset-0 z-50 hidden items-center justify-center p-4 bg-slate-950/55 backdrop-blur-sm';
        modal.innerHTML = `
            <div class="glass-card w-[min(90vw,360px)] h-[min(90vw,360px)] p-5 flex flex-col justify-between gap-3 relative overflow-hidden"
                 style="border-color: var(--edit-accent-border, rgba(14,165,233,0.45));"
                 role="dialog" aria-modal="true" aria-labelledby="wifi-qr-title">
                <div class="flex items-center justify-between gap-2 shrink-0">
                    <div class="flex items-center gap-2 min-w-0">
                        <div class="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                             style="background: var(--edit-accent-soft, rgba(14,165,233,0.14)); color: var(--edit-accent, #0284c7);">
                            <i data-lucide="qr-code" class="w-4 h-4"></i>
                        </div>
                        <div class="min-w-0">
                            <h3 id="wifi-qr-title" class="font-extrabold text-xs sm:text-sm truncate">Wi-Fi QR</h3>
                            <p id="wifi-qr-ssid-label" class="text-[11px] text-subtle truncate"></p>
                        </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" id="wifi-qr-config-toggle" class="theme-pill px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer">
                            Configuration
                        </button>
                        <button type="button" id="wifi-qr-close" class="theme-pill p-1.5 rounded-xl cursor-pointer" aria-label="Fermer">
                            <i data-lucide="x" class="w-4 h-4"></i>
                        </button>
                    </div>
                </div>

                <div id="wifi-qr-qr-view" class="flex-1 min-h-0 flex flex-col items-center justify-center gap-2">
                    <div class="p-2.5 rounded-2xl sub-card flex items-center justify-center"
                         style="border-color: var(--edit-accent-border, rgba(14,165,233,0.35));">
                        <div id="wifi-qr-target" class="w-36 h-36 flex items-center justify-center"></div>
                    </div>
                    <div id="wifi-qr-warn" class="text-[10px] font-semibold text-amber-600 dark:text-amber-400 text-center"></div>
                </div>

                <form id="wifi-qr-form" class="hidden flex-1 min-h-0 overflow-y-auto space-y-2 text-xs pr-0.5">
                    <input name="ssid" type="text" placeholder="SSID" class="w-full px-3 py-1.5 rounded-xl sub-card" required />
                    <input name="password" type="password" placeholder="Mot de passe" class="w-full px-3 py-1.5 rounded-xl sub-card" />
                    <select name="security" class="w-full px-3 py-1.5 rounded-xl sub-card">
                        <option value="WPA">WPA / WPA2 / WPA3</option>
                        <option value="WEP">WEP</option>
                        <option value="nopass">Sans mot de passe</option>
                    </select>
                    <label class="flex items-center gap-2 cursor-pointer">
                        <input name="hidden" type="checkbox" />
                        <span>Réseau masqué</span>
                    </label>
                    <button type="submit" class="w-full py-1.5 rounded-xl text-white font-bold cursor-pointer"
                            style="background: var(--edit-accent, #0284c7);">
                        Enregistrer
                    </button>
                </form>
            </div>
        `;

        document.body.appendChild(modal);

        const qrView = modal.querySelector('#wifi-qr-qr-view');
        const form = modal.querySelector('#wifi-qr-form');
        const toggleBtn = modal.querySelector('#wifi-qr-config-toggle');

        toggleBtn.addEventListener('click', () => {
            const editing = form.classList.toggle('hidden') === false;
            qrView.classList.toggle('hidden', editing);
            toggleBtn.textContent = editing ? 'QR' : 'Configuration';
        });

        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeWifiQrModal();
        });
        modal.querySelector('#wifi-qr-close').addEventListener('click', closeWifiQrModal);

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const fd = new FormData(form);
            const nextCfg = {
                ssid: String(fd.get('ssid') || '').trim(),
                password: String(fd.get('password') || ''),
                security: String(fd.get('security') || 'WPA'),
                hidden: fd.get('hidden') === 'on'
            };
            localStorage.setItem(WIFI_CONFIG_KEY, JSON.stringify(nextCfg));
            localStorage.setItem('home_dashboard_net_name', nextCfg.ssid || 'WI-FI');
            form.classList.add('hidden');
            qrView.classList.remove('hidden');
            toggleBtn.textContent = 'Config';
            renderWifiQrContent();
            renderNetworkBadge();
        });

        return modal;
    }

    function renderWifiQrContent() {
        const cfg = getWifiConfig();
        const payload = buildWifiQrPayload(cfg);
        const target = document.getElementById('wifi-qr-target');
        const ssidLabel = document.getElementById('wifi-qr-ssid-label');
        const warnEl = document.getElementById('wifi-qr-warn');
        const form = document.getElementById('wifi-qr-form');
        const accent = getComputedStyle(document.documentElement).getPropertyValue('--edit-accent').trim() || '#0284c7';
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

        if (ssidLabel) ssidLabel.textContent = cfg.ssid;
        if (warnEl) {
            warnEl.textContent = (cfg.security !== 'nopass' && !cfg.password)
                ? 'Mot de passe vide : clique Config pour le saisir.'
                : '';
        }
        if (form) {
            form.elements.ssid.value = cfg.ssid;
            form.elements.password.value = cfg.password;
            form.elements.security.value = cfg.security;
            form.elements.hidden.checked = cfg.hidden;
        }
        if (!target) return;
        target.innerHTML = '';

        if (typeof window.QRCode === 'function') {
            new window.QRCode(target, {
                text: payload,
                width: 144,
                height: 144,
                colorDark: isDark ? '#f8fafc' : accent,
                colorLight: isDark ? '#0f172a' : '#ffffff',
                correctLevel: window.QRCode.CorrectLevel?.M
            });
        } else {
            target.innerHTML = `<p class="text-[10px] font-mono break-all text-center text-subtle">${payload}</p>`;
        }
    }

    function closeWifiQrModal() {
        const modal = document.getElementById('wifi-qr-modal');
        if (!modal) return;
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }

    window.openWifiQrModal = function () {
        const modal = ensureWifiModal();
        renderWifiQrContent();
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        if (window.lucide?.createIcons) window.lucide.createIcons();
    };

    window.triggerRainAlert = function (forceValue) {
        state.rainAlert = typeof forceValue === 'boolean' ? forceValue : !state.rainAlert;
        localStorage.setItem(STORAGE_RAIN_KEY, String(state.rainAlert));
        renderRainAlert();
    };

    window.setRainDetected = function (isRaining) {
        state.hasRain = Boolean(isRaining);
        if (state.rainAlert && state.hasRain) flashVarmblixtFrameBlue();
    };

    window.evaluateRainFromWeather = function (weatherPayload) {
        if (!weatherPayload || typeof weatherPayload !== 'object') return;
        const now = Date.now();
        const fifteenMinMs = 15 * 60 * 1000;
        const currentRain = Number(weatherPayload.current?.rain ?? 0) > 0;
        const currentPrecip = Number(weatherPayload.current?.precipitation ?? 0) > 0;
        const rainCodes = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
        const currentCodeRain = rainCodes.has(Number(weatherPayload.current?.weather_code));

        let rainIn15Min = false;
        const m15 = weatherPayload.minutely_15;
        if (m15 && Array.isArray(m15.time)) {
            for (let i = 0; i < m15.time.length; i++) {
                const t = new Date(m15.time[i]).getTime();
                if (Number.isNaN(t)) continue;
                if (t >= now && t <= now + fifteenMinMs) {
                    const p = Number(m15.precipitation?.[i] ?? m15.rain?.[i] ?? 0);
                    if (p > 0) {
                        rainIn15Min = true;
                        break;
                    }
                }
            }
        }
        window.setRainDetected(Boolean(currentRain || currentPrecip || currentCodeRain || rainIn15Min));
    };

    document.addEventListener('DOMContentLoaded', () => {
        renderRainAlert();
        checkRealNetwork();
        setInterval(checkRealNetwork, 10000);
        const badge = document.getElementById('network-badge');
        if (badge && !badge.hasAttribute('onclick')) {
            badge.addEventListener('click', () => window.openWifiQrModal());
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeWifiQrModal();
    });

    window.addEventListener('online', checkRealNetwork);
    window.addEventListener('offline', () => {
        state.online = false;
        state.pingMs = null;
        renderNetworkBadge();
    });
})();