#!/usr/bin/env bash
# Installe le thème GRUB « Shadow » (palette Tokyonight). NÉCESSITE sudo.
# Réversible : une sauvegarde /etc/default/grub.bak-shadow est créée.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$HERE/shadow"
DST=/boot/grub/themes/shadow

[ -f "$SRC/theme.txt" ] || { echo "thème introuvable dans $SRC"; exit 1; }

echo "▸ Sauvegarde de /etc/default/grub → /etc/default/grub.bak-shadow"
sudo cp -n /etc/default/grub /etc/default/grub.bak-shadow 2>/dev/null || true

echo "▸ Copie du thème → $DST"
sudo mkdir -p "$DST"
sudo cp "$SRC"/theme.txt "$SRC"/background.png "$SRC"/*.pf2 "$DST/"

echo "▸ Activation dans /etc/default/grub"
if grep -q '^GRUB_THEME=' /etc/default/grub; then
    sudo sed -i 's|^GRUB_THEME=.*|GRUB_THEME="'"$DST"'/theme.txt"|' /etc/default/grub
else
    echo "GRUB_THEME=\"$DST/theme.txt\"" | sudo tee -a /etc/default/grub >/dev/null
fi

echo "▸ update-grub"
sudo update-grub

echo
echo "✓ Thème GRUB Shadow installé. Redémarre pour le voir."
echo "  Annuler : sudo cp /etc/default/grub.bak-shadow /etc/default/grub && sudo update-grub"
