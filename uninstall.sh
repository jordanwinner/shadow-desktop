#!/usr/bin/env bash
# shadow-desktop — desinstalle l'ilot v2 et le HUD Conky (les sauvegardes .bak ne sont pas touchees)
set -euo pipefail

UUID="dynamic-island-v2@jordan"

gnome-extensions disable "$UUID" 2>/dev/null || true
rm -rf "$HOME/.local/share/gnome-shell/extensions/$UUID"
echo "✓ îlot v2 retiré"

pkill -x conky 2>/dev/null || true
rm -f "$HOME/.config/autostart/conky.desktop"
echo "✓ Conky arrêté et retiré du démarrage (config laissée dans ~/.config/conky)"

echo "Pour réactiver les graphes du haut : gnome-extensions enable system-monitor-next@paradoxxx.zero.gmail.com"
