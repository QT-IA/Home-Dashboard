const DEEZER_API_BASE = 'http://127.0.0.1:5003/api/deezer';
const MUSIC_APP_STORAGE_KEY = 'home_dashboard_music_app';
const SOUNDCLOUD_URL_STORAGE_KEY = 'home_dashboard_soundcloud_url';
const DEFAULT_SOUNDCLOUD_LIKES_URL = 'https://soundcloud.com/quentin-tajchner/likes';
const DEFAULT_DEEZER_LIKES_URL = 'https://www.deezer.com/fr/library/loved';

let _musicAudio = null;
let _eqCtx = null;
let _eqBass = null;
let _eqTreble = null;
let _eqConnected = false;

function getSavedMusicApp() {
    try {
        const saved = localStorage.getItem(MUSIC_APP_STORAGE_KEY);
        if (saved === 'soundcloud' || saved === 'deezer') {
            return saved;
        }
    } catch (e) { }
    return 'deezer';
}

function saveMusicApp(app) {
    if (app !== 'deezer' && app !== 'soundcloud') return;
    try {
        localStorage.setItem(MUSIC_APP_STORAGE_KEY, app);
    } catch (e) { }
}

function getSavedSoundCloudUrl() {
    try {
        const saved = localStorage.getItem(SOUNDCLOUD_URL_STORAGE_KEY);
        return saved && saved.trim() ? saved.trim() : DEFAULT_SOUNDCLOUD_LIKES_URL;
    } catch (e) {
        return DEFAULT_SOUNDCLOUD_LIKES_URL;
    }
}

function saveSoundCloudUrl(url) {
    try {
        const clean = String(url || '').trim() || DEFAULT_SOUNDCLOUD_LIKES_URL;
        localStorage.setItem(SOUNDCLOUD_URL_STORAGE_KEY, clean);
    } catch (e) { }
}

function formatSeconds(sec) {
    const total = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(total / 60);
    const s = String(total % 60).padStart(2, '0');
    return `${m}:${s}`;
}

function stopDeezerAudio() {
    if (_musicAudio && !_musicAudio.paused) {
        _musicAudio.pause();
    }
    if (dashboardState?.music) {
        dashboardState.music.isPlaying = false;
    }
}

function stopSoundCloudWidget() {
    const scEmbed = document.getElementById('soundcloud-embed-container');
    if (scEmbed && dashboardState?.music?.activeApp !== 'soundcloud') {
        scEmbed.innerHTML = '';
    }
}

function getMusicAudioPlayer() {
    if (!_musicAudio) {
        _musicAudio = new Audio();
        const vol = typeof dashboardState?.music?.volume === 'number' ? dashboardState.music.volume : 65;
        _musicAudio.volume = Math.min(1, Math.max(0, vol / 100));

        _musicAudio.addEventListener('timeupdate', () => {
            if (!dashboardState?.music || dashboardState.music.activeApp !== 'deezer') return;
            dashboardState.music.elapsedSec = _musicAudio.currentTime || 0;
            dashboardState.music.durationSec =
                _musicAudio.duration && !Number.isNaN(_musicAudio.duration)
                    ? _musicAudio.duration
                    : (dashboardState.music.currentTracks?.deezer?.duration || 30);
            updateMusicProgressDomOnly();
        });

        _musicAudio.addEventListener('ended', () => {
            if (!dashboardState?.music) return;
            dashboardState.music.elapsedSec = 0;

            if (dashboardState.music.activeApp === 'deezer' && Array.isArray(dashboardState.music.queues?.deezer) && dashboardState.music.queues.deezer.length > 0) {
                nextTrack();
            } else {
                dashboardState.music.isPlaying = false;
                renderMusicUI();
            }
        });
    }
    return _musicAudio;
}

function updateMusicProgressDomOnly() {
    const m = dashboardState?.music;
    if (!m) return;
    const isDeezer = m.activeApp === 'deezer';
    const curTrack = isDeezer ? m.currentTracks?.deezer : m.currentTracks?.soundcloud;
    const dur = isDeezer ? (m.durationSec || curTrack?.duration || 30) : 30;
    const cur = isDeezer ? Math.min(dur, m.elapsedSec || 0) : 0;
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;

    const bar = document.getElementById('music-progress-bar');
    const elapsedEl = document.getElementById('music-elapsed');
    const durationEl = document.getElementById('music-duration');

    if (bar) bar.style.width = `${pct}%`;
    if (elapsedEl) elapsedEl.textContent = formatSeconds(cur);
    if (durationEl) durationEl.textContent = formatSeconds(dur);
}

function ensureMusicState() {
    if (!dashboardState.music) {
        dashboardState.music = {};
    }
    dashboardState.music.activeApp = getSavedMusicApp();

    if (!dashboardState.music.connected) {
        dashboardState.music.connected = { deezer: false, soundcloud: false };
    }
    if (!dashboardState.music.queues || typeof dashboardState.music.queues !== 'object') {
        dashboardState.music.queues = { deezer: [], soundcloud: [] };
    }
    if (!Array.isArray(dashboardState.music.queues.deezer)) {
        dashboardState.music.queues.deezer = [];
    }
    if (!Array.isArray(dashboardState.music.queues.soundcloud)) {
        dashboardState.music.queues.soundcloud = [];
    }
    if (!dashboardState.music.history || typeof dashboardState.music.history !== 'object') {
        dashboardState.music.history = { deezer: [], soundcloud: [] };
    }
    if (!Array.isArray(dashboardState.music.history.deezer)) {
        dashboardState.music.history.deezer = [];
    }
    if (!Array.isArray(dashboardState.music.history.soundcloud)) {
        dashboardState.music.history.soundcloud = [];
    }
    if (!dashboardState.music.currentTracks || typeof dashboardState.music.currentTracks !== 'object') {
        dashboardState.music.currentTracks = { deezer: null, soundcloud: null };
    }
    if (typeof dashboardState.music.volume !== 'number') {
        dashboardState.music.volume = 65;
    }
    if (dashboardState.music.eqPreset === undefined) {
        dashboardState.music.eqPreset = null;
    }
    if (!dashboardState.music.soundcloudUrl) {
        dashboardState.music.soundcloudUrl = getSavedSoundCloudUrl();
    }
}

function recordPlayedTrack(app, track) {
    if (!track || (app !== 'deezer' && app !== 'soundcloud')) return;
    ensureMusicState();
    const list = dashboardState.music.history[app];
    const filtered = list.filter((t) => String(t.id) !== String(track.id));
    dashboardState.music.history[app] = [track, ...filtered];
}

function switchMusicApp(app) {
    if (app !== 'deezer' && app !== 'soundcloud') return;
    ensureMusicState();

    stopDeezerAudio();
    dashboardState.music.activeApp = app;
    dashboardState.music.isPlaying = false;
    dashboardState.music.elapsedSec = 0;
    dashboardState.music.error = '';
    saveMusicApp(app);

    if (app !== 'soundcloud') {
        stopSoundCloudWidget();
    }

    if (typeof renderMacOSDock === 'function') {
        renderMacOSDock();
    }
    renderMusicUI();

    if (app === 'deezer') {
        loadDeezerFavorites(false);
    } else if (app === 'soundcloud') {
        loadSoundCloudPublicUrl(dashboardState.music.soundcloudUrl || DEFAULT_SOUNDCLOUD_LIKES_URL);
    }
}

function switchMusicSource(app) {
    switchMusicApp(app);
}

async function loadDeezerFavorites(autoPlayFirst = false) {
    ensureMusicState();
    if (dashboardState.networkOnline === false) return;

    dashboardState.music.loading = true;
    dashboardState.music.error = '';
    renderMusicUI();

    try {
        const res = await fetch(`${DEEZER_API_BASE}/favorites`);
        const data = await res.json();

        dashboardState.music.connected.deezer = Boolean(data.authenticated);
        dashboardState.music.playlistName = data.playlist_name || 'Coups de cœur Deezer';

        if (Array.isArray(data.tracks) && data.tracks.length > 0) {
            dashboardState.music.queues.deezer = data.tracks;
            if (!dashboardState.music.currentTracks.deezer) {
                dashboardState.music.currentTracks.deezer = data.tracks[0];
            }
            dashboardState.music.durationSec = dashboardState.music.currentTracks.deezer.duration || 30;
            dashboardState.music.elapsedSec = 0;
            if (autoPlayFirst && data.tracks[0].preview) {
                playTrackAtIndex(0);
                return;
            }
        } else {
            dashboardState.music.error = data.error || 'Aucun titre trouvé dans les coups de cœur Deezer.';
        }
    } catch (err) {
        dashboardState.music.connected.deezer = false;
        dashboardState.music.error = 'Service Python Deezer hors ligne (port 5003)';
    } finally {
        dashboardState.music.loading = false;
        renderMusicUI();
    }
}

async function loadSoundCloudPublicUrl(rawUrl) {
    const cleanUrl = String(rawUrl || '').trim() || DEFAULT_SOUNDCLOUD_LIKES_URL;

    ensureMusicState();
    stopDeezerAudio();

    dashboardState.music.soundcloudUrl = cleanUrl;
    saveSoundCloudUrl(cleanUrl);
    dashboardState.music.loading = true;
    dashboardState.music.error = '';
    renderMusicUI();

    try {
        const endpoint =
            `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(cleanUrl)}` +
            `&color=f97316&auto_play=false`;
        const res = await fetch(endpoint);
        if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        const scItem = {
            id: `sc-${cleanUrl}`,
            title: data.title || 'Likes SoundCloud',
            artist: data.author_name || 'Quentin Tajchner',
            cover: data.thumbnail_url || '',
            html: data.html || ''
        };
        dashboardState.music.soundcloudEmbed = scItem;
        dashboardState.music.currentTracks.soundcloud = scItem;
        dashboardState.music.queues.soundcloud = [scItem];
        dashboardState.music.connected.soundcloud = true;
        recordPlayedTrack('soundcloud', scItem);
    } catch (err) {
        dashboardState.music.error = "Impossible de charger ce lien SoundCloud (vérifiez qu'il est public).";
    } finally {
        dashboardState.music.loading = false;
        renderMusicUI();
    }
}

function playTrackAtIndex(index) {
    ensureMusicState();
    if (dashboardState.music.activeApp !== 'deezer') {
        switchMusicApp('deezer');
    }

    const queue = dashboardState.music.queues.deezer;
    const track = queue[index];
    if (!track) return;

    stopSoundCloudWidget();
    dashboardState.music.currentTracks.deezer = track;
    dashboardState.music.elapsedSec = 0;
    dashboardState.music.durationSec = track.duration || 30;
    recordPlayedTrack('deezer', track);

    const audio = getMusicAudioPlayer();
    if (!track.preview) {
        dashboardState.music.isPlaying = false;
        renderMusicUI();
        return;
    }

    audio.src = track.preview;
    audio.play()
        .then(() => {
            dashboardState.music.isPlaying = true;
            renderMusicUI();
        })
        .catch(() => {
            dashboardState.music.isPlaying = false;
            renderMusicUI();
        });
}

function togglePlayPause() {
    ensureMusicState();
    const m = dashboardState.music;

    if (m.activeApp === 'soundcloud') {
        stopDeezerAudio();
        if (!m.soundcloudEmbed) {
            loadSoundCloudPublicUrl(m.soundcloudUrl || DEFAULT_SOUNDCLOUD_LIKES_URL);
        }
        return;
    }

    stopSoundCloudWidget();

    if (!Array.isArray(m.queues.deezer) || m.queues.deezer.length === 0) {
        loadDeezerFavorites(true);
        return;
    }

    const audio = getMusicAudioPlayer();
    if (m.isPlaying) {
        audio.pause();
        m.isPlaying = false;
        renderMusicUI();
        return;
    }

    const track = m.currentTracks.deezer || m.queues.deezer[0];
    if (!track) return;
    m.currentTracks.deezer = track;
    recordPlayedTrack('deezer', track);

    if (!track.preview) {
        m.isPlaying = false;
        renderMusicUI();
        return;
    }

    if (audio.src !== track.preview) {
        audio.src = track.preview;
    }
    audio.play()
        .then(() => {
            m.isPlaying = true;
            renderMusicUI();
        })
        .catch(() => {
            m.isPlaying = false;
            renderMusicUI();
        });
}

function toggleShuffle() {
    ensureMusicState();
    dashboardState.music.shuffle = !dashboardState.music.shuffle;
    const btn = document.getElementById('btn-shuffle');
    const activeApp = getSavedMusicApp();
    const activeHex = activeApp === 'deezer' ? '#7c3aed' : '#f97316';

    if (btn) {
        const on = Boolean(dashboardState.music.shuffle);
        btn.style.backgroundColor = on ? activeHex : '';
        btn.style.color = on ? '#ffffff' : '';
        btn.style.borderColor = on ? activeHex : '';
    }
}

function nextTrack() {
    ensureMusicState();
    if (dashboardState.music.activeApp !== 'deezer') return;
    const queue = dashboardState.music.queues.deezer;
    if (!queue.length) return;

    if (dashboardState.music.shuffle && queue.length > 1) {
        const curIdx = queue.findIndex((t) => t.id === dashboardState.music.currentTracks.deezer?.id);
        let randIdx = Math.floor(Math.random() * queue.length);
        if (randIdx === curIdx) {
            randIdx = (curIdx + 1) % queue.length;
        }
        playTrackAtIndex(randIdx);
        return;
    }

    const curIdx = queue.findIndex((t) => t.id === dashboardState.music.currentTracks.deezer?.id);
    const nextIdx = curIdx >= 0 ? (curIdx + 1) % queue.length : 0;
    playTrackAtIndex(nextIdx);
}

function prevTrack() {
    ensureMusicState();
    if (dashboardState.music.activeApp !== 'deezer') return;
    const queue = dashboardState.music.queues.deezer;
    if (!queue.length) return;
    const curIdx = queue.findIndex((t) => t.id === dashboardState.music.currentTracks.deezer?.id);
    const prevIdx = curIdx > 0 ? curIdx - 1 : queue.length - 1;
    playTrackAtIndex(prevIdx);
}

function setVolume(val) {
    ensureMusicState();
    const num = Math.min(100, Math.max(0, Number(val) || 0));
    dashboardState.music.volume = num;
    const audio = getMusicAudioPlayer();
    audio.volume = num / 100;
    const label = document.getElementById('music-volume-label');
    if (label) label.textContent = `${num}%`;
}

function seekTrack(event) {
    const barBg = event?.currentTarget;
    if (!barBg || !_musicAudio || !_musicAudio.duration || dashboardState.music?.activeApp !== 'deezer') return;
    const rect = barBg.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    _musicAudio.currentTime = ratio * _musicAudio.duration;
    dashboardState.music.elapsedSec = _musicAudio.currentTime;
    updateMusicProgressDomOnly();
}

function applyAppThemeColors(activeApp) {
    const isDeezer = activeApp === 'deezer';
    const accentHex = isDeezer ? '#7c3aed' : '#f97316';
    const currentTrack = isDeezer
        ? dashboardState.music?.currentTracks?.deezer
        : dashboardState.music?.currentTracks?.soundcloud;

    const badgeIcon = document.getElementById('music-badge-icon');
    if (badgeIcon) {
        badgeIcon.className = isDeezer
            ? 'w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-600 dark:text-violet-400 shrink-0'
            : 'w-12 h-12 rounded-2xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-500 shrink-0';
    }

    const queueIcon = document.getElementById('queue-icon');
    if (queueIcon) {
        queueIcon.className = isDeezer
            ? 'w-4 h-4 text-violet-600 dark:text-violet-400'
            : 'w-4 h-4 text-orange-500';
        queueIcon.style.color = accentHex;
    }

    const eqIcon = document.getElementById('eq-icon');
    if (eqIcon) {
        eqIcon.className = isDeezer
            ? 'w-3.5 h-3.5 text-violet-600 dark:text-violet-400'
            : 'w-3.5 h-3.5 text-orange-500';
        eqIcon.style.color = accentHex;
    }

    const cover = document.getElementById('music-cover');
    if (cover) {
        if (currentTrack && currentTrack.cover) {
            cover.className = 'w-28 h-28 sm:w-32 sm:h-32 rounded-3xl overflow-hidden shadow-lg shrink-0 relative';
            cover.innerHTML = `<img src="${currentTrack.cover}" alt="${currentTrack.title}" class="w-full h-full object-cover">`;
        } else {
            cover.className = isDeezer
                ? 'w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-gradient-to-br from-violet-500 via-purple-600 to-fuchsia-600 flex items-center justify-center text-white shadow-lg shrink-0'
                : 'w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 flex items-center justify-center text-white shadow-lg shrink-0';
            cover.innerHTML = `<i data-lucide="disc-3" class="w-12 h-12"></i>`;
        }
    }

    const progressBar = document.getElementById('music-progress-bar');
    if (progressBar) {
        progressBar.style.backgroundColor = accentHex;
    }

    const playBtn = document.getElementById('btn-play-pause');
    if (playBtn) {
        playBtn.style.backgroundColor = accentHex;
    }

    const pill = document.getElementById('music-platform-pill');
    if (pill) {
        pill.textContent = isDeezer ? 'Deezer' : 'SoundCloud';
        pill.className = isDeezer
            ? 'inline-block px-3 py-1 rounded-full text-xs font-bold bg-violet-500/15 text-violet-600 dark:text-violet-400 mb-2'
            : 'inline-block px-3 py-1 rounded-full text-xs font-bold bg-orange-500/15 text-orange-500 mb-2';
    }

    const tabDeezer = document.getElementById('tab-music-deezer') || document.getElementById('btn-src-deezer');
    const tabSc = document.getElementById('tab-music-soundcloud') || document.getElementById('btn-src-soundcloud');

    if (tabDeezer && tabSc) {
        if (isDeezer) {
            tabDeezer.style.backgroundColor = '#7c3aed';
            tabDeezer.style.color = '#ffffff';
            tabSc.style.backgroundColor = 'transparent';
            tabSc.style.color = '';
        } else {
            tabSc.style.backgroundColor = '#f97316';
            tabSc.style.color = '#ffffff';
            tabDeezer.style.backgroundColor = 'transparent';
            tabDeezer.style.color = '';
        }
    }

    const hoverHex = isDeezer ? 'rgba(124, 58, 237, 0.55)' : 'rgba(249, 115, 22, 0.55)';

    const backLink = document.getElementById('music-back-link');
    if (backLink) {
        backLink.onmouseenter = () => {
            backLink.style.borderColor = hoverHex;
        };
        backLink.onmouseleave = () => {
            backLink.style.borderColor = '';
        };
    }

    const detailsLink = document.getElementById('music-details-link');
    if (detailsLink) {
        const hoverHex = isDeezer ? 'rgba(124, 58, 237, 0.55)' : 'rgba(249, 115, 22, 0.55)';
        detailsLink.onmouseenter = () => {
            detailsLink.style.borderColor = hoverHex;
        };
        detailsLink.onmouseleave = () => {
            detailsLink.style.borderColor = '';
        };
    }

    syncLikesRedirectSquareColor();
}

function renderMusicUI() {
    ensureMusicState();
    const m = dashboardState.music;
    const activeApp = getSavedMusicApp();
    m.activeApp = activeApp;
    const isDeezer = activeApp === 'deezer';

    applyAppThemeColors(activeApp);

    const scBox = document.getElementById('soundcloud-public-box');
    const scInput = document.getElementById('soundcloud-url-input');
    const scEmbed = document.getElementById('soundcloud-embed-container');
    if (scBox) {
        scBox.classList.toggle('hidden', isDeezer);
        if (scInput && document.activeElement !== scInput) {
            scInput.value = m.soundcloudUrl || DEFAULT_SOUNDCLOUD_LIKES_URL;
        }
        if (scEmbed) {
            if (!isDeezer && m.soundcloudEmbed) {
                const thumb = m.soundcloudEmbed.cover || '';
                scEmbed.innerHTML = thumb
                    ? `<img src="${thumb}" alt="" class="w-full h-full object-cover block">`
                    : `<div class="w-full h-full flex items-center justify-center bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 text-white"><i data-lucide="disc-3" class="w-12 h-12"></i></div>`;
            } else {
                scEmbed.innerHTML = '';
            }
        }
    }

    const titleEl = document.getElementById('music-title');
    const artistEl = document.getElementById('music-artist');
    const playIcon = document.getElementById('play-pause-icon');

    if (isDeezer) {
        const dzTrack = m.currentTracks.deezer;
        if (m.loading) {
            if (titleEl) titleEl.textContent = 'Chargement des coups de cœur...';
            if (artistEl) artistEl.textContent = 'Deezer • Connexion en cours';
        } else if (dzTrack) {
            if (titleEl) titleEl.textContent = dzTrack.title;
            if (artistEl) {
                artistEl.textContent = `${dzTrack.artist} • ${m.playlistName || 'Coups de cœur Deezer'}`;
            }
        } else {
            if (titleEl) titleEl.textContent = m.playlistName || 'Coups de cœur Deezer';
            if (artistEl) artistEl.textContent = m.error || 'Prêt pour la lecture Deezer';
        }
    } else {
        const scTrack = m.currentTracks.soundcloud || m.soundcloudEmbed;
        if (m.loading) {
            if (titleEl) titleEl.textContent = 'Chargement de vos likes SoundCloud...';
            if (artistEl) artistEl.textContent = 'SoundCloud • Quentin Tajchner';
        } else if (scTrack) {
            if (titleEl) titleEl.textContent = scTrack.title;
            if (artistEl) artistEl.textContent = `${scTrack.artist} • Likes SoundCloud`;
        } else {
            if (titleEl) titleEl.textContent = 'Likes SoundCloud';
            if (artistEl) artistEl.textContent = m.error || DEFAULT_SOUNDCLOUD_LIKES_URL;
        }
    }

    if (playIcon) {
        playIcon.setAttribute('data-lucide', isDeezer && m.isPlaying ? 'pause' : 'play');
    }

    const coverPlayIcon = document.getElementById('cover-play-pause-icon');
    const isActuallyPlaying = isDeezer && m.isPlaying;

    if (playIcon) {
        playIcon.setAttribute('data-lucide', isActuallyPlaying ? 'pause' : 'play');
    }
    if (coverPlayIcon) {
        coverPlayIcon.setAttribute('data-lucide', isActuallyPlaying ? 'pause' : 'play');
    }

    updateMusicProgressDomOnly();

    const playlistContainer = document.getElementById('music-playlist-container');
    const countLabel = document.getElementById('queue-count-label');
    if (playlistContainer) {
        if (!isDeezer) {
            const scItems = Array.isArray(m.history.soundcloud) ? m.history.soundcloud : [];
            if (countLabel) countLabel.textContent = scItems.length ? `${scItems.length} écoutés` : '';
            playlistContainer.innerHTML = scItems.length
                ? scItems
                    .map(
                        (item) => `
                            <div class="sub-card p-2.5 rounded-xl flex items-center justify-between gap-2">
                                <div class="min-w-0">
                                    <div class="text-xs font-extrabold truncate">${item.title}</div>
                                    <div class="text-[11px] text-subtle truncate">${item.artist}</div>
                                </div>
                                <span class="text-[11px] font-bold text-orange-500 shrink-0">SoundCloud</span>
                            </div>
                        `
                    )
                    .join('')
                : `<div class="sub-card p-3.5 text-xs font-semibold text-subtle text-center">
                       ${m.error || 'Chargement des likes SoundCloud...'}
                   </div>`;
        } else if (m.loading) {
            if (countLabel) countLabel.textContent = '';
            playlistContainer.innerHTML = `
                <div class="flex items-center justify-center gap-2 py-4 text-xs font-bold text-violet-600 dark:text-violet-400">
                    <span class="w-4 h-4 rounded-full border-2 border-violet-600 border-t-transparent animate-spin inline-block"></span>
                    <span>Chargement des coups de cœur Deezer...</span>
                </div>
            `;
        } else {
            const dzQueue = Array.isArray(m.queues.deezer) ? m.queues.deezer : [];
            if (countLabel) countLabel.textContent = dzQueue.length ? `${dzQueue.length} titres` : '';
            playlistContainer.innerHTML = dzQueue.length
                ? dzQueue
                    .map((track, idx) => {
                        const active = m.currentTracks.deezer && m.currentTracks.deezer.id === track.id;
                        return `
                            <button onclick="playTrackAtIndex(${idx})"
                                class="w-full text-left p-2.5 rounded-xl flex items-center justify-between gap-3 transition cursor-pointer ${active
                                ? 'bg-violet-600/15 border border-violet-500/40'
                                : 'sub-card hover:border-violet-500/30'
                            }">
                                <div class="flex items-center gap-2.5 min-w-0">
                                    ${track.cover
                                ? `<img src="${track.cover}" alt="" class="w-9 h-9 rounded-lg object-cover shrink-0">`
                                : `<div class="w-9 h-9 rounded-lg bg-violet-600/20 text-violet-600 flex items-center justify-center shrink-0">♪</div>`
                            }
                                    <div class="min-w-0">
                                        <div class="text-xs font-extrabold truncate">${track.title}</div>
                                        <div class="text-[11px] text-subtle truncate">${track.artist}</div>
                                    </div>
                                </div>
                                <span class="text-[11px] font-bold text-violet-600 dark:text-violet-400 shrink-0">
                                    ${active && m.isPlaying ? 'En cours' : 'Lire'}
                                </span>
                            </button>
                        `;
                    })
                    .join('')
                : `<div class="sub-card p-3.5 text-xs font-semibold text-subtle">
                       ${m.error || 'Aucune piste dans la file Deezer.'}
                   </div>`;
        }
        updateEqButtonsUi(m.eqPreset);
    }

    if (typeof renderIcons === 'function') {
        renderIcons();
    }
}

function initMusicModule() {
    ensureMusicState();
    renderMusicUI();
    if (dashboardState.music.activeApp === 'deezer') {
        loadDeezerFavorites(false);
    } else if (dashboardState.music.activeApp === 'soundcloud') {
        loadSoundCloudPublicUrl(dashboardState.music.soundcloudUrl || DEFAULT_SOUNDCLOUD_LIKES_URL);
    }
}

function updateEqButtonsUi(presetName) {
    const activeApp = getSavedMusicApp();
    const activeHex = activeApp === 'deezer' ? '#7c3aed' : '#f97316';
    const eqLabel = document.getElementById('eq-preset-label');
    if (eqLabel) {
        eqLabel.textContent = presetName || 'Aucun (optionnel)';
        eqLabel.style.color = presetName ? activeHex : '';
    }

    const map = [
        { id: 'btn-eq-equilibre', name: 'Équilibré' },
        { id: 'btn-eq-bass', name: 'Bass Boost' },
        { id: 'btn-eq-nuit', name: 'Nuit Douce' }
    ];

    map.forEach(({ id, name }) => {
        const btn = document.getElementById(id);
        if (!btn) return;
        const selected = Boolean(presetName) && presetName === name;
        btn.style.backgroundColor = selected ? activeHex : '';
        btn.style.color = selected ? '#ffffff' : '';
        btn.style.borderColor = selected ? activeHex : '';
    });
}

function setEqPreset(presetName) {
    ensureMusicState();
    dashboardState.music.eqPreset =
        dashboardState.music.eqPreset === presetName ? null : presetName;
    updateEqButtonsUi(dashboardState.music.eqPreset);
}

function attachEqToAudioIfNeeded(audioElement) {
    const preset = dashboardState?.music?.eqPreset;
    if (!preset || !audioElement) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!_eqCtx) {
            _eqCtx = new AudioCtx();
            _eqBass = _eqCtx.createBiquadFilter();
            _eqBass.type = 'lowshelf';
            _eqBass.frequency.value = 140;

            _eqTreble = _eqCtx.createBiquadFilter();
            _eqTreble.type = 'highshelf';
            _eqTreble.frequency.value = 3200;

            _eqBass.connect(_eqTreble);
            _eqTreble.connect(_eqCtx.destination);
        }
        if (!_eqConnected) {
            audioElement.crossOrigin = 'anonymous';
            const src = _eqCtx.createMediaElementSource(audioElement);
            src.connect(_eqBass);
            _eqConnected = true;
        }
        if (_eqCtx.state === 'suspended') {
            _eqCtx.resume().catch(() => {});
        }
        if (preset === 'Bass Boost') {
            _eqBass.gain.value = 7;
            _eqTreble.gain.value = -1;
        } else if (preset === 'Nuit Douce') {
            _eqBass.gain.value = -3;
            _eqTreble.gain.value = -5;
        } else {
            _eqBass.gain.value = 0;
            _eqTreble.gain.value = 0;
        }
    } catch (e) {
        // Si le serveur audio n'autorise pas CORS, la lecture continue sans filtre Web Audio
    }
}

function syncLikesRedirectSquareColor() {
    const btn = document.getElementById('btn-likes-redirect');
    if (!btn) return;
    const isDeezer = getSavedMusicApp() === 'deezer';
    btn.style.backgroundColor = isDeezer ? '#7c3aed' : '#f97316';
}

function sendSpaceKeyToPage() {
    const target = document.activeElement && document.activeElement !== document.body
        ? document.activeElement
        : document.body;

    target.dispatchEvent(new KeyboardEvent('keydown', {
        key: ' ',
        code: 'Space',
        keyCode: 32,
        which: 32,
        bubbles: true,
        cancelable: true
    }));

    target.dispatchEvent(new KeyboardEvent('keyup', {
        key: ' ',
        code: 'Space',
        keyCode: 32,
        which: 32,
        bubbles: true,
        cancelable: true
    }));
}

function openLikesAndPressSpace() {
    const activeApp = getSavedMusicApp();
    const likesUrl = activeApp === 'soundcloud'
        ? (getSavedSoundCloudUrl() || DEFAULT_SOUNDCLOUD_LIKES_URL)
        : DEFAULT_DEEZER_LIKES_URL;

    // Envoie Espace directement sur la page actuelle
    sendSpaceKeyToPage();

    // Ouvre la page des likes correspondante
    const win = window.open(likesUrl, '_blank', 'noopener,noreferrer');
    if (win) {
        setTimeout(() => {
            try {
                win.focus();
                win.document?.dispatchEvent(new KeyboardEvent('keydown', {
                    key: ' ',
                    code: 'Space',
                    keyCode: 32,
                    which: 32,
                    bubbles: true
                }));
            } catch (e) {
                // Les sites externes (SoundCloud / Deezer) bloquent l'accès DOM cross-origin depuis un autre onglet
            }
        }, 1200);
    }
}