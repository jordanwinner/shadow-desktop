#!/usr/bin/env bash
# shadow arsenal — arsenal Kali/Parrot de Shadow, isolé dans un conteneur distrobox.
#
# Les outils Kali tournent dans une box « kali » (podman rootless) : ils ne
# touchent pas à Ubuntu, restent à jour, et leurs applis graphiques s'exportent
# dans la grille GNOME (dossier « Arsenal »). Rien ici ne demande sudo.
set -euo pipefail

BOX="${SHADOW_ARSENAL_BOX:-kali}"
IMAGE="${SHADOW_ARSENAL_IMAGE:-docker.io/kalilinux/kali-rolling:latest}"
APPS="$HOME/.local/share/applications"
FOLDER_PATH="/org/gnome/desktop/app-folders/folders/Arsenal"
# fichier d'activite lu par l'ilot (affichage « en direct » dans la pastille)
ACTIVITE="${XDG_STATE_HOME:-$HOME/.local/state}/shadow-os/arsenal-activity"
activite_debut(){ mkdir -p "$(dirname "$ACTIVITE")" 2>/dev/null; printf '%s\n' "$1" > "$ACTIVITE" 2>/dev/null || true; }
activite_fin(){ rm -f "$ACTIVITE" 2>/dev/null || true; }

C_T=$'\033[1;35m'; C_OK=$'\033[32m'; C_ERR=$'\033[31m'; C_DIM=$'\033[2m'; C_RST=$'\033[0m'
titre(){ printf '%s▸ %s%s\n' "$C_T" "$*" "$C_RST"; }
ok(){ printf '  %s✓%s %s\n' "$C_OK" "$C_RST" "$*"; }
info(){ printf '  %s%s%s\n' "$C_DIM" "$*" "$C_RST"; }
die(){ printf '%s✗ %s%s\n' "$C_ERR" "$*" "$C_RST" >&2; exit 1; }

# ── packs = métapaquets Kali, par catégorie ────────────────────────────────
declare -A PACKS=(
  [base]="kali-linux-core"
  [top]="kali-tools-top10"
  [web]="kali-tools-web"
  [recon]="kali-tools-information-gathering"
  [vuln]="kali-tools-vulnerability"
  [passwords]="kali-tools-passwords"
  [reverse]="kali-tools-reverse-engineering"
  [exploit]="kali-tools-exploitation"
  [wireless]="kali-tools-wireless"
  [sniff]="kali-tools-sniffing-spoofing"
  [forensics]="kali-tools-forensics"
  [post]="kali-tools-post-exploitation"
  [crypto]="kali-tools-crypto-stego"
  [full]="kali-linux-default"
)
declare -A PACKS_FR=(
  [base]="cœur Kali (minimal)"
  [top]="top 10 des outils Kali"
  [web]="sécurité web"
  [recon]="reconnaissance / collecte d'infos"
  [vuln]="analyse de vulnérabilités"
  [passwords]="mots de passe (brute-force, cracking)"
  [reverse]="reverse engineering"
  [exploit]="exploitation"
  [wireless]="sans-fil (Wi-Fi)"
  [sniff]="sniffing / spoofing réseau"
  [forensics]="forensique"
  [post]="post-exploitation"
  [crypto]="crypto & stéganographie"
  [full]="pack complet Kali (volumineux)"
)
ORDRE=(base top web recon vuln passwords reverse exploit wireless sniff forensics post crypto full)

# PATH sain : certains arsenaux installent un /usr/local/bin/rev qui masque le
# rev d'util-linux dont distrobox-enter se sert en interne → sans ça, l'entrée
# dans la box échoue (exec: 127). On remet /usr/bin en tête, seulement pour db.
DB(){ PATH="/usr/bin:/bin:$PATH" distrobox "$@"; }

besoin(){ command -v "$1" >/dev/null 2>&1 || die "« $1 » absent. Installe-le : sudo apt install -y distrobox podman"; }
box_existe(){ DB list 2>/dev/null | grep -qw "$BOX"; }
# non-interactif : bash explicite du conteneur, sans sourcer les rc de l'hôte
dans_box(){ DB enter "$BOX" -- /usr/bin/bash -c "$1"; }

exiger_box(){
  box_existe || die "La box « $BOX » n'existe pas. Lance d'abord : shadow arsenal setup"
}

# ── setup : crée la box et la prépare ──────────────────────────────────────
cmd_setup(){
  besoin distrobox; besoin podman
  titre "Préparation de l'arsenal Kali (box « $BOX »)"
  if box_existe; then
    ok "box « $BOX » déjà présente"
  else
    info "création depuis $IMAGE (téléchargement de l'image au premier lancement)…"
    distrobox create --name "$BOX" --image "$IMAGE" --yes
    ok "box « $BOX » créée"
  fi
  info "initialisation (première entrée, configuration distrobox)…"
  dans_box "true" || true
  # auto-réparation sudo : si l'init distrobox a échoué, on pose la règle NOPASSWD
  if ! dans_box "sudo -n true" 2>/dev/null; then
    info "configuration de sudo sans mot de passe…"
    podman exec --user root "$BOX" bash -c '
      command -v sudo >/dev/null || { apt-get update -qq && apt-get install -y -qq sudo >/dev/null 2>&1; }
      printf "%s ALL=(ALL) NOPASSWD:ALL\n" "'"$USER"'" > /etc/sudoers.d/distrobox-"'"$USER"'"
      chmod 440 /etc/sudoers.d/distrobox-"'"$USER"'"' >/dev/null 2>&1 \
      && ok "sudo configuré" || info "sudo non configuré (à vérifier)"
  fi
  ok "box prête"
  # podman rootless n'a pas de route IPv6 : sans ça, apt tente l'IPv6 des miroirs
  # Kali et échoue (« réseau non accessible »). On force IPv4 une fois pour toutes.
  dans_box "echo 'Acquire::ForceIPv4 \"true\";' | sudo tee /etc/apt/apt.conf.d/99force-ipv4 >/dev/null" \
    && ok "apt forcé en IPv4 (podman rootless sans IPv6)"
  info "mise en place des dépôts et d'un socle minimal…"
  dans_box "sudo apt-get update -qq && sudo apt-get install -y -qq kali-linux-core >/dev/null 2>&1 || true"
  ok "socle Kali installé"
  echo
  info "Étape suivante : installer un pack → shadow arsenal install top"
  cmd_packs
}

# ── liste des packs ────────────────────────────────────────────────────────
cmd_packs(){
  titre "Packs disponibles"
  for k in "${ORDRE[@]}"; do
    printf '  %s%-11s%s %-28s %s%s%s\n' "$C_OK" "$k" "$C_RST" "${PACKS[$k]}" "$C_DIM" "${PACKS_FR[$k]}" "$C_RST"
  done
  echo
  info "Usage : shadow arsenal install <pack> [pack2 …]   (ex: shadow arsenal install top web recon)"
}

# ── install d'un ou plusieurs packs ────────────────────────────────────────
cmd_install(){
  exiger_box
  [ "$#" -ge 1 ] || { cmd_packs; die "précise au moins un pack"; }
  local metas=()
  for k in "$@"; do
    [ -n "${PACKS[$k]:-}" ] || die "pack inconnu : « $k » (voir : shadow arsenal packs)"
    metas+=("${PACKS[$k]}")
  done
  titre "Installation : $* "
  activite_debut "⬇ pack $1"; trap activite_fin EXIT INT TERM
  dans_box "sudo apt-get update -qq"
  for i in "$@"; do
    info "pack « $i » → ${PACKS[$i]} (${PACKS_FR[$i]})"
    dans_box "sudo DEBIAN_FRONTEND=noninteractive apt-get install -y ${PACKS[$i]}" \
      && ok "pack « $i » installé" || die "échec sur le pack « $i »"
  done
  echo
  activite_fin; trap - EXIT INT TERM
  info "Exporter les applis graphiques dans la grille : shadow arsenal export <appli>"
  info "Ou simplement entrer dans Kali : shadow arsenal enter"
}

# ── mise à jour de la box ──────────────────────────────────────────────────
cmd_update(){
  exiger_box
  titre "Mise à jour de l'arsenal Kali"
  activite_debut "⬇ MàJ Kali"; trap activite_fin EXIT INT TERM
  dans_box "sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get -y full-upgrade && sudo apt-get -y autoremove --purge && sudo apt-get clean"
  activite_fin; trap - EXIT INT TERM
  ok "Kali à jour"
}

# ── entrer / lancer une commande ───────────────────────────────────────────
cmd_enter(){
  exiger_box
  activite_debut "⚔ Kali"; trap activite_fin EXIT INT TERM
  env PATH="/usr/bin:/bin:$PATH" distrobox enter "$BOX"
  activite_fin; trap - EXIT INT TERM
}
cmd_run(){
  exiger_box; [ "$#" -ge 1 ] || die "shadow arsenal run <commande>"
  activite_debut "⚔ $1"; trap activite_fin EXIT INT TERM
  env PATH="/usr/bin:/bin:$PATH" distrobox enter "$BOX" -- "$@"
  activite_fin; trap - EXIT INT TERM
}

# ── export d'une appli Kali vers la grille GNOME (dossier Arsenal) ─────────
cmd_export(){
  exiger_box
  [ "$#" -ge 1 ] || die "shadow arsenal export <appli|--bin binaire>"
  if [ "$1" = "--bin" ]; then
    shift; [ "$#" -ge 1 ] || die "shadow arsenal export --bin <binaire>"
    dans_box "distrobox-export --bin \$(command -v '$1' || echo /usr/bin/'$1') --export-path \$HOME/.local/bin" \
      && ok "binaire « $1 » exporté dans ~/.local/bin" || die "export échoué pour « $1 »"
    return
  fi
  for app in "$@"; do
    # distrobox-export fait une recherche sensible à la casse : on tente le nom
    # donné puis sa version minuscule (org.wireshark.Wireshark → wireshark).
    local bas; bas="$(echo "${app##*.}" | tr 'A-Z' 'a-z')"
    if dans_box "distrobox-export --app '$app' || distrobox-export --app '$bas'" 2>/dev/null; then
      ok "appli « $app » exportée"
      # retrouve le .desktop réellement créé (ex: kali-org.wireshark.Wireshark.desktop)
      local cree; cree="$(ls -t "$APPS"/kali-*.desktop 2>/dev/null | head -1)"
      [ -n "$cree" ] && ranger_dans_arsenal "$(basename "$cree")"
    else
      die "export échoué pour « $app » (nom du .desktop ? essaie : shadow arsenal enter puis ls /usr/share/applications)"
    fi
  done
  info "Rafraîchis la grille : déconnexion/reconnexion, ou attends quelques secondes."
}

# ajoute un .desktop exporté au dossier « Arsenal » de la grille GNOME
ranger_dans_arsenal(){
  command -v dconf >/dev/null 2>&1 || return 0
  local cible=""
  for n in "$@"; do [ -f "$APPS/$n" ] && cible="$n" && break; done
  [ -n "$cible" ] || return 0
  local actuel; actuel="$(dconf read "$FOLDER_PATH/apps" 2>/dev/null || echo '')"
  case "$actuel" in *"'$cible'"*) return 0;; esac   # déjà présent
  if [ -z "$actuel" ] || [ "$actuel" = "@as []" ]; then
    dconf write "$FOLDER_PATH/apps" "['$cible']"
  else
    dconf write "$FOLDER_PATH/apps" "${actuel%]}, '$cible']"
  fi
  ok "« $cible » rangé dans le dossier Arsenal"
}

# ── état ───────────────────────────────────────────────────────────────────
cmd_status(){
  titre "Arsenal Shadow"
  if ! command -v distrobox >/dev/null 2>&1; then
    info "distrobox non installé → sudo apt install -y distrobox podman"; return
  fi
  if box_existe; then
    ok "box « $BOX » : présente"
    local n; n="$(dans_box "dpkg -l 'kali-tools-*' 'kali-linux-*' 2>/dev/null | grep -c '^ii'" 2>/dev/null || echo '?')"
    info "métapaquets Kali installés : $n"
    local exp; exp="$(grep -l 'X-Distrobox' "$APPS"/*.desktop 2>/dev/null | wc -l)"
    info "applis exportées vers la grille : $exp"
  else
    info "box « $BOX » : absente → shadow arsenal setup"
  fi
  if command -v arsenal >/dev/null 2>&1; then
    ok "catalogue perso « arsenal » : disponible (tape « arsenal »)"
  fi
}

usage(){ cat <<EOF
shadow arsenal — arsenal Kali/Parrot isolé (distrobox + podman, sans sudo)

  shadow arsenal setup                  crée et prépare la box Kali
  shadow arsenal packs                  liste les packs par catégorie
  shadow arsenal install <pack…>        installe un ou plusieurs packs
  shadow arsenal update                 met Kali à jour
  shadow arsenal enter                  ouvre un shell Kali
  shadow arsenal run <cmd…>             lance une commande dans Kali
  shadow arsenal export <appli…>        met une appli Kali dans la grille (dossier Arsenal)
  shadow arsenal export --bin <outil>   expose un binaire Kali dans ~/.local/bin
  shadow arsenal status                 état de l'arsenal

  Catalogue perso (hors conteneur) : tape « arsenal »
EOF
}

case "${1:-status}" in
  setup)   cmd_setup ;;
  packs|list) cmd_packs ;;
  install|add) shift; cmd_install "$@" ;;
  update|upgrade) cmd_update ;;
  enter|shell) cmd_enter ;;
  run|exec) shift; cmd_run "$@" ;;
  export)  shift; cmd_export "$@" ;;
  status|state) cmd_status ;;
  -h|--help|help) usage ;;
  *) usage; exit 1 ;;
esac
