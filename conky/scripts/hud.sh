#!/bin/sh
# Donnees du HUD Conky (sortie avec balises de couleur conky : ${color1}=accent, ${color2}=gris, ${color3}=vert)
case "$1" in
  vpn)
    # premiere interface VPN active (tun*, wg*, proton*, ppp*)
    line=$(ip -br addr 2>/dev/null | awk '$1 ~ /^(tun|wg|proton|ppp|tap)/ && $2 != "DOWN" && $3 != "" {print $1, $3; exit}')
    if [ -n "$line" ]; then
      set -- $line
      echo "\${color3}●\${color} ${2%%/*}\${alignr}\${color2}$1"
    else
      echo "\${color1}○\${color2} déconnecté"
    fi ;;
  lan)
    ip -br -4 addr 2>/dev/null | awk '$1 !~ /^(lo|docker|br-|veth|tun|wg|proton|ppp|tap)/ && $3 != "" {split($3,a,"/"); print a[1]; exit}' ;;
  ports)
    /usr/bin/ss -tlnH 2>/dev/null | awk '{print $4}' | sed 's/.*://' | sort -nu | head -7 | tr '\n' ' ' ;;
  docker)
    n=$(docker ps -q 2>/dev/null | wc -l)
    if [ "$n" -gt 0 ]; then
      echo "\${color3}$n actif(s)\${color2}  $(docker ps --format '{{.Names}}' 2>/dev/null | head -2 | tr '\n' ' ')"
    else
      echo "\${color2}aucun"
    fi ;;
esac
