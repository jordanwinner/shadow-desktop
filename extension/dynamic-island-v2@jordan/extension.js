import St from 'gi://St';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import Soup from 'gi://Soup?version=3.0';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const MPRIS_PREFIX = 'org.mpris.MediaPlayer2.';
const PLAYER_IFACE = 'org.mpris.MediaPlayer2.Player';
const OBJ = '/org/mpris/MediaPlayer2';

const PAD_X = 16;           // padding horizontal de la pastille (x2) + bordure
const MAX_W = 560;
const H_IDLE = 30, H_MEDIA = 34, H_NOTIF = 56;
// taille de la carte deployee (survol) par vue
const EXP_SIZE = {calendar: [356, 132], weather: [384, 112], media: [404, 150], system: [392, 124], controls: [412, 182], focus: [360, 150], todo: [384, 176], claude: [404, 158]};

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
};
const OPACITIES = [100, 85, 70, 55];
const H_HIDDEN = 6, W_HIDDEN = 72;
const HOVER_IN_MS = 200, HOVER_OUT_MS = 450;
const PROG_W = 236;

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
        this._findSensors();

        this._buildIsland();
        this._buildMenu();

        // ---- Panneau (clic gauche) ----
        this._panel = new St.BoxLayout({style_class: 'di-panel', vertical: true, reactive: true});
        this._panel.hide();
        Main.layoutManager.addChrome(this._panel, {affectsStruts: false, trackFullscreen: true});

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
            if (key === 'lyrics') {
                this._lyrics = null; this._lyricsFor = null;
                if (this._settings.get_boolean('lyrics') && this._isMedia && this._track)
                    this._fetchLyrics(this._track.title, this._track.artist, Math.round(this._track.length / 1e6));
            }
            this._refresh(true);
        });
        this._monId = Main.layoutManager.connect('monitors-changed', () => { this._reposition(); this._positionPanel(); this._keycastPosition(); this._subPosition(); });

        this._fetchWeather();
        this._tick();
        this._tickId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => { this._tick(); return GLib.SOURCE_CONTINUE; });
        this._eqId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 140, () => { this._animateEq(); return GLib.SOURCE_CONTINUE; });
        this._weatherId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, WEATHER_EVERY_S, () => { this._fetchWeather(); return GLib.SOURCE_CONTINUE; });
        this._startQuoteTimer();
        this._sample();
        this._statsId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, STATS_EVERY_MS, () => { this._sample(); return GLib.SOURCE_CONTINUE; });
        this._keycastApply();
    }

    disable() {
        this._keycastStop();
        this._ccCleanup();
        this._subCleanup();
        this._apprCleanup();
        try { GLib.unlink(this._flagPath); } catch (_e) {}
        for (const id of ['_tickId', '_eqId', '_quoteId', '_flashId', '_weatherId', '_hoverId', '_statsId', '_pomoId', '_waterId']) {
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
        this._badge = new St.Label({style_class: 'di-badge', y_align: Clutter.ActorAlign.CENTER});
        for (const w of [this._clock, this._sep, this._wxBox, this._quoteBox, this._mascotBox, this._statsBox, this._badge]) this._idleBox.add_child(w);

        // --- Vue media compacte : pochette ronde ... visualiseur ---
        this._mediaBox = new St.BoxLayout({style_class: 'di-media', y_align: Clutter.ActorAlign.CENTER});
        this._art = new St.Icon({style_class: 'di-art', icon_size: 24, y_align: Clutter.ActorAlign.CENTER});
        this._mTitle = new St.Label({style_class: 'di-m-title', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._eq = new St.BoxLayout({style_class: 'di-eq', y_align: Clutter.ActorAlign.CENTER});
        this._bars = [];
        for (let i = 0; i < 6; i++) {
            const b = new St.Widget({style_class: 'di-bar', y_align: Clutter.ActorAlign.CENTER});
            b.set_size(3, 4);
            this._eq.add_child(b);
            this._bars.push(b);
        }
        for (const w of [this._art, this._mTitle, this._eq]) this._mediaBox.add_child(w);

        // --- Vue notification ---
        this._notifBox = new St.BoxLayout({style_class: 'di-nbox', y_align: Clutter.ActorAlign.CENTER});
        this._nIcon = new St.Icon({style_class: 'di-n-icon', icon_size: 30, y_align: Clutter.ActorAlign.CENTER});
        const nTxt = new St.BoxLayout({vertical: true, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._nApp = new St.Label({style_class: 'di-n-app'});
        this._nTitle = new St.Label({style_class: 'di-n-title'});
        nTxt.add_child(this._nApp);
        nTxt.add_child(this._nTitle);
        this._notifBox.add_child(this._nIcon);
        this._notifBox.add_child(nTxt);

        // --- Vue deployee (survol) : carte + points de navigation ---
        this._expBox = new St.BoxLayout({style_class: 'di-exp', x_expand: true, y_expand: true});
        this._card = new St.BoxLayout({style_class: 'di-card', x_expand: true, y_expand: true});
        this._dots = new St.BoxLayout({style_class: 'di-dots', vertical: true, y_align: Clutter.ActorAlign.CENTER});
        this._expBox.add_child(this._card);
        this._expBox.add_child(this._dots);

        for (const b of [this._idleBox, this._mediaBox, this._notifBox, this._expBox]) { this._island.add_child(b); b.hide(); }

        Main.layoutManager.addChrome(this._island, {affectsStruts: false, trackFullscreen: true});
        this._reposition();

        this._island.connect('button-press-event', (_a, e) => {
            const btn = e.get_button();
            this._wake();
            if (btn === 3) { this._menu.toggle(); return Clutter.EVENT_STOP; }
            if (btn === 2) { this._toggleIdleMode(); return Clutter.EVENT_STOP; }
            if (this._clickMode()) this._setExpanded(!this._expanded, true);
            else this._togglePanel();
            return Clutter.EVENT_STOP;
        });
        this._island.connect('notify::hover', () => {
            if (this._island.hover) this._wake();
            if (!this._clickMode()) this._onHover();
        });
        this._island.connect('scroll-event', (_a, e) => {
            const d = e.get_scroll_direction();
            this._wake();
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
            actor.set_style(`background-color: rgba(${r}, ${g}, ${b}, ${a.toFixed(2)});`);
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
        // masquee = fine barre discrete (reste survolable pour revenir)
        this._island.ease({opacity: state === 'hidden' ? 110 : 255, duration: 300, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    _fit() {
        if (!this._island) return;
        let w, h;
        if (this._state === 'exp') {
            [w, h] = EXP_SIZE[this._viewName()];
            // la carte média s'agrandit quand des paroles synchronisées sont dispo
            if (this._viewName() === 'media' && this._lyrics && this._lyrics.lines && this._lyrics.lines.length) h += 34;
        }
        else if (this._state === 'notif') [w, h] = [420, H_NOTIF];
        else if (this._state === 'media') [w, h] = [230, H_MEDIA];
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
        if (!on && !force && (this._pinned || (this._menu && this._menu.isOpen))) return;
        if (on === this._expanded) return;
        if (on) this._wake();
        this._expanded = on;
        // musique en cours -> on ouvre directement sur le lecteur
        if (on) this._view = 0;
        this._expKey = null;
        this._refresh();
    }

    _views() {
        const base = ['calendar', 'weather', 'system', 'controls', 'focus', 'todo', 'claude'];
        return this._isMedia ? ['media', ...base] : base;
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
        this._card.ease({
            opacity: 0, duration: 140, mode: Clutter.AnimationMode.EASE_IN_QUAD,
            onComplete: () => {
                if (!this._island) return;
                this._expKey = null;
                this._refresh();
                this._card.ease({opacity: 255, duration: 240, delay: 140, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
            },
        });
    }

    _renderExp(force) {
        const v = this._viewName();
        const now = new Date();
        const t = this._track || {};
        const w = this._weather;
        const key = v === 'calendar' ? `cal|${now.toDateString()}`
            : v === 'weather' ? `wx|${w ? w.stamp : 0}`
            : v === 'system' ? 'sys'
            : v === 'controls' ? 'ctl'
            : v === 'focus' ? 'focus'
            : v === 'todo' ? `todo|${this._settings.get_strv('todos').join('¦')}`
            : v === 'claude' ? `cc|${this._cc ? this._cc.ts + this._cc.state : 'x'}`
            : `md|${t.title}|${t.artist}|${t.artUrl}`;
        if (force || key !== this._expKey) {
            this._expKey = key;
            this._card.destroy_all_children();
            this._mc = null;
            this._sc = null;
            this._ctl = null;
            this._ctlSlide = null;
            this._fc = null;
            if (v === 'calendar') this._buildCalendar(now);
            else if (v === 'weather') this._buildWeatherCard();
            else if (v === 'system') this._buildSystemCard();
            else if (v === 'controls') this._buildControlsCard();
            else if (v === 'focus') this._buildFocusCard();
            else if (v === 'todo') this._buildTodoCard();
            else if (v === 'claude') this._buildClaudeCard();
            else this._buildMediaCard();
            this._renderDots();
        }
        if (v === 'media') this._updateMediaCard();
        if (v === 'system') this._updateSystemCard();
        if (v === 'controls') this._ctrlRefresh();
        if (v === 'focus') this._updateFocusCard();
    }

    // ================= RESSOURCES =================
    _mkGauge(key, tag, color, w, cls) {
        const box = new St.BoxLayout({style_class: cls, vertical: true, y_align: Clutter.ActorAlign.CENTER});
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
        const col = new St.BoxLayout({style_class: 'di-sys', vertical: true, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const head = new St.BoxLayout({style_class: 'di-sys-head'});
        head.add_child(new St.Label({text: 'Système', style_class: 'di-sys-title', x_expand: true}));
        const net = new St.Label({style_class: 'di-sys-net'});
        head.add_child(net);
        col.add_child(head);
        const grid = new St.BoxLayout({style_class: 'di-sys-grid', vertical: true});
        const gauges = [];
        let row = null;
        GAUGES.forEach(([key, tag, color], i) => {
            if (i % 3 === 0) { row = new St.BoxLayout({style_class: 'di-sys-row'}); grid.add_child(row); }
            const g = this._mkGauge(key, tag, color, 100, 'di-gauge');
            row.add_child(g.box);
            gauges.push(g);
        });
        // derniere case : uptime
        const up = new St.BoxLayout({style_class: 'di-gauge', vertical: true, y_align: Clutter.ActorAlign.CENTER});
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

    _buildControlsCard() {
        const col = new St.BoxLayout({style_class: 'di-ctl', vertical: true, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        col.add_child(new St.Label({text: 'Contrôles', style_class: 'di-sys-title'}));

        // --- volume ---
        const volRow = new St.BoxLayout({style_class: 'di-ctl-row', y_align: Clutter.ActorAlign.CENTER});
        const volMute = this._mkBtn('audio-volume-high-symbolic', '',
            () => this._sh(['wpctl', 'set-mute', '@DEFAULT_AUDIO_SINK@', 'toggle'], () => this._ctrlRefresh()), 'di-ctl-ico');
        const volVal = new St.Label({text: '--', style_class: 'di-ctl-val', x_expand: true, x_align: Clutter.ActorAlign.CENTER});
        volRow.add_child(volMute);
        volRow.add_child(this._mkBtn('list-remove-symbolic', '',
            () => this._sh(['wpctl', 'set-volume', '@DEFAULT_AUDIO_SINK@', '5%-'], () => this._ctrlRefresh()), 'di-ctl-step'));
        volRow.add_child(volVal);
        volRow.add_child(this._mkBtn('list-add-symbolic', '',
            () => this._sh(['wpctl', 'set-volume', '-l', '1.0', '@DEFAULT_AUDIO_SINK@', '5%+'], () => this._ctrlRefresh()), 'di-ctl-step'));
        col.add_child(volRow);

        // --- luminosite ---
        const brightRow = new St.BoxLayout({style_class: 'di-ctl-row', y_align: Clutter.ActorAlign.CENTER});
        const brightVal = new St.Label({text: '--', style_class: 'di-ctl-val', x_expand: true, x_align: Clutter.ActorAlign.CENTER});
        brightRow.add_child(new St.Icon({icon_name: 'display-brightness-symbolic', icon_size: 16, style_class: 'di-ctl-ico'}));
        brightRow.add_child(this._mkBtn('list-remove-symbolic', '', () => this._brightStep('StepDown'), 'di-ctl-step'));
        brightRow.add_child(brightVal);
        brightRow.add_child(this._mkBtn('list-add-symbolic', '', () => this._brightStep('StepUp'), 'di-ctl-step'));
        col.add_child(brightRow);

        // --- fonds d'ecran ---
        const wd = this._wallDir();
        const next = GLib.build_filenamev([wd, 'wallpaper-next.sh']);
        const dl = GLib.build_filenamev([wd, 'wallpaper-dl.sh']);
        const ctl = GLib.build_filenamev([wd, 'slideshow-ctl.sh']);
        const wallRow = new St.BoxLayout({style_class: 'di-ctl-row', y_align: Clutter.ActorAlign.CENTER});
        wallRow.add_child(new St.Icon({icon_name: 'image-x-generic-symbolic', icon_size: 16, style_class: 'di-ctl-ico'}));
        this._ctlSlide = null;
        if (GLib.file_test(next, GLib.FileTest.EXISTS)) {
            wallRow.add_child(this._mkBtn(null, 'Suivant', () => this._sh(['bash', next, 'all']), 'di-ctl-wbtn'));
            wallRow.add_child(this._mkBtn(null, '⬇ Fonds', () => {
                Main.notify('Fonds d\'écran', 'Téléchargement en cours…');
                this._sh(['bash', dl, 'both', '12'], () => Main.notify('Fonds d\'écran', 'Téléchargement terminé.'));
            }, 'di-ctl-wbtn'));
            this._ctlSlide = this._mkBtn(null, '🎞', () => this._slideToggle(ctl), 'di-ctl-wbtn');
            wallRow.add_child(this._ctlSlide);
        } else {
            wallRow.add_child(new St.Label({text: 'scripts de fonds non installés', style_class: 'di-ctl-note', x_expand: true}));
        }
        col.add_child(wallRow);

        this._card.add_child(col);
        this._ctl = {volVal, volMute, brightVal, brightRow};
    }

    _brightStep(method) {
        this._sh(['gdbus', 'call', '--session', '--dest', 'org.gnome.SettingsDaemon.Power',
            '--object-path', '/org/gnome/SettingsDaemon/Power',
            '--method', `org.gnome.SettingsDaemon.Power.Screen.${method}`], () => this._ctrlRefresh());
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
            if (!this._ctl) return;
            try {
                const m = out.match(/Volume:\s*([\d.]+)/);
                const muted = /MUTED/.test(out);
                if (m) c.volVal.set_text(muted ? 'coupé' : `${Math.round(parseFloat(m[1]) * 100)} %`);
                c.volMute.child.icon_name = muted ? 'audio-volume-muted-symbolic' : 'audio-volume-high-symbolic';
            } catch (_e) {}
        });
        this._sh(['gdbus', 'call', '--session', '--dest', 'org.gnome.SettingsDaemon.Power',
            '--object-path', '/org/gnome/SettingsDaemon/Power',
            '--method', 'org.freedesktop.DBus.Properties.Get',
            'org.gnome.SettingsDaemon.Power.Screen', 'Brightness'], out => {
            if (!this._ctl) return;
            try {
                const m = out.match(/(-?\d+)/);
                const val = m ? parseInt(m[1], 10) : -1;
                if (val < 0) c.brightRow.hide();
                else { c.brightRow.show(); c.brightVal.set_text(`${val} %`); }
            } catch (_e) {}
        });
        if (this._ctlSlide) {
            this._sh(['systemctl', '--user', 'is-active', 'slideshow.timer'], out => {
                if (!this._ctlSlide) return;
                try { this._ctlSlide.child.set_text(out.trim() === 'active' ? '⏸ Diapo' : '🎞 Diapo'); } catch (_e) {}
            });
        }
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
        const col = new St.BoxLayout({style_class: 'di-focus', vertical: true, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const tabs = new St.BoxLayout({style_class: 'di-focus-tabs', x_align: Clutter.ActorAlign.CENTER});
        const fBtn = this._mkBtn(null, 'Focus', () => this._pomoSetMode('focus'), 'di-focus-tab');
        const bBtn = this._mkBtn(null, 'Pause', () => this._pomoSetMode('break'), 'di-focus-tab');
        tabs.add_child(fBtn); tabs.add_child(bBtn);
        col.add_child(tabs);
        const time = new St.Label({style_class: 'di-focus-time', x_align: Clutter.ActorAlign.CENTER});
        col.add_child(time);
        const ctr = new St.BoxLayout({style_class: 'di-focus-ctr', x_align: Clutter.ActorAlign.CENTER});
        const play = this._mkBtn('media-playback-start-symbolic', '', () => this._pomoToggle(), 'di-cbtn di-cbtn-main');
        ctr.add_child(play);
        ctr.add_child(this._mkBtn('view-refresh-symbolic', '', () => this._pomoReset(), 'di-cbtn'));
        col.add_child(ctr);
        this._card.add_child(col);
        this._fc = {time, play, fBtn, bBtn};
        this._updateFocusCard();
    }

    _updateFocusCard() {
        const fc = this._fc;
        if (!fc) return;
        const r = Math.max(0, this._pomo.remaining);
        const mm = String(Math.floor(r / 60)).padStart(2, '0');
        const ss = String(r % 60).padStart(2, '0');
        try {
            fc.time.set_text(`${mm}:${ss}`);
            fc.play.child.icon_name = this._pomo.running ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
            fc.fBtn.remove_style_class_name('active');
            fc.bBtn.remove_style_class_name('active');
            (this._pomo.mode === 'focus' ? fc.fBtn : fc.bBtn).add_style_class_name('active');
        } catch (_e) {}
    }

    // ================= TO-DO =================
    _todoToggle(i) {
        const list = this._settings.get_strv('todos');
        if (i < 0 || i >= list.length) return;
        const done = list[i].startsWith('1|');
        list[i] = (done ? '0|' : '1|') + list[i].slice(2);
        this._settings.set_strv('todos', list);
        this._expKey = null;
        this._refresh(true);
    }

    _buildTodoCard() {
        const col = new St.BoxLayout({style_class: 'di-todo', vertical: true, x_expand: true});
        const list = this._settings.get_strv('todos');
        const done = list.filter(t => t.startsWith('1|')).length;
        const head = new St.BoxLayout({style_class: 'di-todo-head'});
        head.add_child(new St.Label({text: 'À faire', style_class: 'di-sys-title', x_expand: true}));
        head.add_child(new St.Label({text: `${done}/${list.length}`, style_class: 'di-todo-count'}));
        col.add_child(head);
        if (list.length === 0) {
            col.add_child(new St.Label({text: 'Ajoute une tâche :  shadow todo add "…"', style_class: 'di-ctl-note'}));
        } else {
            const box = new St.BoxLayout({style_class: 'di-todo-list', vertical: true});
            list.slice(0, 5).forEach((raw, i) => {
                const isDone = raw.startsWith('1|');
                const row = new St.Button({style_class: 'di-todo-row', x_expand: true, can_focus: false});
                const inner = new St.BoxLayout({x_expand: true});
                inner.add_child(new St.Label({text: isDone ? '✓' : '○',
                    style_class: isDone ? 'di-todo-check done' : 'di-todo-check', y_align: Clutter.ActorAlign.CENTER}));
                inner.add_child(new St.Label({text: this._clip(raw.slice(2), 32),
                    style_class: isDone ? 'di-todo-text done' : 'di-todo-text', x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
                row.set_child(inner);
                row.connect('clicked', () => this._todoToggle(i));
                box.add_child(row);
            });
            col.add_child(box);
        }
        this._card.add_child(col);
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
        if (!prev || prev.state !== d.state) {
            if (d.state === 'done') this._playSound('complete');
            else if (d.state === 'waiting') this._playSound('message');
        }
        if (d.state === 'waiting' && (!prev || prev.state !== 'waiting'))
            this._flash({app: '🤖 Claude Code', title: d.msg || 'En attente de ta permission', iconName: 'dialog-question-symbolic'});
        if (this._state === 'exp' && this._viewName() === 'claude') { this._expKey = null; this._refresh(true); }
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
        const col = new St.BoxLayout({style_class: 'di-cc', vertical: true, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        const head = new St.BoxLayout({style_class: 'di-cc-head'});
        head.add_child(new St.Label({text: '🤖 Claude Code', style_class: 'di-cc-title', x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
        const stMap = {
            thinking: ['réfléchit', 'cc-think'], running: ['en cours', 'cc-run'],
            waiting: ['permission', 'cc-wait'], done: ['terminé', 'cc-done'],
            idle: ['en veille', 'cc-idle'], ended: ['fermé', 'cc-idle'],
        };
        const [stLabel, stCls] = stMap[d.state] || ['…', 'cc-idle'];
        const badge = new St.BoxLayout({style_class: `di-cc-state ${stCls}`, y_align: Clutter.ActorAlign.CENTER});
        const dot = new St.Widget({style_class: 'di-cc-dot', y_align: Clutter.ActorAlign.CENTER});
        dot.set_size(8, 8);
        badge.add_child(dot);
        badge.add_child(new St.Label({text: stLabel, y_align: Clutter.ActorAlign.CENTER}));
        head.add_child(badge);
        col.add_child(head);
        col.add_child(new St.Label({text: d.project ? `Projet · ${d.project}` : 'Aucune session active', style_class: 'di-cc-proj'}));
        let action = '';
        if (d.state === 'running' && d.tool) {
            action = `▸ ${d.tool}${d.detail ? ' · ' + d.detail : ''}`;
            if (d.added || d.removed) action += `   +${d.added} −${d.removed}`;
        }
        else if (d.state === 'thinking' && d.prompt) action = `« ${this._clip(d.prompt, 38)} »`;
        else if (d.state === 'waiting') action = `⏳ ${this._clip(d.msg || 'en attente', 38)}`;
        else if (d.state === 'done') action = '✓ tâche terminée';
        if (action) col.add_child(new St.Label({text: action, style_class: 'di-cc-action'}));
        if (Array.isArray(d.tags) && d.tags.length) {
            const row = new St.BoxLayout({style_class: 'di-cc-tags'});
            for (const t of d.tags) row.add_child(new St.Label({text: t, style_class: 'di-cc-tag'}));
            col.add_child(row);
        }
        this._card.add_child(col);
        if (['running', 'thinking', 'waiting'].includes(d.state)) this._ccPulse(dot);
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
        this._subBox = new St.BoxLayout({style_class: 'di-sub', vertical: true,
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
        this._apprRow = new St.BoxLayout({style_class: 'di-appr', vertical: true});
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
        this._dots.destroy_all_children();
        const n = this._views().length;
        for (let i = 0; i < n; i++) {
            const d = new St.Button({style_class: i === this._view ? 'di-dot active' : 'di-dot', can_focus: false});
            const idx = i;
            d.connect('clicked', () => { if (idx !== this._view) this._switchView(idx - this._view); });
            this._dots.add_child(d);
        }
    }

    _buildCalendar(now) {
        const y = now.getFullYear(), m = now.getMonth(), today = now.getDate();
        const left = new St.BoxLayout({style_class: 'di-cal-left', vertical: true, y_align: Clutter.ActorAlign.CENTER});
        left.add_child(new St.Label({text: MONTHS[m], style_class: 'di-cal-month'}));
        left.add_child(new St.Label({text: String(today), style_class: 'di-cal-day'}));
        left.add_child(new St.Label({text: DAYS[now.getDay()], style_class: 'di-cal-wday'}));
        this._card.add_child(left);

        const grid = new St.BoxLayout({style_class: 'di-cal-grid', vertical: true, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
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
        const left = new St.BoxLayout({style_class: 'di-wxc-left', vertical: true, y_align: Clutter.ActorAlign.CENTER});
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

        const right = new St.BoxLayout({style_class: 'di-wxc-right', vertical: true, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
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
        const col = new St.BoxLayout({style_class: 'di-mc', vertical: true, x_expand: true});
        const top = new St.BoxLayout({style_class: 'di-mc-top'});
        const art = new St.Icon({style_class: 'di-mc-art', icon_size: 52, y_align: Clutter.ActorAlign.CENTER});
        this._setArt(art, t.artUrl);
        top.add_child(art);
        const txt = new St.BoxLayout({vertical: true, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        txt.add_child(new St.Label({text: this._clip(t.title, 30), style_class: 'di-mc-title'}));
        txt.add_child(new St.Label({text: this._clip(t.artist || ' ', 34), style_class: 'di-mc-artist'}));
        top.add_child(txt);
        const eq = new St.BoxLayout({style_class: 'di-eq', y_align: Clutter.ActorAlign.CENTER});
        const bars = [];
        for (let i = 0; i < 6; i++) {
            const b = new St.Widget({style_class: 'di-bar', y_align: Clutter.ActorAlign.CENTER});
            b.set_size(3, 4);
            eq.add_child(b);
            bars.push(b);
        }
        top.add_child(eq);
        col.add_child(top);

        const lyric = new St.Label({style_class: 'di-m-lyric', x_align: Clutter.ActorAlign.CENTER});
        try { lyric.clutter_text.line_wrap = true; lyric.clutter_text.ellipsize = 0; } catch (_e) {}
        lyric.hide();
        col.add_child(lyric);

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

        const ctr = new St.BoxLayout({style_class: 'di-ctr', x_align: Clutter.ActorAlign.CENTER});
        ctr.add_child(this._mkBtn('media-skip-backward-symbolic', '', () => this._control('Previous'), 'di-cbtn'));
        const pp = this._mkBtn('media-playback-pause-symbolic', '', () => this._control('PlayPause'), 'di-cbtn di-cbtn-main');
        ctr.add_child(pp);
        ctr.add_child(this._mkBtn('media-skip-forward-symbolic', '', () => this._control('Next'), 'di-cbtn'));
        col.add_child(ctr);

        this._card.add_child(col);
        this._mc = {bars, elapsed, remain, fill, pp, lyric};
    }

    _updateMediaCard() {
        const mc = this._mc;
        if (!mc) return;
        const t = this._track || {};
        try { mc.pp.child.icon_name = t.playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic'; } catch (_e) {}
        const len = t.length || 0;
        const pos = this._current ? Number(this._get(this._current, 'Position') || 0) : 0;
        if (mc.lyric) {
            const has = this._lyrics && this._lyrics.lines && this._lyrics.lines.length;
            mc.lyric.visible = !!has;
            if (has) { const cur = this._currentLyric(pos / 1e6); mc.lyric.set_text(cur || '♪'); }
        }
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
        try {
            this._bus.call_sync(this._current, OBJ, PLAYER_IFACE, 'SetPosition',
                new GLib.Variant('(ox)', [t.trackId, Math.round(frac * t.length)]),
                null, Gio.DBusCallFlags.NONE, 500, null);
        } catch (_e) {}
        this._updateMediaCard();
    }

    _fmt(us) {
        const s = Math.max(0, Math.floor(us / 1e6));
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }

    _renderIdle() {
        this._clock.set_text(GLib.DateTime.new_now_local().format('%H:%M'));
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
    _fetchLyrics(title, artist, durSec) {
        if (!this._soup || !title) return;
        if (!this._settings.get_boolean('lyrics')) return;
        const q = s => encodeURIComponent(s || '');
        let url = `https://lrclib.net/api/get?track_name=${q(title)}&artist_name=${q(artist)}`;
        if (durSec > 0) url += `&duration=${durSec}`;
        const key = `${title}|${artist}`;
        try {
            const msg = Soup.Message.new('GET', url);
            msg.get_request_headers().append('User-Agent', 'shadow-desktop dynamic-island (github.com/jordanwinner/shadow-desktop)');
            this._soup.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, this._cancel, (s, res) => {
                try {
                    const bytes = s.send_and_read_finish(res);
                    if (msg.get_status() !== 200) return;
                    if (key !== this._lyricsFor) return;        // la piste a changé entre-temps
                    const data = JSON.parse(new TextDecoder().decode(bytes.get_data()));
                    this._lyrics = {key, lines: this._parseLrc(data.syncedLyrics)};
                    if (this._state === 'exp' && this._viewName() === 'media') this._updateMediaCard();
                } catch (_e) {}
            });
        } catch (_e) {}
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

    _currentLyric(posSec) {
        const L = this._lyrics && this._lyrics.lines;
        if (!L || !L.length) return null;
        let cur = '';
        for (const e of L) { if (e.t <= posSec + 0.25) cur = e.line; else break; }
        return cur;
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
                gicon: (src && src.icon) || n.gicon || null,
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
        header.add_child(new St.Label({text: 'Island', style_class: 'di-head-title', x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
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
            const list = new St.BoxLayout({vertical: true, style_class: 'di-list'});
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

        const txt = new St.BoxLayout({vertical: true, x_expand: true, style_class: 'di-notif-txt'});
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
        let bars;
        if (this._state === 'media') bars = this._bars;
        else if (this._state === 'exp' && this._mc) bars = this._mc.bars;
        else return;
        for (const b of bars) {
            const h = this._track.playing ? 4 + Math.floor(Math.random() * 14) : 4;
            b.ease({height: h, duration: 130, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE});
        }
    }

    _players() {
        try {
            const res = this._bus.call_sync('org.freedesktop.DBus', '/org/freedesktop/DBus',
                'org.freedesktop.DBus', 'ListNames', null,
                new GLib.VariantType('(as)'), Gio.DBusCallFlags.NONE, 500, null);
            return res.recursiveUnpack()[0].filter(n => n.startsWith(MPRIS_PREFIX));
        } catch (_e) { return []; }
    }

    _get(bus, prop) {
        try {
            const res = this._bus.call_sync(bus, OBJ, 'org.freedesktop.DBus.Properties', 'Get',
                new GLib.Variant('(ss)', [PLAYER_IFACE, prop]),
                new GLib.VariantType('(v)'), Gio.DBusCallFlags.NONE, 500, null);
            return res.recursiveUnpack()[0];
        } catch (_e) { return null; }
    }

    _control(method) {
        if (!this._current) return;
        try { this._bus.call_sync(this._current, OBJ, PLAYER_IFACE, method, null, null, Gio.DBusCallFlags.NONE, 500, null); } catch (_e) {}
        this._tick();
    }

    _tick() {
        if (!this._island) return;
        if (this._settings && this._settings.get_boolean('island-approvals') && (this._heartTick++ % 5) === 0) this._touchFlag();
        if (this._flashId) return;
        let chosen = null, meta = null, playing = false;
        for (const name of this._players()) {
            const st = this._get(name, 'PlaybackStatus');
            const m = this._get(name, 'Metadata');
            if (st === 'Playing') { chosen = name; meta = m; playing = true; break; }
            if (!chosen && m && st === 'Paused') { chosen = name; meta = m; }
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
            const lkey = `${this._track.title}|${this._track.artist}`;
            if (lkey !== this._lyricsFor) {
                this._lyricsFor = lkey;
                this._lyrics = null;
                this._fetchLyrics(this._track.title, this._track.artist, Math.round(this._track.length / 1e6));
            }
            if (playing) this._wake();
        }
        this._checkIdleHide();
        this._refresh();
        this._maybeBlink();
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
        this._mTitle.set_text(this._clip(t.title, 22));
        this._setArt(this._art, t.artUrl);
    }

    _setArt(icon, art) {
        try {
            if (art && art.startsWith('file://')) icon.gicon = Gio.icon_new_for_string(art);
            else if (art && art.startsWith('/')) icon.gicon = Gio.icon_new_for_string(`file://${art}`);
            else if (art && art.startsWith('http')) icon.gicon = Gio.FileIcon.new(Gio.File.new_for_uri(art));
            else { icon.gicon = null; icon.icon_name = 'audio-x-generic-symbolic'; }
        } catch (_e) { icon.gicon = null; icon.icon_name = 'audio-x-generic-symbolic'; }
    }

    _clip(s, n) {
        s = String(s == null ? '' : s);
        return s.length > n ? `${s.slice(0, n - 1)}…` : s;
    }
}
