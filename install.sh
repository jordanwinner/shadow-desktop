#!/usr/bin/env bash
# shadow-desktop — installe le Dynamic Island v2, le HUD Conky et les reglages associes.
# Usage : ./install.sh [--no-deps] [--no-conky] [--no-claude] [--no-gnome]
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="dynamic-island-v2@jordan"
EXT_DIR="$HOME/.local/share/gnome-shell/extensions/$UUID"
CONKY_DIR="$HOME/.config/conky"
NERD_FONT_URL="https://github.com/ryanoasis/nerd-fonts/releases/download/v3.2.1/JetBrainsMono.tar.xz"

DO_DEPS=1 DO_CONKY=1 DO_CLAUDE=1 DO_GNOME=1
for arg in "$@"; do
    case "$arg" in
        --no-deps) DO_DEPS=0 ;;
        --no-conky) DO_CONKY=0 ;;
        --no-claude) DO_CLAUDE=0 ;;
        --no-gnome) DO_GNOME=0 ;;
        -h|--help) sed -n '2,3p' "$0"; exit 0 ;;
        *) echo "Option inconnue : $arg" >&2; exit 1 ;;
    esac
done

say()  { printf '\033[1;31m●\033[0m %s\n' "$*"; }
ok()   { printf '  \033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }

# sauvegarde un fichier/dossier existant avant de l'ecraser
# (hors du dossier extensions/, sinon GNOME tenterait de charger la copie)
BACKUP_DIR="$HOME/.local/share/shadow-desktop/backups/$(date +%Y%m%d-%H%M%S)"
backup() {
    if [ -e "$1" ]; then
        mkdir -p "$BACKUP_DIR"
        mv "$1" "$BACKUP_DIR/"
        warn "ancien $(basename "$1") sauvegardé → $BACKUP_DIR/"
    fi
}

# ajoute / retire une extension de la liste enabled-extensions
ext_list() {
    python3 - "$1" "$2" <<'EOF'
import ast, subprocess, sys
action, uuid = sys.argv[1], sys.argv[2]
raw = subprocess.check_output(['gsettings', 'get', 'org.gnome.shell', 'enabled-extensions']).decode()
cur = ast.literal_eval(raw.replace('@as ', ''))
if action == 'add' and uuid not in cur: cur.append(uuid)
if action == 'remove': cur = [e for e in cur if e != uuid]
subprocess.check_call(['gsettings', 'set', 'org.gnome.shell', 'enabled-extensions', str(cur)])
EOF
}

# ---------------------------------------------------------------- dependances
if [ "$DO_DEPS" = 1 ]; then
    say "Dépendances"
    pkgs=()
    for p in conky-all curl libnotify-bin gir1.2-soup-3.0 libglib2.0-bin iproute2 python3; do
        dpkg -s "$p" >/dev/null 2>&1 || pkgs+=("$p")
    done
    if [ ${#pkgs[@]} -gt 0 ]; then
        sudo apt-get update -qq && sudo apt-get install -y "${pkgs[@]}"
        ok "installé : ${pkgs[*]}"
    else
        ok "paquets déjà présents"
    fi
    if fc-list | grep -qi "JetBrainsMono Nerd Font"; then
        ok "police JetBrainsMono Nerd Font déjà présente"
    else
        mkdir -p "$HOME/.local/share/fonts/JetBrainsMono"
        curl -fsSL "$NERD_FONT_URL" | tar -xJ -C "$HOME/.local/share/fonts/JetBrainsMono"
        fc-cache -f >/dev/null
        ok "police JetBrainsMono Nerd Font installée"
    fi
fi

# ---------------------------------------------------------------- ilot
say "Dynamic Island v2"
mkdir -p "$(dirname "$EXT_DIR")"
backup "$EXT_DIR"
cp -r "$REPO/extension/$UUID" "$EXT_DIR"
glib-compile-schemas "$EXT_DIR/schemas/"
ext_list add "$UUID"
ext_list remove "dynamic-island@jordan"
ok "extension copiée et activée ($EXT_DIR)"

# ---------------------------------------------------------------- conky
if [ "$DO_CONKY" = 1 ]; then
    say "HUD Conky"
    net_if=$(ip route show default 2>/dev/null | awk '{print $5; exit}')
    net_if=${net_if:-wlan0}
    mkdir -p "$CONKY_DIR/scripts" "$HOME/.config/autostart"
    [ -f "$CONKY_DIR/cyber.conf" ] && backup "$CONKY_DIR/cyber.conf"
    sed -e "s#@HOME@#$HOME#g" -e "s#@NET_IF@#$net_if#g" "$REPO/conky/cyber.conf" > "$CONKY_DIR/cyber.conf"
    cp "$REPO/conky/scripts/hud.sh" "$REPO/conky/scripts/bars.lua" "$CONKY_DIR/scripts/"
    chmod +x "$CONKY_DIR/scripts/hud.sh"
    cat > "$HOME/.config/autostart/conky.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Conky
Exec=conky --config=$CONKY_DIR/cyber.conf
Hidden=false
X-GNOME-Autostart-enabled=true
X-GNOME-Autostart-Delay=5
EOF
    pkill -x conky 2>/dev/null || true
    (setsid conky --config="$CONKY_DIR/cyber.conf" >/dev/null 2>&1 &)
    ok "HUD installé (interface réseau : $net_if) et lancé au démarrage"
    warn "barres Lua calées pour l'échelle actuelle de shadow : si elles sont décalées, ajuste BARS dans $CONKY_DIR/scripts/bars.lua"
fi

# ---------------------------------------------------------------- reglages GNOME
if [ "$DO_GNOME" = 1 ]; then
    say "Réglages GNOME"
    if gnome-extensions info system-monitor-next@paradoxxx.zero.gmail.com >/dev/null 2>&1; then
        gnome-extensions disable system-monitor-next@paradoxxx.zero.gmail.com 2>/dev/null || true
        ok "system-monitor-next désactivé (doublon avec l'îlot)"
    fi
    if gnome-extensions info just-perfection-desktop@just-perfection >/dev/null 2>&1; then
        grep -vE '^\s*(#|$)' "$REPO/gnome/settings.ini" | while read -r key val; do
            dconf write "$key" "$val" && ok "$key = $val"
        done
    else
        warn "just-perfection absent : horloge non déplacée (installe-la depuis extensions.gnome.org si tu veux)"
    fi
fi

# ---------------------------------------------------------------- hook Claude Code
if [ "$DO_CLAUDE" = 1 ]; then
    say "Alertes IA (hook Claude Code)"
    mkdir -p "$HOME/.claude"
    python3 - "$HOME/.claude/settings.json" "$REPO/claude/stop-hook.json" <<'EOF'
import json, os, shutil, sys, time
path, hook_path = sys.argv[1], sys.argv[2]
hook = json.load(open(hook_path))
data = {}
if os.path.exists(path):
    shutil.copy(path, f"{path}.bak-{time.strftime('%Y%m%d-%H%M%S')}")
    data = json.load(open(path))
hooks = data.setdefault('hooks', {})
for event, entries in hook.items():
    cur = hooks.setdefault(event, [])
    for e in entries:
        if e not in cur:
            cur.append(e)
json.dump(data, open(path, 'w'), indent=2, ensure_ascii=False)
EOF
    ok "hook Stop fusionné dans ~/.claude/settings.json (sauvegarde .bak créée)"
fi

echo
say "Terminé. Déconnecte-toi puis reconnecte-toi (Wayland) pour charger l'îlot."
