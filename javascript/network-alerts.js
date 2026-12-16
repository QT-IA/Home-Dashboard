(function () {
    const STORAGE_RAIN_KEY = 'home_dashboard_rain_alert';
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
            if (/varmblixt/i.test(el.textContent || '')) {
                return el;
            }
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

        if (btn) {
            btn.setAttribute('aria-pressed', String(state.rainAlert));
            if (label) {
                label.textContent = state.rainAlert ? 'Alerte Pluie • Actif' : 'Alerte Pluie';
            }
        }

        if (state.rainAlert && state.hasRain) {
            flashVarmblixtFrameBlue();
        }
    }

    function setNetworkIconColor(isOnline) {
        const icon = document.getElementById('network-icon');
        if (!icon) return;
        icon.classList.remove('text-emerald-500', 'text-rose-500');
        icon.classList.add(isOnline ? 'text-emerald-500' : 'text-rose-500');
    }

    function renderNetworkBadge() {
        const badge = document.getElementById('network-badge');
        const title = document.getElementById('network-title');
        const sub = document.getElementById('network-sub');

        if (!badge || !title || !sub) return;

        if (typeof dashboardState !== 'undefined') {
            dashboardState.networkOnline = state.online;
        }

        if (!state.online) {
            title.textContent = 'Hors connexion';
            sub.textContent = 'Aucune connexion détectée';
            badge.className =
                'px-4 py-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-3 transition-colors duration-200';
            setNetworkIconColor(false);
            return;
        }

        const pingText = state.pingMs !== null ? `${state.pingMs} ms` : 'mesure...';
        title.textContent = `${NETWORK_LABEL} • Actif`;
        sub.textContent = `Ping : ${pingText}`;
        badge.className =
            'theme-pill px-4 py-2.5 rounded-2xl text-xs flex items-center gap-3 transition-colors duration-200';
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
    }function renderNetworkBadge() {
        const badge = document.getElementById('network-badge');
        const title = document.getElementById('network-title');
        const sub = document.getElementById('network-sub');

        if (!badge || !title || !sub) return;

        if (typeof dashboardState !== 'undefined') {
            dashboardState.networkOnline = state.online;
        }

        if (!state.online) {
            title.textContent = 'Hors connexion';
            sub.textContent = 'Aucune connexion détectée';
            badge.className =
                'px-4 py-2.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-3 transition-colors duration-200';
            setNetworkIconColor(false);
            return;
        }

        const pingText = state.pingMs !== null ? `${state.pingMs} ms` : 'mesure...';
        title.textContent = `${NETWORK_LABEL} • Actif`;
        sub.textContent = `Ping : ${pingText}`;
        badge.className =
            'theme-pill px-4 py-2.5 rounded-2xl text-xs flex items-center gap-3 transition-colors duration-200';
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

    window.triggerRainAlert = function (forceValue) {
        state.rainAlert = typeof forceValue === 'boolean' ? forceValue : !state.rainAlert;
        localStorage.setItem(STORAGE_RAIN_KEY, String(state.rainAlert));
        renderRainAlert();
    };

    window.setRainDetected = function (isRaining) {
        state.hasRain = Boolean(isRaining);
        if (state.rainAlert && state.hasRain) {
            flashVarmblixtFrameBlue();
        }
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
    });

    window.addEventListener('online', checkRealNetwork);
    window.addEventListener('offline', () => {
        state.online = false;
        state.pingMs = null;
        renderNetworkBadge();
    });
})();