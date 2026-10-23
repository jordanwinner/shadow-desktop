# shadow-desktop

Mon setup de bureau Ubuntu (GNOME 46, Wayland) : un **Dynamic Island** façon iPhone, un **HUD cyber** Conky, un **afficheur de touches**, un **gestionnaire de fonds d'écran** (anime / hacker + diaporama) et un **thème Shadow** complet, dans un style sombre commun.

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
| `--no-wallpapers` | sans les scripts de fonds d'écran / diaporama |
| `--no-keycast` | sans l'afficheur de touches |
| `--no-theme` | n'installe pas les scripts du thème Shadow |

`./install.sh` peut être relancé autant de fois que nécessaire. Avant d'écraser quoi que ce soit, il fait une sauvegarde `.bak-<date>`. Pour tout retirer : `./uninstall.sh`.

## Contenu

### `extension/dynamic-island-v2@jordan`: l'îlot
- **Au repos**, quatre modes au choix :
  - heure + météo (Open-Meteo, sans clé, Cotonou par défaut)
  - heure + paroles anime
  - ressources CPU / GPU / RAM / température / batterie
  - **mascotte** : un petit visage à deux yeux qui clignent
- **Au survol**, un carrousel : calendrier, météo détaillée, lecteur MPRIS (barre de progression cliquable **+ paroles synchronisées** via lrclib.net), système (jauges, réseau, temps depuis l'allumage), **Contrôles** (volume, luminosité, fond d'écran), **Minuteur Pomodoro**, **To-do** (`shadow todo`) et **Claude Code** (activité de l'agent en direct).
- **Rappel d'hydratation** optionnel (réglages) : un rappel périodique de boire de l'eau.
- **Notifications** : elles s'affichent brièvement dans l'îlot, avec un badge et un panneau d'actions.
- **Alertes** : surchauffe à 95 °C ou plus, batterie à 15 % puis 5 %.
- **Clic droit** : mode de repos, masquer, épingler, déployer au clic, **afficher les touches à l'écran**, transparence, thème, réglages.
- **Réglages** : 5 thèmes (OLED, Graphite, Bleu nuit, Violet, Fluent), transparence, taille, masquage automatique, recherche de ville, °C / °F.

Clic molette : passe au mode de repos suivant. Molette : change de vue, de piste ou de citation.

### `conky/`: le HUD cyber
`cyber.conf` affiche : système (barres pleines en Lua/Cairo), réseau (LAN, WAN, **VPN tun0** pour HTB/THM, débits), pentest (conteneurs Docker, ports en écoute), et les processus les plus gourmands en CPU.
`@HOME@` et `@NET_IF@` sont remplacés au moment de l'installation.

> Les barres de `scripts/bars.lua` sont placées en pixels pour l'échelle d'affichage de shadow. Sur un autre écran, ajuste `BARS` (position y) et `BAR_X`.

### `bin/shadow`: la commande unique
Pilote tout le setup sans sudo (installée dans `~/.local/bin`) :
```bash
shadow status                 # état de tout (thème, fonds, keycast, raccourcis)
shadow theme apply|revert     # thème Shadow (réversible)
shadow wall next auto         # fond adapté à l'heure (anime le jour, hacker la nuit)
shadow wall dl both 20        # télécharge 20 fonds par thème
shadow wall slideshow toggle  # diaporama on/off
shadow keycast on|off|toggle  # touches à l'écran
shadow todo add "ma tâche"    # to-do de l'îlot (list / done N / rm N / clear)
shadow keys install|remove    # raccourcis Super+Shift+W/S/K (réversibles)
shadow fetch                  # infos système façon Shadow (fastfetch)
shadow dub en fr              # traduit le son d'un film en direct (Ctrl+C arrête)
```

`shadow keys install` ajoute, **sans écraser tes raccourcis existants** : **Super+Shift+W** (fond suivant), **Super+Shift+S** (diaporama on/off), **Super+Shift+K** (touches à l'écran). `shadow keys remove` les retire.

### `keycast/`: l'afficheur de touches
`keycast-daemon.py` lit directement `/dev/input` (aucune dépendance Python) et imprime chaque appui / raccourci. L'îlot le lance et affiche les touches en **pastilles au bas de l'écran**, qui s'estompent après ~1,5 s — pratique pour les démos, le screencast et l'apprentissage des raccourcis.
- Activation : **clic droit sur l'îlot → ⌨️ Afficher les touches à l'écran**.
- Nécessite d'être dans le groupe `input` : `sudo usermod -aG input $USER` puis reconnexion.
- Clavier **AZERTY** pris en charge (les lettres suivent les positions physiques).

### `wallpapers/`: fonds d'écran + diaporama
- `wallpaper-dl.sh <anime|hacker|both> [n]` : télécharge depuis Wallhaven (SFW only) dans `~/Images/Wallpapers/<thème>`.
- `wallpaper-next.sh [thème]` : applique un fond aléatoire tout de suite.
- `slideshow-ctl.sh <on|off|status|interval MIN>` : diaporama via timer systemd utilisateur (15 min par défaut).

### `theme/`: le thème Shadow
`shadow-theme.sh apply` harmonise tout le bureau (GTK, shell, icônes, curseur, polices, dock) en un dark/hacker cohérent de palette **Tokyonight**, injecte cette palette dans **libadwaita** (Nautilus, Réglages GNOME…) et installe un profil **konsole** assorti. Les couleurs sont centralisées dans `palette.sh`.
- **Réversible** : `apply` sauvegarde d'abord ton état complet ; `revert` le restaure. `status` affiche l'état courant.

### `dub/`: traducteur audio en direct
`shadow-dub.py` capture le **son qui sort de l'ordinateur** (un film, une vidéo) via PipeWire, le transcrit avec **faster-whisper**, le traduit avec **translate-shell**, puis :
- affiche des **sous-titres traduits** en bas de l'écran (overlay de l'îlot) et dans le terminal ;
- et, en mode `dub`, **re-synthétise la voix** dans la langue cible avec **piper** (doublage, avec un léger décalage — le CPU seul oblige).

```bash
shadow dub en fr            # film anglais → sous-titres français
shadow dub fr en both       # français → anglais, sous-titres + voix
shadow dub off              # arrêter
```
Dépendances : `pip install --user faster-whisper piper-tts` + `translate-shell` (apt). Tout tourne en local sauf la traduction texte (translate-shell, en ligne). Choix des langues libre.

### `grub/`: thème de démarrage (nécessite sudo)
- `grub/install-grub-theme.sh` : installe le thème **GRUB « Shadow »** (fond assombri + police JetBrains Mono, palette Tokyonight). Sauvegarde `/etc/default/grub` avant, réversible.
- `grub/set-plymouth.sh [thème]` : choisit le **splash de démarrage** (Plymouth) parmi ceux installés et reconstruit l'initramfs. `--list` pour voir les thèmes.

### `claude/` : intégration Claude Code en direct
`shadow-cc-hook.py` est branché sur les **hooks** de Claude Code (`claude/hooks.json`, fusionné dans `~/.claude/settings.json` sans rien écraser). À chaque évènement (début de prompt, outil lancé, demande de permission, fin de tâche), il écrit un statut compact dans `~/.local/share/shadow-desktop/claude-status.json`.

L'îlot **surveille ce fichier** et affiche, dans la carte **Claude Code** : le projet, l'état (réfléchit / en cours / permission / terminé) avec une pastille colorée qui pulse, l'action courante (ex. `▸ Edit · billing.ts`) et des badges détectés (node, github, docker, python…). Quand Claude **demande une permission**, l'îlot clignote pour te prévenir. Le hook est écrit pour **ne jamais bloquer ni ralentir** Claude Code (il sort toujours en 0).

### `gnome/settings.ini`
L'horloge est placée à droite du centre (extension just-perfection), et `system-monitor-next` est désactivé parce qu'il fait doublon avec l'îlot.

### `archive/`
L'îlot v1, gardé pour référence. Il n'est pas installé.

## Développement

- Après une modification du code de l'extension, il faut se reconnecter. Les changements de réglages (thème, transparence…) s'appliquent tout de suite.
- Après une modification du schéma : `glib-compile-schemas extension/dynamic-island-v2@jordan/schemas/`
- Pour vérifier la syntaxe avant de se reconnecter : `cp extension.js /tmp/x.mjs && node --check /tmp/x.mjs`
- Logs : `journalctl --user -b -o cat /usr/bin/gnome-shell | grep -iE "island|JS ERROR"`
