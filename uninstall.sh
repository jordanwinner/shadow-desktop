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

# diaporama de fonds d'écran
systemctl --user disable --now slideshow.timer 2>/dev/null || true
rm -f "$HOME/.config/systemd/user/slideshow.timer" "$HOME/.config/systemd/user/slideshow.service"
systemctl --user daemon-reload 2>/dev/null || true
echo "✓ diaporama désactivé (images laissées dans ~/Images/Wallpapers)"

# raccourcis clavier Shadow
if [ -x "$HOME/.local/bin/shadow" ]; then "$HOME/.local/bin/shadow" keys remove >/dev/null 2>&1 || true; fi
echo "✓ raccourcis clavier retirés"

# commande shadow
rm -f "$HOME/.local/bin/shadow"
echo "✓ commande 'shadow' retirée de ~/.local/bin"

# thème Shadow : propose de revenir à l'état sauvegardé
THEME_SH="$HOME/.local/share/shadow-desktop/theme/shadow-theme.sh"
if [ -x "$THEME_SH" ] && [ -f "$HOME/.local/share/shadow-desktop/theme-backup/latest" ]; then
    echo "→ pour restaurer ton apparence d'avant le thème : $THEME_SH revert"
fi

echo "✓ scripts (fonds, keycast, thème, fetch) laissés dans ~/.local/share/shadow-desktop"
echo "Pour réactiver les graphes du haut : gnome-extensions enable system-monitor-next@paradoxxx.zero.gmail.com"
