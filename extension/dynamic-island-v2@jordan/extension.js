import St from 'gi://St';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import Shell from 'gi://Shell';
import Soup from 'gi://Soup?version=3.0';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';

// St.BoxLayout : 'orientation' n'existe qu'a partir de GNOME 48, 'vertical' avant
const VERT = parseInt(Config.PACKAGE_VERSION) >= 48 ? {orientation: Clutter.Orientation.VERTICAL} : {vertical: true};

// GdkPixbuf : optionnel (couleurs de pochette). Un echec d'import ne doit jamais empecher le chargement.
let GdkPixbuf = null;
try { GdkPixbuf = (await import('gi://GdkPixbuf')).default; } catch (_e) { GdkPixbuf = null; }

const MPRIS_PREFIX = 'org.mpris.MediaPlayer2.';
const PLAYER_IFACE = 'org.mpris.MediaPlayer2.Player';
const OBJ = '/org/mpris/MediaPlayer2';

const PAD_X = 16;           // padding horizontal de la pastille (x2) + bordure
const MAX_W = 640;
const H_IDLE = 30, H_MEDIA = 34, H_NOTIF = 56;
// egaliseur : barres de hauteur FIXE animees par scale_y (transformation pure,
// aucun recalcul de mise en page, contrairement a une animation de « height »)
const EQ_H = 18, EQ_MIN = 4 / 18;
// taille de la carte deployee (survol) par vue
const EXP_SIZE = {home: [492, 150], calendar: [492, 140], weather: [492, 124], media: [492, 160], system: [492, 132], controls: [492, 206], focus: [492, 170], todo: [492, 176], claude: [492, 146], shelf: [492, 170], modes: [492, 128]};
// barre de navigation sous la carte : [vue, icone symbolique | glyphe, libelle]
const NAV = {
    home: ['go-home-symbolic', 'Accueil'], media: ['audio-x-generic-symbolic', 'Musique'],
    calendar: ['x-office-calendar-symbolic', 'Calendrier'], weather: ['weather-few-clouds-symbolic', 'Météo'],
    system: ['computer-symbolic', 'Système'], controls: ['emblem-system-symbolic', 'Contrôles'],
    focus: ['alarm-symbolic', 'Focus'], todo: ['checkbox-checked-symbolic', 'À faire'],
    shelf: ['folder-symbolic', 'Étagère'], claude: ['✳', 'Claude'],
    modes: ['weather-clear-night-symbolic', 'Modes'],
};
// tuiles de l'accueil : degrades [haut, bas] facon TwoCode
const TILE = {
    idle: null,
    run: [[234, 108, 42], [96, 38, 22]],
    wait: [[245, 170, 40], [110, 64, 14]],
    blue: [[46, 120, 250], [20, 44, 120]],
    green: [[40, 190, 110], [14, 80, 48]],
    music: [[220, 40, 90], [70, 12, 36]],
    focus: [[150, 70, 240], [52, 20, 104]],
    focusRun: [[200, 80, 240], [80, 20, 120]],
    maj: [[124, 108, 255], [34, 28, 92]],         // violet Éclipse, plus bleu que Focus
    majRun: [[150, 135, 255], [52, 42, 140]],
};

// ressources : [cle, etiquette, couleur]
const GAUGES = [
    ['cpu', 'CPU', '#30d158'],
    ['gpu', 'GPU', '#64d2ff'],
    ['ram', 'RAM', '#bf5af2'],
    ['temp', 'TEMP', '#ff9f0a'],
    ['bat', 'BAT', '#ffd60a'],
];
const STATS_EVERY_MS = 2000;
const TEMP_ALERT = 95, TEMP_HOT = 85;
const BAT_ALERTS = [15, 5];
const NET_SKIP = /^(lo|docker|br-|veth|virbr|tun|tap|wg|proton|ipv6leak)/;

// themes : fond RGB (l'accent est dans stylesheet.css, classe theme-*)
const THEMES = {
    oled: ['Noir OLED', [0, 0, 0]],
    graphite: ['Graphite', [28, 28, 30]],
    midnight: ['Bleu nuit', [10, 18, 42]],
    purple: ['Violet profond', [30, 12, 48]],
    fluent: ['Fluent', [32, 32, 36]],
    eclipse: ['Éclipse (Shadow)', [11, 10, 20]],
};
const OPACITIES = [100, 85, 70, 55];
const H_HIDDEN = 6, W_HIDDEN = 72;
const HOVER_IN_MS = 200, HOVER_OUT_MS = 450;
const PROG_W = 236;
const FOCUS_BAR_W = 220;
const DOTS_H = 36;          // hauteur ajoutee sous la carte pour la barre de navigation
const SHELF_MAX = 50;

// halo Claude Code : [r, g, b]
const HALO_COL = {
    orange: [255, 140, 40], violet: [168, 85, 247], amber: [255, 191, 36],
    blue: [64, 156, 255], green: [52, 211, 100],
};
const HALO_STALE_S = 180;
// pave tactile : defilement « smooth », cumul de delta avant de changer de page
const SCROLL_STEP = 1.2;

const MONTHS = ['JANV', 'FEVR', 'MARS', 'AVR', 'MAI', 'JUIN', 'JUIL', 'AOUT', 'SEPT', 'OCT', 'NOV', 'DEC'];
const DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const DAY_HEAD = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const MAX_NOTIFS = 15;
const WEATHER_EVERY_S = 15 * 60;
const QUOTE_EVERY_S = 9;

const QUOTES = [
    ['Je surpasse mes limites, encore et encore', 'Izuku Midoriya'],
    ['Un coup. Un seul.', 'Saitama'],
    ['Si tu abandonnes maintenant, le match est fini', 'Anzai'],
    ['Je ne reviens jamais sur ma parole, c\'est mon nindo', 'Naruto'],
    ['La peur n\'est pas le mal, elle te montre ta faiblesse', 'Gildarts'],
    ['Je serai le Roi des Pirates !', 'Luffy'],
    ['Deviens si fort que personne ne pourra t\'ignorer', 'Bakugo'],
    ['Le vrai pouvoir, c\'est de proteger ce qui compte', 'Tanjiro'],
    ['Le monde est cruel, mais il est aussi tres beau', 'Mikasa'],
    ['Si tu ne te bats pas, tu ne peux pas gagner', 'Eren Yeager'],
    ['Le travail acharne bat le talent', 'Rock Lee'],
    ['Ce n\'est pas la taille qui compte, c\'est le coeur', 'Hinata Shoyo'],
    ['Les faibles ne choisissent pas comment ils meurent', 'Trafalgar Law'],
    ['Avance. Tant que tu es en vie, avance.', 'Edward Elric'],
    ['Rien n\'est gratuit : pour obtenir, il faut donner', 'Alphonse Elric'],
    ['Je suis le plus fort.', 'Gojo Satoru'],
    ['Peu importe qui tu es, vis sans regrets', 'Yuji Itadori'],
    ['Un homme qui ne pleure pas pour ses amis n\'en est pas un', 'Zoro'],
    ['La justice changera, selon qui l\'exerce', 'Doflamingo'],
    ['Le seul qui peut te battre, c\'est toi', 'Aomine'],
    ['Je ne perdrai plus jamais', 'Goku'],
    ['La douleur fait grandir', 'Pain'],
    ['Si tu ne partages pas la douleur, tu ne comprendras jamais', 'Nagato'],
    ['Les reves des hommes ne meurent jamais', 'Barbe Noire'],
    ['Cours, et ne regarde pas en arriere', 'Levi Ackerman'],
    ['Prends ma main, on y va ensemble', 'Gon Freecss'],
    ['Plus Ultra !', 'All Might'],
    ['Mon corps bouge tout seul', 'Izuku Midoriya'],
    ['La vie sans defi n\'a aucune valeur', 'Kakashi'],
    ['On vit en se pardonnant soi-meme', 'Itachi Uchiha'],
];

// WMO weather_code -> [emoji jour, emoji nuit, libelle]
const WMO = {
    0: ['☀️', '🌙', 'Ensoleille'],
    1: ['🌤️', '🌙', 'Peu nuageux'],
    2: ['⛅', '☁️', 'Partiellement nuageux'],
    3: ['☁️', '☁️', 'Couvert'],
    45: ['🌫️', '🌫️', 'Brouillard'], 48: ['🌫️', '🌫️', 'Brouillard givrant'],
    51: ['🌦️', '🌧️', 'Bruine'], 53: ['🌦️', '🌧️', 'Bruine'], 55: ['🌧️', '🌧️', 'Bruine forte'],
    61: ['🌦️', '🌧️', 'Pluie faible'], 63: ['🌧️', '🌧️', 'Pluie'], 65: ['🌧️', '🌧️', 'Forte pluie'],
    80: ['🌦️', '🌧️', 'Averses'], 81: ['🌧️', '🌧️', 'Averses'], 82: ['⛈️', '⛈️', 'Averses violentes'],
    95: ['⛈️', '⛈️', 'Orage'], 96: ['⛈️', '⛈️', 'Orage + grele'], 99: ['⛈️', '⛈️', 'Orage + grele'],
};

export default class DynamicIslandV2 extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._bus = Gio.DBus.session;
        this._soup = new Soup.Session({timeout: 15});
        this._cancel = new Gio.Cancellable();
        this._current = null;
        this._isMedia = false;
        this._track = {};
        this._weather = null;
        this._quoteIdx = Math.floor(Math.random() * QUOTES.length);
        this._notifs = [];
        this._panelOpen = false;
        this._flashId = 0;
        this._srcIds = new Map();
        this._state = null;
        this._expanded = false;
        this._view = 0;
        this._expKey = null;
        this._hoverId = 0;
        this._mc = null;
        this._sc = null;
        this._stats = {};
        this._prev = null;
        this._alerted = {};
        this._hidden = false;
        this._pinned = false;
        this._lastActive = Date.now();
        this._kcTimers = new Set();
        this._kcProc = null;
        this._ctl = null;
        this._ctlSlide = null;
        this._fc = null;
        this._pomoId = 0;
        this._pomo = {mode: 'focus', remaining: 25 * 60, running: false};
        this._cc = null;
        this._lyrics = null;
        this._lyricsFor = null;
        this._subLast = 0;
        this._haloMode = 'none';
        this._haloGen = 0;
        this._ccSeen = true;
        this._activity = new Set();
        this._lookKey = '';
        this._artCache = new Map();
        this._artBusy = new Set();
        this._shelf = [];
        this._shelfUi = null;
        this._shelfMsg = '';
        this._findSensors();
        this._shelfLoad();

        this._buildIsland();
        this._buildMenu();

        // ---- Panneau (clic gauche) ----
        this._panel = new St.BoxLayout({style_class: 'di-panel', ...VERT, reactive: true});
        this._panel.hide();
        // pas de trackFullscreen : le shell rendrait le panneau visible dans la vue d'ensemble (Super / Alt+Tab)
        Main.layoutManager.addChrome(this._panel, {affectsStruts: false, trackFullscreen: false});

        this._connectNotifs();
        this._ccPath = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'share', 'shadow-desktop', 'claude-status.json']);
        this._ccSetupMonitor();
        this._onClaudeStatus();
        this._subPath = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'share', 'shadow-desktop', 'subtitle.json']);
        this._subSetupMonitor();
        const sd = [GLib.get_home_dir(), '.local', 'share', 'shadow-desktop'];
        this._apprPath = GLib.build_filenamev([...sd, 'permission-request.json']);
        this._apprRespPath = GLib.build_filenamev([...sd, 'permission-response.json']);
        this._flagPath = GLib.build_filenamev([...sd, 'approvals.flag']);
        this._apprSetupMonitor();
        this._heartTick = 0;
        this._startWater();
        this._applyLook();
        this._settingsId = this._settings.connect('changed', (_s, key) => {
            if (['theme', 'opacity', 'scale'].includes(key)) this._applyLook();
            if (['latitude', 'longitude', 'city', 'temp-unit'].includes(key)) this._fetchWeather();
            if (key === 'quote-interval') this._startQuoteTimer();
            if (key === 'auto-hide' || key === 'expand-mode') this._wake();
            if (key === 'keycast') this._keycastApply();
            if (key === 'island-approvals') {
                if (this._settings.get_boolean('island-approvals')) this._touchFlag();
                else try { GLib.unlink(this._flagPath); } catch (_e) {}
            }
            if (key === 'water-reminder' || key === 'water-interval') this._startWater();
            if (key === 'claude-halo') this._haloUpdate();
            if (key === 'dev-view') this._devView();
            if (key === 'art-colors') { this._syncArtLook(); this._applyArtAccent(); }
            if (key === 'card-glow' && !this._settings.get_boolean('card-glow')) this._clearGlow();
            if (key === 'lyrics') {
                this._lyrics = null; this._lyricsFor = null;
                if (this._settings.get_boolean('lyrics') && this._isMedia && this._track) {
                    this._lyricsFor = `${this._track.title}|${this._track.artist}`;
                    this._fetchLyrics(this._track.title, this._track.artist, Math.round(this._track.length / 1e6));
                }
            }
            this._refresh(true);
        });
        this._monId = Main.layoutManager.connect('monitors-changed', () => { this._reposition(); this._positionPanel(); this._keycastPosition(); this._subPosition(); });

        this._modesInit();
        this._fetchWeather();
        this._tick();
        this._tickId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => { this._tick(); return GLib.SOURCE_CONTINUE; });
        this._eqId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 140, () => { this._animateEq(); return GLib.SOURCE_CONTINUE; });
        this._weatherId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, WEATHER_EVERY_S, () => { this._fetchWeather(); return GLib.SOURCE_CONTINUE; });
        this._startQuoteTimer();
        this._sample();
        this._statsId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, STATS_EVERY_MS, () => { this._sample(); return GLib.SOURCE_CONTINUE; });
        this._keycastApply();
        this._devCssWatch();
        this._devView();
        // avance / retour dans le morceau : MPRIS emet « Seeked » -> paroles recalees tout de suite
        try {
            this._seekedId = this._bus.signal_subscribe(null, PLAYER_IFACE, 'Seeked', OBJ, null, Gio.DBusSignalFlags.NONE,
                (_c, sender, _p, _i, _sig, params) => {
                    try {
                        this._posBase = Number(params.deepUnpack()[0]);
                        this._posAt = GLib.get_monotonic_time();
                        this._lyIdx = -2;
                        this._lyricTick();
                    } catch (_e) {}
                });
        } catch (_e) {}
        // lecture / pause / changement de morceau / lecteur qui apparait ou disparait :
        // le lecteur previent par signal -> scan asynchrone tout de suite
        try {
            this._mprisPropId = this._bus.signal_subscribe(null, 'org.freedesktop.DBus.Properties', 'PropertiesChanged',
                OBJ, PLAYER_IFACE, Gio.DBusSignalFlags.NONE, () => this._scanSoon());
            this._mprisNameId = this._bus.signal_subscribe('org.freedesktop.DBus', 'org.freedesktop.DBus', 'NameOwnerChanged',
                '/org/freedesktop/DBus', 'org.mpris.MediaPlayer2', Gio.DBusSignalFlags.MATCH_ARG0_NAMESPACE, () => this._scanSoon());
        } catch (_e) {}
        this._scanMpris();
    }

    // regroupe les rafales de signaux MPRIS en un seul scan
    _scanSoon() {
        if (!this._island || this._scanSoonId) return;
        this._scanSoonId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 90, () => {
            this._scanSoonId = 0;
            this._scanMpris();
            return GLib.SOURCE_REMOVE;
        });
    }

    // ================= DEVELOPPEMENT =================
    // stylesheet.css recharge a chaud (pas besoin de se reconnecter pour le style)
    _devCssWatch() {
        try {
            const file = this.dir.get_child('stylesheet.css');
            this._cssMon = file.monitor_file(Gio.FileMonitorFlags.NONE, null);
            this._cssMonId = this._cssMon.connect('changed', () => {
                if (this._cssDeb) GLib.source_remove(this._cssDeb);
                this._cssDeb = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
                    this._cssDeb = 0;
                    try {
                        const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
                        theme.unload_stylesheet(file);
                        theme.load_stylesheet(file);
                    } catch (e) { console.warn(`[dynamic-island] rechargement CSS : ${e}`); }
                    return GLib.SOURCE_REMOVE;
                });
            });
        } catch (_e) {}
    }

    _devCssCleanup() {
        if (this._cssDeb) { GLib.source_remove(this._cssDeb); this._cssDeb = 0; }
        if (this._cssMon) { try { this._cssMon.disconnect(this._cssMonId); this._cssMon.cancel(); } catch (_e) {} this._cssMon = null; }
    }

    // gsettings set ... dev-view <vue> : garde l'ilot ouvert sur une vue (captures d'ecran)
    _devView() {
        if (!this._island || !this._settings) return;
        const v = this._settings.get_string('dev-view');
        if (!v) {
            if (this._devPinned) { this._devPinned = false; this._pinned = false; this._setExpanded(this._island.hover, true); }
            return;
        }
        this._devPinned = true;
        this._pinned = true;
        this._setExpanded(true, true);
        const i = this._views().indexOf(v);
        if (i >= 0) this._view = i;
        this._expKey = null;
        this._refresh(true);
    }

    disable() {
        if (this._seekedId) { try { this._bus.signal_unsubscribe(this._seekedId); } catch (_e) {} this._seekedId = 0; }
        this._modesStop();
        if (this._mprisPropId) { try { this._bus.signal_unsubscribe(this._mprisPropId); } catch (_e) {} this._mprisPropId = 0; }
        if (this._mprisNameId) { try { this._bus.signal_unsubscribe(this._mprisNameId); } catch (_e) {} this._mprisNameId = 0; }
        if (this._scanSoonId) { GLib.source_remove(this._scanSoonId); this._scanSoonId = 0; }
        this._scanBusy = false; this._scanAgain = false; this._mprisSig = null;
        this._todoEditEnd();
        this._devCssCleanup();
        this._haloCleanup();
        this._glowCleanup();
        this._volCleanup();
        this._keycastStop();
        this._ccCleanup();
        this._subCleanup();
        this._apprCleanup();
        try { GLib.unlink(this._flagPath); } catch (_e) {}
        for (const id of ['_tickId', '_eqId', '_quoteId', '_flashId', '_weatherId', '_hoverId', '_statsId', '_pomoId', '_waterId', '_dotHoverId', '_shelfMsgId']) {
            if (this[id]) { GLib.source_remove(this[id]); this[id] = 0; }
        }
        if (this._cancel) { this._cancel.cancel(); this._cancel = null; }
        if (this._soup) { this._soup.abort(); this._soup = null; }
        if (this._settingsId) { this._settings.disconnect(this._settingsId); this._settingsId = 0; }
        if (this._monId) { Main.layoutManager.disconnect(this._monId); this._monId = 0; }
        try {
            if (this._srcAddedId) Main.messageTray.disconnect(this._srcAddedId);
            for (const [src, id] of this._srcIds) { try { src.disconnect(id); } catch (_e) {} }
        } catch (_e) {}
        this._srcIds.clear();
        if (this._menuMgr) { this._menuMgr = null; }
        if (this._menu) { this._menu.destroy(); this._menu = null; }
        if (this._panel) { Main.layoutManager.removeChrome(this._panel); this._panel.destroy(); this._panel = null; }
        if (this._island) { Main.layoutManager.removeChrome(this._island); this._island.destroy(); this._island = null; }
        this._shelfUi = null; this._artCache = null; this._artBusy = null; this._activity = null;
        this._settings = null; this._bus = null; this._current = null; this._notifs = []; this._mc = null; this._sc = null;
        this._ctl = null; this._ctlSlide = null;
    }

    // ================= CONSTRUCTION =================
    _buildIsland() {
        this._island = new St.BoxLayout({
            style_class: 'di-pill', reactive: true, track_hover: true,
            clip_to_allocation: true,
        });
        this._island.set_size(160, H_IDLE);

        // --- Vue repos : heure | meteo ou citation ---
        this._idleBox = new St.BoxLayout({style_class: 'di-idle', y_align: Clutter.ActorAlign.CENTER});
        this._clock = new St.Label({style_class: 'di-clock', y_align: Clutter.ActorAlign.CENTER});
        this._sep = new St.Widget({style_class: 'di-sep', y_align: Clutter.ActorAlign.CENTER});
        this._sep.set_size(1, 14);
        this._wxBox = new St.BoxLayout({style_class: 'di-wx', y_align: Clutter.ActorAlign.CENTER});
        this._wxIcon = new St.Label({style_class: 'di-wx-icon', y_align: Clutter.ActorAlign.CENTER});
        this._wxTemp = new St.Label({style_class: 'di-wx-temp', y_align: Clutter.ActorAlign.CENTER});
        this._wxBox.add_child(this._wxIcon);
        this._wxBox.add_child(this._wxTemp);
        this._quoteBox = new St.BoxLayout({style_class: 'di-quote-box', y_align: Clutter.ActorAlign.CENTER});
        this._quote = new St.Label({style_class: 'di-quote', y_align: Clutter.ActorAlign.CENTER});
        this._quoteBy = new St.Label({style_class: 'di-quote-by', y_align: Clutter.ActorAlign.CENTER});
        this._quoteBox.add_child(this._quote);
        this._quoteBox.add_child(this._quoteBy);
        // mode "mascotte" : un petit visage a deux yeux qui clignent
        this._mascotBox = new St.BoxLayout({style_class: 'di-mascot', y_align: Clutter.ActorAlign.CENTER});
        this._eyes = [];
        for (let i = 0; i < 2; i++) {
            const eye = new St.Widget({style_class: 'di-eye', y_align: Clutter.ActorAlign.CENTER});
            eye.set_size(11, 15);
            eye.set_pivot_point(0.5, 0.5);
            this._mascotBox.add_child(eye);
            this._eyes.push(eye);
        }
        // mode "ressources" : puces CPU / GPU / RAM / TEMP / BAT a la place de l'heure
        this._statsBox = new St.BoxLayout({style_class: 'di-stats', y_align: Clutter.ActorAlign.CENTER});
        this._pillGauges = GAUGES.map(([key, tag, color]) => {
            const g = this._mkGauge(key, tag, color, 40, 'di-chip');
            this._statsBox.add_child(g.box);
            return g;
        });
        // --- activite en direct (facon iPhone) : minuteur, charge, scan arsenal ---
        this._liveBox = new St.BoxLayout({style_class: 'di-live', y_align: Clutter.ActorAlign.CENTER, visible: false});
        this._liveDot = new St.Widget({style_class: 'di-live-dot', y_align: Clutter.ActorAlign.CENTER});
        this._liveDot.set_size(7, 7);
        this._liveIcon = new St.Icon({style_class: 'di-live-icon', icon_size: 13, y_align: Clutter.ActorAlign.CENTER});
        this._liveText = new St.Label({style_class: 'di-live-text', y_align: Clutter.ActorAlign.CENTER});
        this._liveBox.add_child(this._liveDot);
        this._liveBox.add_child(this._liveIcon);
        this._liveBox.add_child(this._liveText);
        this._badge = new St.Label({style_class: 'di-badge', y_align: Clutter.ActorAlign.CENTER});
        this._shelfBadge = new St.Label({style_class: 'di-shelf-badge', y_align: Clutter.ActorAlign.CENTER, visible: false});
        this._shelfBadgeM = new St.Label({style_class: 'di-shelf-badge', y_align: Clutter.ActorAlign.CENTER, visible: false});
        for (const w of [this._liveBox, this._clock, this._sep, this._wxBox, this._quoteBox, this._mascotBox, this._statsBox, this._badge, this._shelfBadge]) this._idleBox.add_child(w);

        // --- Vue media compacte : pochette ronde ... visualiseur ---
        this._mediaBox = new St.BoxLayout({style_class: 'di-media', y_align: Clutter.ActorAlign.CENTER});
        this._art = new St.Icon({style_class: 'di-art', icon_size: 24, y_align: Clutter.ActorAlign.CENTER});
        this._mTitle = new St.Label({style_class: 'di-m-title', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._eq = new St.BoxLayout({style_class: 'di-eq', y_align: Clutter.ActorAlign.CENTER});
        this._bars = [];
        for (let i = 0; i < 6; i++) {
            const b = new St.Widget({style_class: 'di-bar', y_align: Clutter.ActorAlign.CENTER});
            b.set_size(3, EQ_H);
            b.set_pivot_point(0.5, 0.5);
            b.scale_y = EQ_MIN;
            this._eq.add_child(b);
            this._bars.push(b);
        }
        for (const w of [this._art, this._mTitle, this._shelfBadgeM, this._eq]) this._mediaBox.add_child(w);

        // --- Vue notification ---
        this._notifBox = new St.BoxLayout({style_class: 'di-nbox', y_align: Clutter.ActorAlign.CENTER});
        this._nIcon = new St.Icon({style_class: 'di-n-icon', icon_size: 30, y_align: Clutter.ActorAlign.CENTER});
        const nTxt = new St.BoxLayout({...VERT, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._nApp = new St.Label({style_class: 'di-n-app'});
        this._nTitle = new St.Label({style_class: 'di-n-title'});
        nTxt.add_child(this._nApp);
        nTxt.add_child(this._nTitle);
        this._notifBox.add_child(this._nIcon);
        this._notifBox.add_child(nTxt);

        // --- Vue deployee (survol) : carte + points de navigation ---
        this._expBox = new St.BoxLayout({style_class: 'di-exp', ...VERT, x_expand: true, y_expand: true});
        this._card = new St.BoxLayout({style_class: 'di-card', x_expand: true, y_expand: true});
        this._dots = new St.BoxLayout({style_class: 'di-nav', x_align: Clutter.ActorAlign.CENTER});
        this._expBox.add_child(this._card);
        this._expBox.add_child(this._dots);

        for (const b of [this._idleBox, this._mediaBox, this._notifBox, this._expBox]) { this._island.add_child(b); b.hide(); }

        this._haloBuild();      // doit etre ajoute AVANT l'ilot pour rester derriere lui
        Main.layoutManager.addChrome(this._island, {affectsStruts: false, trackFullscreen: true});
        this._reposition();
        for (const prop of ['x', 'y', 'width', 'height', 'visible'])
            this._island.connect(`notify::${prop}`, () => this._haloSync());

        this._island.connect('button-press-event', (_a, e) => {
            const btn = e.get_button();
            this._wake();
            if (btn === 3) { this._menu.toggle(); return Clutter.EVENT_STOP; }
            if (btn === 2) { this._toggleIdleMode(); return Clutter.EVENT_STOP; }
            // ilot ouvert : le clic appartient aux tuiles / boutons / barre de navigation
            if (this._expanded) return Clutter.EVENT_PROPAGATE;
            // ilot ferme : un clic l'ouvre (les notifications s'ouvrent seulement via la cloche)
            this._setExpanded(true, true);
            return Clutter.EVENT_STOP;
        });
        this._island.connect('notify::hover', () => {
            if (this._island.hover) { this._wake(); this._ccMarkSeen(); }
            if (!this._clickMode()) this._onHover();
        });
        this._island.connect('scroll-event', (_a, e) => {
            let d = e.get_scroll_direction();
            this._wake();
            if (d === Clutter.ScrollDirection.SMOOTH) {
                // pave tactile / molette haute resolution : on cumule puis on convertit en UP/DOWN
                let dy = 0;
                try { [, dy] = e.get_scroll_delta(); } catch (_e) {}
                const now = GLib.get_monotonic_time();
                if (now - (this._scrollLast || 0) > 400000) this._scrollAcc = 0;
                this._scrollLast = now;
                this._scrollAcc = (this._scrollAcc || 0) + dy;
                if (Math.abs(this._scrollAcc) < SCROLL_STEP) return Clutter.EVENT_STOP;
                d = this._scrollAcc > 0 ? Clutter.ScrollDirection.DOWN : Clutter.ScrollDirection.UP;
                this._scrollAcc = 0;
                // une page par geste : on ignore la suite du meme glissement
                if (now - (this._scrollFired || 0) < 450000) return Clutter.EVENT_STOP;
                this._scrollFired = now;
            }
            if (this._expanded) {
                if (d === Clutter.ScrollDirection.UP || d === Clutter.ScrollDirection.DOWN)
                    this._switchView(d === Clutter.ScrollDirection.DOWN ? 1 : -1);
            } else if (this._isMedia) {
                if (d === Clutter.ScrollDirection.UP) this._control('Next');
                else if (d === Clutter.ScrollDirection.DOWN) this._control('Previous');
            } else if (this._mode() === 'quotes') {
                this._nextQuote(d === Clutter.ScrollDirection.DOWN ? -1 : 1);
            }
            return Clutter.EVENT_STOP;
        });
    }

    _buildMenu() {
        this._menu = new PopupMenu.PopupMenu(this._island, 0.5, St.Side.TOP);
        this._menu.actor.add_style_class_name('di-menu');
        Main.uiGroup.add_child(this._menu.actor);
        this._menu.actor.hide();
        this._menuMgr = new PopupMenu.PopupMenuManager(this._island);
        this._menuMgr.addMenu(this._menu);

        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('Au repos'));
        this._miWeather = new PopupMenu.PopupMenuItem('🌤️  Heure + météo');
        this._miWeather.connect('activate', () => this._settings.set_string('idle-mode', 'weather'));
        this._miQuotes = new PopupMenu.PopupMenuItem('⚔️  Heure + paroles anime');
        this._miQuotes.connect('activate', () => this._settings.set_string('idle-mode', 'quotes'));
        this._miStats = new PopupMenu.PopupMenuItem('📊  Ressources (CPU, RAM, temp…)');
        this._miStats.connect('activate', () => this._settings.set_string('idle-mode', 'stats'));
        this._miMascot = new PopupMenu.PopupMenuItem('🐱  Mascotte (yeux qui clignent)');
        this._miMascot.connect('activate', () => this._settings.set_string('idle-mode', 'mascot'));
        this._menu.addMenuItem(this._miWeather);
        this._menu.addMenuItem(this._miQuotes);
        this._menu.addMenuItem(this._miStats);
        this._menu.addMenuItem(this._miMascot);
        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('Îlot'));
        const hide = new PopupMenu.PopupMenuItem('🙈  Masquer (survoler pour revenir)');
        hide.connect('activate', () => { this._pinned = false; this._expanded = false; this._hidden = true; this._refresh(); });
        this._menu.addMenuItem(hide);
        this._miPin = new PopupMenu.PopupSwitchMenuItem('📌  Épingler la carte ouverte', false);
        this._miPin.connect('toggled', (_i, on) => { this._pinned = on; this._setExpanded(on || this._island.hover, true); });
        this._menu.addMenuItem(this._miPin);
        this._miClick = new PopupMenu.PopupSwitchMenuItem('👆  Déployer au clic (pas au survol)', false);
        this._miClick.connect('toggled', (_i, on) => this._settings.set_string('expand-mode', on ? 'click' : 'hover'));
        this._menu.addMenuItem(this._miClick);
        this._miKeycast = new PopupMenu.PopupSwitchMenuItem('⌨️  Afficher les touches à l\'écran', false);
        this._miKeycast.connect('toggled', (_i, on) => this._settings.set_boolean('keycast', on));
        this._menu.addMenuItem(this._miKeycast);
        this._miLyrics = new PopupMenu.PopupSwitchMenuItem('🎤  Paroles synchronisées', false);
        this._miLyrics.connect('toggled', (_i, on) => this._settings.set_boolean('lyrics', on));
        this._menu.addMenuItem(this._miLyrics);
        this._miAppr = new PopupMenu.PopupSwitchMenuItem('🤖  Approuver Claude Code depuis l\'îlot', false);
        this._miAppr.connect('toggled', (_i, on) => this._settings.set_boolean('island-approvals', on));
        this._menu.addMenuItem(this._miAppr);
        const notifs = new PopupMenu.PopupMenuItem('🔔  Notifications');
        notifs.connect('activate', () => this._togglePanel());
        this._menu.addMenuItem(notifs);

        // sous-menus Transparence / Theme
        this._miOpacity = new PopupMenu.PopupSubMenuMenuItem('🌫️  Transparence');
        this._opacityItems = OPACITIES.map(o => {
            const it = new PopupMenu.PopupMenuItem(o === 100 ? 'Opaque (100 %)' : `${o} %`);
            it.connect('activate', () => this._settings.set_int('opacity', o));
            this._miOpacity.menu.addMenuItem(it);
            return [it, o];
        });
        this._menu.addMenuItem(this._miOpacity);
        this._miTheme = new PopupMenu.PopupSubMenuMenuItem('🎨  Thème');
        this._themeItems = Object.entries(THEMES).map(([id, [label]]) => {
            const it = new PopupMenu.PopupMenuItem(label);
            it.connect('activate', () => this._settings.set_string('theme', id));
            this._miTheme.menu.addMenuItem(it);
            return [it, id];
        });
        this._menu.addMenuItem(this._miTheme);

        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const refresh = new PopupMenu.PopupMenuItem('↻  Actualiser la météo');
        refresh.connect('activate', () => this._fetchWeather());
        this._menu.addMenuItem(refresh);
        const clear = new PopupMenu.PopupMenuItem('🧹  Effacer les notifications');
        clear.connect('activate', () => { this._notifs = []; this._updateBadge(); if (this._panelOpen) this._renderPanel(); });
        this._menu.addMenuItem(clear);
        const prefs = new PopupMenu.PopupMenuItem('⚙️  Réglages…');
        prefs.connect('activate', () => { try { this.openPreferences(); } catch (_e) {} });
        this._menu.addMenuItem(prefs);

        this._menu.connect('open-state-changed', (_m, open) => {
            if (open) this._syncMenu();
            else if (this._expanded && !this._clickMode()) this._onHover();   // le pointeur a pu partir pendant le menu
        });
    }

    _syncMenu() {
        const dot = on => (on ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
        const mode = this._mode();
        for (const [item, m] of [[this._miWeather, 'weather'], [this._miQuotes, 'quotes'], [this._miStats, 'stats'], [this._miMascot, 'mascot']])
            item.setOrnament(dot(mode === m));
        const op = this._settings.get_int('opacity');
        for (const [it, o] of this._opacityItems) it.setOrnament(dot(o === op));
        const th = this._settings.get_string('theme');
        for (const [it, id] of this._themeItems) it.setOrnament(dot(id === th));
        this._miPin.setToggleState(this._pinned);
        this._miClick.setToggleState(this._clickMode());
        this._miKeycast.setToggleState(this._settings.get_boolean('keycast'));
        this._miLyrics.setToggleState(this._settings.get_boolean('lyrics'));
        this._miAppr.setToggleState(this._settings.get_boolean('island-approvals'));
    }

    _clickMode() { return this._settings.get_string('expand-mode') === 'click'; }

    _startQuoteTimer() {
        if (this._quoteId) GLib.source_remove(this._quoteId);
        const s = this._settings.get_int('quote-interval') || QUOTE_EVERY_S;
        this._quoteId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, s, () => { this._nextQuote(); return GLib.SOURCE_CONTINUE; });
    }

    _startWater() {
        if (this._waterId) { GLib.source_remove(this._waterId); this._waterId = 0; }
        if (!this._settings.get_boolean('water-reminder')) return;
        const mins = Math.max(15, this._settings.get_int('water-interval'));
        this._waterId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, mins * 60, () => {
            this._flash({app: '💧 Hydratation', title: 'Pense à boire un verre d\'eau', iconName: 'emblem-shared-symbolic'});
            return GLib.SOURCE_CONTINUE;
        });
    }

    // ================= KEYCAST (touches à l'écran) =================
    // Relance le daemon Python (lecture /dev/input) et affiche chaque ligne reçue
    // comme une pastille au bas de l'écran, qui s'estompe après un délai.
    _keycastPath() {
        const home = GLib.get_home_dir();
        const cands = [
            GLib.build_filenamev([home, '.local', 'share', 'shadow-desktop', 'keycast', 'keycast-daemon.py']),
            GLib.build_filenamev([this.path, 'keycast-daemon.py']),
        ];
        for (const p of cands) if (GLib.file_test(p, GLib.FileTest.EXISTS)) return p;
        return null;
    }

    _keycastApply() {
        if (this._settings.get_boolean('keycast')) this._keycastStart();
        else this._keycastStop();
    }

    _keycastBuild() {
        if (this._kcRow) return;
        this._kcRow = new St.Widget({layout_manager: new Clutter.BinLayout(), reactive: false});
        this._kcChips = new St.BoxLayout({
            style_class: 'di-keycast',
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.END,
        });
        this._kcRow.add_child(this._kcChips);
        Main.layoutManager.addChrome(this._kcRow, {affectsStruts: false, trackFullscreen: true});
        this._keycastPosition();
    }

    _keycastPosition() {
        if (!this._kcRow) return;
        const m = Main.layoutManager.primaryMonitor;
        if (!m) return;
        this._kcRow.set_size(m.width, 120);
        this._kcRow.set_position(m.x, m.y + m.height - 170);
    }

    _keycastStart() {
        this._kcWant = true;
        if (this._kcProc) return;
        const path = this._keycastPath();
        if (!path) {
            Main.notify('Dynamic Island', "keycast : daemon introuvable (keycast-daemon.py)");
            this._settings.set_boolean('keycast', false);
            return;
        }
        this._keycastBuild();
        try {
            this._kcProc = Gio.Subprocess.new(['python3', '-u', path],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch (_e) {
            Main.notify('Dynamic Island', "keycast : lancement impossible");
            this._settings.set_boolean('keycast', false);
            return;
        }
        const proc = this._kcProc;
        this._kcCancel = new Gio.Cancellable();
        this._kcStream = new Gio.DataInputStream({base_stream: proc.get_stdout_pipe()});
        this._keycastRead();
        proc.wait_async(null, () => {
            if (this._kcProc !== proc) return;      // déjà remplacé/arrêté
            this._kcProc = null;
            if (this._kcWant) {                     // mort inattendue : on relance
                const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
                    this._kcTimers.delete(id);
                    if (this._kcWant) this._keycastStart();
                    return GLib.SOURCE_REMOVE;
                });
                this._kcTimers.add(id);
            }
        });
    }

    _keycastRead() {
        if (!this._kcStream) return;
        this._kcStream.read_line_async(GLib.PRIORITY_DEFAULT, this._kcCancel, (stream, res) => {
            let line = null;
            try { [line] = stream.read_line_finish_utf8(res); }
            catch (_e) { return; }                  // annulé / erreur : on arrête la boucle
            if (line === null) return;              // fin de flux
            line = line.trim();
            if (line.length) this._keycastShow(line);
            this._keycastRead();
        });
    }

    _keycastShow(text) {
        if (!this._kcChips) return;
        const chip = new St.Label({style_class: 'di-key-chip', text});
        chip.opacity = 0;
        this._kcChips.add_child(chip);
        const kids = this._kcChips.get_children();
        if (kids.length > 7) kids[0].destroy();
        chip.ease({opacity: 255, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        const ttl = this._settings.get_int('keycast-timeout');
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ttl, () => {
            this._kcTimers.delete(id);
            try {                                   // la pastille a pu être détruite entre-temps
                if (chip.get_parent()) {
                    chip.ease({opacity: 0, duration: 250, mode: Clutter.AnimationMode.EASE_IN_QUAD,
                        onComplete: () => { try { chip.destroy(); } catch (_e) {} }});
                }
            } catch (_e) {}
            return GLib.SOURCE_REMOVE;
        });
        this._kcTimers.add(id);
    }

    _keycastStop() {
        this._kcWant = false;
        if (this._kcCancel) { this._kcCancel.cancel(); this._kcCancel = null; }
        if (this._kcProc) { try { this._kcProc.force_exit(); } catch (_e) {} this._kcProc = null; }
        this._kcStream = null;
        if (this._kcTimers) { for (const id of this._kcTimers) GLib.source_remove(id); this._kcTimers.clear(); }
        if (this._kcRow) { Main.layoutManager.removeChrome(this._kcRow); this._kcRow.destroy(); this._kcRow = null; this._kcChips = null; }
    }

    // ravive une couleur (pochette) : augmente la saturation et garantit assez de
    // luminosite pour un degrade vivant plutot que terne/boueux.
    _vivid(c, k = 0.5, minLum = 70) {
        const mid = (Math.max(...c) + Math.min(...c)) / 2;
        let out = c.map(v => Math.round(Math.max(0, Math.min(255, v + (v - mid) * k))));
        const lum = 0.299 * out[0] + 0.587 * out[1] + 0.114 * out[2];
        if (lum < minLum) { const f = minLum / Math.max(lum, 1); out = out.map(v => Math.round(Math.min(255, v * f))); }
        return out;
    }

    // ================= APPARENCE =================
    _applyLook() {
        if (!this._island) return;
        const id = this._settings.get_string('theme');
        const [, [r, g, b]] = THEMES[id] || THEMES.oled;
        const a = this._settings.get_int('opacity') / 100;
        for (const actor of [this._island, this._panel]) {
            if (!actor) continue;
            for (const t of Object.keys(THEMES)) actor.remove_style_class_name(`theme-${t}`);
            actor.add_style_class_name(`theme-${id}`);
            let st = `background-color: rgba(${r}, ${g}, ${b}, ${a.toFixed(2)});`;
            if (actor === this._island && this._lookKey) {
                // degrade de fond tire de la pochette (carte media deployee) :
                // couleur ravivee en haut, fondu profond vers la base Eclipse en bas.
                const c = this._vivid(this._lookKey.split(',').map(Number), 0.55);
                const mix = k => [r, g, b].map((v, i) => Math.round(v + (c[i] - v) * k)).join(', ');
                st += ` background-gradient-direction: vertical;` +
                    ` background-gradient-start: rgba(${mix(0.66)}, ${a.toFixed(2)});` +
                    ` background-gradient-end: rgba(${mix(0.04)}, ${a.toFixed(2)});`;
            }
            actor.set_style(st);
        }
        const s = this._settings.get_double('scale');
        this._island.set_pivot_point(0.5, 0);
        this._island.set_scale(s, s);
        if (this._panelOpen) this._positionPanel();
    }

    // ================= MASQUAGE AUTO =================
    _wake() {
        this._lastActive = Date.now();
        if (this._hidden) { this._hidden = false; this._refresh(); }
    }

    _checkIdleHide() {
        const secs = this._settings.get_int('auto-hide');
        if (secs <= 0 || this._hidden || this._state !== 'idle') return;
        if (this._island.hover || this._panelOpen || (this._menu && this._menu.isOpen)) { this._lastActive = Date.now(); return; }
        if (Date.now() - this._lastActive >= secs * 1000) { this._hidden = true; this._refresh(); }
    }

    _mode() { return this._settings.get_string('idle-mode'); }

    _toggleIdleMode() {
        const order = ['weather', 'quotes', 'stats', 'mascot'];
        this._settings.set_string('idle-mode', order[(order.indexOf(this._mode()) + 1) % order.length]);
    }

    // ================= ETATS / RENDU =================
    _show(state) {
        if (this._state === state) return;
        this._state = state;
        const boxes = [['idle', this._idleBox], ['media', this._mediaBox], ['notif', this._notifBox], ['exp', this._expBox], ['hidden', null]];
        for (const [s, box] of boxes) {
            if (!box) continue;
            if (s === state) { box.opacity = 0; box.show(); box.ease({opacity: 255, duration: 260, delay: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD}); }
            else box.hide();
        }
        for (const [c] of boxes) this._island.remove_style_class_name(c);
        this._island.add_style_class_name(state);
        this._haloPaint();
        // masquee = fine barre discrete (reste survolable pour revenir)
        this._island.ease({opacity: state === 'hidden' ? 110 : 255, duration: 300, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    _fit() {
        if (!this._island) return;
        let w, h;
        if (this._state === 'exp') {
            [w, h] = EXP_SIZE[this._viewName()];
            // accueil a quatre tuiles (mises a jour presentes) : plus large, pour ne rien tronquer
            if (this._viewName() === 'home' && this._hc && this._hc.mj.btn.visible) w = 616;
            // la carte média s'agrandit quand des paroles synchronisées sont dispo
            if (this._viewName() === 'media' && this._hasLyrics()) h += 62;
            h += DOTS_H;
        }
        else if (this._state === 'notif') [w, h] = [420, H_NOTIF];
        else if (this._state === 'media') [w, h] = [this._hasLyrics() ? 360 : 230, H_MEDIA];
        else if (this._state === 'hidden') [w, h] = [W_HIDDEN, H_HIDDEN];
        else [w, h] = [this._idleBox.get_preferred_width(-1)[1] + PAD_X * 2 + 2, H_IDLE];
        w = Math.min(MAX_W, Math.max(this._state === 'hidden' ? W_HIDDEN : 110, Math.round(w)));
        if (w === this._targetW && h === this._targetH) return;
        this._targetW = w; this._targetH = h;
        const mon = Main.layoutManager.primaryMonitor;
        const x = mon ? Math.round(mon.x + mon.width / 2 - w / 2) : this._island.x;
        this._island.ease({width: w, height: h, x, duration: 440, mode: Clutter.AnimationMode.EASE_OUT_BACK,
            onComplete: () => { if (this._panelOpen) this._positionPanel(); }});
    }

    _reposition() {
        const mon = Main.layoutManager.primaryMonitor;
        if (!mon || !this._island) return;
        const w = this._targetW || this._island.width;
        this._island.set_position(Math.round(mon.x + mon.width / 2 - w / 2), mon.y + 4);
    }

    _refresh(force = false) {
        if (!this._island || this._flashId) return;
        if (this._expanded) { this._show('exp'); this._renderExp(force); }
        else if (this._hidden) this._show('hidden');
        else if (this._isMedia) { this._show('media'); this._renderMedia(); }
        else { this._show('idle'); this._renderIdle(); }
        this._fit();
        this._syncArtLook();
    }

    // ================= CARROUSEL (survol) =================
    _onHover() {
        if (!this._island) return;
        if (this._hoverId) { GLib.source_remove(this._hoverId); this._hoverId = 0; }
        const want = this._island.hover;
        if (want === this._expanded) return;
        this._hoverId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, want ? HOVER_IN_MS : HOVER_OUT_MS, () => {
            this._hoverId = 0;
            if (this._island && this._island.hover === want) this._setExpanded(want);
            return GLib.SOURCE_REMOVE;
        });
    }

    _setExpanded(on, force = false) {
        if (!on && !force && (this._pinned || this._panelOpen || this._editing || (this._menu && this._menu.isOpen))) return;
        if (on === this._expanded) return;
        if (on) { this._wake(); this._ccMarkSeen(); }
        this._expanded = on;
        // on ouvre toujours sur l'accueil (tuiles Claude / musique / focus)
        if (on) this._view = 0;
        this._expKey = null;
        this._refresh();
    }

    _views() {
        const base = ['calendar', 'weather', 'system', 'controls', 'focus', 'todo', 'shelf', 'claude'];
        if (this._modes && this._modes.length) base.unshift('modes');   // juste apres l'accueil
        return this._isMedia ? ['home', 'media', ...base] : ['home', ...base];
    }

    _viewName() {
        const v = this._views();
        if (this._view >= v.length) this._view = 0;
        return v[this._view];
    }

    _switchView(step) {
        if (!this._expanded) return;
        const n = this._views().length;
        this._view = (this._view + step + n) % n;
        // glissement horizontal dans le sens de la navigation
        const dir = step > 0 ? 1 : -1;
        this._renderDots();
        this._card.remove_all_transitions();
        this._card.ease({
            opacity: 0, translation_x: -18 * dir, duration: 110, mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onComplete: () => {
                if (!this._island) return;
                this._expKey = null;
                this._refresh();
                this._card.translation_x = 18 * dir;
                this._card.ease({opacity: 255, translation_x: 0, duration: 260, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
            },
        });
    }

    _renderExp(force) {
        const v = this._viewName();
        const now = new Date();
        const t = this._track || {};
        const w = this._weather;
        const key = v === 'home' ? `home|${this._isMedia ? `${t.title}|${t.artUrl}` : '-'}`
            : v === 'calendar' ? `cal|${now.toDateString()}`
            : v === 'weather' ? `wx|${w ? w.stamp : 0}`
            : v === 'system' ? 'sys'
            : v === 'controls' ? 'ctl'
            : v === 'modes' ? `modes|${this._modeActuel}`
            : v === 'focus' ? 'focus'
            : v === 'todo' ? `todo|${this._settings.get_strv('todos').join('¦')}`
            : v === 'shelf' ? `shelf|${this._shelf.join('¦')}`
            : v === 'claude' ? `cc|${this._cc ? this._cc.ts + this._cc.state : 'x'}`
            : `md|${t.title}|${t.artist}|${t.artUrl}`;
        if (force || key !== this._expKey) {
            this._expKey = key;
            this._card.destroy_all_children();
            this._card.remove_style_class_name('new');
            this._volCleanup();
            this._shelfUi = null;
            this._mc = null;
            this._sc = null;
            this._ctl = null;
            this._ctlSlide = null;
            this._fc = null;
            this._hc = null;
            if (v === 'home') this._buildHomeCard();
            else if (v === 'calendar') this._buildCalendar(now);
            else if (v === 'weather') this._buildWeatherCard();
            else if (v === 'system') this._buildSystemCard();
            else if (v === 'controls') this._buildControlsCard();
            else if (v === 'modes') this._buildModesCard();
            else if (v === 'focus') this._buildFocusCard();
            else if (v === 'todo') this._buildTodoCard();
            else if (v === 'shelf') this._buildShelfCard();
            else if (v === 'claude') this._buildClaudeCard();
            else this._buildMediaCard();
            this._renderDots();
            this._showGlow();
        }
        if (v === 'home') this._updateHomeCard();
        if (v === 'media') this._updateMediaCard();
        if (v === 'system') this._updateSystemCard();
        if (v === 'controls') this._ctrlRefresh();
        if (v === 'focus') this._updateFocusCard();
    }

    // ================= MODES SHADOW =================
    // Les Modes de Shadow (apps/modes : Quotidien, Pentest, Focus, Jeu, Nuit) pilotes depuis l'ilot.
    // Definitions lues dans le dossier de l'appli (retrouve via le lien ~/.local/bin/shadow-modes),
    // mode actif suivi dans ~/.local/state/shadow-os/modes/actuel.
    _modesInit() {
        this._modes = [];
        this._modeActuel = 'quotidien';
        try {
            const lien = `${GLib.get_home_dir()}/.local/bin/shadow-modes`;
            if (!GLib.file_test(lien, GLib.FileTest.IS_SYMLINK)) return;
            const dossier = `${GLib.path_get_dirname(GLib.file_read_link(lien))}/definitions`;
            const it = Gio.File.new_for_path(dossier).enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
            let info;
            while ((info = it.next_file(null))) {
                const nom = info.get_name();
                if (!nom.endsWith('.json')) continue;
                try {
                    const m = JSON.parse(this._read(`${dossier}/${nom}`));
                    if (!m.id) m.id = nom.slice(0, -5);
                    this._modes.push(m);
                } catch (_e) {}
            }
            this._modes.sort((a, b) => (a.ordre ?? 99) - (b.ordre ?? 99));
            this._modesCmd = lien;
            const etat = `${GLib.get_user_state_dir()}/shadow-os/modes`;
            GLib.mkdir_with_parents(etat, 0o755);
            this._modeFichier = `${etat}/actuel`;
            this._modeMon = Gio.File.new_for_path(etat).monitor_directory(Gio.FileMonitorFlags.NONE, null);
            this._modeMonId = this._modeMon.connect('changed', () => this._modeLire());
            this._modeLire();
        } catch (_e) { this._modes = []; }
    }

    _modeLire() {
        if (!this._modeFichier) return;
        const id = String(this._read(this._modeFichier) || 'quotidien').trim() || 'quotidien';
        if (id === this._modeActuel) return;
        this._modeActuel = id;
        if (this._island && this._expanded && this._viewName() === 'modes') { this._expKey = null; this._refresh(); }
    }

    _modesStop() {
        try {
            if (this._modeMon) {
                if (this._modeMonId) this._modeMon.disconnect(this._modeMonId);
                this._modeMon.cancel();
            }
        } catch (_e) {}
        this._modeMon = null; this._modeMonId = 0; this._modes = []; this._modesCmd = null; this._modeFichier = null;
    }

    _modeActiver(id) {
        if (!this._modesCmd || id === this._modeActuel) return;
        // retour visuel immediat ; a la fin de la commande on relit l'etat reel (echec = retour a l'ancien)
        this._sh([this._modesCmd, 'activer', id], () => { this._modeActuel = null; this._modeLire(); });
        this._modeActuel = id;
        this._expKey = null;
        this._refresh();
    }

    _buildModesCard() {
        if (!this._modes || !this._modes.length) {
            this._card.add_child(new St.Label({text: 'Modes indisponibles', style_class: 'di-empty',
                x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
            return;
        }
        const row = new St.BoxLayout({style_class: 'di-modes', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        for (const m of this._modes) {
            const actif = m.id === this._modeActuel;
            const [c1, c2] = m.couleurs || ['#7C6CFF', '#FF4D8D'];
            const box = new St.BoxLayout({style_class: 'di-mode-in', ...VERT});
            const ico = new St.Icon({icon_name: m.symbole || 'shadow-os-symbolic', icon_size: 22,
                style_class: 'di-mode-ico', x_align: Clutter.ActorAlign.CENTER});
            box.add_child(ico);
            box.add_child(new St.Label({text: m.nom || m.id, style_class: 'di-mode-nom', x_align: Clutter.ActorAlign.CENTER}));
            const btn = new St.Button({style_class: `di-mode${actif ? ' actif' : ''}`, child: box, x_expand: true, can_focus: true});
            if (actif) btn.set_style(`background-gradient-direction: vertical; background-gradient-start: ${c1}; background-gradient-end: ${c2};`);
            else ico.set_style(`color: ${c1};`);
            btn.connect('clicked', () => { try { this._modeActiver(m.id); } catch (_e) {} });
            row.add_child(btn);
        }
        this._card.add_child(row);
    }

    // ================= RESSOURCES =================
    _mkGauge(key, tag, color, w, cls) {
        const box = new St.BoxLayout({style_class: cls, ...VERT, y_align: Clutter.ActorAlign.CENTER});
        const row = new St.BoxLayout({style_class: `${cls}-row`});
        const dot = new St.Widget({style_class: `${cls}-dot`, y_align: Clutter.ActorAlign.CENTER});
        dot.set_size(6, 6);
        dot.set_style(`background-color: ${color};`);
        row.add_child(dot);
        row.add_child(new St.Label({text: tag, style_class: `${cls}-tag`, y_align: Clutter.ActorAlign.CENTER}));
        const val = new St.Label({text: '--', style_class: `${cls}-val`, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        row.add_child(val);
        box.add_child(row);
        const track = new St.Widget({style_class: `${cls}-track`});
        track.set_size(w, 3);
        const fill = new St.Widget({style_class: `${cls}-fill`});
        fill.set_size(0, 3);
        fill.set_style(`background-color: ${color};`);
        track.add_child(fill);
        box.add_child(track);
        return {key, color, box, val, fill, w};
    }

    _updateGauges(gauges) {
        const s = this._stats;
        for (const g of gauges) {
            const v = s[g.key];
            if (v == null) { g.val.set_text('--'); g.fill.set_width(0); continue; }
            let txt, frac;
            if (g.key === 'temp') { txt = `${Math.round(v)}°`; frac = v / 100; }
            else if (g.key === 'bat') { txt = `${Math.round(v)}%${s.charging ? '⚡' : ''}`; frac = v / 100; }
            else { txt = `${Math.round(v)}%`; frac = v / 100; }
            g.val.set_text(txt);
            g.fill.ease({width: Math.round(Math.max(0, Math.min(1, frac)) * g.w), duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            // rouge quand ca chauffe / batterie faible
            const danger = (g.key === 'temp' && v >= TEMP_HOT) || (g.key === 'bat' && v <= BAT_ALERTS[0] && !s.charging)
                || ((g.key === 'cpu' || g.key === 'ram') && v >= 90);
            g.fill.set_style(`background-color: ${danger ? '#ff453a' : g.color};`);
        }
    }

    _buildSystemCard() {
        const col = new St.BoxLayout({style_class: 'di-sys', ...VERT, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const head = new St.BoxLayout({style_class: 'di-sys-head'});
        head.add_child(new St.Label({text: 'Système', style_class: 'di-sys-title', x_expand: true}));
        const net = new St.Label({style_class: 'di-sys-net'});
        head.add_child(net);
        col.add_child(head);
        const grid = new St.BoxLayout({style_class: 'di-sys-grid', ...VERT});
        const gauges = [];
        let row = null;
        GAUGES.forEach(([key, tag, color], i) => {
            if (i % 3 === 0) { row = new St.BoxLayout({style_class: 'di-sys-row'}); grid.add_child(row); }
            const g = this._mkGauge(key, tag, color, 100, 'di-gauge');
            row.add_child(g.box);
            gauges.push(g);
        });
        // derniere case : uptime
        const up = new St.BoxLayout({style_class: 'di-gauge', ...VERT, y_align: Clutter.ActorAlign.CENTER});
        up.add_child(new St.Label({text: 'ALLUMÉ DEPUIS', style_class: 'di-gauge-tag'}));
        const upVal = new St.Label({style_class: 'di-gauge-val'});
        up.add_child(upVal);
        row.add_child(up);
        col.add_child(grid);
        this._card.add_child(col);
        this._sc = {gauges, net, upVal};
    }

    _updateSystemCard() {
        const sc = this._sc;
        if (!sc) return;
        this._updateGauges(sc.gauges);
        const s = this._stats;
        sc.net.set_text(s.rx != null ? `↓ ${this._fmtRate(s.rx)}   ↑ ${this._fmtRate(s.tx)}` : '');
        sc.upVal.set_text(s.uptime || '--');
    }

    // ================= CONTROLES (volume / luminosite / fonds) =================
    _wallDir() {
        return GLib.build_filenamev([GLib.get_home_dir(), '.local', 'share', 'shadow-desktop', 'wallpapers']);
    }

    // lance une commande ; si onDone est fourni, capture stdout et le lui passe
    _sh(argv, onDone) {
        try {
            const flags = onDone ? (Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE)
                                 : Gio.SubprocessFlags.STDERR_SILENCE;
            const p = Gio.Subprocess.new(argv, flags);
            if (onDone) {
                p.communicate_utf8_async(null, null, (proc, res) => {
                    let out = '';
                    try { [, out] = proc.communicate_utf8_finish(res); } catch (_e) {}
                    try { onDone(out || ''); } catch (_e) {}
                });
            }
        } catch (_e) {}
    }

    // ligne « centre de controle » : [bouton icone] [curseur] [valeur]
    _ctlSlider(iconName, onIcon) {
        const row = new St.BoxLayout({style_class: 'di-ctl-row', x_expand: true});
        const btn = this._mkBtn(iconName, '', onIcon || (() => {}), 'di-ctl-ico');
        const slider = new Slider(0);
        slider.x_expand = true;
        slider.y_align = Clutter.ActorAlign.CENTER;
        const val = new St.Label({text: '--', style_class: 'di-ctl-val', y_align: Clutter.ActorAlign.CENTER});
        row.add_child(btn);
        row.add_child(slider);
        row.add_child(val);
        return {row, btn, slider, val, sync: false};
    }

    _buildControlsCard() {
        const col = new St.BoxLayout({style_class: 'di-ctl', ...VERT, x_expand: true, y_align: Clutter.ActorAlign.CENTER});

        // --- volume (wpctl, plafonne a 100 %) ---
        const vol = this._ctlSlider('audio-volume-high-symbolic',
            () => this._sh(['wpctl', 'set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle'], () => this._ctrlRefresh()));
        vol.slider.connect('notify::value', () => {
            if (vol.sync) return;
            vol.val.set_text(`${Math.round(vol.slider.value * 100)} %`);
            this._volSet({spk: vol.btn}, vol.slider.value);
        });
        col.add_child(vol.row);

        // --- luminosite (gestionnaire du shell, GNOME 49+) ---
        const bri = this._ctlSlider('display-brightness-symbolic');
        const scale = Main.brightnessManager ? Main.brightnessManager.globalScale : null;
        if (scale) {
            const pull = () => {
                bri.sync = true;
                bri.slider.value = scale.value;
                bri.sync = false;
                bri.val.set_text(`${Math.round(scale.value * 100)} %`);
            };
            bri.slider.connect('notify::value', () => {
                if (bri.sync) return;
                scale.value = bri.slider.value;
                bri.val.set_text(`${Math.round(bri.slider.value * 100)} %`);
            });
            try { scale.connectObject('notify::value', pull, bri.slider); } catch (_e) {}
            pull();
            col.add_child(bri.row);
        }

        // --- connectivite : Wi-Fi / Bluetooth / Ne pas deranger (facon centre de controle) ---
        const conn = new St.BoxLayout({style_class: 'di-ctl-pills', x_expand: true});
        this._ctlToggles = [];
        const toggle = (icon, label, onClick) => {
            const box = new St.BoxLayout({style_class: 'di-pill-in', x_align: Clutter.ActorAlign.CENTER});
            const ic = new St.Icon({icon_name: icon, icon_size: 15, y_align: Clutter.ActorAlign.CENTER});
            box.add_child(ic);
            const l = new St.Label({text: label, y_align: Clutter.ActorAlign.CENTER});
            box.add_child(l);
            const b = new St.Button({style_class: 'di-ctl-wbtn di-ctl-toggle', child: box, x_expand: true, can_focus: false});
            b.connect('clicked', () => { try { onClick(b); } catch (_e) {} });
            b._icon = ic; b._label = l; b._base = label;
            conn.add_child(b);
            this._ctlToggles.push(b);
            return b;
        };
        toggle('network-wireless-symbolic', 'Wi-Fi', b => {
            const want = !b._on;
            this._sh(['nmcli', 'radio', 'wifi', want ? 'on' : 'off'], () => this._ctrlRefresh());
        })._kind = 'wifi';
        toggle('bluetooth-symbolic', 'Bluetooth', b => {
            const want = !b._on;
            this._sh(['rfkill', want ? 'unblock' : 'block', 'bluetooth'], () => this._ctrlRefresh());
        })._kind = 'bt';
        toggle('notifications-symbolic', 'Notifs', b => {
            const want = !b._on;   // _on = notifications affichees
            this._sh(['gsettings', 'set', 'org.gnome.desktop.notifications', 'show-banners', want ? 'true' : 'false'],
                () => this._ctrlRefresh());
        })._kind = 'dnd';
        col.add_child(conn);

        // --- fonds d'ecran ---
        const wd = this._wallDir();
        const next = GLib.build_filenamev([wd, 'wallpaper-next.sh']);
        const dl = GLib.build_filenamev([wd, 'wallpaper-dl.sh']);
        const ctl = GLib.build_filenamev([wd, 'slideshow-ctl.sh']);
        const wallRow = new St.BoxLayout({style_class: 'di-ctl-pills', x_expand: true});
        this._ctlSlide = null;
        const pill = (icon, text, cb) => {
            const box = new St.BoxLayout({style_class: 'di-pill-in'});
            box.add_child(new St.Icon({icon_name: icon, icon_size: 13, y_align: Clutter.ActorAlign.CENTER}));
            const l = new St.Label({text, y_align: Clutter.ActorAlign.CENTER});
            box.add_child(l);
            const b = new St.Button({style_class: 'di-ctl-wbtn', child: box, x_expand: true, can_focus: false});
            b.connect('clicked', () => { try { cb(); } catch (_e) {} });
            b._label = l;
            wallRow.add_child(b);
            return b;
        };
        if (GLib.file_test(next, GLib.FileTest.EXISTS)) {
            pill('image-x-generic-symbolic', 'Fond suivant', () => this._sh(['bash', next, 'all']));
            pill('folder-download-symbolic', 'Télécharger', () => {
                Main.notify('Fonds d\'écran', 'Téléchargement en cours…');
                this._sh(['bash', dl, 'both', '12'], () => Main.notify('Fonds d\'écran', 'Téléchargement terminé.'));
            });
            this._ctlSlide = pill('media-playlist-shuffle-symbolic', 'Diaporama', () => this._slideToggle(ctl));
        } else {
            wallRow.add_child(new St.Label({text: 'Scripts de fonds d\'écran non installés', style_class: 'di-ctl-note', x_expand: true}));
        }
        col.add_child(wallRow);

        this._card.add_child(col);
        this._ctl = {vol};
    }

    _slideToggle(ctl) {
        this._sh(['systemctl', '--user', 'is-active', 'slideshow.timer'], out => {
            const on = out.trim() === 'active';
            this._sh(['bash', ctl, on ? 'off' : 'on'], () => {
                Main.notify('Diaporama', on ? 'Diaporama désactivé.' : 'Diaporama activé.');
                this._ctrlRefresh();
            });
        });
    }

    _ctrlRefresh() {
        const c = this._ctl;
        if (!c) return;
        this._sh(['wpctl', 'get-volume', '@DEFAULT_AUDIO_SINK@'], out => {
            if (!this._ctl || this._ctl !== c) return;
            try {
                const m = out.match(/Volume:\s*([\d.]+)/);
                const muted = /MUTED/.test(out);
                const v = m ? Math.max(0, Math.min(1, parseFloat(m[1]))) : null;
                if (v !== null && !c.vol.slider._dragging) {
                    c.vol.sync = true;
                    c.vol.slider.value = v;
                    c.vol.sync = false;
                }
                c.vol.val.set_text(muted ? 'coupé' : (v !== null ? `${Math.round(v * 100)} %` : '--'));
                c.vol.btn.child.icon_name = muted ? 'audio-volume-muted-symbolic'
                    : (v !== null && v < 0.34 ? 'audio-volume-low-symbolic'
                    : (v !== null && v < 0.67 ? 'audio-volume-medium-symbolic' : 'audio-volume-high-symbolic'));
            } catch (_e) {}
        });
        if (this._ctlSlide) {
            this._sh(['systemctl', '--user', 'is-active', 'slideshow.timer'], out => {
                if (!this._ctlSlide) return;
                try {
                    const on = out.trim() === 'active';
                    this._ctlSlide._label.set_text(on ? 'Diaporama · on' : 'Diaporama');
                    if (on) this._ctlSlide.add_style_class_name('on'); else this._ctlSlide.remove_style_class_name('on');
                } catch (_e) {}
            });
        }
        this._ctlTogglesRefresh();
    }

    // met a jour l'etat visuel des bascules Wi-Fi / Bluetooth / Notifs
    _ctlTogglesRefresh() {
        const ts = this._ctlToggles;
        if (!ts || !ts.length) return;
        const set = (kind, on) => {
            const b = ts.find(x => x._kind === kind);
            if (!b) return;
            try {
                b._on = on;
                if (on) b.add_style_class_name('on'); else b.remove_style_class_name('on');
                b._icon.opacity = on ? 255 : 120;
            } catch (_e) {}
        };
        this._sh(['nmcli', 'radio', 'wifi'], out => set('wifi', out.trim() === 'enabled'));
        this._sh(['rfkill', 'list', 'bluetooth'], out => set('bt', /Soft blocked:\s*no/i.test(out)));
        this._sh(['gsettings', 'get', 'org.gnome.desktop.notifications', 'show-banners'],
            out => {
                const shown = out.trim() === 'true';
                const b = this._ctlToggles && this._ctlToggles.find(x => x._kind === 'dnd');
                if (!b) return;
                try {
                    b._on = shown;
                    if (shown) b.add_style_class_name('on'); else b.remove_style_class_name('on');
                    b._label.set_text(shown ? 'Notifs' : 'Silence');
                    b._icon.icon_name = shown ? 'notifications-symbolic' : 'notifications-disabled-symbolic';
                    b._icon.opacity = 255;
                } catch (_e) {}
            });
    }

    // ================= MINUTEUR / POMODORO =================
    _pomoDur(mode) { return 60 * this._settings.get_int(mode === 'break' ? 'break-minutes' : 'focus-minutes'); }

    _pomoToggle() {
        this._pomo.running = !this._pomo.running;
        if (this._pomo.running) {
            if (this._pomo.remaining <= 0) this._pomo.remaining = this._pomoDur(this._pomo.mode);
            if (!this._pomoId) this._pomoId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => this._pomoTick());
        }
        this._updateFocusCard();
    }

    _pomoTick() {
        if (!this._island || !this._pomo.running) { this._pomoId = 0; return GLib.SOURCE_REMOVE; }
        this._pomo.remaining -= 1;
        if (this._pomo.remaining <= 0) {
            const done = this._pomo.mode;
            this._pomo.mode = done === 'focus' ? 'break' : 'focus';
            this._pomo.remaining = this._pomoDur(this._pomo.mode);
            this._pomo.running = false;
            this._pomoId = 0;
            Main.notify('⏱️ Pomodoro', done === 'focus' ? 'Session terminée — fais une pause !' : 'Pause finie — au boulot !');
            this._wake();
            this._updateFocusCard();
            return GLib.SOURCE_REMOVE;
        }
        this._updateFocusCard();
        return GLib.SOURCE_CONTINUE;
    }

    _pomoSetMode(mode) {
        this._pomo.mode = mode;
        this._pomo.running = false;
        if (this._pomoId) { GLib.source_remove(this._pomoId); this._pomoId = 0; }
        this._pomo.remaining = this._pomoDur(mode);
        this._updateFocusCard();
    }

    _pomoReset() {
        this._pomo.running = false;
        if (this._pomoId) { GLib.source_remove(this._pomoId); this._pomoId = 0; }
        this._pomo.remaining = this._pomoDur(this._pomo.mode);
        this._updateFocusCard();
    }

    _buildFocusCard() {
        const col = new St.BoxLayout({style_class: 'di-focus', ...VERT, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const tabs = new St.BoxLayout({style_class: 'di-focus-tabs', x_align: Clutter.ActorAlign.CENTER});
        const fBtn = this._mkBtn(null, 'Focus', () => this._pomoSetMode('focus'), 'di-focus-tab');
        const bBtn = this._mkBtn(null, 'Pause', () => this._pomoSetMode('break'), 'di-focus-tab');
        tabs.add_child(fBtn); tabs.add_child(bBtn);
        col.add_child(tabs);
        const time = new St.Label({style_class: 'di-focus-time', x_align: Clutter.ActorAlign.CENTER});
        col.add_child(time);
        const track = new St.Widget({style_class: 'di-focus-track', x_align: Clutter.ActorAlign.CENTER});
        track.set_size(FOCUS_BAR_W, 4);
        const fill = new St.Widget({style_class: 'di-focus-fill'});
        fill.set_size(0, 4);
        track.add_child(fill);
        col.add_child(track);
        const ctr = new St.BoxLayout({style_class: 'di-focus-ctr', x_align: Clutter.ActorAlign.CENTER});
        const play = this._mkBtn('media-playback-start-symbolic', '', () => this._pomoToggle(), 'di-cbtn di-cbtn-main');
        ctr.add_child(play);
        ctr.add_child(this._mkBtn('view-refresh-symbolic', '', () => this._pomoReset(), 'di-cbtn'));
        col.add_child(ctr);
        this._card.add_child(col);
        this._fc = {time, play, fBtn, bBtn, fill};
        this._updateFocusCard();
    }

    _updateFocusCard() {
        this._updateHomeCard();
        const fc = this._fc;
        if (!fc) return;
        const r = Math.max(0, this._pomo.remaining);
        const mm = String(Math.floor(r / 60)).padStart(2, '0');
        const ss = String(r % 60).padStart(2, '0');
        try {
            fc.time.set_text(`${mm}:${ss}`);
            const full = this._pomoDur(this._pomo.mode) || 1;
            fc.fill.set_width(Math.round(FOCUS_BAR_W * Math.min(1, 1 - r / full)));
            fc.play.child.icon_name = this._pomo.running ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
            fc.fBtn.remove_style_class_name('active');
            fc.bBtn.remove_style_class_name('active');
            (this._pomo.mode === 'focus' ? fc.fBtn : fc.bBtn).add_style_class_name('active');
        } catch (_e) {}
    }

    // ================= TO-DO =================
    _todoSet(list) {
        this._settings.set_strv('todos', list);
        this._expKey = null;
        this._refresh(true);
    }

    _todoToggle(i) {
        const list = this._settings.get_strv('todos');
        if (i < 0 || i >= list.length) return;
        const done = list[i].startsWith('1|');
        list[i] = (done ? '0|' : '1|') + list[i].slice(2);
        this._todoSet(list);
    }

    _todoRemove(i) {
        const list = this._settings.get_strv('todos');
        if (i < 0 || i >= list.length) return;
        list.splice(i, 1);
        this._todoSet(list);
    }

    _todoAdd(text) {
        text = String(text || '').replace(/\s+/g, ' ').trim();
        if (!text) return;
        const list = this._settings.get_strv('todos');
        list.push(`0|${text}`);
        this._todoSet(list);
    }

    // saisie au clavier : l'ilot prend le clavier le temps de taper (comme un menu du panneau)
    _todoEditStart(entry) {
        if (this._editing || !entry || !entry.get_stage()) return;
        try {
            this._editGrab = Main.pushModal(entry, {actionMode: Shell.ActionMode.POPUP});
        } catch (_e) { this._editGrab = null; }
        this._editing = true;
        this._editEntry = entry;
        global.stage.set_key_focus(entry);
        entry.add_style_class_name('editing');
        // un clic hors de l'ilot termine la saisie
        this._editStageId = global.stage.connect('captured-event', (_s, e) => {
            try {
                if (e.type() !== Clutter.EventType.BUTTON_PRESS) return Clutter.EVENT_PROPAGATE;
                const target = global.stage.get_event_actor ? global.stage.get_event_actor(e) : e.get_source();
                if (!target || !this._island || !this._island.contains(target)) this._todoEditEnd();
            } catch (_e) {}
            return Clutter.EVENT_PROPAGATE;
        });
    }

    _todoEditEnd() {
        if (!this._editing) return;
        this._editing = false;
        if (this._editStageId) { global.stage.disconnect(this._editStageId); this._editStageId = 0; }
        try { if (this._editGrab) Main.popModal(this._editGrab); } catch (_e) {}
        this._editGrab = null;
        try { if (this._editEntry && this._editEntry.get_stage()) { this._editEntry.remove_style_class_name('editing'); global.stage.set_key_focus(null); } } catch (_e) {}
        this._editEntry = null;
        if (!this._clickMode()) this._onHover();
    }

    _buildTodoCard() {
        const col = new St.BoxLayout({style_class: 'di-todo', ...VERT, x_expand: true});
        const list = this._settings.get_strv('todos');
        const done = list.filter(t => t.startsWith('1|')).length;

        const head = new St.BoxLayout({style_class: 'di-todo-head'});
        head.add_child(new St.Label({text: 'À faire', style_class: 'di-sys-title', x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
        head.add_child(new St.Label({text: list.length ? `${done}/${list.length}` : '', style_class: 'di-todo-count', y_align: Clutter.ActorAlign.CENTER}));
        if (done > 0) {
            const clr = this._mkBtn(null, 'Effacer terminées',
                () => this._todoSet(this._settings.get_strv('todos').filter(t => !t.startsWith('1|'))), 'di-todo-clear');
            head.add_child(clr);
        }
        col.add_child(head);

        if (list.length === 0) {
            col.add_child(new St.Label({text: 'Rien à faire. Ajoute une tâche ci-dessous.', style_class: 'di-ctl-note'}));
        } else {
            const box = new St.BoxLayout({style_class: 'di-todo-list', ...VERT, x_expand: true});
            list.forEach((raw, i) => {
                const isDone = raw.startsWith('1|');
                const row = new St.BoxLayout({style_class: `di-todo-row${isDone ? ' done' : ''}`, x_expand: true, reactive: true, track_hover: true});
                const check = new St.Button({style_class: `di-todo-check${isDone ? ' done' : ''}`, can_focus: false,
                    child: new St.Icon({icon_name: isDone ? 'object-select-symbolic' : 'radio-symbolic', icon_size: 14})});
                check.connect('clicked', () => this._todoToggle(i));
                row.add_child(check);
                const txt = new St.Label({text: raw.slice(2), style_class: `di-todo-text${isDone ? ' done' : ''}`, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
                try { txt.clutter_text.ellipsize = 3; } catch (_e) {}
                row.add_child(txt);
                const del = new St.Button({style_class: 'di-todo-del', can_focus: false,
                    child: new St.Icon({icon_name: 'window-close-symbolic', icon_size: 12})});
                del.connect('clicked', () => this._todoRemove(i));
                row.add_child(del);
                box.add_child(row);
            });
            const scroll = new St.ScrollView({style_class: 'di-todo-scroll', x_expand: true, overlay_scrollbars: true,
                hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC});
            if (scroll.set_child) scroll.set_child(box); else scroll.add_actor(box);
            col.add_child(scroll);
        }

        // ligne d'ajout : [  Nouvelle tache…  ] [+]
        const addRow = new St.BoxLayout({style_class: 'di-todo-add', x_expand: true});
        const entry = new St.Entry({style_class: 'di-todo-entry', hint_text: 'Nouvelle tâche…', can_focus: true, x_expand: true});
        const submit = () => {
            const text = entry.get_text();
            this._todoEditEnd();
            if (text.trim()) { this._todoRefocus = true; this._todoAdd(text); }
        };
        entry.clutter_text.connect('activate', submit);
        entry.clutter_text.connect('key-press-event', (_a, e) => {
            if (e.get_key_symbol() === Clutter.KEY_Escape) { entry.set_text(''); this._todoEditEnd(); return Clutter.EVENT_STOP; }
            return Clutter.EVENT_PROPAGATE;
        });
        entry.connect('button-press-event', () => { this._todoEditStart(entry); return Clutter.EVENT_PROPAGATE; });
        addRow.add_child(entry);
        const plus = this._mkBtn('list-add-symbolic', '', () => {
            if (entry.get_text().trim()) submit(); else this._todoEditStart(entry);
        }, 'di-todo-plus');
        addRow.add_child(plus);
        col.add_child(addRow);

        this._card.add_child(col);
        // apres un ajout, on garde la saisie ouverte pour enchainer les taches
        if (this._todoRefocus) {
            this._todoRefocus = false;
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { try { this._todoEditStart(entry); } catch (_e) {} return GLib.SOURCE_REMOVE; });
        }
    }

    // ================= ETAGERE DE FICHIERS =================
    // Sous Wayland, un acteur du shell ne recoit pas un glisser-deposer venant de Nautilus :
    // on passe par le presse-papiers (Ctrl+C dans Nautilus, puis « Coller »).
    _shelfPath() {
        return GLib.build_filenamev([GLib.get_home_dir(), '.local', 'share', 'dynamic-island-v2', 'shelf.json']);
    }

    _uriPath(uri) {
        try { return Gio.File.new_for_uri(uri).get_path(); } catch (_e) { return null; }
    }

    _shelfLoad() {
        this._shelf = [];
        try {
            const raw = this._read(this._shelfPath());
            if (raw) {
                const d = JSON.parse(raw);
                const list = Array.isArray(d) ? d : (d && d.items) || [];
                for (const u of list) {
                    if (typeof u !== 'string' || !u.startsWith('file://') || this._shelf.includes(u)) continue;
                    const p = this._uriPath(u);
                    if (p && GLib.file_test(p, GLib.FileTest.EXISTS)) this._shelf.push(u);   // fichiers disparus ignores
                }
                this._shelf.length = Math.min(this._shelf.length, SHELF_MAX);
            }
        } catch (_e) {}
    }

    _shelfSave() {
        try {
            const path = this._shelfPath();
            GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o755);
            Gio.File.new_for_path(path).replace_contents(
                new TextEncoder().encode(JSON.stringify({version: 1, items: this._shelf}, null, 1)),
                null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        } catch (_e) {}
    }

    // retire les fichiers qui n'existent plus ; renvoie true si la liste a change
    _shelfPrune() {
        const keep = this._shelf.filter(u => { const p = this._uriPath(u); return p && GLib.file_test(p, GLib.FileTest.EXISTS); });
        if (keep.length === this._shelf.length) return false;
        this._shelf = keep;
        this._shelfSave();
        this._updateShelfBadge();
        return true;
    }

    _updateShelfBadge() {
        const n = this._shelf ? this._shelf.length : 0;
        for (const b of [this._shelfBadge, this._shelfBadgeM]) {
            if (!b) continue;
            try { b.set_text(n > 0 ? `📎 ${n}` : ''); b.visible = n > 0; } catch (_e) {}
        }
    }

    _shelfNote(text) {
        this._shelfMsg = text;
        if (this._shelfUi && this._shelfUi.msg) { try { this._shelfUi.msg.set_text(text); } catch (_e) {} }
        if (this._shelfMsgId) GLib.source_remove(this._shelfMsgId);
        this._shelfMsgId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 3000, () => {
            this._shelfMsgId = 0;
            this._shelfMsg = '';
            if (this._shelfUi && this._shelfUi.msg) { try { this._shelfUi.msg.set_text(''); } catch (_e) {} }
            return GLib.SOURCE_REMOVE;
        });
    }

    _shelfChanged() {
        this._shelfSave();
        this._updateShelfBadge();
        this._expKey = null;
        if (this._state === 'exp' && this._viewName() === 'shelf') this._refresh(true);
        else this._renderDots();
    }

    // extrait des URIs file:// d'un contenu de presse-papiers
    _shelfParse(text) {
        const out = [];
        for (let line of String(text || '').split(/\r?\n/)) {
            line = line.replace(/\0/g, '').trim();
            if (!line || line === 'copy' || line === 'cut' || line.startsWith('#')) continue;
            let uri = null;
            if (line.startsWith('file://')) uri = line;
            else if (line.startsWith('/')) { try { uri = Gio.File.new_for_path(line).get_uri(); } catch (_e) {} }
            if (!uri) continue;
            const p = this._uriPath(uri);
            if (p && GLib.file_test(p, GLib.FileTest.EXISTS) && !out.includes(uri)) out.push(uri);
        }
        return out;
    }

    _shelfPaste() {
        let cb;
        try { cb = St.Clipboard.get_default(); } catch (_e) { return; }
        const types = ['x-special/gnome-copied-files', 'text/uri-list', 'text/plain;charset=utf-8'];
        const next = i => {
            if (i >= types.length) { this._shelfNote('Aucun fichier dans le presse-papiers'); return; }
            try {
                cb.get_content(St.ClipboardType.CLIPBOARD, types[i], (_c, bytes) => {
                    let text = '';
                    try { if (bytes && bytes.get_size() > 0) text = new TextDecoder().decode(bytes.get_data()); } catch (_e) {}
                    const uris = this._shelfParse(text);
                    if (!uris.length) { next(i + 1); return; }
                    let added = 0;
                    for (const u of uris) {
                        if (this._shelf.includes(u) || this._shelf.length >= SHELF_MAX) continue;
                        this._shelf.push(u); added++;
                    }
                    this._shelfNote(added ? `${added} fichier${added > 1 ? 's' : ''} ajouté${added > 1 ? 's' : ''}` : 'Déjà sur l\'étagère');
                    this._shelfChanged();
                });
            } catch (_e) { next(i + 1); }
        };
        next(0);
    }

    _shelfOpen(uri) {
        try {
            let ctx = null;
            try { ctx = global.create_app_launch_context(0, -1); } catch (_e) {}
            Gio.AppInfo.launch_default_for_uri(uri, ctx);
        } catch (_e) { this._shelfNote('Ouverture impossible'); }
    }

    _shelfReveal(uri) {
        const fallback = () => {
            try {
                const par = Gio.File.new_for_uri(uri).get_parent();
                if (par) Gio.AppInfo.launch_default_for_uri(par.get_uri(), null);
            } catch (_e) {}
        };
        try {
            this._bus.call('org.freedesktop.FileManager1', '/org/freedesktop/FileManager1',
                'org.freedesktop.FileManager1', 'ShowItems', new GLib.Variant('(ass)', [[uri], '']),
                null, Gio.DBusCallFlags.NONE, 3000, null, (b, res) => {
                    try { b.call_finish(res); } catch (_e) { fallback(); }
                });
        } catch (_e) { fallback(); }
    }

    // remet le fichier dans le presse-papiers : Ctrl+V dans Nautilus le copie
    _shelfCopy(uri) {
        try {
            const bytes = new GLib.Bytes(new TextEncoder().encode(`copy\n${uri}`));
            St.Clipboard.get_default().set_content(St.ClipboardType.CLIPBOARD, 'x-special/gnome-copied-files', bytes);
            this._shelfNote('Copié : Ctrl+V dans Nautilus');
        } catch (_e) { this._shelfNote('Copie impossible'); }
    }

    _shelfRemove(uri) {
        this._shelf = this._shelf.filter(u => u !== uri);
        this._shelfChanged();
    }

    _buildShelfCard() {
        this._shelfPrune();
        const col = new St.BoxLayout({style_class: 'di-shelf', ...VERT, x_expand: true});
        const head = new St.BoxLayout({style_class: 'di-shelf-head'});
        head.add_child(new St.Label({text: `Étagère${this._shelf.length ? ` · ${this._shelf.length}` : ''}`,
            style_class: 'di-sys-title', y_align: Clutter.ActorAlign.CENTER}));
        const msg = new St.Label({text: this._shelfMsg || '', style_class: 'di-shelf-msg', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        head.add_child(msg);
        head.add_child(this._mkBtn(null, 'Coller', () => this._shelfPaste(), 'di-ctl-wbtn'));
        if (this._shelf.length)
            head.add_child(this._mkBtn(null, 'Tout vider', () => { this._shelf = []; this._shelfChanged(); }, 'di-ctl-wbtn'));
        col.add_child(head);

        if (!this._shelf.length) {
            col.add_child(new St.Label({text: 'Ctrl+C sur des fichiers dans Nautilus, puis « Coller ».',
                style_class: 'di-ctl-note', x_expand: true}));
        } else {
            const scroll = new St.ScrollView({style_class: 'di-shelf-scroll', y_expand: true});
            try { scroll.set_policy(St.PolicyType.NEVER, St.PolicyType.AUTOMATIC); } catch (_e) {}
            const list = new St.BoxLayout({...VERT, style_class: 'di-shelf-list'});
            if (scroll.set_child) scroll.set_child(list); else scroll.add_actor(list);
            for (const uri of this._shelf) list.add_child(this._shelfRow(uri));
            col.add_child(scroll);
        }
        this._card.add_child(col);
        this._shelfUi = {msg};
    }

    _shelfRow(uri) {
        const row = new St.BoxLayout({style_class: 'di-shelf-row', x_expand: true});
        const path = this._uriPath(uri) || '';
        const name = GLib.path_get_basename(path) || uri;
        let gicon = null;
        try {
            const isDir = GLib.file_test(path, GLib.FileTest.IS_DIR);
            gicon = Gio.content_type_get_icon(isDir ? 'inode/directory' : Gio.content_type_guess(name, null)[0]);
        } catch (_e) {}
        const icon = new St.Icon({icon_size: 20, style_class: 'di-shelf-ico', y_align: Clutter.ActorAlign.CENTER});
        try { if (gicon) icon.gicon = gicon; else icon.icon_name = 'text-x-generic'; } catch (_e) { icon.icon_name = 'text-x-generic'; }
        row.add_child(icon);
        row.add_child(new St.Label({text: this._clip(name, 30), style_class: 'di-shelf-name', x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
        row.add_child(this._mkBtn('document-open-symbolic', '', () => this._shelfOpen(uri), 'di-shelf-btn'));
        row.add_child(this._mkBtn('folder-open-symbolic', '', () => this._shelfReveal(uri), 'di-shelf-btn'));
        row.add_child(this._mkBtn('edit-copy-symbolic', '', () => this._shelfCopy(uri), 'di-shelf-btn'));
        row.add_child(this._mkBtn('window-close-symbolic', '', () => this._shelfRemove(uri), 'di-shelf-btn'));
        return row;
    }

    // ================= CLAUDE CODE (agent en direct) =================
    // Un hook Claude Code écrit l'activité dans claude-status.json ; on la surveille.
    _ccSetupMonitor() {
        try {
            const f = Gio.File.new_for_path(this._ccPath);
            this._ccMon = f.monitor_file(Gio.FileMonitorFlags.NONE, null);
            this._ccMonId = this._ccMon.connect('changed', () => {
                if (this._ccDebounce) GLib.source_remove(this._ccDebounce);
                this._ccDebounce = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
                    this._ccDebounce = 0; this._onClaudeStatus(); return GLib.SOURCE_REMOVE;
                });
            });
        } catch (_e) {}
    }

    _onClaudeStatus() {
        const raw = this._read(this._ccPath);
        if (!raw) return;
        let d;
        try { d = JSON.parse(raw); } catch (_e) { return; }
        const prev = this._cc;
        this._cc = d;
        // debut de la tache en cours (chrono de la tuile Claude)
        const busy = s => ['running', 'thinking', 'waiting'].includes(s);
        if (busy(d.state) && (!prev || !busy(prev.state) || !this._ccStart)) this._ccStart = d.ts || Date.now() / 1000;
        try {
            if (!prev) this._ccSeen = true;                 // etat deja la au demarrage : pas de halo bleu
            else if (prev.state !== d.state) {
                if (d.state === 'done') this._ccSeen = !!(this._island && (this._island.hover || this._expanded));
                this._markActivity('claude');
            }
            this._haloUpdate();
        } catch (_e) {}
        if (!prev || prev.state !== d.state) {
            if (d.state === 'done') this._playSound('complete');
            else if (d.state === 'waiting') this._playSound('message');
        }
        if (d.state === 'waiting' && (!prev || prev.state !== 'waiting'))
            this._flash({app: '🤖 Claude Code', title: d.msg || 'En attente de ta permission', iconName: 'dialog-question-symbolic'});
        if (this._state === 'exp' && this._viewName() === 'claude') { this._expKey = null; this._refresh(true); }
    }

    // ================= HALO (etat de Claude Code autour de la pastille) =================
    _haloBuild() {
        this._haloA = new St.Widget({style_class: 'di-halo', reactive: false, visible: false, opacity: 0});
        this._haloB = new St.Widget({style_class: 'di-halo', reactive: false, visible: false, opacity: 0});
        for (const h of [this._haloA, this._haloB])
            Main.layoutManager.addChrome(h, {affectsStruts: false, trackFullscreen: false});
    }

    _haloRadius() {
        const fluent = this._island && this._island.has_style_class_name('theme-fluent');
        if (this._state === 'exp') return fluent ? 12 : 32;
        if (this._state === 'notif') return fluent ? 10 : 28;
        return fluent ? 10 : 999;
    }

    // couleurs par mode : [couleur A, couleur B | null]
    _haloColors(mode) {
        if (mode === 'run') return [HALO_COL.violet, HALO_COL.blue];
        if (mode === 'wait') return [HALO_COL.amber, null];
        if (mode === 'doneBlue') return [HALO_COL.blue, null];
        if (mode === 'doneGreen') return [HALO_COL.green, null];
        return [null, null];
    }

    _haloPaint() {
        if (!this._haloA || !this._haloB) return;
        try {
            const [ca, cb] = this._haloColors(this._haloMode);
            const rad = this._haloRadius();
            const sty = (c, blur, spread) => (c
                ? `border-radius: ${rad}px; background-color: rgba(0, 0, 0, 0.01); box-shadow: 0 0 ${blur}px ${spread}px rgba(${c[0]}, ${c[1]}, ${c[2]}, 0.5);`
                : '');
            this._haloA.set_style(sty(ca, 10, 1));
            this._haloB.set_style(sty(cb, 14, 2));
            this._haloSync();
        } catch (_e) {}
    }

    // la pastille s'anime (taille/position/echelle) : le halo la suit
    _haloSync() {
        const i = this._island;
        if (!i || !this._haloA || !this._haloB) return;
        try {
            const on = this._haloMode !== 'none';
            for (const h of [this._haloA, this._haloB]) {
                if (!on) continue;
                // le halo suit la visibilite de l'ilot (cache en plein ecran)
                if (!i.visible) h.hide();
                else if (h === this._haloA || this._haloMode === 'run') h.show();
                h.set_position(i.x, i.y);
                h.set_size(i.width, i.height);
                h.set_pivot_point(0.5, 0);
                h.set_scale(i.scale_x, i.scale_y);
            }
        } catch (_e) {}
    }

    _haloLoop(h, gen, lo, hi, half, up) {
        try {
            if (gen !== this._haloGen || !h.get_stage()) return;
            h.ease({
                opacity: up ? hi : lo, duration: half, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
                onComplete: () => this._haloLoop(h, gen, lo, hi, half, !up),
            });
        } catch (_e) {}
    }

    _haloSet(mode) {
        if (!this._haloA || mode === this._haloMode) return;
        const A = this._haloA, B = this._haloB;
        const from = this._haloMode;
        this._haloMode = mode;
        const gen = ++this._haloGen;
        try {
            A.remove_all_transitions();
            B.remove_all_transitions();
            if (mode === 'none') {
                // extinction douce
                for (const h of [A, B]) {
                    h.ease({opacity: 0, duration: 300, mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                        onComplete: () => { try { if (gen === this._haloGen) h.hide(); } catch (_e) {} }});
                }
                return;
            }
            this._haloPaint();
            A.show();
            if (mode === 'run') {
                B.show();
                A.opacity = 70; B.opacity = 255;
                this._haloLoop(A, gen, 70, 255, 1000, true);          // respiration ~2 s
                this._haloLoop(B, gen, 70, 255, 1000, false);         // en opposition de phase : le halo vire orange/violet
            } else if (mode === 'wait') {
                B.hide(); B.opacity = 0;
                A.opacity = 90;
                this._haloLoop(A, gen, 90, 255, 450, true);           // plus vite
            } else if (mode === 'doneBlue') {
                B.hide(); B.opacity = 0;
                A.ease({opacity: 255, duration: 400, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            } else if (mode === 'doneGreen') {
                B.hide(); B.opacity = 0;
                if (from !== 'doneBlue') A.opacity = 255;
                // vert puis s'efface (~3 s)
                A.ease({opacity: 0, duration: 3000, mode: Clutter.AnimationMode.EASE_IN_QUAD,
                    onComplete: () => {
                        try { if (gen === this._haloGen) { this._haloMode = 'none'; A.hide(); } } catch (_e) {}
                    }});
            }
            this._haloSync();
        } catch (_e) {}
    }

    _haloUpdate() {
        if (!this._island || !this._settings) return;
        let want = 'none';
        try {
            if (this._settings.get_boolean('claude-halo') && this._cc) {
                const s = this._cc.state;
                // session Claude coupee sans hook Stop : on n'affiche pas un halo fige
                const stale = (s === 'running' || s === 'thinking' || s === 'waiting') &&
                    this._cc.ts && Date.now() / 1000 - this._cc.ts > HALO_STALE_S;
                if (stale) want = 'none';
                else if (s === 'running' || s === 'thinking') want = 'run';
                else if (s === 'waiting') want = 'wait';
                else if (s === 'done') {
                    if (!this._ccSeen) want = 'doneBlue';
                    else want = (this._haloMode === 'doneBlue' || this._haloMode === 'doneGreen') ? 'doneGreen' : 'none';
                }
            }
        } catch (_e) {}
        this._haloSet(want);
        // re-verifie plus tard pour eteindre un etat devenu perime
        if (this._haloStaleId) GLib.source_remove(this._haloStaleId);
        this._haloStaleId = want === 'none' ? 0 : GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, HALO_STALE_S + 5, () => {
            this._haloStaleId = 0;
            this._haloUpdate();
            return GLib.SOURCE_REMOVE;
        });
    }

    // l'utilisateur a « vu » l'ilot (survol / ouverture)
    _ccMarkSeen() {
        if (this._ccSeen) return;
        this._ccSeen = true;
        this._ccSeenAt = Date.now();      // la tuile passe du bleu au vert puis s'eteint
        this._haloUpdate();
    }

    _haloCleanup() {
        if (this._haloStaleId) { GLib.source_remove(this._haloStaleId); this._haloStaleId = 0; }
        this._haloGen++;
        this._haloMode = 'none';
        for (const k of ['_haloA', '_haloB']) {
            const h = this[k];
            if (!h) continue;
            try { h.remove_all_transitions(); Main.layoutManager.removeChrome(h); h.destroy(); } catch (_e) {}
            this[k] = null;
        }
    }

    // ================= LISERE D'ACTIVITE (carte avec du nouveau) =================
    _markActivity(view) {
        if (!this._activity || !this._settings || !this._settings.get_boolean('card-glow')) return;
        this._activity.add(view);
        if (this._state === 'exp') {
            if (this._viewName() === view) this._showGlow();
            else this._renderDots();
        }
    }

    _showGlow() {
        if (!this._activity || !this._card || !this._settings || !this._settings.get_boolean('card-glow')) return;
        const v = this._viewName();
        if (!this._activity.has(v)) return;
        this._card.add_style_class_name('new');
        this._renderDots();
        if (this._glowId) GLib.source_remove(this._glowId);
        this._glowId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2600, () => {
            this._glowId = 0;
            try {
                if (this._activity) this._activity.delete(v);
                if (this._card) this._card.remove_style_class_name('new');
                if (this._dots) this._renderDots();
            } catch (_e) {}
            return GLib.SOURCE_REMOVE;
        });
    }

    _clearGlow() {
        if (this._glowId) { GLib.source_remove(this._glowId); this._glowId = 0; }
        if (this._activity) this._activity.clear();
        try { if (this._card) this._card.remove_style_class_name('new'); this._renderDots(); } catch (_e) {}
    }

    _glowCleanup() {
        if (this._glowId) { GLib.source_remove(this._glowId); this._glowId = 0; }
    }

    _ccCleanup() {
        if (this._ccDebounce) { GLib.source_remove(this._ccDebounce); this._ccDebounce = 0; }
        if (this._ccMon) { try { this._ccMon.disconnect(this._ccMonId); this._ccMon.cancel(); } catch (_e) {} this._ccMon = null; }
    }

    _ccPulse(dot) {
        if (!dot || !dot.get_parent()) return;
        dot.ease({opacity: 80, duration: 650, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
            onComplete: () => { try { if (dot.get_parent()) dot.ease({opacity: 255, duration: 650, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE, onComplete: () => this._ccPulse(dot)}); } catch (_e) {} }});
    }

    _buildClaudeCard() {
        const d = this._cc || {state: 'idle'};
        const now = Date.now() / 1000;
        const live = ['running', 'thinking', 'waiting'].includes(d.state);
        const st = live && d.ts && now - d.ts > HALO_STALE_S ? 'idle' : d.state;
        const col = new St.BoxLayout({style_class: 'di-cc', ...VERT, x_expand: true, y_align: Clutter.ActorAlign.CENTER});

        // en-tete : ✳ Claude Code ............ [● etat]
        const head = new St.BoxLayout({style_class: 'di-cc-head'});
        const glyph = new St.Label({text: '✳', style_class: 'di-cc-glyph', y_align: Clutter.ActorAlign.CENTER});
        head.add_child(glyph);
        head.add_child(new St.Label({text: 'Claude Code', style_class: 'di-cc-title', x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
        const stMap = {
            thinking: ['Réfléchit', 'cc-think'], running: ['Travaille', 'cc-run'],
            waiting: ['Permission', 'cc-wait'], done: ['Terminé', 'cc-done'],
            idle: ['En veille', 'cc-idle'], ended: ['Fermé', 'cc-idle'],
        };
        const [stLabel, stCls] = stMap[st] || ['…', 'cc-idle'];
        const badge = new St.BoxLayout({style_class: `di-cc-state ${stCls}`, y_align: Clutter.ActorAlign.CENTER});
        const dot = new St.Widget({style_class: 'di-cc-dot', y_align: Clutter.ActorAlign.CENTER});
        dot.set_size(7, 7);
        badge.add_child(dot);
        badge.add_child(new St.Label({text: stLabel, y_align: Clutter.ActorAlign.CENTER}));
        head.add_child(badge);
        col.add_child(head);

        // projet · duree
        let meta = d.project ? d.project : 'Aucune session active';
        if (['running', 'thinking', 'waiting'].includes(st) && this._ccStart) meta += `  ·  ${this._dur(now - this._ccStart)}`;
        col.add_child(new St.Label({text: meta, style_class: 'di-cc-proj'}));

        // action en cours, dans une petite console
        let tool = '', detail = '';
        if (st === 'running' && d.tool) { tool = d.tool; detail = d.detail || ''; }
        else if (st === 'thinking') { tool = 'Pense'; detail = d.prompt ? `« ${d.prompt} »` : ''; }
        else if (st === 'waiting') { tool = 'Attend'; detail = d.msg || 'ta permission'; }
        else if (st === 'done') { tool = 'Fini'; detail = 'tâche terminée'; }
        if (tool) {
            const box = new St.BoxLayout({style_class: 'di-cc-box', x_expand: true});
            box.add_child(new St.Label({text: tool, style_class: `di-cc-tool ${stCls}`, y_align: Clutter.ActorAlign.CENTER}));
            const det = new St.Label({text: detail, style_class: 'di-cc-detail', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
            try { det.clutter_text.ellipsize = 3; } catch (_e) {}
            box.add_child(det);
            if (d.added || d.removed) {
                box.add_child(new St.Label({text: `+${d.added || 0}`, style_class: 'di-cc-add', y_align: Clutter.ActorAlign.CENTER}));
                box.add_child(new St.Label({text: `−${d.removed || 0}`, style_class: 'di-cc-del', y_align: Clutter.ActorAlign.CENTER}));
            }
            col.add_child(box);
        }
        if (Array.isArray(d.tags) && d.tags.length) {
            const row = new St.BoxLayout({style_class: 'di-cc-tags'});
            for (const t of d.tags.slice(0, 5)) row.add_child(new St.Label({text: t, style_class: 'di-cc-tag'}));
            col.add_child(row);
        }
        this._card.add_child(col);
        if (['running', 'thinking', 'waiting'].includes(st)) this._ccPulse(dot);
    }

    // ================= SOUS-TITRES TRADUITS (overlay plein écran) =================
    // shadow-dub écrit la traduction dans subtitle.json ; on l'affiche en bas de l'écran.
    _subSetupMonitor() {
        try {
            const f = Gio.File.new_for_path(this._subPath);
            this._subMon = f.monitor_file(Gio.FileMonitorFlags.NONE, null);
            this._subMonId = this._subMon.connect('changed', () => {
                if (this._subDeb) GLib.source_remove(this._subDeb);
                this._subDeb = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 60, () => {
                    this._subDeb = 0; this._onSubtitle(); return GLib.SOURCE_REMOVE;
                });
            });
        } catch (_e) {}
    }

    _onSubtitle() {
        const raw = this._read(this._subPath);
        if (!raw) return;
        let d;
        try { d = JSON.parse(raw); } catch (_e) { return; }
        if (!d || !d.tr || d.ts === this._subLast) return;
        if (Date.now() / 1000 - d.ts > 10) return;      // ligne trop vieille → ignorée
        this._subLast = d.ts;
        this._subShow(d.tr, d.src);
    }

    _subBuild() {
        if (this._subRow) return;
        this._subRow = new St.Widget({layout_manager: new Clutter.BinLayout(), reactive: false});
        this._subBox = new St.BoxLayout({style_class: 'di-sub', ...VERT,
            x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.END});
        this._subTr = new St.Label({style_class: 'di-sub-tr'});
        this._subSrc = new St.Label({style_class: 'di-sub-src'});
        try {
            this._subTr.clutter_text.line_wrap = true; this._subTr.clutter_text.line_alignment = 1;
            this._subSrc.clutter_text.line_wrap = true; this._subSrc.clutter_text.line_alignment = 1;
        } catch (_e) {}
        this._subBox.add_child(this._subTr);
        this._subBox.add_child(this._subSrc);
        this._subRow.add_child(this._subBox);
        Main.layoutManager.addChrome(this._subRow, {affectsStruts: false, trackFullscreen: false});
        this._subPosition();
    }

    _subPosition() {
        if (!this._subRow) return;
        const m = Main.layoutManager.primaryMonitor;
        if (!m) return;
        this._subRow.set_size(Math.round(m.width * 0.8), 150);
        this._subRow.set_position(m.x + Math.round(m.width * 0.1), m.y + m.height - 230);
    }

    _subShow(tr, src) {
        this._subBuild();
        try {
            this._subTr.set_text(tr || '');
            this._subSrc.set_text(src || '');
            this._subSrc.visible = !!src;
        } catch (_e) {}
        this._subRow.show();
        this._subRow.opacity = 255;
        if (this._subHideId) GLib.source_remove(this._subHideId);
        this._subHideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 6000, () => {
            this._subHideId = 0;
            if (this._subRow) this._subRow.ease({opacity: 0, duration: 400,
                onComplete: () => { try { if (this._subRow) this._subRow.hide(); } catch (_e) {} }});
            return GLib.SOURCE_REMOVE;
        });
    }

    _subCleanup() {
        if (this._subDeb) { GLib.source_remove(this._subDeb); this._subDeb = 0; }
        if (this._subHideId) { GLib.source_remove(this._subHideId); this._subHideId = 0; }
        if (this._subMon) { try { this._subMon.disconnect(this._subMonId); this._subMon.cancel(); } catch (_e) {} this._subMon = null; }
        if (this._subRow) { Main.layoutManager.removeChrome(this._subRow); this._subRow.destroy(); this._subRow = null; this._subBox = null; }
    }

    // ================= APPROBATIONS CLAUDE CODE (Allow/Deny depuis l'îlot) =================
    _touchFlag() {
        try {
            const f = Gio.File.new_for_path(this._flagPath);
            f.replace_contents(new TextEncoder().encode(String(Date.now())), null, false,
                Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        } catch (_e) {}
    }

    _playSound(name) {
        if (!this._settings || !this._settings.get_boolean('sounds')) return;
        try {
            const p = `/usr/share/sounds/freedesktop/stereo/${name}.oga`;
            if (GLib.file_test(p, GLib.FileTest.EXISTS))
                Gio.Subprocess.new(['pw-play', p], Gio.SubprocessFlags.STDERR_SILENCE | Gio.SubprocessFlags.STDOUT_SILENCE);
        } catch (_e) {}
    }

    _apprSetupMonitor() {
        try {
            const f = Gio.File.new_for_path(this._apprPath);
            this._apprMon = f.monitor_file(Gio.FileMonitorFlags.NONE, null);
            this._apprMonId = this._apprMon.connect('changed', () => {
                if (this._apprDeb) GLib.source_remove(this._apprDeb);
                this._apprDeb = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 60, () => {
                    this._apprDeb = 0; this._onApprRequest(); return GLib.SOURCE_REMOVE;
                });
            });
        } catch (_e) {}
    }

    _onApprRequest() {
        const raw = this._read(this._apprPath);
        if (!raw) return;
        let d;
        try { d = JSON.parse(raw); } catch (_e) { return; }
        if (!d || !d.id || d.id === this._apprLast) return;
        if (Date.now() / 1000 - d.ts > 26) return;
        this._apprLast = d.id;
        this._playSound('message');
        this._apprShow(d);
    }

    _apprShow(d) {
        this._apprHideNow();
        const m = Main.layoutManager.primaryMonitor;
        this._apprRow = new St.BoxLayout({style_class: 'di-appr', ...VERT});
        const line1 = new St.BoxLayout({style_class: 'di-appr-head'});
        line1.add_child(new St.Label({text: '🤖 Claude Code demande', style_class: 'di-appr-title', x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
        if (d.project) line1.add_child(new St.Label({text: d.project, style_class: 'di-cc-tag', y_align: Clutter.ActorAlign.CENTER}));
        this._apprRow.add_child(line1);
        let act = `${d.tool}${d.detail ? ' · ' + d.detail : ''}`;
        if (d.added || d.removed) act += `    +${d.added} −${d.removed}`;
        this._apprRow.add_child(new St.Label({text: act, style_class: 'di-appr-act'}));
        const btns = new St.BoxLayout({style_class: 'di-appr-btns'});
        const deny = new St.Button({style_class: 'di-appr-btn deny', label: '✕ Refuser', x_expand: true});
        const allow = new St.Button({style_class: 'di-appr-btn allow', label: '✓ Autoriser', x_expand: true});
        deny.connect('clicked', () => this._apprDecide(d.id, 'deny'));
        allow.connect('clicked', () => this._apprDecide(d.id, 'allow'));
        btns.add_child(deny); btns.add_child(allow);
        this._apprRow.add_child(btns);
        Main.layoutManager.addChrome(this._apprRow, {affectsStruts: false, trackFullscreen: false});
        const w = 380;
        this._apprRow.set_width(w);
        this._apprRow.set_position(m.x + Math.round((m.width - w) / 2), m.y + 72);
        this._apprRow.opacity = 0;
        this._apprRow.ease({opacity: 255, duration: 180});
        this._apprTimeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 26000, () => {
            this._apprTimeout = 0; this._apprHideNow(); return GLib.SOURCE_REMOVE;
        });
    }

    _apprDecide(id, decision) {
        try {
            const f = Gio.File.new_for_path(this._apprRespPath);
            f.replace_contents(new TextEncoder().encode(JSON.stringify({id, decision})), null, false,
                Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        } catch (_e) {}
        this._playSound(decision === 'allow' ? 'complete' : 'bell');
        this._apprHideNow();
    }

    _apprHideNow() {
        if (this._apprTimeout) { GLib.source_remove(this._apprTimeout); this._apprTimeout = 0; }
        if (this._apprRow) { Main.layoutManager.removeChrome(this._apprRow); this._apprRow.destroy(); this._apprRow = null; }
    }

    _apprCleanup() {
        if (this._apprDeb) { GLib.source_remove(this._apprDeb); this._apprDeb = 0; }
        if (this._apprMon) { try { this._apprMon.disconnect(this._apprMonId); this._apprMon.cancel(); } catch (_e) {} this._apprMon = null; }
        this._apprHideNow();
    }

    _fmtRate(bps) {
        if (bps >= 1048576) return `${(bps / 1048576).toFixed(1)} Mo/s`;
        if (bps >= 1024) return `${Math.round(bps / 1024)} Ko/s`;
        return `${Math.round(bps)} o/s`;
    }

    _read(path) {
        try {
            const [ok, b] = GLib.file_get_contents(path);
            return ok ? new TextDecoder().decode(b).trim() : null;
        } catch (_e) { return null; }
    }

    _findSensors() {
        this._tempPath = null;
        for (let i = 0; i < 20 && !this._tempPath; i++) {
            const type = this._read(`/sys/class/thermal/thermal_zone${i}/type`);
            if (type === null) break;
            if (type === 'x86_pkg_temp') this._tempPath = `/sys/class/thermal/thermal_zone${i}/temp`;
        }
        for (let i = 0; i < 20 && !this._tempPath; i++) {
            const name = this._read(`/sys/class/hwmon/hwmon${i}/name`);
            if (name === 'coretemp' || name === 'k10temp') this._tempPath = `/sys/class/hwmon/hwmon${i}/temp1_input`;
        }
        this._rc6Path = null;
        for (let i = 0; i < 4 && !this._rc6Path; i++) {
            const p = `/sys/class/drm/card${i}/power/rc6_residency_ms`;
            if (this._read(p) !== null) this._rc6Path = p;
        }
        this._batPath = null;
        for (const b of ['BAT0', 'BAT1', 'BAT']) {
            if (this._read(`/sys/class/power_supply/${b}/capacity`) !== null) { this._batPath = `/sys/class/power_supply/${b}`; break; }
        }
    }

    _sample() {
        if (!this._island) return;
        try {
            const now = GLib.get_monotonic_time();
            const cur = {t: now};

            const stat = this._read('/proc/stat');
            if (stat) {
                const f = stat.split('\n')[0].trim().split(/\s+/).slice(1, 9).map(Number);
                cur.cpuTotal = f.reduce((a, b) => a + b, 0);
                cur.cpuIdle = f[3] + f[4];
            }
            const mem = this._read('/proc/meminfo');
            if (mem) {
                const get = k => Number((mem.match(new RegExp(`^${k}:\\s+(\\d+)`, 'm')) || [])[1] || 0);
                const total = get('MemTotal');
                if (total) this._stats.ram = 100 * (total - get('MemAvailable')) / total;
            }
            if (this._tempPath) {
                const t = Number(this._read(this._tempPath));
                if (t) this._stats.temp = t / 1000;
            }
            if (this._rc6Path) cur.rc6 = Number(this._read(this._rc6Path));
            if (this._batPath) {
                this._stats.bat = Number(this._read(`${this._batPath}/capacity`));
                const st = this._read(`${this._batPath}/status`) || '';
                this._stats.charging = st === 'Charging' || st === 'Full';
                this._stats.batStatus = st;
            }
            const dev = this._read('/proc/net/dev');
            if (dev) {
                let rx = 0, tx = 0;
                for (const line of dev.split('\n').slice(2)) {
                    const [name, rest] = line.split(':');
                    if (!rest || NET_SKIP.test(name.trim())) continue;
                    const n = rest.trim().split(/\s+/).map(Number);
                    rx += n[0]; tx += n[8];
                }
                cur.rx = rx; cur.tx = tx;
            }
            const up = Number((this._read('/proc/uptime') || '0').split(' ')[0]);
            const h = Math.floor(up / 3600), mn = Math.floor((up % 3600) / 60);
            this._stats.uptime = h > 0 ? `${h} h ${String(mn).padStart(2, '0')}` : `${mn} min`;

            const p = this._prev;
            if (p) {
                const dt = (now - p.t) / 1e6;
                if (cur.cpuTotal != null && cur.cpuTotal > p.cpuTotal)
                    this._stats.cpu = 100 * (1 - (cur.cpuIdle - p.cpuIdle) / (cur.cpuTotal - p.cpuTotal));
                if (cur.rc6 != null && p.rc6 != null && dt > 0)
                    this._stats.gpu = Math.max(0, Math.min(100, 100 * (1 - (cur.rc6 - p.rc6) / (dt * 1000))));
                if (cur.rx != null && dt > 0) {
                    this._stats.rx = Math.max(0, (cur.rx - p.rx) / dt);
                    this._stats.tx = Math.max(0, (cur.tx - p.tx) / dt);
                }
            }
            this._prev = cur;

            if (this._state === 'idle' && this._mode() === 'stats') { this._updateGauges(this._pillGauges); this._fit(); }
            if (this._state === 'exp' && this._sc) this._updateSystemCard();
            this._checkAlerts();
        } catch (_e) {}
    }

    // alertes systeme dans l'ilot (surchauffe, batterie faible)
    _checkAlerts() {
        if (!this._settings.get_boolean('alerts')) return;
        const s = this._stats;
        const now = Date.now();
        if (s.temp != null && s.temp >= TEMP_ALERT && (!this._alerted.temp || now - this._alerted.temp > 5 * 60000)) {
            this._alerted.temp = now;
            this._flash({app: '🔥 Surchauffe', title: `Processeur à ${Math.round(s.temp)} °C`, iconName: 'dialog-warning-symbolic'});
        }
        if (s.bat != null && !s.charging) {
            for (const th of BAT_ALERTS) {
                if (s.bat <= th && !this._alerted[`bat${th}`]) {
                    this._alerted[`bat${th}`] = true;
                    this._flash({app: '🪫 Batterie faible', title: `Plus que ${Math.round(s.bat)} % — branche le chargeur`, iconName: 'battery-caution-symbolic'});
                    break;
                }
            }
        } else if (s.charging) {
            for (const th of BAT_ALERTS) this._alerted[`bat${th}`] = false;
        }
    }

    _renderDots() {
        if (!this._dots) return;
        if (this._dotHoverId) { GLib.source_remove(this._dotHoverId); this._dotHoverId = 0; }
        this._dots.destroy_all_children();
        const names = this._views();
        const n = names.length;
        for (let i = 0; i < n; i++) {
            let cls = 'di-nav-btn';
            if (i === this._view) cls += ' active';
            else if (this._activity && this._activity.has(names[i])) cls += ' new';
            const [ico] = NAV[names[i]] || ['view-list-bullet-symbolic'];
            const child = ico.endsWith('-symbolic')
                ? new St.Icon({icon_name: ico, icon_size: 14, style_class: 'di-nav-ico'})
                : new St.Label({text: ico, style_class: 'di-nav-glyph', y_align: Clutter.ActorAlign.CENTER});
            const d = new St.Button({style_class: cls, can_focus: false, child});
            const idx = i;
            d.connect('clicked', () => { if (idx !== this._view) this._switchView(idx - this._view); });
            // le survol d'un point change aussi de page (leger delai pour eviter les effleurements)
            d.connect('notify::hover', () => {
                if (this._dotHoverId) { GLib.source_remove(this._dotHoverId); this._dotHoverId = 0; }
                if (!d.hover) return;
                this._dotHoverId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 180, () => {
                    this._dotHoverId = 0;
                    try { if (d.hover && idx !== this._view && this._expanded) this._switchView(idx - this._view); } catch (_e) {}
                    return GLib.SOURCE_REMOVE;
                });
            });
            this._dots.add_child(d);
        }
        // cloche : ouvre / ferme le panneau des notifications, a la demande
        const sep = new St.Widget({style_class: 'di-nav-sep', y_align: Clutter.ActorAlign.CENTER});
        sep.set_size(1, 14);
        this._dots.add_child(sep);
        const bellBox = new St.BoxLayout({style_class: 'di-nav-bell-box'});
        bellBox.add_child(new St.Icon({icon_name: 'preferences-system-notifications-symbolic', icon_size: 14, style_class: 'di-nav-ico'}));
        const nn = this._notifs.length;
        if (nn > 0) bellBox.add_child(new St.Label({text: String(nn), style_class: 'di-nav-count', y_align: Clutter.ActorAlign.CENTER}));
        const bell = new St.Button({style_class: `di-nav-btn bell${this._panelOpen ? ' active' : ''}`, can_focus: false, child: bellBox});
        bell.connect('clicked', () => { this._togglePanel(); this._renderDots(); if (!this._panelOpen && !this._clickMode()) this._onHover(); });
        this._dots.add_child(bell);
    }

    // ================= ACCUEIL : trois tuiles (Claude / musique / focus) =================
    _mkTile(tag) {
        const btn = new St.Button({style_class: 'di-tile', x_expand: true, y_expand: true, can_focus: false});
        const col = new St.BoxLayout({style_class: 'di-tile-col', ...VERT, x_expand: true, y_expand: true});
        const head = new St.BoxLayout({style_class: 'di-tile-head'});
        const tagL = new St.Label({text: tag, style_class: 'di-tile-tag', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        head.add_child(tagL);
        col.add_child(head);
        col.add_child(new St.Widget({y_expand: true}));
        const foot = new St.BoxLayout({style_class: 'di-tile-foot'});
        const txt = new St.BoxLayout({...VERT, x_expand: true, y_align: Clutter.ActorAlign.END});
        const big = new St.Label({style_class: 'di-tile-big'});
        const sub = new St.Label({style_class: 'di-tile-sub'});
        txt.add_child(big);
        txt.add_child(sub);
        foot.add_child(txt);
        col.add_child(foot);
        btn.set_child(col);
        return {btn, head, foot, tag: tagL, big, sub, key: null};
    }

    _tileAction(tile, iconName, cb) {
        const b = new St.Button({style_class: 'di-tile-act', can_focus: false, y_align: Clutter.ActorAlign.END,
            child: new St.Icon({icon_name: iconName, icon_size: 14})});
        b.connect('clicked', () => { try { cb(); } catch (_e) {} });
        tile.foot.add_child(b);
        return b;
    }

    _tileLook(tile, grad, glow) {
        const key = `${grad ? grad.join('|') : '-'}|${glow}`;
        if (tile.key === key) return;
        tile.key = key;
        try {
            if (!grad) { tile.btn.set_style(null); tile.btn.remove_style_class_name('lit'); return; }
            const [a, b] = grad;
            let st = `background-gradient-direction: vertical; background-gradient-start: rgb(${a.join(', ')}); background-gradient-end: rgb(${b.join(', ')});`;
            // « allume » : liseré interieur clair (une ombre externe serait coupee par l'ilot)
            if (glow) st += ' box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.28);';
            tile.btn.set_style(st);
            tile.btn.add_style_class_name('lit');
        } catch (_e) {}
    }

    _buildHomeCard() {
        const row = new St.BoxLayout({style_class: 'di-home', x_expand: true, y_expand: true});

        const cc = this._mkTile('Claude Code');
        const glyph = new St.Label({text: '✳', style_class: 'di-tile-glyph', y_align: Clutter.ActorAlign.CENTER});
        cc.head.add_child(glyph);
        cc.btn.connect('clicked', () => this._gotoView('claude'));

        const mu = this._mkTile('Musique');
        const art = new St.Icon({style_class: 'di-tile-art', icon_size: 26, y_align: Clutter.ActorAlign.CENTER});
        mu.head.add_child(art);
        const muAct = this._tileAction(mu, 'media-playback-start-symbolic', () => this._control('PlayPause'));
        mu.btn.connect('clicked', () => { if (this._isMedia) this._gotoView('media'); });

        const fo = this._mkTile('Focus');
        const foAct = this._tileAction(fo, 'media-playback-start-symbolic', () => this._pomoToggle());
        fo.btn.connect('clicked', () => this._pomoToggle());

        // mises a jour de Shadow : tuile presente seulement quand il y a quelque chose a installer
        const mj = this._mkTile('Mises à jour');
        const mjIco = new St.Icon({icon_name: 'software-update-available-symbolic', icon_size: 15,
            style_class: 'di-tile-glyph', y_align: Clutter.ActorAlign.CENTER});
        mj.head.add_child(mjIco);
        mj.btn.connect('clicked', () => {
            // un seul terminal : clics repetes ignores 5 s (le temps que « shadow maj » demarre)
            const t = GLib.get_monotonic_time();
            if (this._majActivity(true) || t - (this._majLance || 0) < 5e6) return;
            this._majLance = t;
            this._sh([`${GLib.get_home_dir()}/.local/bin/shadow-maj`, 'fenetre']);
        });
        mj.btn.visible = false;

        for (const t of [cc, mu, fo, mj]) row.add_child(t.btn);
        this._card.add_child(row);
        this._hc = {cc, glyph, mu, art, muAct, fo, foAct, mj, mjIco, artUrl: undefined, spinning: false};
        this._updateHomeCard();
    }

    _gotoView(name) {
        const i = this._views().indexOf(name);
        if (i >= 0 && i !== this._view) this._switchView(i - this._view);
    }

    _hcSpin(on) {
        const hc = this._hc;
        if (!hc || hc.spinning === on) return;
        hc.spinning = on;
        const g = hc.glyph;
        try {
            g.set_pivot_point(0.5, 0.5);
            g.remove_all_transitions();
            if (!on) { g.ease({rotation_angle_z: 0, duration: 300, mode: Clutter.AnimationMode.EASE_OUT_QUAD}); return; }
            const loop = () => {
                try {
                    if (!this._hc || this._hc.glyph !== g || !this._hc.spinning || !g.get_stage()) return;
                    g.rotation_angle_z = 0;
                    g.ease({rotation_angle_z: 360, duration: 2400, mode: Clutter.AnimationMode.LINEAR, onComplete: loop});
                } catch (_e) {}
            };
            loop();
        } catch (_e) {}
    }

    // sous-titre Claude propre : « Outil · cible » sans commande/chemin brut
    _ccDetail(d) {
        if (!d || !d.tool) return 'Travaille…';
        let s = (d.detail || '').trim().replace(/^["']|["']$/g, '');
        if (!s) return d.tool;
        if (s.includes('/')) s = s.split('/').filter(Boolean).pop();       // chemin → fichier
        else if (d.tool.toLowerCase() === 'bash') s = s.split(/\s+/)[0];   // commande → 1er mot
        s = s.replace(/^["']|["']$/g, '');
        return s && s.length <= 22 ? `${d.tool} · ${s}` : d.tool;
    }

    _updateHomeCard() {
        const hc = this._hc;
        if (!hc || !hc.cc.btn.get_stage()) return;
        const now = Date.now() / 1000;
        try {
            // --- Claude : orange qui brille en travaillant, bleu une fois fini, vert quand on l'a vu
            const d = this._cc || {state: 'idle'};
            const live = ['running', 'thinking', 'waiting'].includes(d.state);
            const st = live && d.ts && now - d.ts > HALO_STALE_S ? 'idle' : d.state;
            let grad = TILE.idle, glow = false, big = 'En veille', sub = d.project ? d.project : 'Aucune session', spin = false;
            if (st === 'running' || st === 'thinking') {
                grad = TILE.run; glow = true; spin = true;
                big = this._dur(now - (this._ccStart || d.ts || now));
                sub = st === 'thinking' ? 'Réfléchit…' : this._ccDetail(d);
            } else if (st === 'waiting') {
                grad = TILE.wait; glow = true; big = 'À toi';
                sub = d.msg || 'Permission demandée';
            } else if (st === 'done') {
                const since = this._ccSeenAt ? Date.now() - this._ccSeenAt : Infinity;
                if (!this._ccSeen || since < 1500) { grad = TILE.blue; glow = true; }
                else if (since < 5000) grad = TILE.green;
                big = 'Fini';
                sub = d.project ? `${d.project} · terminé` : 'Tâche terminée';
            }
            this._tileLook(hc.cc, grad, glow);
            hc.cc.big.set_text(big);
            hc.cc.sub.set_text(this._clip(sub, 24));
            this._hcSpin(spin);

            // --- musique : couleurs de la pochette
            const t = this._track || {};
            if (this._isMedia) {
                const c = this._artColor();
                const g2 = c ? [c, c.map(v => Math.round(v * 0.28))] : TILE.music;
                this._tileLook(hc.mu, g2, !!t.playing);
                hc.mu.big.set_text(this._clip(t.title, 15));
                hc.mu.sub.set_text(this._clip(t.artist || ' ', 22));
                if (hc.artUrl !== t.artUrl) { hc.artUrl = t.artUrl; this._setArt(hc.art, t.artUrl); }
                hc.art.show();
                hc.muAct.show();
                hc.muAct.child.icon_name = t.playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
            } else {
                this._tileLook(hc.mu, TILE.idle, false);
                hc.mu.big.set_text('Silence');
                hc.mu.sub.set_text('Aucune lecture');
                hc.art.hide();
                hc.muAct.hide();
            }

            // --- focus : un tap lance le minuteur
            const p = this._pomo;
            const r = Math.max(0, p.remaining);
            const full = this._pomoDur(p.mode);
            this._tileLook(hc.fo, p.running ? TILE.focusRun : TILE.focus, p.running);
            hc.fo.tag.set_text(p.mode === 'break' ? 'Pause' : 'Focus');
            hc.fo.big.set_text(`${String(Math.floor(r / 60)).padStart(2, '0')}:${String(r % 60).padStart(2, '0')}`);
            hc.fo.sub.set_text(p.running ? `${Math.ceil(r / 60)} min restantes` : (r >= full ? 'Prêt à démarrer' : 'En pause'));
            hc.foAct.child.icon_name = p.running ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';

            // --- mises a jour : nombre en attente, ou « en cours » pendant shadow maj
            const enCours = this._majActivity(true);
            const attente = enCours ? null : this._majActivity(false);
            const visible = !!(enCours || attente);
            if (hc.mj.btn.visible !== visible) { hc.mj.btn.visible = visible; this._fit(); }
            if (enCours) {
                this._tileLook(hc.mj, TILE.majRun, true);
                // temps ecoule depuis le debut de « shadow maj » (date ISO dans le fichier)
                let depuis = 0;
                try {
                    const d = GLib.DateTime.new_from_iso8601(enCours.depuis || '', null);
                    if (d) depuis = now - d.to_unix();
                } catch (_e) {}
                hc.mj.big.set_text(this._dur(depuis));
                hc.mj.sub.set_text('Installation…');
                hc.mjIco.icon_name = 'emblem-synchronizing-symbolic';
            } else if (attente) {
                const n = parseInt(attente.text, 10) || 0;
                this._tileLook(hc.mj, TILE.maj, true);
                hc.mj.big.set_text(String(n));
                hc.mj.sub.set_text('Tout installer');
                hc.mjIco.icon_name = 'software-update-available-symbolic';
            }
        } catch (_e) {}
    }

    _dur(sec) {
        sec = Math.max(0, Math.floor(sec));
        const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
        return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
    }

    _buildCalendar(now) {
        const y = now.getFullYear(), m = now.getMonth(), today = now.getDate();
        const left = new St.BoxLayout({style_class: 'di-cal-left', ...VERT, y_align: Clutter.ActorAlign.CENTER});
        left.add_child(new St.Label({text: MONTHS[m], style_class: 'di-cal-month'}));
        left.add_child(new St.Label({text: String(today), style_class: 'di-cal-day'}));
        left.add_child(new St.Label({text: DAYS[now.getDay()], style_class: 'di-cal-wday'}));
        this._card.add_child(left);

        const grid = new St.BoxLayout({style_class: 'di-cal-grid', ...VERT, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const head = new St.BoxLayout({style_class: 'di-cal-row'});
        DAY_HEAD.forEach((d, i) => head.add_child(new St.Label({text: d, style_class: `di-cal-cell di-cal-head${i >= 5 ? ' we' : ''}`})));
        grid.add_child(head);

        const offset = (new Date(y, m, 1).getDay() + 6) % 7;   // lundi = 0
        const ndays = new Date(y, m + 1, 0).getDate();
        let row = null;
        for (let i = 0; i < offset + ndays; i++) {
            if (i % 7 === 0) { row = new St.BoxLayout({style_class: 'di-cal-row'}); grid.add_child(row); }
            const day = i - offset + 1;
            const col = i % 7;
            let cls = 'di-cal-cell';
            if (col >= 5) cls += ' we';
            if (day === today) cls += ' today';
            row.add_child(new St.Label({text: day > 0 ? String(day) : '', style_class: cls}));
        }
        this._card.add_child(grid);
    }

    _buildWeatherCard() {
        const w = this._weather;
        if (!w) {
            this._card.add_child(new St.Label({text: 'Météo indisponible…', style_class: 'di-empty',
                x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
            return;
        }
        const left = new St.BoxLayout({style_class: 'di-wxc-left', ...VERT, y_align: Clutter.ActorAlign.CENTER});
        left.add_child(new St.Label({text: this._settings.get_string('city'), style_class: 'di-wxc-city'}));
        const big = new St.BoxLayout({style_class: 'di-wxc-big'});
        big.add_child(new St.Label({text: w.icon, style_class: 'di-wxc-icon', y_align: Clutter.ActorAlign.CENTER}));
        big.add_child(new St.Label({text: `${Math.round(w.temp)}°`, style_class: 'di-wxc-temp', y_align: Clutter.ActorAlign.CENTER}));
        left.add_child(big);
        left.add_child(new St.Label({text: w.label, style_class: 'di-wxc-label'}));
        this._card.add_child(left);

        const sep = new St.Widget({style_class: 'di-vsep', y_align: Clutter.ActorAlign.CENTER});
        sep.set_size(1, 64);
        this._card.add_child(sep);

        const right = new St.BoxLayout({style_class: 'di-wxc-right', ...VERT, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const line = (k, v) => {
            const r = new St.BoxLayout({style_class: 'di-wxc-line'});
            r.add_child(new St.Label({text: k, style_class: 'di-wxc-k', x_expand: true}));
            r.add_child(new St.Label({text: v, style_class: 'di-wxc-v'}));
            right.add_child(r);
        };
        line('Vent', `${Math.round(w.wind)} km/h ${COMPASS[Math.round(w.windDir / 45) % 8]}`);
        line('Ressenti', `${Math.round(w.feels)}°`);
        line('Humidité', `${w.humidity}%`);
        if (w.max != null) line('Max / Min', `${Math.round(w.max)}° / ${Math.round(w.min)}°`);
        this._card.add_child(right);
    }

    _buildMediaCard() {
        const t = this._track || {};
        const col = new St.BoxLayout({style_class: 'di-mc', ...VERT, x_expand: true});
        const top = new St.BoxLayout({style_class: 'di-mc-top'});
        const art = new St.Icon({style_class: 'di-mc-art', icon_size: 52, y_align: Clutter.ActorAlign.CENTER});
        this._setArt(art, t.artUrl);
        top.add_child(art);
        const txt = new St.BoxLayout({...VERT, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        txt.add_child(new St.Label({text: this._clip(t.title, 30), style_class: 'di-mc-title'}));
        txt.add_child(new St.Label({text: this._clip(t.artist || ' ', 34), style_class: 'di-mc-artist'}));
        top.add_child(txt);
        const eq = new St.BoxLayout({style_class: 'di-eq', y_align: Clutter.ActorAlign.CENTER});
        const bars = [];
        for (let i = 0; i < 6; i++) {
            const b = new St.Widget({style_class: 'di-bar', y_align: Clutter.ActorAlign.CENTER});
            b.set_size(3, EQ_H);
            b.set_pivot_point(0.5, 0.5);
            b.scale_y = EQ_MIN;
            eq.add_child(b);
            bars.push(b);
        }
        top.add_child(eq);
        col.add_child(top);

        const lyBox = new St.BoxLayout({style_class: 'di-ly', ...VERT, x_expand: true});
        const mkLine = cls => {
            const l = new St.Label({style_class: `di-ly-line ${cls}`, x_align: Clutter.ActorAlign.CENTER});
            try { l.clutter_text.ellipsize = 3; } catch (_e) {}
            lyBox.add_child(l);
            return l;
        };
        const lyPrev = mkLine('prev'), lyCur = mkLine('cur'), lyNext = mkLine('next');
        lyBox.hide();
        col.add_child(lyBox);

        const prog = new St.BoxLayout({style_class: 'di-prog-row'});
        const elapsed = new St.Label({style_class: 'di-time', y_align: Clutter.ActorAlign.CENTER});
        const track = new St.Widget({style_class: 'di-prog', reactive: true, y_align: Clutter.ActorAlign.CENTER});
        track.set_size(PROG_W, 4);
        const fill = new St.Widget({style_class: 'di-prog-fill'});
        fill.set_size(0, 4);
        track.add_child(fill);
        // clic sur la barre = se deplacer dans le morceau
        track.connect('button-press-event', (_a, e) => {
            const [sx, sy] = e.get_coords();
            const [ok, lx] = track.transform_stage_point(sx, sy);
            if (ok) this._seek(Math.max(0, Math.min(1, lx / PROG_W)));
            return Clutter.EVENT_STOP;
        });
        const remain = new St.Label({style_class: 'di-time', y_align: Clutter.ActorAlign.CENTER});
        prog.add_child(elapsed);
        prog.add_child(track);
        prog.add_child(remain);
        col.add_child(prog);

        // rangee : [vide][ precedent / lecture / suivant ][ ... volume ]  (les deux cotes se partagent l'espace : les boutons restent centres)
        const row = new St.BoxLayout({style_class: 'di-ctr-row', x_expand: true});
        // a gauche : bouton Paroles (afficher / masquer, au choix)
        const left = new St.BoxLayout({x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const lyOn = this._settings.get_boolean('lyrics');
        // la cle de sol : allumee = paroles affichees, eteinte = masquees
        const lyBtn = new St.Button({style_class: `di-ly-toggle${lyOn ? ' on' : ''}`, can_focus: false,
            child: new St.Label({text: '𝄞', style_class: 'di-ly-clef', y_align: Clutter.ActorAlign.CENTER})});
        lyBtn.connect('clicked', () => this._settings.set_boolean('lyrics', !this._settings.get_boolean('lyrics')));
        left.add_child(lyBtn);
        const sync = new St.BoxLayout({style_class: 'di-ly-sync', y_align: Clutter.ActorAlign.CENTER});
        const earlier = this._mkBtn('go-previous-symbolic', '', () => this._lyShift(-0.5), 'di-ly-nudge');
        const offL = new St.Label({style_class: 'di-ly-off', y_align: Clutter.ActorAlign.CENTER});
        const later = this._mkBtn('go-next-symbolic', '', () => this._lyShift(0.5), 'di-ly-nudge');
        sync.add_child(earlier); sync.add_child(offL); sync.add_child(later);
        sync.hide();
        left.add_child(sync);
        row.add_child(left);
        const ctr = new St.BoxLayout({style_class: 'di-ctr', y_align: Clutter.ActorAlign.CENTER});
        ctr.add_child(this._mkBtn('media-skip-backward-symbolic', '', () => this._control('Previous'), 'di-cbtn'));
        const pp = this._mkBtn('media-playback-pause-symbolic', '', () => this._control('PlayPause'), 'di-cbtn di-cbtn-main');
        ctr.add_child(pp);
        ctr.add_child(this._mkBtn('media-skip-forward-symbolic', '', () => this._control('Next'), 'di-cbtn'));
        row.add_child(ctr);
        const vol = this._buildVolume();
        row.add_child(vol.box);
        col.add_child(row);

        this._card.add_child(col);
        this._mc = {bars, elapsed, remain, fill, pp, lyBox, lyPrev, lyCur, lyNext, sync, offL, vol, accKey: null};
        this._applyArtAccent();
    }

    // ---- volume : haut-parleur + curseur qui apparait au survol (wpctl, plafonne a 100 %)
    _buildVolume() {
        const box = new St.BoxLayout({style_class: 'di-vol', x_expand: true, reactive: true, track_hover: true,
            y_align: Clutter.ActorAlign.CENTER});
        box.add_child(new St.Widget({x_expand: true}));
        const v = {box, slider: null, spk: null, drag: false, sync: false, dead: false};
        box.connect('destroy', () => { v.dead = true; });
        const spk = this._mkBtn('audio-volume-high-symbolic', '',
            () => this._sh(['wpctl', 'set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle'], () => this._volRead(v)), 'di-cbtn di-vol-btn');
        v.spk = spk;
        try {
            const slider = new Slider(0);
            slider.set_width(78);
            slider.x_expand = false;
            slider.y_align = Clutter.ActorAlign.CENTER;
            slider.hide();
            slider.connect('notify::value', () => { if (!v.sync) this._volSet(v, slider.value); });
            try {
                slider.connect('drag-begin', () => { v.drag = true; });
                slider.connect('drag-end', () => { v.drag = false; this._volHideLater(v); });
            } catch (_e) {}
            v.slider = slider;
            box.add_child(slider);
        } catch (_e) { v.slider = null; }
        box.add_child(spk);
        box.connect('notify::hover', () => {
            try {
                if (!v.slider) return;
                if (box.hover) {
                    if (this._volHideId) { GLib.source_remove(this._volHideId); this._volHideId = 0; }
                    v.slider.show();
                    this._volRead(v);
                } else this._volHideLater(v);
            } catch (_e) {}
        });
        this._volRead(v);
        return v;
    }

    _volHideLater(v) {
        if (this._volHideId) GLib.source_remove(this._volHideId);
        this._volHideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 600, () => {
            this._volHideId = 0;
            try { if (!v.dead && v.slider && !v.drag && !v.box.hover) v.slider.hide(); } catch (_e) {}
            return GLib.SOURCE_REMOVE;
        });
    }

    _volRead(v) {
        this._sh(['wpctl', 'get-volume', '@DEFAULT_AUDIO_SINK@'], out => {
            try {
                if (v.dead || !v.box.get_stage()) return;
                const m = out.match(/Volume:\s*([\d.]+)/);
                const muted = /MUTED/.test(out);
                if (m && v.slider && !v.drag) {
                    v.sync = true;
                    v.slider.value = Math.max(0, Math.min(1, parseFloat(m[1])));
                    v.sync = false;
                }
                v.spk.child.icon_name = muted ? 'audio-volume-muted-symbolic'
                    : (m && parseFloat(m[1]) < 0.34 ? 'audio-volume-low-symbolic'
                    : (m && parseFloat(m[1]) < 0.67 ? 'audio-volume-medium-symbolic' : 'audio-volume-high-symbolic'));
            } catch (_e) {}
        });
    }

    _volSet(v, val) {
        this._volPending = Math.max(0, Math.min(1, val));
        if (this._volTimer) return;                 // limite le nombre de wpctl lances pendant le glissement
        this._volTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 70, () => {
            this._volTimer = 0;
            this._sh(['wpctl', 'set-volume', '-l', '1.0', '@DEFAULT_AUDIO_SINK@', this._volPending.toFixed(2)]);
            try { if (v.spk && v.spk.get_stage()) v.spk.child.icon_name = this._volPending < 0.01 ? 'audio-volume-muted-symbolic' : 'audio-volume-high-symbolic'; } catch (_e) {}
            return GLib.SOURCE_REMOVE;
        });
    }

    _volCleanup() {
        for (const k of ['_volTimer', '_volHideId']) if (this[k]) { GLib.source_remove(this[k]); this[k] = 0; }
    }

    // ---- couleurs de la pochette
    _artColor() {
        if (!this._settings || !this._settings.get_boolean('art-colors') || !this._track || !this._artCache) return null;
        return this._artCache.get(this._track.artUrl) || null;
    }

    _applyArtAccent() {
        const mc = this._mc;
        if (!mc) return;
        const c = this._artColor();
        const key = c ? c.join(',') : '';
        if (mc.accKey === key) return;
        mc.accKey = key;
        try {
            if (c) {
                const v = this._vivid(c, 0.5);
                const lt = v.map(x => Math.round(x + (255 - x) * 0.18)).join(', ');
                const lt2 = c.map(x => Math.round(x + (255 - x) * 0.55)).join(', ');
                mc.fill.set_style(`background-color: rgb(${lt});`);
                mc.lyCur.set_style(`color: rgb(${lt2});`);
                // halo colore derriere la pochette
                if (mc.art) mc.art.set_style(`box-shadow: 0 2px 14px 0 rgba(${v.join(', ')}, 0.5);`);
            } else {
                mc.fill.set_style(null);
                mc.lyCur.set_style(null);
                if (mc.art) mc.art.set_style(null);
            }
        } catch (_e) {}
    }

    // applique/retire le degrade de la pastille selon la vue courante
    _syncArtLook() {
        if (!this._island) return;
        let key = '';
        try {
            if (this._state === 'exp' && this._viewName() === 'media') {
                const c = this._artColor();
                if (c) key = c.join(',');
            }
        } catch (_e) {}
        if (key === this._lookKey) return;
        this._lookKey = key;
        this._applyLook();
    }

    _artLocal(url) {
        if (!url) return null;
        try {
            if (url.startsWith('file://')) return Gio.File.new_for_uri(url).get_path();
            if (url.startsWith('/')) return url;
            if (/^https?:\/\//.test(url))
                return GLib.build_filenamev([GLib.get_user_cache_dir(), 'dynamic-island-v2', 'art',
                    GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, url, -1)]);
        } catch (_e) {}
        return null;
    }

    // telecharge une pochette http(s) dans le cache disque (async), puis rappelle cb(chemin | null)
    _artFetch(url, cb) {
        const path = this._artLocal(url);
        if (!path) { cb(null); return; }
        if (GLib.file_test(path, GLib.FileTest.EXISTS)) { cb(path); return; }
        if (!this._soup || !/^https?:\/\//.test(url)) { cb(null); return; }
        try {
            const msg = Soup.Message.new('GET', url);
            this._soup.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, this._cancel, (s, res) => {
                try {
                    const bytes = s.send_and_read_finish(res);
                    if (msg.get_status() !== 200 || !bytes || bytes.get_size() === 0) { cb(null); return; }
                    GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o755);
                    Gio.File.new_for_path(path).replace_contents_bytes_async(bytes, null, false,
                        Gio.FileCreateFlags.REPLACE_DESTINATION, this._cancel, (f, r2) => {
                            try { f.replace_contents_finish(r2); cb(path); } catch (_e) { cb(null); }
                        });
                } catch (_e) { cb(null); }
            });
        } catch (_e) { cb(null); }
    }

    _artColorRequest(url) {
        if (!url || !GdkPixbuf || !this._artCache || this._artCache.has(url) || this._artBusy.has(url)) return;
        if (!this._settings.get_boolean('art-colors')) return;
        this._artBusy.add(url);
        const done = col => {
            if (!this._artCache) return;
            this._artBusy.delete(url);
            this._artCache.set(url, col);
            if (this._artCache.size > 64) this._artCache.delete(this._artCache.keys().next().value);
            if (this._track && this._track.artUrl === url) { this._syncArtLook(); this._applyArtAccent(); }
        };
        this._artFetch(url, path => {
            if (!path || !GLib.file_test(path, GLib.FileTest.EXISTS)) { done(null); return; }
            try {
                Gio.File.new_for_path(path).read_async(GLib.PRIORITY_DEFAULT, this._cancel, (file, res) => {
                    let stream;
                    try { stream = file.read_finish(res); } catch (_e) { done(null); return; }
                    GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, 24, 24, true, this._cancel, (_o, r2) => {
                        let pb = null;
                        try { pb = GdkPixbuf.Pixbuf.new_from_stream_finish(r2); } catch (_e) {}
                        try { stream.close(null); } catch (_e) {}
                        let col = null;
                        try { col = pb ? this._dominant(pb) : null; } catch (_e) {}
                        done(col);
                    });
                });
            } catch (_e) { done(null); }
        });
    }

    // moyenne des pixels (hors quasi noirs / quasi blancs), un peu plus saturee
    _dominant(pb) {
        const px = pb.get_pixels();
        const rs = pb.get_rowstride(), nc = pb.get_n_channels(), w = pb.get_width(), h = pb.get_height();
        const alpha = pb.get_has_alpha();
        let r = 0, g = 0, b = 0, wt = 0, n = 0;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const i = y * rs + x * nc;
                if (alpha && px[i + 3] < 128) continue;
                const R = px[i], G = px[i + 1], B = px[i + 2];
                const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
                if (mx < 38 || mn > 225) continue;
                const k = 0.4 + (mx - mn) / 255;      // favorise legerement les pixels vifs
                r += R * k; g += G * k; b += B * k; wt += k; n++;
            }
        }
        if (n < Math.max(4, w * h * 0.04)) return null;
        r /= wt; g /= wt; b /= wt;
        // rgb -> hsv, saturation +, valeur bornee, hsv -> rgb
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
        let hh = 0;
        if (d > 0) {
            if (mx === r) hh = ((g - b) / d) % 6;
            else if (mx === g) hh = (b - r) / d + 2;
            else hh = (r - g) / d + 4;
            hh *= 60; if (hh < 0) hh += 360;
        }
        const sat = mx === 0 ? 0 : d / mx;
        const s2 = Math.min(1, sat * 1.3 + 0.04);
        const v2 = Math.max(0.45, Math.min(0.95, mx / 255));
        const c = v2 * s2, xx = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = v2 - c;
        let [rr, gg, bb] = hh < 60 ? [c, xx, 0] : hh < 120 ? [xx, c, 0] : hh < 180 ? [0, c, xx]
            : hh < 240 ? [0, xx, c] : hh < 300 ? [xx, 0, c] : [c, 0, xx];
        return [rr + m, gg + m, bb + m].map(v => Math.round(Math.max(0, Math.min(1, v)) * 255));
    }

    _updateMediaCard() {
        const mc = this._mc;
        if (!mc) return;
        const t = this._track || {};
        this._applyArtAccent();
        try { mc.pp.child.icon_name = t.playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic'; } catch (_e) {}
        const len = t.length || 0;
        const pos = this._current ? this._posNow() * 1e6 : 0;
        this._lyricRender();
        if (len > 0) {
            const frac = Math.max(0, Math.min(1, pos / len));
            mc.fill.set_width(Math.round(frac * PROG_W));
            mc.elapsed.set_text(this._fmt(pos));
            mc.remain.set_text(`-${this._fmt(len - pos)}`);
        } else {
            mc.fill.set_width(0);
            mc.elapsed.set_text(pos > 0 ? this._fmt(pos) : '');
            mc.remain.set_text('');
        }
    }

    _seek(frac) {
        const t = this._track || {};
        if (!this._current || !t.length || !t.trackId) return;
        const target = Math.round(frac * t.length);
        try {
            this._bus.call(this._current, OBJ, PLAYER_IFACE, 'SetPosition',
                new GLib.Variant('(ox)', [t.trackId, target]),
                null, Gio.DBusCallFlags.NONE, 800, null,
                (b, r) => { try { b.call_finish(r); } catch (_e) {} if (this._island) this._scanSoon(); });
        } catch (_e) {}
        // retour visuel immediat, le lecteur confirmera par « Seeked »
        this._posBase = target; this._posAt = GLib.get_monotonic_time(); this._lyIdx = -2;
        this._updateMediaCard();
    }

    _fmt(us) {
        const s = Math.max(0, Math.floor(us / 1e6));
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }

    // ================= ACTIVITÉS EN DIRECT (pastille repliée) =================
    // Priorité : minuteur focus > scan arsenal > mise à jour en cours > cible de mission
    //            > mises à jour en attente > batterie en charge.
    _activeActivity() {
        try {
            if (this._pomo && this._pomo.running && this._pomo.remaining > 0) {
                const r = this._pomo.remaining;
                const t = `${String(Math.floor(r / 60)).padStart(2, '0')}:${String(r % 60).padStart(2, '0')}`;
                return {icon: 'alarm-symbolic', text: t, cls: this._pomo.mode === 'break' ? 'live-break' : 'live-focus'};
            }
            const a = this._arsenalActivity();
            if (a) return a;
            const enCours = this._majActivity(true);
            if (enCours) return enCours;
            const c = this._cibleActivity();
            if (c) return c;
            const maj = this._majActivity(false);
            if (maj) return maj;
            const bat = this._batteryCharging();
            if (bat) return {icon: bat.icon, text: `${bat.pct}%`, cls: 'live-charge'};
        } catch (_e) {}
        return null;
    }

    _batteryCharging() {
        try {
            for (const b of ['BAT0', 'BAT1', 'BAT2']) {
                const base = `/sys/class/power_supply/${b}`;
                if (!GLib.file_test(`${base}/status`, GLib.FileTest.EXISTS)) continue;
                const status = (this._read(`${base}/status`) || '').trim();
                if (!/Charging/i.test(status)) continue;
                const pct = Math.max(0, Math.min(100, parseInt((this._read(`${base}/capacity`) || '0').trim(), 10) || 0));
                const icon = pct >= 80 ? 'battery-full-charging-symbolic'
                    : pct >= 40 ? 'battery-good-charging-symbolic'
                    : pct >= 15 ? 'battery-low-charging-symbolic' : 'battery-caution-charging-symbolic';
                return {pct, icon};
            }
        } catch (_e) {}
        return null;
    }

    // cible de la mission en cours (mode Pentest) : fichier JSON ecrit par `shadow cible`
    _cibleActivity() {
        try {
            const f = `${GLib.get_user_state_dir()}/shadow-os/cible`;
            if (!GLib.file_test(f, GLib.FileTest.EXISTS)) return null;
            const c = JSON.parse(this._read(f) || '{}');
            if (!c.cible) return null;
            return {icon: 'find-location-symbolic', text: String(c.cible).slice(0, 24), cls: 'live-cible'};
        } catch (_e) { return null; }
    }

    // mises a jour de Shadow : fichiers ecrits par `shadow maj veille` (attente, JSON) et
    // `shadow maj` (en cours). La tuile « Mises a jour » de l'accueil lance la mise a jour.
    _majActivity(enCours) {
        try {
            const dir = `${GLib.get_user_state_dir()}/shadow-os`;
            if (enCours) {
                // « PID date » : un processus disparu (PC éteint, plantage) ne compte plus
                const f = `${dir}/maj-en-cours`;
                if (!GLib.file_test(f, GLib.FileTest.EXISTS)) return null;
                const [pid, iso] = (this._read(f) || '').trim().split(/\s+/);
                if (!/^\d+$/.test(pid || '') || !GLib.file_test(`/proc/${pid}`, GLib.FileTest.EXISTS)) return null;
                return {icon: 'emblem-synchronizing-symbolic', text: 'Mise à jour…', cls: 'live-maj-cours', depuis: iso};
            }
            const f = `${dir}/maj-attente`;
            if (!GLib.file_test(f, GLib.FileTest.EXISTS)) return null;
            const n = parseInt(JSON.parse(this._read(f) || '{}').total, 10) || 0;
            if (n <= 0) return null;
            return {
                icon: 'software-update-available-symbolic',
                text: n === 1 ? '1 mise à jour' : `${n} mises à jour`,
                cls: 'live-maj',
            };
        } catch (_e) { return null; }
    }

    // scan arsenal en cours : fichier texte ecrit par `shadow arsenal` (1re ligne = libelle)
    _arsenalActivity() {
        try {
            const f = `${GLib.get_home_dir()}/.local/state/shadow-os/arsenal-activity`;
            if (!GLib.file_test(f, GLib.FileTest.EXISTS)) return null;
            const txt = (this._read(f) || '').trim().split('\n')[0].slice(0, 22);
            if (!txt) return null;
            return {icon: 'utilities-terminal-symbolic', text: txt, cls: 'live-arsenal'};
        } catch (_e) { return null; }
    }

    _renderIdle() {
        this._clock.set_text(GLib.DateTime.new_now_local().format('%H:%M'));
        // une activite en direct prend toute la pastille (sinon contenu repos normal)
        const act = this._activeActivity();
        if (act) {
            this._liveBox.set_style_class_name(`di-live ${act.cls}`);
            this._liveIcon.icon_name = act.icon;
            this._liveText.set_text(act.text);
            this._liveBox.visible = true;
            this._clock.visible = false; this._sep.visible = false;
            this._wxBox.visible = false; this._quoteBox.visible = false;
            this._mascotBox.visible = false; this._statsBox.visible = false;
            this._updateBadge();
            this._updateShelfBadge();
            return;
        }
        this._liveBox.visible = false;
        const mode = this._mode();
        const q = mode === 'quotes', st = mode === 'stats', ma = mode === 'mascot';
        this._clock.visible = !st && !ma;
        this._sep.visible = !st && !ma;
        this._wxBox.visible = mode === 'weather';
        this._quoteBox.visible = q;
        this._mascotBox.visible = ma;
        this._statsBox.visible = st;
        if (st) {
            this._updateGauges(this._pillGauges);
        } else if (q) {
            const [txt, who] = QUOTES[this._quoteIdx];
            this._quote.set_text(`« ${txt} »`);
            this._quoteBy.set_text(who);
        } else if (this._weather) {
            this._wxIcon.set_text(this._weather.icon);
            this._wxTemp.set_text(`${Math.round(this._weather.temp)}°`);
        } else {
            this._wxIcon.set_text('·');
            this._wxTemp.set_text('--°');
        }
        this._updateBadge();
        this._updateShelfBadge();
    }

    _nextQuote(step = 1) {
        if (!this._island || this._mode() !== 'quotes' || this._state !== 'idle' || this._flashId) return;
        this._quoteIdx = (this._quoteIdx + step + QUOTES.length) % QUOTES.length;
        this._quoteBox.ease({
            opacity: 0, duration: 180, mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onComplete: () => {
                if (!this._island) return;
                this._renderIdle();
                this._fit();
                this._quoteBox.ease({opacity: 255, duration: 260, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            },
        });
    }

    _updateBadge() {
        const n = this._notifs.length;
        this._badge.set_text(n > 0 ? String(n) : '');
        this._badge.visible = n > 0;
    }

    // ================= METEO =================
    _fetchWeather() {
        if (!this._soup) return;
        try {
            const lat = this._settings.get_double('latitude');
            const lon = this._settings.get_double('longitude');
            const url = 'https://api.open-meteo.com/v1/forecast' +
                `?latitude=${lat}&longitude=${lon}` +
                '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day' +
                '&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto' +
                (this._settings.get_string('temp-unit') === 'f' ? '&temperature_unit=fahrenheit' : '');
            const msg = Soup.Message.new('GET', url);
            this._soup.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, this._cancel, (s, res) => {
                try {
                    const bytes = s.send_and_read_finish(res);
                    if (msg.get_status() !== 200) return;
                    const data = JSON.parse(new TextDecoder().decode(bytes.get_data()));
                    const c = data.current;
                    const d = data.daily || {};
                    const w = WMO[c.weather_code] || ['🌡️', '🌡️', ''];
                    this._weather = {
                        stamp: Date.now(),
                        max: d.temperature_2m_max ? d.temperature_2m_max[0] : null,
                        min: d.temperature_2m_min ? d.temperature_2m_min[0] : null,
                        temp: c.temperature_2m, feels: c.apparent_temperature,
                        humidity: c.relative_humidity_2m, wind: c.wind_speed_10m, windDir: c.wind_direction_10m,
                        code: c.weather_code, isDay: !!c.is_day,
                        icon: c.is_day ? w[0] : w[1], label: w[2],
                    };
                    this._refresh();
                } catch (_e) {}
            });
        } catch (_e) {}
    }

    // ================= PAROLES SYNCHRONISÉES (lrclib.net) =================
    // titres YouTube / Spotify : on retire « (Official Video) », « [Lyrics] », « ft. … » et on
    // separe « Artiste - Titre » quand l'artiste MPRIS est une chaine (« … - Topic », « …VEVO »)
    _lyricQuery(title, artist) {
        let t = String(title || ''), a = String(artist || '');
        const noise = /\s*[([][^)\]]*(official|video|vid[ée]o|audio|lyrics?|paroles|clip|hd|4k|remaster(ed)?|visuali[sz]er|live|mv|track\s*\d+|prod\.?)[^)\]]*[)\]]/gi;
        t = t.replace(noise, '').replace(/\s+(ft\.?|feat\.?)\s.*$/i, '').trim();
        const norm = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const m = t.match(/^(.+?)\s+[-–—]\s+(.+)$/);
        // « Artiste - Titre » : artiste MPRIS absent, chaine (« - Topic », « VEVO ») ou repete dans le titre
        if (m && (!a || / - Topic$/i.test(a) || /vevo$/i.test(a) || /official/i.test(a) || norm(m[1]) === norm(a) || norm(a).includes(norm(m[1])))) {
            a = m[1].trim(); t = m[2].trim();
        }
        t = t.replace(/\s*[([][^)\]]*[)\]]\s*$/g, '').trim() || t;   // dernier crochet restant (« (Track12) »…)
        a = a.replace(/ - Topic$/i, '').replace(/vevo$/i, '').split(/,|&| x /i)[0].trim();
        return [t, a];
    }

    _lrcRequest(url, cb) {
        try {
            const msg = Soup.Message.new('GET', url);
            msg.get_request_headers().append('User-Agent', 'shadow-desktop dynamic-island (github.com/jordanwinner/shadow-desktop)');
            this._soup.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, this._cancel, (s, res) => {
                let data = null;
                try {
                    const bytes = s.send_and_read_finish(res);
                    if (msg.get_status() === 200) data = JSON.parse(new TextDecoder().decode(bytes.get_data()));
                } catch (_e) {}
                try { cb(data); } catch (_e) {}
            });
        } catch (_e) { cb(null); }
    }

    // Recherche en cascade : requete exacte, puis recherches de plus en plus larges.
    // Chaque resultat est VALIDE (titre et artiste presents dans le titre brut du lecteur),
    // ce qui permet d'interroger large sans afficher les paroles d'une autre chanson.
    _fetchLyrics(title, artist, durSec) {
        if (!this._soup || !title) return;
        if (!this._settings.get_boolean('lyrics')) return;
        const key = `${title}|${artist}`;
        const [t, a] = this._lyricQuery(title, artist);
        const q = s => encodeURIComponent(s || '');
        const norm = x => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ').trim();
        const hay = ` ${norm(`${title} ${artist} ${t} ${a}`)} `;
        const valid = r => {
            if (!r || !(r.syncedLyrics || r.plainLyrics)) return false;
            const [rt] = this._lyricQuery(r.trackName || r.name || '', r.artistName || '');
            const tn = norm(rt), an = norm(r.artistName).split(' ')[0];
            return tn.length > 1 && hay.includes(` ${tn} `) && (!an || hay.includes(` ${an}`));
        };
        const score = r => (r.syncedLyrics ? 0 : 1000) + (durSec > 0 && r.duration ? Math.abs(r.duration - durSec) : 30);

        // requetes candidates, de la plus precise a la plus large
        const urls = [];
        let get = `https://lrclib.net/api/get?track_name=${q(t)}&artist_name=${q(a)}`;
        if (durSec > 0) get += `&duration=${durSec}`;
        urls.push(get);
        urls.push(`https://lrclib.net/api/search?track_name=${q(t)}&artist_name=${q(a)}`);
        const raw = String(title).replace(/\s*[([][^)\]]*[)\]]/g, ' ');
        const m = raw.match(/^(.+?)\s+[-–—]\s+(.+)$/);
        if (m) {
            // « Artiste - Titre bla bla bla » : on essaie l'artiste + les premiers mots du titre
            const words = m[2].trim().split(/\s+/);
            for (const k of [words.length, 4, 3, 2, 1]) {
                if (k > words.length) continue;
                urls.push(`https://lrclib.net/api/search?q=${q(`${m[1].trim()} ${words.slice(0, k).join(' ')}`)}`);
            }
        }
        urls.push(`https://lrclib.net/api/search?q=${q(`${a} ${t}`.trim())}`);
        const uniq = [...new Set(urls)];

        let plain = null;
        const finish = rec => {
            if (key !== this._lyricsFor || !rec) return;          // la piste a change entre-temps
            let lines = this._parseLrc(rec.syncedLyrics);
            const synced = lines.length > 0;
            if (!synced && rec.plainLyrics && durSec > 0) {
                const rawL = rec.plainLyrics.split('\n').map(s => s.trim()).filter(Boolean);
                const span = durSec * 0.9;
                lines = rawL.map((line, i) => ({t: durSec * 0.05 + span * i / rawL.length, line}));
            }
            if (!lines.length) return;
            this._lyrics = {key, lines, synced, dur: Number(rec.duration) || 0};
            if (!this._lyOffsets) this._lyOffsets = new Map();
            if (!this._lyOffsets.has(key)) {
                // clip video plus long que la version audio : l'ecart est presque toujours une intro
                const extra = durSec > 0 && rec.duration ? durSec - rec.duration : 0;
                this._lyOffsets.set(key, extra >= 3 && extra <= 45 ? Math.round(extra * 2) / 2 : 0);
            }
            this._lyIdx = -2;
            this._expKey = null;
            this._refresh(true);
        };
        const step = i => {
            if (key !== this._lyricsFor) return;
            if (i >= uniq.length) { finish(plain); return; }
            this._lrcRequest(uniq[i], data => {
                const list = (Array.isArray(data) ? data : (data ? [data] : [])).filter(valid);
                list.sort((x, y) => score(x) - score(y));
                const best = list[0];
                if (best && best.syncedLyrics) { finish(best); return; }
                if (best && !plain) plain = best;
                step(i + 1);
            });
        };
        step(0);
    }

    _parseLrc(lrc) {
        if (!lrc) return [];
        const out = [];
        for (const raw of lrc.split('\n')) {
            const m = raw.match(/^((?:\[\d+:\d+(?:\.\d+)?\])+)(.*)$/);
            if (!m) continue;
            const text = m[2].trim();
            const stamps = m[1].match(/\[(\d+):(\d+(?:\.\d+)?)\]/g) || [];
            for (const st of stamps) {
                const mm = st.match(/\[(\d+):(\d+(?:\.\d+)?)\]/);
                if (mm) out.push({t: parseInt(mm[1], 10) * 60 + parseFloat(mm[2]), line: text});
            }
        }
        out.sort((a, b) => a.t - b.t);
        return out;
    }

    // position extrapolee entre deux lectures MPRIS (une par seconde) : paroles au 1/10 s
    _posNow() {
        if (this._posBase == null) return 0;
        let p = this._posBase;
        if (this._track && this._track.playing && this._posAt) p += GLib.get_monotonic_time() - this._posAt;
        return Math.max(0, p) / 1e6;
    }

    _lyricIndex(posSec) {
        const L = this._lyrics && this._lyrics.lines;
        if (!L || !L.length) return -1;
        let idx = -1;
        const t = posSec - this._lyOffset() + 0.3;
        for (let i = 0; i < L.length; i++) { if (L[i].t <= t) idx = i; else break; }
        return idx;
    }

    _lyOffset() {
        const k = this._lyrics && this._lyrics.key;
        return (k && this._lyOffsets && this._lyOffsets.get(k)) || 0;
    }

    // reglage fin : les paroles en avance -> on les retarde, en retard -> on les avance
    _lyShift(delta) {
        const k = this._lyrics && this._lyrics.key;
        if (!k) return;
        if (!this._lyOffsets) this._lyOffsets = new Map();
        const v = Math.round(((this._lyOffsets.get(k) || 0) + delta) * 2) / 2;
        this._lyOffsets.set(k, Math.max(-60, Math.min(60, v)));
        this._lyIdx = -2;
        this._lyricRender(true);
    }

    _currentLyric(posSec) {
        const i = this._lyricIndex(posSec);
        return i >= 0 ? this._lyrics.lines[i].line : null;
    }

    _hasLyrics() {
        return !!(this._isMedia && this._settings && this._settings.get_boolean('lyrics') &&
            this._lyrics && this._lyrics.lines && this._lyrics.lines.length && this._lyrics.key === this._lyricsFor);
    }

    // appele toutes les 140 ms : ne redessine que si la ligne change
    _lyricTick() {
        if (!this._hasLyrics()) return;
        const idx = this._lyricIndex(this._posNow());
        if (idx === this._lyIdx) return;
        this._lyIdx = idx;
        this._lyricRender(true);
    }

    _lyricRender(animate = false) {
        const has = this._hasLyrics();
        const L = has ? this._lyrics.lines : [];
        const i = has ? this._lyricIndex(this._posNow()) : -1;
        const line = k => (k >= 0 && k < L.length && L[k].line) ? L[k].line : '';
        // pastille reduite : la ligne en cours remplace le titre
        if (this._state === 'media' && this._mTitle) {
            const cur = has ? (line(i) || '♪') : null;
            const txt = cur ? this._clip(cur, 44) : this._clip((this._track || {}).title, 22);
            if (this._mTitle.text !== txt) {
                this._mTitle.set_text(txt);
                if (cur) this._mTitle.add_style_class_name('lyric'); else this._mTitle.remove_style_class_name('lyric');
                if (animate && cur) { this._mTitle.opacity = 60; this._mTitle.ease({opacity: 255, duration: 260, mode: Clutter.AnimationMode.EASE_OUT_QUAD}); }
                this._fit();
            }
        }
        // carte lecteur : ligne precedente / en cours / suivante
        const mc = this._mc;
        if (mc && mc.lyBox && mc.lyBox.get_stage()) {
            mc.lyBox.visible = has;
            if (mc.sync) {
                mc.sync.visible = has;
                const o = this._lyOffset();
                mc.offL.set_text(o === 0 ? 'synchro' : `${o > 0 ? '+' : '−'}${Math.abs(o).toFixed(1)} s`);
            }
            if (has) {
                mc.lyPrev.set_text(line(i - 1));
                mc.lyCur.set_text(i >= 0 ? (line(i) || '♪') : '♪');
                mc.lyNext.set_text(line(i + 1));
                if (animate) {
                    mc.lyBox.translation_y = 8; mc.lyBox.opacity = 120;
                    mc.lyBox.ease({translation_y: 0, opacity: 255, duration: 280, mode: Clutter.AnimationMode.EASE_OUT_CUBIC});
                }
            }
        }
    }

    // ================= NOTIFICATIONS =================
    _connectNotifs() {
        try {
            const tray = Main.messageTray;
            this._srcAddedId = tray.connect('source-added', (_t, src) => this._watchSource(src));
            const sources = (tray.getSources && tray.getSources()) || tray._sources || [];
            for (const s of sources) this._watchSource(s);
        } catch (_e) {}
    }

    _watchSource(source) {
        try {
            const id = source.connect('notification-added', (_s, n) => this._onNotif(n));
            this._srcIds.set(source, id);
            source.connect('destroy', () => this._srcIds.delete(source));
        } catch (_e) {}
    }

    _onNotif(n) {
        try {
            const src = n.source || (n.get_source && n.get_source());
            const rec = {
                app: (src && (src.title || src.name)) || 'Notification',
                title: n.title || n.summary || '',
                body: n.body || '',
                gicon: (src && (src.icon || src.gicon)) || n.gicon || null,
                n,
                time: GLib.DateTime.new_now_local().format('%H:%M'),
            };
            this._notifs.unshift(rec);
            if (this._notifs.length > MAX_NOTIFS) this._notifs.length = MAX_NOTIFS;
            this._wake();
            this._flash(rec);
            if (this._panelOpen) this._renderPanel();
            this._updateBadge();
        } catch (_e) {}
    }

    _flash(rec) {
        if (!this._island) return;
        if (this._flashId) { GLib.source_remove(this._flashId); this._flashId = 0; }
        try {
            if (rec.gicon) this._nIcon.gicon = rec.gicon;
            else { this._nIcon.gicon = null; this._nIcon.icon_name = rec.iconName || 'dialog-information-symbolic'; }
        }
        catch (_e) { this._nIcon.icon_name = 'dialog-information-symbolic'; }
        this._nApp.set_text(this._clip(rec.app, 40));
        this._nTitle.set_text(this._clip(rec.title || rec.body, 48));
        this._show('notif');
        this._fit();
        this._flashId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 4, () => {
            this._flashId = 0;
            this._tick();
            return GLib.SOURCE_REMOVE;
        });
    }

    // ================= PANNEAU =================
    _togglePanel() {
        this._panelOpen = !this._panelOpen;
        if (this._panelOpen) { this._renderPanel(); this._panel.show(); this._positionPanel(); }
        else this._panel.hide();
    }

    _positionPanel() {
        const mon = Main.layoutManager.primaryMonitor;
        if (!mon || !this._panel || !this._island) return;
        const s = this._settings ? this._settings.get_double('scale') : 1;
        this._panel.set_position(Math.round(mon.x + mon.width / 2 - this._panel.width / 2),
            mon.y + 4 + Math.round((this._targetH || H_IDLE) * s) + 12);
    }

    _mkBtn(iconName, label, cb, extra = '') {
        const btn = new St.Button({style_class: `di-btn ${extra}`, child:
            iconName ? new St.Icon({icon_name: iconName, icon_size: 16})
                     : new St.Label({text: label})});
        btn.connect('clicked', () => { try { cb(); } catch (_e) {} });
        return btn;
    }

    _renderPanel() {
        if (!this._panel) return;
        this._panel.destroy_all_children();

        const header = new St.BoxLayout({style_class: 'di-head'});
        header.add_child(new St.Label({text: 'Notifications', style_class: 'di-head-title', x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
        header.add_child(this._mkBtn(null, 'Tout effacer', () => { this._notifs = []; this._renderPanel(); this._updateBadge(); }));
        this._panel.add_child(header);

        if (this._current) {
            const m = new St.BoxLayout({style_class: 'di-media-row'});
            m.add_child(new St.Label({text: this._clip(this._track.title || 'Lecture', 34),
                style_class: 'di-media-title', x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
            m.add_child(this._mkBtn('media-skip-backward-symbolic', '', () => this._control('Previous')));
            m.add_child(this._mkBtn(this._track.playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic', '',
                () => { this._control('PlayPause'); this._renderPanel(); }, 'di-btn-round'));
            m.add_child(this._mkBtn('media-skip-forward-symbolic', '', () => this._control('Next')));
            this._panel.add_child(m);
        }

        if (this._notifs.length === 0) {
            this._panel.add_child(new St.Label({text: 'Aucune notification', style_class: 'di-empty'}));
        } else {
            const scroll = new St.ScrollView({style_class: 'di-scroll', y_expand: true});
            const list = new St.BoxLayout({...VERT, style_class: 'di-list'});
            scroll.set_child ? scroll.set_child(list) : scroll.add_actor(list);
            for (const rec of this._notifs) list.add_child(this._notifRow(rec));
            this._panel.add_child(scroll);
        }
        if (this._panelOpen) this._positionPanel();
    }

    _notifRow(rec) {
        const row = new St.BoxLayout({style_class: 'di-notif'});
        const icon = new St.Icon({icon_size: 26, style_class: 'di-notif-icon', y_align: Clutter.ActorAlign.CENTER});
        try { if (rec.gicon) icon.gicon = rec.gicon; else icon.icon_name = 'dialog-information-symbolic'; }
        catch (_e) { icon.icon_name = 'dialog-information-symbolic'; }
        row.add_child(icon);

        const txt = new St.BoxLayout({...VERT, x_expand: true, style_class: 'di-notif-txt'});
        txt.add_child(new St.Label({text: this._clip(`${rec.app}  ·  ${rec.time}`, 46), style_class: 'di-notif-app'}));
        if (rec.title) txt.add_child(new St.Label({text: this._clip(rec.title, 52), style_class: 'di-notif-title'}));
        if (rec.body) txt.add_child(new St.Label({text: this._clip(rec.body, 70), style_class: 'di-notif-body'}));
        row.add_child(txt);

        const actions = new St.BoxLayout({style_class: 'di-notif-actions', y_align: Clutter.ActorAlign.CENTER});
        // boutons d'action fournis par l'app (ex: "Repondre", "Marquer comme lu")
        try {
            const acts = rec.n && (rec.n.actions || (rec.n.getButtons && rec.n.getButtons()));
            if (acts && acts.length) {
                for (const a of acts.slice(0, 2)) {
                    const lbl = a.label || a.title || 'Action';
                    actions.add_child(this._mkBtn(null, this._clip(lbl, 12), () => {
                        try { if (typeof a.callback === 'function') a.callback(); else if (rec.n.activateAction) rec.n.activateAction(a.id || lbl); } catch (_e) {}
                        this._dismiss(rec);
                    }));
                }
            }
        } catch (_e) {}
        actions.add_child(this._mkBtn('go-jump-symbolic', '', () => { try { rec.n.activate(); } catch (_e) {} this._dismiss(rec); }));
        actions.add_child(this._mkBtn('window-close-symbolic', '', () => this._dismiss(rec)));
        row.add_child(actions);
        return row;
    }

    _dismiss(rec) {
        this._notifs = this._notifs.filter(r => r !== rec);
        this._renderPanel();
        this._updateBadge();
    }

    // ================= MEDIA (MPRIS) =================
    _animateEq() {
        if (!this._island) return;
        this._lyricTick();
        let bars;
        if (this._state === 'media') bars = this._bars;
        else if (this._state === 'exp' && this._mc) bars = this._mc.bars;
        else return;
        if (!bars || !bars.length) return;
        // en pause : les barres se posent UNE fois, puis plus aucun redessin
        if (!(this._track && this._track.playing)) {
            if (bars._rest) return;
            bars._rest = true;
            for (const b of bars) b.ease({scale_y: EQ_MIN, duration: 280, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            return;
        }
        bars._rest = false;
        // onde qui parcourt les barres + alea : vivant, mais coherent d'une barre a l'autre
        this._eqPhase = ((this._eqPhase || 0) + 0.6) % (Math.PI * 2);
        for (let i = 0; i < bars.length; i++) {
            const wave = 0.5 + 0.5 * Math.sin(this._eqPhase + i * 1.1);
            const lvl = EQ_MIN + (1 - EQ_MIN) * Math.min(1, 0.4 * wave + 0.7 * Math.random());
            bars[i].ease({scale_y: lvl, duration: 150, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
    }

    // action sur le lecteur : asynchrone, avec retour visuel immediat
    _control(method) {
        if (!this._current || !this._bus) return;
        try {
            this._bus.call(this._current, OBJ, PLAYER_IFACE, method, null, null, Gio.DBusCallFlags.NONE, 800, null,
                (b, r) => { try { b.call_finish(r); } catch (_e) {} if (this._island) this._scanSoon(); });
        } catch (_e) {}
        if (method === 'PlayPause' && this._track && this._isMedia) {
            const us = this._posNow() * 1e6;
            this._track.playing = !this._track.playing;
            this._posBase = us; this._posAt = GLib.get_monotonic_time();
        }
        this._refresh();
    }

    _tick() {
        if (!this._island) return;
        if (this._settings && this._settings.get_boolean('island-approvals') && (this._heartTick++ % 5) === 0) this._touchFlag();
        if (this._flashId) return;
        // MPRIS : les changements arrivent par signaux D-Bus (_scanSoon). Ce scan
        // periodique, asynchrone donc non bloquant, ne sert que de filet de securite
        // et recale la position de lecture.
        this._mprisDiv = ((this._mprisDiv | 0) + 1) % 5;
        if (this._mprisDiv === 0) this._scanMpris();
        this._checkIdleHide();
        this._refresh();
        this._maybeBlink();
    }

    // scan MPRIS ASYNCHRONE : ne bloque jamais le shell. Un seul scan a la fois ;
    // une demande arrivee entre-temps en relance un des la fin.
    _scanMpris() {
        const bus = this._bus;
        if (!bus || !this._island) return;
        if (this._scanBusy) { this._scanAgain = true; return; }
        this._scanBusy = true; this._scanAgain = false;
        const done = list => {
            this._scanBusy = false;
            if (!this._island) return;
            try { this._applyMpris(list); } catch (_e) {}
            if (this._scanAgain) this._scanMpris();
        };
        try {
            bus.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'ListNames', null,
                new GLib.VariantType('(as)'), Gio.DBusCallFlags.NONE, 800, null, (b, res) => {
                    let names = [];
                    try { names = b.call_finish(res).recursiveUnpack()[0].filter(n => n.startsWith(MPRIS_PREFIX)); } catch (_e) {}
                    if (!names.length) { done([]); return; }
                    const out = new Array(names.length).fill(null);
                    let left = names.length;
                    names.forEach((name, i) => {
                        b.call(name, OBJ, 'org.freedesktop.DBus.Properties', 'GetAll',
                            new GLib.Variant('(s)', [PLAYER_IFACE]), new GLib.VariantType('(a{sv})'),
                            Gio.DBusCallFlags.NONE, 800, null, (b2, r2) => {
                                try {
                                    const p = b2.call_finish(r2).recursiveUnpack()[0];
                                    out[i] = {name, st: p.PlaybackStatus, meta: p.Metadata, pos: p.Position};
                                } catch (_e) {}
                                if (--left === 0) done(out.filter(Boolean));
                            });
                    });
                });
        } catch (_e) { this._scanBusy = false; }
    }

    // applique le resultat d'un scan : met a jour _current / _isMedia / _track
    _applyMpris(list) {
        let chosen = null, meta = null, playing = false, pos = 0;
        for (const p of list) {
            if (p.st === 'Playing') { chosen = p.name; meta = p.meta; pos = p.pos; playing = true; break; }
            if (!chosen && p.meta && p.st === 'Paused') { chosen = p.name; meta = p.meta; pos = p.pos; }
        }
        this._current = chosen;
        this._isMedia = !!(chosen && meta && meta['xesam:title']);
        if (this._isMedia) {
            let artist = meta['xesam:artist'];
            if (Array.isArray(artist)) artist = artist.join(', ');
            this._track = {
                title: meta['xesam:title'], artist: artist || '', artUrl: meta['mpris:artUrl'], playing,
                length: Number(meta['mpris:length'] || 0), trackId: meta['mpris:trackid'] || null,
            };
            if (this._settings.get_boolean('art-colors')) this._artColorRequest(this._track.artUrl);
            // position de lecture (base de l'extrapolation des paroles)
            this._posBase = Number(pos || 0);
            this._posAt = GLib.get_monotonic_time();
            const mkey = `${this._track.title}|${this._track.artist}`;
            if (this._mediaKey !== mkey) {
                if (this._mediaKey != null) this._markActivity('media');
                this._mediaKey = mkey;
            }
            const lkey = `${this._track.title}|${this._track.artist}`;
            if (lkey !== this._lyricsFor) {
                this._lyricsFor = lkey;
                this._lyrics = null;
                this._fetchLyrics(this._track.title, this._track.artist, Math.round(this._track.length / 1e6));
            }
            if (playing) this._wake();
        }
        // l'affichage ne se refait que si quelque chose a reellement change
        const t = this._track || {};
        const sig = this._isMedia ? `${chosen}|${playing}|${t.title}|${t.artist}|${t.artUrl}|${t.length}` : '-';
        if (sig !== this._mprisSig) { this._mprisSig = sig; this._refresh(); }
    }

    _maybeBlink() {
        if (this._state !== 'idle' || this._mode() !== 'mascot' || !this._eyes) return;
        if (this._nextBlink == null) this._nextBlink = 3;
        if (--this._nextBlink > 0) return;
        this._nextBlink = 3 + Math.floor(Math.random() * 4);   // reclin dans 3 à 6 s
        for (const eye of this._eyes) {
            eye.ease({scale_y: 0.12, duration: 90, mode: Clutter.AnimationMode.EASE_IN_QUAD,
                onComplete: () => { try { eye.ease({scale_y: 1, duration: 130, mode: Clutter.AnimationMode.EASE_OUT_QUAD}); } catch (_e) {} }});
        }
    }

    _renderMedia() {
        const t = this._track || {};
        if (this._hasLyrics()) this._lyricRender();
        else { this._mTitle.set_text(this._clip(t.title, 22)); this._mTitle.remove_style_class_name('lyric'); }
        this._setArt(this._art, t.artUrl);
        this._updateShelfBadge();
    }

    _setArt(icon, art) {
        try {
            if (art && art.startsWith('file://')) icon.gicon = Gio.icon_new_for_string(art);
            else if (art && art.startsWith('/')) icon.gicon = Gio.icon_new_for_string(`file://${art}`);
            else if (art && /^https?:\/\//.test(art)) {
                // pochette distante : telechargee en cache, affichee des qu'elle est la
                const p = this._artLocal(art);
                if (p && GLib.file_test(p, GLib.FileTest.EXISTS)) icon.gicon = Gio.FileIcon.new(Gio.File.new_for_path(p));
                else {
                    icon.gicon = null; icon.icon_name = 'audio-x-generic-symbolic';
                    if (this._artBusy && !this._artBusy.has(`dl|${art}`)) {
                        this._artBusy.add(`dl|${art}`);
                        this._artFetch(art, ok => {
                            if (ok && this._artBusy) this._artBusy.delete(`dl|${art}`);
                            if (ok && this._island) { this._expKey = null; this._refresh(true); }
                        });
                    }
                }
            }
            else { icon.gicon = null; icon.icon_name = 'audio-x-generic-symbolic'; }
        } catch (_e) { icon.gicon = null; icon.icon_name = 'audio-x-generic-symbolic'; }
    }

    _clip(s, n) {
        s = String(s == null ? '' : s);
        return s.length > n ? `${s.slice(0, n - 1)}…` : s;
    }
}
