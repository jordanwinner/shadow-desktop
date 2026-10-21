# shadow-desktop

Mon setup de bureau Ubuntu (GNOME 46, Wayland) : un **Dynamic Island** façon iPhone et un **HUD cyber** Conky, dans un style OLED commun.

## Installation

```bash
gh repo clone jordanwinner/shadow-desktop ~/Dev/shadow-desktop
cd ~/Dev/shadow-desktop
./install.sh
```

Ensuite, **déconnecte-toi puis reconnecte-toi** : sous Wayland, GNOME ne charge une nouvelle extension qu'à la connexion.

Options :

| Option | Effet |
|---|---|
| `--no-deps` | ne lance pas apt et n'installe pas la police |
| `--no-conky` | sans le HUD Conky |
| `--no-claude` | sans le hook d'alertes Claude Code |
| `--no-gnome` | ne touche pas aux réglages GNOME |

`./install.sh` peut être relancé autant de fois que nécessaire. Avant d'écraser quoi que ce soit, il fait une sauvegarde `.bak-<date>`. Pour tout retirer : `./uninstall.sh`.

## Contenu

### `extension/dynamic-island-v2@jordan`: l'îlot
- **Au repos**, trois modes au choix :
  - heure + météo (Open-Meteo, sans clé, Cotonou par défaut)
  - heure + paroles anime
  - ressources CPU / GPU / RAM / température / batterie
- **Au survol**, un carrousel : calendrier, météo détaillée, lecteur MPRIS (barre de progression cliquable), système (jauges, réseau, temps depuis l'allumage).
- **Notifications** : elles s'affichent brièvement dans l'îlot, avec un badge et un panneau d'actions.
- **Alertes** : surchauffe à 95 °C ou plus, batterie à 15 % puis 5 %.
- **Clic droit** : mode de repos, masquer, épingler, déployer au clic, transparence, thème, réglages.
- **Réglages** : 5 thèmes (OLED, Graphite, Bleu nuit, Violet, Fluent), transparence, taille, masquage automatique, recherche de ville, °C / °F.

Clic molette : passe au mode de repos suivant. Molette : change de vue, de piste ou de citation.

### `conky/`: le HUD cyber
`cyber.conf` affiche : système (barres pleines en Lua/Cairo), réseau (LAN, WAN, **VPN tun0** pour HTB/THM, débits), pentest (conteneurs Docker, ports en écoute), et les processus les plus gourmands en CPU.
`@HOME@` et `@NET_IF@` sont remplacés au moment de l'installation.

> Les barres de `scripts/bars.lua` sont placées en pixels pour l'échelle d'affichage de shadow. Sur un autre écran, ajuste `BARS` (position y) et `BAR_X`.

### `claude/stop-hook.json`
Ce hook Claude Code envoie une notification quand une tâche se termine, et l'îlot l'affiche. Il est **fusionné** dans `~/.claude/settings.json`, sans écraser le reste du fichier.

### `gnome/settings.ini`
L'horloge est placée à droite du centre (extension just-perfection), et `system-monitor-next` est désactivé parce qu'il fait doublon avec l'îlot.

### `archive/`
L'îlot v1, gardé pour référence. Il n'est pas installé.

## Développement

- Après une modification du code de l'extension, il faut se reconnecter. Les changements de réglages (thème, transparence…) s'appliquent tout de suite.
- Après une modification du schéma : `glib-compile-schemas extension/dynamic-island-v2@jordan/schemas/`
- Pour vérifier la syntaxe avant de se reconnecter : `cp extension.js /tmp/x.mjs && node --check /tmp/x.mjs`
- Logs : `journalctl --user -b -o cat /usr/bin/gnome-shell | grep -iE "island|JS ERROR"`
