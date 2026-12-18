function ensureWifiModal() {
    let modal = document.getElementById('wifi-qr-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'wifi-qr-modal';
    modal.className = 'fixed inset-0 z-50 hidden items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm';
    modal.innerHTML = `
        <div class="glass-card w-full max-w-sm p-6 space-y-4 relative" role="dialog" aria-modal="true" aria-labelledby="wifi-qr-title">
            <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5">
                    <div class="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center">
                        <i data-lucide="qr-code" class="w-5 h-5"></i>
                    </div>
                    <div>
                        <h3 id="wifi-qr-title" class="font-extrabold text-base">Connexion Wi-Fi</h3>
                        <p class="text-[11px] text-subtle">Scanner avec l'appareil photo</p>
                    </div>
                </div>
                <button type="button" id="wifi-qr-close" class="theme-pill p-2 rounded-xl cursor-pointer" aria-label="Fermer">
                    <i data-lucide="x" class="w-4 h-4"></i>
                </button>
            </div>

            <div class="flex flex-col items-center justify-center p-4 rounded-2xl bg-white text-slate-900">
                <div id="wifi-qr-target" class="w-48 h-48 flex items-center justify-center"></div>
                <div id="wifi-qr-ssid-label" class="mt-3 font-extrabold text-sm"></div>
                <div id="wifi-qr-payload-label" class="mt-1 text-[10px] font-mono text-slate-500 break-all text-center"></div>
            </div>

            <details class="sub-card p-3 text-xs">
                <summary class="font-bold cursor-pointer">Configurer le réseau (local)</summary>
                <form id="wifi-qr-form" class="mt-3 space-y-2.5">
                    <input name="ssid" type="text" placeholder="Nom du réseau (SSID)" class="w-full px-3 py-2 rounded-xl bg-transparent border border-slate-300/40" required />
                    <input name="password" type="password" placeholder="Mot de passe" class="w-full px-3 py-2 rounded-xl bg-transparent border border-slate-300/40" />
                    <select name="security" class="w-full px-3 py-2 rounded-xl bg-transparent border border-slate-300/40">
                        <option value="WPA">WPA / WPA2 / WPA3</option>
                        <option value="WEP">WEP</option>
                        <option value="nopass">Sans mot de passe</option>
                    </select>
                    <label class="flex items-center gap-2 cursor-pointer">
                        <input name="hidden" type="checkbox" />
                        <span>Réseau masqué</span>
                    </label>
                    <button type="submit" class="w-full py-2 rounded-xl bg-sky-500 text-white font-bold cursor-pointer">
                        Enregistrer & mettre à jour
                    </button>
                </form>
            </details>
        </div>
    `;

    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeWifiQrModal();
    });
    modal.querySelector('#wifi-qr-close').addEventListener('click', closeWifiQrModal);
    modal.querySelector('#wifi-qr-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const nextCfg = {
            ssid: String(fd.get('ssid') || '').trim(),
            password: String(fd.get('password') || ''),
            security: String(fd.get('security') || 'WPA'),
            hidden: fd.get('hidden') === 'on'
        };
        localStorage.setItem(WIFI_CONFIG_KEY, JSON.stringify(nextCfg));
        localStorage.setItem('home_dashboard_net_name', nextCfg.ssid || 'WI-FI');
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
    const payloadLabel = document.getElementById('wifi-qr-payload-label');
    const form = document.getElementById('wifi-qr-form');

    if (ssidLabel) ssidLabel.textContent = cfg.ssid;
    if (payloadLabel) payloadLabel.textContent = payload;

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
            width: 192,
            height: 192,
            correctLevel: window.QRCode.CorrectLevel?.M
        });
    } else {
        target.innerHTML = `<p class="text-xs text-slate-600 text-center">Ajoute <code>qrcode.min.js</code> pour afficher l'image du QR code.<br><span class="font-mono">${payload}</span></p>`;
    }
}

window.openWifiQrModal = function () {
    const modal = ensureWifiModal();
    renderWifiQrContent();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (window.lucide?.createIcons) window.lucide.createIcons();
};

function closeWifiQrModal() {
    const modal = document.getElementById('wifi-qr-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}