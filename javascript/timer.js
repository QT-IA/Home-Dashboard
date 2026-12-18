(function () {
    const RING_CIRCUMFERENCE = 2 * Math.PI * 52;
    const SOUND_STORAGE_KEY = 'home_dashboard_timer_sound';
    const FINISH_FLASH_DURATION_MS = 10000;

    let _totalSeconds = 300;      // 5 min par défaut
    let _remainingSeconds = 300;
    let _running = false;
    let _intervalId = null;
    let _finishTimeoutId = null;
    let _isFlashingFinished = false;
    let _soundEnabled = true;
    let _audioCtx = null;

    try {
        const savedSound = localStorage.getItem(SOUND_STORAGE_KEY);
        if (savedSound === 'false') _soundEnabled = false;
    } catch (_) { }

    function _getAudioContext() {
        if (!_audioCtx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (Ctx) _audioCtx = new Ctx();
        }
        if (_audioCtx && _audioCtx.state === 'suspended') {
            _audioCtx.resume().catch(() => { });
        }
        return _audioCtx;
    }

    function _playTone(ctx, dest, freq, startTime, duration, peakGain = 0.14, type = 'sine') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, startTime);

        // Attaque douce et extinction progressive pour un son rond et agréable
        const attack = Math.min(0.06, duration * 0.25);
        gain.gain.setValueAtTime(0.0008, startTime);
        gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
        gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

        osc.connect(gain);
        gain.connect(dest);

        osc.start(startTime);
        osc.stop(startTime + duration + 0.03);
    }

    function _playPleasantAlarm() {
        if (!_soundEnabled) return;
        const ctx = _getAudioContext();
        if (!ctx) return;

        // Filtre passe-bas doux pour garder de la puissance sans sifflement agressif
        const toneFilter = ctx.createBiquadFilter();
        toneFilter.type = 'lowpass';
        toneFilter.frequency.setValueAtTime(3600, ctx.currentTime);
        toneFilter.Q.setValueAtTime(1.2, ctx.currentTime);

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-4, ctx.currentTime);
        compressor.knee.setValueAtTime(8, ctx.currentTime);
        compressor.ratio.setValueAtTime(4, ctx.currentTime);
        compressor.attack.setValueAtTime(0.005, ctx.currentTime);
        compressor.release.setValueAtTime(0.15, ctx.currentTime);

        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(1.0, ctx.currentTime);

        toneFilter.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        // Gains élevés + harmonique riche pour une meilleure projection sonore
        const pattern = [
            { dt: 0.00, freq: 587.33, dur: 0.35, gain: 0.78 }, // Ré5
            { dt: 0.24, freq: 783.99, dur: 0.40, gain: 0.82 }, // Sol5
            { dt: 0.48, freq: 987.77, dur: 0.55, gain: 0.85 }, // Si5
            { dt: 0.85, freq: 880.00, dur: 0.35, gain: 0.78 }, // La5
            { dt: 1.10, freq: 1046.50, dur: 0.75, gain: 0.90 } // Do6
        ];

        const cycleDuration = 2.75;
        const cycles = 3;
        const baseTime = ctx.currentTime + 0.03;

        for (let c = 0; c < cycles; c++) {
            const cycleStart = baseTime + c * cycleDuration;
            pattern.forEach((n) => {
                const t = cycleStart + n.dt;
                // Fondamentale forte et ronde
                _playTone(ctx, toneFilter, n.freq, t, n.dur, n.gain, 'sine');
                // Couche triangle pour renforcer la présence sur les petits haut-parleurs
                _playTone(ctx, toneFilter, n.freq, t, n.dur * 0.85, n.gain * 0.55, 'triangle');
                // Octave supérieure légère pour la clarté
                _playTone(ctx, toneFilter, n.freq * 2, t, n.dur * 0.6, n.gain * 0.28, 'triangle');
            });
        }
    }

    function _clearFinishFlash() {
        if (_finishTimeoutId) {
            clearTimeout(_finishTimeoutId);
            _finishTimeoutId = null;
        }
        _isFlashingFinished = false;
    }

    function _startFinishFlash() {
        _clearFinishFlash();
        _isFlashingFinished = true;
        _renderTimer();

        _finishTimeoutId = setTimeout(() => {
            _isFlashingFinished = false;
            _finishTimeoutId = null;
            _renderTimer();
        }, FINISH_FLASH_DURATION_MS);
    }

    function _formatTime(sec) {
        const s = Math.max(0, Math.floor(sec));
        const m = Math.floor(s / 60);
        const r = s % 60;
        return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    }

    function _refreshIcons() {
        if (typeof renderIcons === 'function') renderIcons();
        else if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons();
    }

    function _syncControlsFromSeconds(totalSec) {
        const safeTotal = Math.max(0, Math.min(99 * 60 + 59, Math.floor(totalSec)));
        const mins = Math.floor(safeTotal / 60);
        const secs = safeTotal % 60;

        const minInput = document.getElementById('timer-input-min');
        const secInput = document.getElementById('timer-input-sec');
        const minSlider = document.getElementById('timer-slider-min');
        const secSlider = document.getElementById('timer-slider-sec');
        const minReadout = document.getElementById('timer-min-readout');
        const secReadout = document.getElementById('timer-sec-readout');

        if (minInput && document.activeElement !== minInput) minInput.value = String(mins);
        if (secInput && document.activeElement !== secInput) secInput.value = String(secs);
        if (minSlider) minSlider.value = String(Math.min(60, mins));
        if (secSlider) secSlider.value = String(secs);
        if (minReadout) minReadout.textContent = `${String(mins).padStart(2, '0')} min`;
        if (secReadout) secReadout.textContent = `${String(secs).padStart(2, '0')} s`;
    }

    function _canStart() {
        if (_running) return true;
        return _remainingSeconds > 0 || _totalSeconds > 0;
    }

    function _renderTimer() {
        const displayEl = document.getElementById('timer-display');
        const ringEl = document.getElementById('timer-progress-ring');
        const stateEl = document.getElementById('timer-state-label');
        const subEl = document.getElementById('timer-subtitle');
        const startBtn = document.getElementById('timer-start-btn');
        const startIcon = document.getElementById('timer-start-icon');
        const startLabel = document.getElementById('timer-start-label');
        const soundIcon = document.getElementById('timer-sound-icon');
        const sectionEl = document.getElementById('timer');
        const soundBtn = document.getElementById('timer-sound-toggle');

        if (displayEl) displayEl.textContent = _formatTime(_remainingSeconds);

        if (ringEl) {
            const ratio = _totalSeconds > 0 ? (_remainingSeconds / _totalSeconds) : 0;
            const offset = RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, ratio)));
            ringEl.style.strokeDasharray = String(RING_CIRCUMFERENCE);
            ringEl.style.strokeDashoffset = String(offset);
        }

        const canStart = _canStart();
        if (startBtn) {
            startBtn.disabled = !canStart;
            startBtn.classList.toggle('opacity-40', !canStart);
            startBtn.classList.toggle('grayscale', !canStart);
            startBtn.classList.toggle('cursor-not-allowed', !canStart);
            startBtn.classList.toggle('pointer-events-none', !canStart);
            startBtn.classList.toggle('cursor-pointer', canStart);
        }

        if (startIcon) startIcon.setAttribute('data-lucide', _running ? 'pause' : 'play');
        if (startLabel) {
            startLabel.textContent = _running
                ? 'Pause'
                : (!canStart ? 'Durée à 00:00' : (_remainingSeconds === 0 ? 'Relancer' : 'Démarrer'));
        }

        if (soundBtn) {
            soundBtn.setAttribute('aria-pressed', String(_soundEnabled));
        }

        if (soundIcon) soundIcon.setAttribute('data-lucide', _soundEnabled ? 'volume-2' : 'volume-x');

        sectionEl?.classList.toggle('timer-finished', _isFlashingFinished);

        if (stateEl && subEl) {
            if (_running) {
                stateEl.textContent = 'En cours';
                subEl.textContent = `Fin dans ${_formatTime(_remainingSeconds)}`;
            } else if (!canStart) {
                stateEl.textContent = '00:00';
                subEl.textContent = 'Réglez des minutes ou secondes';
            } else if (_remainingSeconds === 0) {
                stateEl.textContent = 'Terminé !';
                subEl.textContent = 'Le temps est écoulé';
            } else if (_remainingSeconds < _totalSeconds) {
                stateEl.textContent = 'En pause';
                subEl.textContent = `En pause • ${_formatTime(_remainingSeconds)}`;
            } else {
                stateEl.textContent = 'Prêt';
                subEl.textContent = `Réglé sur ${_formatTime(_totalSeconds)}`;
            }
        }

        _syncControlsFromSeconds(_running ? _remainingSeconds : _totalSeconds);
        _refreshIcons();
    }

    function _stopInterval() {
        if (_intervalId) {
            clearInterval(_intervalId);
            _intervalId = null;
        }
        _running = false;
    }

    function _setDurationSeconds(newTotal) {
        const clamped = Math.max(0, Math.min(99 * 60 + 59, Math.floor(newTotal)));
        _stopInterval();
        _clearFinishFlash();
        _totalSeconds = clamped;
        _remainingSeconds = clamped;
        _renderTimer();
    }

    window.stepTimerUnit = function (unit, delta) {
        const mins = Math.floor(_totalSeconds / 60);
        const secs = _totalSeconds % 60;

        if (unit === 'min') {
            const nextMins = Math.max(0, Math.min(99, mins + delta));
            _setDurationSeconds(nextMins * 60 + secs);
        } else if (unit === 'sec') {
            const totalSecs = Math.max(0, Math.min(99 * 60 + 59, mins * 60 + secs + delta));
            _setDurationSeconds(totalSecs);
        }
    };

    window.syncSliderToInputs = function (unit, value) {
        const num = Math.max(0, parseInt(value || '0', 10) || 0);
        const mins = Math.floor(_totalSeconds / 60);
        const secs = _totalSeconds % 60;

        if (unit === 'min') {
            _setDurationSeconds(Math.min(99, num) * 60 + secs);
        } else if (unit === 'sec') {
            _setDurationSeconds(mins * 60 + Math.min(59, num));
        }
    };

    window.applyCustomTimerInputs = function () {
        const minEl = document.getElementById('timer-input-min');
        const secEl = document.getElementById('timer-input-sec');
        const mins = Math.max(0, Math.min(99, parseInt(minEl?.value || '0', 10) || 0));
        const secs = Math.max(0, Math.min(59, parseInt(secEl?.value || '0', 10) || 0));

        if (minEl) minEl.value = String(mins);
        if (secEl) secEl.value = String(secs);

        _setDurationSeconds(mins * 60 + secs);
    };

    window.toggleTimerStartPause = function () {
        if (!_canStart()) return;
        _getAudioContext();

        if (_running) {
            _stopInterval();
            _renderTimer();
            return;
        }

        _clearFinishFlash();

        if (_remainingSeconds <= 0) {
            if (_totalSeconds <= 0) return;
            _remainingSeconds = _totalSeconds;
        }

        _running = true;
        _renderTimer();

        _intervalId = setInterval(() => {
            _remainingSeconds -= 1;
            if (_remainingSeconds <= 0) {
                _remainingSeconds = 0;
                _stopInterval();
                _startFinishFlash();
                _playPleasantAlarm();
                return;
            }
            _renderTimer();
        }, 1000);
    };

    window.resetTimer = function () {
        _stopInterval();
        _clearFinishFlash();
        _remainingSeconds = _totalSeconds;
        _renderTimer();
    };

    window.toggleTimerSound = function () {
        _soundEnabled = !_soundEnabled;
        try { localStorage.setItem(SOUND_STORAGE_KEY, String(_soundEnabled)); } catch (_) { }
        if (_soundEnabled) _getAudioContext();
        _renderTimer();
    };

    document.addEventListener('DOMContentLoaded', () => {
        _renderTimer();
    });
})();