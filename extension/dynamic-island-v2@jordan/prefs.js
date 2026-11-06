import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

// [valeur, libelle] pour chaque liste deroulante
const THEMES = [['oled', 'Noir OLED'], ['graphite', 'Graphite'], ['midnight', 'Bleu nuit'], ['purple', 'Violet profond'], ['fluent', 'Fluent (style Windows 11)'], ['eclipse', 'Éclipse (Shadow)']];
const OPACITIES = [[100, 'Opaque (100 %)'], [85, '85 %'], [70, '70 %'], [55, '55 %'], [40, '40 %']];
const IDLE_MODES = [['weather', 'Heure + météo'], ['quotes', 'Heure + paroles anime'], ['stats', 'Ressources (CPU, RAM, temp…)'], ['mascot', 'Mascotte (yeux qui clignent)']];
const EXPAND = [['hover', 'Au survol'], ['click', 'Au clic']];
const HIDE = [[0, 'Jamais'], [5, 'Après 5 secondes'], [10, 'Après 10 secondes'], [30, 'Après 30 secondes'], [60, 'Après 60 secondes']];
const UNITS = [['c', 'Celsius (°C)'], ['f', 'Fahrenheit (°F)']];

export default class DynamicIslandPrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window.set_default_size(620, 720);

        // ---- Page Ilot ----
        const page = new Adw.PreferencesPage({title: 'Îlot', icon_name: 'preferences-desktop-appearance-symbolic'});
        window.add(page);

        const look = new Adw.PreferencesGroup({title: 'Apparence'});
        page.add(look);
        look.add(this._combo(settings, 'theme', 'Thème', THEMES, 's'));
        look.add(this._combo(settings, 'opacity', 'Transparence du fond', OPACITIES, 'i'));
        const scale = new Adw.SpinRow({
            title: 'Taille', subtitle: 'Agrandit ou réduit tout l’îlot et son contenu',
            digits: 2,
            adjustment: new Gtk.Adjustment({lower: 0.8, upper: 1.5, step_increment: 0.05, page_increment: 0.1}),
        });
        settings.bind('scale', scale, 'value', 0);
        look.add(scale);

        const behave = new Adw.PreferencesGroup({title: 'Comportement'});
        page.add(behave);
        behave.add(this._combo(settings, 'idle-mode', 'Au repos, afficher', IDLE_MODES, 's'));
        behave.add(this._combo(settings, 'expand-mode', 'Déployer la carte', EXPAND, 's'));
        behave.add(this._combo(settings, 'auto-hide', 'Masquer la pastille inactive', HIDE, 'i',
            'Elle devient une fine barre : survole-la pour la faire revenir'));
        const qi = new Adw.SpinRow({
            title: 'Rythme des paroles anime', subtitle: 'Secondes entre deux citations',
            adjustment: new Gtk.Adjustment({lower: 3, upper: 120, step_increment: 1, page_increment: 10}),
        });
        settings.bind('quote-interval', qi, 'value', 0);
        behave.add(qi);
        const alerts = new Adw.SwitchRow({title: 'Alertes système', subtitle: 'Surchauffe (≥ 95 °C) et batterie faible (15 % / 5 %)'});
        settings.bind('alerts', alerts, 'active', 0);
        behave.add(alerts);
        const lyrics = new Adw.SwitchRow({title: 'Paroles synchronisées', subtitle: 'Dans la carte média, via lrclib.net (requêtes réseau)'});
        settings.bind('lyrics', lyrics, 'active', 0);
        behave.add(lyrics);

        const artc = new Adw.SwitchRow({title: 'Couleurs de la pochette', subtitle: 'Dégradé, barre de progression et paroles aux couleurs de la pochette'});
        settings.bind('art-colors', artc, 'active', 0);
        behave.add(artc);
        const glow = new Adw.SwitchRow({title: 'Liseré d\'activité', subtitle: 'Un fin liseré lumineux sur une carte qui a du nouveau (Claude Code, musique)'});
        settings.bind('card-glow', glow, 'active', 0);
        behave.add(glow);

        // ---- Groupe Keycast ----
        const kc = new Adw.PreferencesGroup({title: 'Touches à l\'écran (keycast)',
            description: 'Affiche les touches pressées en pastilles au bas de l\'écran. Nécessite d\'être dans le groupe « input ».'});
        page.add(kc);
        const kcOn = new Adw.SwitchRow({title: 'Afficher les touches', subtitle: 'Pratique pour les démos et le screencast'});
        settings.bind('keycast', kcOn, 'active', 0);
        kc.add(kcOn);
        const kcTo = new Adw.SpinRow({
            title: 'Durée d\'affichage', subtitle: 'Millisecondes avant qu\'une touche s\'estompe',
            adjustment: new Gtk.Adjustment({lower: 600, upper: 4000, step_increment: 100, page_increment: 500}),
        });
        settings.bind('keycast-timeout', kcTo, 'value', 0);
        kc.add(kcTo);

        // ---- Groupe Claude Code ----
        const cc = new Adw.PreferencesGroup({title: 'Claude Code',
            description: 'L\'îlot affiche l\'activité de l\'agent et peut gérer ses permissions.'});
        page.add(cc);
        const appr = new Adw.SwitchRow({title: 'Approuver les actions depuis l\'îlot',
            subtitle: 'Autoriser/Refuser Bash, Edit, Write… depuis un bandeau (sinon, flux terminal normal)'});
        settings.bind('island-approvals', appr, 'active', 0);
        cc.add(appr);
        const halo = new Adw.SwitchRow({title: 'Halo autour de la pastille',
            subtitle: 'Orange-violet qui respire = en cours, ambre rapide = permission, bleu = terminé, puis vert qui s\'efface une fois vu'});
        settings.bind('claude-halo', halo, 'active', 0);
        cc.add(halo);
        const snd = new Adw.SwitchRow({title: 'Sons', subtitle: 'Un son quand une tâche finit ou demande une permission'});
        settings.bind('sounds', snd, 'active', 0);
        cc.add(snd);

        // ---- Groupe Minuteur (Pomodoro) ----
        const pomo = new Adw.PreferencesGroup({title: 'Minuteur (Pomodoro)',
            description: 'Carte « Focus » du carrousel : session de concentration puis pause.'});
        page.add(pomo);
        const fMin = new Adw.SpinRow({title: 'Durée de concentration', subtitle: 'Minutes',
            adjustment: new Gtk.Adjustment({lower: 1, upper: 120, step_increment: 1, page_increment: 5})});
        settings.bind('focus-minutes', fMin, 'value', 0);
        pomo.add(fMin);
        const bMin = new Adw.SpinRow({title: 'Durée de pause', subtitle: 'Minutes',
            adjustment: new Gtk.Adjustment({lower: 1, upper: 60, step_increment: 1, page_increment: 5})});
        settings.bind('break-minutes', bMin, 'value', 0);
        pomo.add(bMin);

        // ---- Groupe Bien-être ----
        const well = new Adw.PreferencesGroup({title: 'Bien-être'});
        page.add(well);
        const water = new Adw.SwitchRow({title: 'Rappel d\'hydratation', subtitle: 'Un rappel périodique de boire de l\'eau'});
        settings.bind('water-reminder', water, 'active', 0);
        well.add(water);
        const wInt = new Adw.SpinRow({title: 'Intervalle du rappel', subtitle: 'Minutes',
            adjustment: new Gtk.Adjustment({lower: 15, upper: 240, step_increment: 5, page_increment: 15})});
        settings.bind('water-interval', wInt, 'value', 0);
        well.add(wInt);

        // ---- Page Meteo ----
        const wpage = new Adw.PreferencesPage({title: 'Météo', icon_name: 'weather-few-clouds-symbolic'});
        window.add(wpage);

        const cityGroup = new Adw.PreferencesGroup({title: 'Ville', description: 'Données Open-Meteo, sans compte ni clé'});
        wpage.add(cityGroup);
        const current = new Adw.ActionRow({title: 'Ville actuelle'});
        const curLabel = new Gtk.Label({css_classes: ['dim-label']});
        current.add_suffix(curLabel);
        const syncCurrent = () => {
            curLabel.label = `${settings.get_string('city')}  (${settings.get_double('latitude').toFixed(2)}, ${settings.get_double('longitude').toFixed(2)})`;
        };
        syncCurrent();
        settings.connect('changed::city', syncCurrent);
        cityGroup.add(current);

        const search = new Adw.EntryRow({title: 'Rechercher une ville (ex : Porto-Novo, Paris)', show_apply_button: true});
        cityGroup.add(search);

        const results = new Adw.PreferencesGroup({title: 'Résultats'});
        results.visible = false;
        wpage.add(results);
        let resultRows = [];
        const session = new Soup.Session({timeout: 10});

        const runSearch = () => {
            const q = search.text.trim();
            if (!q) return;
            for (const r of resultRows) results.remove(r);
            resultRows = [];
            const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=fr&format=json`;
            const msg = Soup.Message.new('GET', url);
            session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null, (s, res) => {
                let list = [];
                try {
                    const bytes = s.send_and_read_finish(res);
                    list = JSON.parse(new TextDecoder().decode(bytes.get_data())).results || [];
                } catch (_e) {}
                if (list.length === 0) {
                    const row = new Adw.ActionRow({title: 'Aucune ville trouvée'});
                    results.add(row);
                    resultRows.push(row);
                }
                for (const c of list) {
                    const row = new Adw.ActionRow({
                        title: c.name,
                        subtitle: [c.admin1, c.country].filter(Boolean).join(', '),
                        activatable: true,
                    });
                    const btn = new Gtk.Button({label: 'Choisir', valign: Gtk.Align.CENTER, css_classes: ['suggested-action']});
                    const pick = () => {
                        settings.set_double('latitude', c.latitude);
                        settings.set_double('longitude', c.longitude);
                        settings.set_string('city', c.name);
                        results.visible = false;
                        search.text = '';
                    };
                    btn.connect('clicked', pick);
                    row.connect('activated', pick);
                    row.add_suffix(btn);
                    results.add(row);
                    resultRows.push(row);
                }
                results.visible = true;
            });
        };
        search.connect('apply', runSearch);
        search.connect('entry-activated', runSearch);

        const unitGroup = new Adw.PreferencesGroup({title: 'Unités'});
        wpage.add(unitGroup);
        unitGroup.add(this._combo(settings, 'temp-unit', 'Température', UNITS, 's'));
    }

    // liste deroulante reliee a une cle GSettings (type 's' ou 'i')
    _combo(settings, key, title, items, type, subtitle = null) {
        const row = new Adw.ComboRow({title, model: Gtk.StringList.new(items.map(([, l]) => l))});
        if (subtitle) row.subtitle = subtitle;
        const get = () => (type === 'i' ? settings.get_int(key) : settings.get_string(key));
        const sync = () => {
            const i = items.findIndex(([v]) => v === get());
            if (i >= 0 && row.selected !== i) row.selected = i;
        };
        sync();
        row.connect('notify::selected', () => {
            const it = items[row.selected];
            if (!it || it[0] === get()) return;
            if (type === 'i') settings.set_int(key, it[0]);
            else settings.set_string(key, it[0]);
        });
        settings.connect(`changed::${key}`, sync);
        return row;
    }
}
