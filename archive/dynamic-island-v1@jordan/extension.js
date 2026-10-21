import St from 'gi://St';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const MPRIS_PREFIX = 'org.mpris.MediaPlayer2.';
const PLAYER_IFACE = 'org.mpris.MediaPlayer2.Player';
const OBJ = '/org/mpris/MediaPlayer2';

const REST_W = 460, REST_H = 28;
const BIG_W = 480, BIG_H = 62;
const MAX_NOTIFS = 15;

const QUOTES = [
    "Je surpasse mes limites, encore et encore — Izuku Midoriya",
    "Un coup. Un seul. — Saitama",
    "Si tu abandonnes maintenant, le match est fini — Anzai",
    "Celui qui ne lache rien finit par gagner — Naruto",
    "La peur n'est pas le mal, elle te montre ta faiblesse — Gildarts",
    "Tant que je respire, je n'abandonne pas — Luffy",
    "Deviens si fort que personne ne pourra t'ignorer — Bakugo",
    "Le vrai pouvoir, c'est de proteger ce qui compte — Tanjiro",
];

export default class DynamicIsland extends Extension {
    enable() {
        this._bus = Gio.DBus.session;
        this._current = null;
        this._isMedia = false;
        this._quoteIdx = 0;
        this._mediaView = 'track';
        this._track = {};
        this._notifs = [];
        this._panelOpen = false;
        this._flashId = 0;
        this._srcIds = new Map();

        // ---- Pastille ----
        this._island = new St.BoxLayout({
            style_class: 'di-pill', reactive: true, track_hover: true,
            x_expand: false, y_expand: false, clip_to_allocation: true,
        });
        this._island.set_size(REST_W, REST_H);

        this._art = new St.Icon({style_class: 'di-art', icon_name: 'audio-x-generic-symbolic',
            icon_size: 40, y_align: Clutter.ActorAlign.CENTER});
        this._textBox = new St.BoxLayout({vertical: true, x_expand: true,
            y_align: Clutter.ActorAlign.CENTER, style_class: 'di-text'});
        this._title = new St.Label({style_class: 'di-title', text: ''});
        this._sub = new St.Label({style_class: 'di-sub', text: ''});
        this._textBox.add_child(this._title);
        this._textBox.add_child(this._sub);
        this._eq = new St.BoxLayout({style_class: 'di-eq', y_align: Clutter.ActorAlign.CENTER});
        this._bars = [];
        for (let i = 0; i < 5; i++) {
            const b = new St.Widget({style_class: 'di-bar'});
            b.set_size(3, 6);
            this._eq.add_child(b);
            this._bars.push(b);
        }
        this._badge = new St.Label({style_class: 'di-badge', text: ''});
        this._island.add_child(this._art);
        this._island.add_child(this._textBox);
        this._island.add_child(this._eq);
        this._island.add_child(this._badge);

        Main.layoutManager.addChrome(this._island, {affectsStruts: false, trackFullscreen: true});

        this._island.connect('button-press-event', () => { this._togglePanel(); return Clutter.EVENT_STOP; });
        this._island.connect('scroll-event', (_a, e) => {
            const d = e.get_scroll_direction();
            if (d === Clutter.ScrollDirection.UP) this._control('Next');
            else if (d === Clutter.ScrollDirection.DOWN) this._control('Previous');
            return Clutter.EVENT_STOP;
        });
        this._monId = Main.layoutManager.connect('monitors-changed', () => { this._reposition(); this._positionPanel(); });

        // ---- Panneau ----
        this._panel = new St.BoxLayout({style_class: 'di-panel', vertical: true, reactive: true});
        this._panel.hide();
        Main.layoutManager.addChrome(this._panel, {affectsStruts: false, trackFullscreen: true});

        // ---- Notifications ----
        this._connectNotifs();

        // ---- Boucles ----
        this._tick(); this._reposition();
        this._tickId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1200, () => { this._tick(); return GLib.SOURCE_CONTINUE; });
        this._eqId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => { this._animateEq(); return GLib.SOURCE_CONTINUE; });
        this._quoteId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 7, () => {
            if (this._flashId) return GLib.SOURCE_CONTINUE;
            if (this._isMedia) {
                this._mediaView = this._mediaView === 'track' ? 'quote' : 'track';
                if (this._mediaView === 'quote') this._quoteIdx = (this._quoteIdx + 1) % QUOTES.length;
                this._renderMedia();
            } else {
                this._quoteIdx = (this._quoteIdx + 1) % QUOTES.length;
                this._renderRest();
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    disable() {
        for (const id of ['_tickId', '_eqId', '_quoteId', '_flashId']) {
            if (this[id]) { GLib.source_remove(this[id]); this[id] = 0; }
        }
        if (this._monId) { Main.layoutManager.disconnect(this._monId); this._monId = 0; }
        try {
            const tray = Main.messageTray;
            if (this._srcAddedId) tray.disconnect(this._srcAddedId);
            for (const [src, id] of this._srcIds) { try { src.disconnect(id); } catch (_e) {} }
        } catch (_e) {}
        this._srcIds.clear();
        if (this._panel) { Main.layoutManager.removeChrome(this._panel); this._panel.destroy(); this._panel = null; }
        if (this._island) { Main.layoutManager.removeChrome(this._island); this._island.destroy(); this._island = null; }
        this._bus = null; this._current = null; this._notifs = [];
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
                gicon: (src && src.icon) || (n.gicon) || null,
                n: n,
                time: GLib.DateTime.new_now_local().format('%H:%M'),
            };
            this._notifs.unshift(rec);
            if (this._notifs.length > MAX_NOTIFS) this._notifs.length = MAX_NOTIFS;
            this._flash(rec);
            if (this._panelOpen) this._renderPanel();
            this._updateBadge();
        } catch (_e) {}
    }

    _updateBadge() {
        if (!this._badge) return;
        const n = this._notifs.length;
        this._badge.set_text(n > 0 ? String(n) : '');
        this._badge.visible = n > 0 && !this._isMedia;
    }

    _flash(rec) {
        if (!this._island) return;
        if (this._flashId) { GLib.source_remove(this._flashId); this._flashId = 0; }
        this._island.remove_style_class_name('rest');
        this._island.add_style_class_name('notif');
        this._art.hide(); this._eq.hide(); this._badge.hide();
        this._title.remove_style_class_name('di-quote');
        this._title.add_style_class_name('di-title');
        this._title.set_x_align(Clutter.ActorAlign.START);
        this._title.set_text(this._clip(`🔔 ${rec.app}`, 34));
        this._sub.show();
        this._sub.set_text(this._clip(rec.title || rec.body, 40));
        if (!this._isMedia) this._resize(BIG_W, BIG_H);
        this._flashId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 4, () => {
            this._flashId = 0;
            this._island.remove_style_class_name('notif');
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
        const x = Math.round(mon.x + mon.width / 2 - this._panel.width / 2);
        this._panel.set_position(x, mon.y + this._island.height + 10);
    }

    _mkBtn(iconName, label, cb) {
        const btn = new St.Button({style_class: 'di-btn', child:
            iconName ? new St.Icon({icon_name: iconName, icon_size: 16})
                     : new St.Label({text: label})});
        btn.connect('clicked', () => { try { cb(); } catch (_e) {} });
        return btn;
    }

    _renderPanel() {
        if (!this._panel) return;
        this._panel.destroy_all_children();

        const header = new St.BoxLayout({style_class: 'di-head'});
        header.add_child(new St.Label({text: '◉ Island', style_class: 'di-head-title', x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
        header.add_child(this._mkBtn(null, 'Tout effacer', () => { this._notifs = []; this._renderPanel(); this._updateBadge(); }));
        this._panel.add_child(header);

        // --- Musique ---
        if (this._current) {
            const m = new St.BoxLayout({style_class: 'di-media-row'});
            m.add_child(new St.Label({text: this._clip(this._title.get_text() || 'Lecture', 34),
                style_class: 'di-media-title', x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
            m.add_child(this._mkBtn('media-skip-backward-symbolic', '', () => this._control('Previous')));
            m.add_child(this._mkBtn('media-playback-start-symbolic', '', () => this._control('PlayPause')));
            m.add_child(this._mkBtn('media-skip-forward-symbolic', '', () => this._control('Next')));
            this._panel.add_child(m);
        }

        // --- Notifications ---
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
        const row = new St.BoxLayout({style_class: 'di-notif', vertical: false});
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

    // ================= MEDIA / ETATS =================
    _reposition() {
        const mon = Main.layoutManager.primaryMonitor;
        if (!mon || !this._island) return;
        const x = Math.round(mon.x + mon.width / 2 - this._island.width / 2);
        this._island.set_position(x, mon.y + 2);
    }

    _resize(w, h) {
        if (!this._island) return;
        this._island.ease({width: w, height: h, duration: 380,
            mode: Clutter.AnimationMode.EASE_OUT_BACK, onComplete: () => this._reposition()});
        this._reposition();
    }

    _animateEq() {
        if (!this._island || !this._isMedia) return;
        for (const b of this._bars) {
            const h = 5 + Math.floor(Math.random() * 20);
            b.ease({height: h, duration: 140, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE});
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

    _renderRest() {
        this._art.hide(); this._sub.hide(); this._eq.hide();
        this._title.remove_style_class_name('di-title');
        this._title.add_style_class_name('di-quote');
        this._title.set_text(QUOTES[this._quoteIdx]);
        this._title.set_x_align(Clutter.ActorAlign.CENTER);
        this._updateBadge();
    }

    _tick() {
        if (!this._island || this._flashId) return;
        const players = this._players();
        let chosen = null, meta = null, playing = false;
        for (const name of players) {
            const st = this._get(name, 'PlaybackStatus');
            const m = this._get(name, 'Metadata');
            if (st === 'Playing') { chosen = name; meta = m; playing = true; break; }
            if (!chosen && m) { chosen = name; meta = m; }
        }
        this._current = chosen;

        if (chosen && meta) {
            if (!this._isMedia) {
                this._isMedia = true;
                this._mediaView = 'track';
                this._island.remove_style_class_name('rest');
                this._island.add_style_class_name('playing');
                this._resize(BIG_W, BIG_H);
            }
            let artist = meta['xesam:artist'];
            if (Array.isArray(artist)) artist = artist.join(', ');
            this._track = {
                title: meta['xesam:title'] || 'Lecture',
                artist: artist || (playing ? 'En lecture' : 'En pause'),
                artUrl: meta['mpris:artUrl'],
                playing,
            };
            this._renderMedia();
        } else {
            if (this._isMedia) {
                this._isMedia = false;
                this._island.remove_style_class_name('playing');
                this._island.add_style_class_name('rest');
                this._resize(REST_W, REST_H);
            }
            this._renderRest();
        }
    }

    _renderMedia() {
        if (!this._island || !this._isMedia) return;
        const t = this._track || {};
        this._eq.show();
        this._badge.hide();
        if (this._mediaView === 'quote') {
            this._art.gicon = null;
            this._art.icon_name = 'emblem-favorite-symbolic';
            this._art.show();
            this._sub.hide();
            this._title.remove_style_class_name('di-title');
            this._title.add_style_class_name('di-quote');
            this._title.set_x_align(Clutter.ActorAlign.CENTER);
            this._title.set_text(QUOTES[this._quoteIdx]);
        } else {
            this._title.remove_style_class_name('di-quote');
            this._title.add_style_class_name('di-title');
            this._title.set_x_align(Clutter.ActorAlign.START);
            this._title.set_text(this._clip(t.title || 'Lecture', 32));
            this._sub.set_text(this._clip(t.artist || 'En lecture', 36));
            this._sub.show();
            const art = t.artUrl;
            try {
                if (art && art.startsWith('file://')) this._art.gicon = Gio.icon_new_for_string(art);
                else if (art && art.startsWith('/')) this._art.gicon = Gio.icon_new_for_string('file://' + art);
                else { this._art.gicon = null; this._art.icon_name = t.playing ? 'audio-x-generic-symbolic' : 'media-playback-pause-symbolic'; }
            } catch (_e) { this._art.gicon = null; this._art.icon_name = 'audio-x-generic-symbolic'; }
            this._art.show();
        }
    }

    _clip(s, n) {
        s = String(s == null ? '' : s);
        return s.length > n ? `${s.slice(0, n - 1)}…` : s;
    }
}
