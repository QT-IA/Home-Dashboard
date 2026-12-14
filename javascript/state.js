/* =========================================================
   ÉTAT GLOBAL PARTAGÉ ENTRE LES PAGES
   ========================================================= */

const THEME_STORAGE_KEY = 'home_dashboard_theme';
const SAVED_MUSIC_APP = localStorage.getItem('dashboard_music_app');

const dashboardState = {
    networkOnline: true,
    rainAlert: false,
    sleepTimerMinutes: 0,

    // Éclairage
    lights: {
        varmblixt: {
            name: 'VARMBLIXT',
            subtitle: 'Lampe sculpturale LED • Donut',
            on: true,
            brightness: 75,
            color: '#ff6b00',
            tempK: 2400
        },
        kajplatsGroup: {
            name: 'Luminaire 3× KAJPLATS',
            subtitle: '3 ampoules connectées sur le même rail',
            bulbs: [
                { id: 1, name: 'Kajplats 1', on: true, brightness: 80, color: '#fde047' },
                { id: 2, name: 'Kajplats 2', on: true, brightness: 80, color: '#fde047' },
                { id: 3, name: 'Kajplats 3', on: true, brightness: 80, color: '#fde047' }
            ]
        }
    },

    // Musique Deezer & SoundCloud
    music: {
    activeApp: SAVED_MUSIC_APP === 'soundcloud' ? 'soundcloud' : 'deezer',
    connected: {
        deezer: false,
        soundcloud: false
    },
    isPlaying: false,
    currentTrack: null,
    queue: [],
    volume: 65,
    loading: false,
    error: ''
    },

    // Métro
    
    // Passages en temps réel alimentés par l'API (aucune donnée simulée en dur)
    metro: [],

    // Sélecteur en cascade Transport -> Ligne -> Station alimenté par l'API
    transportSelector: {
        type: '',
        line: '',
        station: ''
    },

    transportCatalog: {}
};

function renderIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
        window.lucide.createIcons();
    }
}