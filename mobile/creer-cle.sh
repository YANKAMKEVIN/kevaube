#!/usr/bin/env bash
# Crée la clé de signature des applis Android de Kevin et la range dans les secrets
# GitHub du dépôt, pour que chaque APK publié s'installe par-dessus le précédent.
# À lancer UNE fois sur ton Mac, depuis le dossier du jeu (outils : keytool, gh).
#   bash mobile/creer-cle.sh             -> crée ~/.kevin-android/kevin-apps.keystore si besoin
#                                           puis remplit les secrets de ce dépôt
#   bash mobile/creer-cle.sh kevblast kevflip kevrage
#                                        -> même clé rangée d'un coup dans plusieurs dépôts de Kevin
# La clé existante est toujours réutilisée : une seule clé pour toutes les applis.
set -euo pipefail
DIR="$HOME/.kevin-android"; KS="$DIR/kevin-apps.keystore"; PWF="$DIR/mot-de-passe"
mkdir -p "$DIR"; chmod 700 "$DIR"
if [ ! -f "$KS" ]; then
  openssl rand -base64 24 | tr -d '\n' > "$PWF"; chmod 600 "$PWF"
  keytool -genkeypair -keystore "$KS" -storetype PKCS12 -alias kevin -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$(cat "$PWF")" -keypass "$(cat "$PWF")" -dname "CN=Kevin Creations, O=Kevin Creations, C=FR"
  echo "Clé créée : $KS (garde une copie de ce dossier en lieu sûr, elle signe toutes les mises à jour)."
fi
ranger() { # $1 : dépôt (owner/nom) ou vide pour le dépôt du dossier courant
  local R=(); [ -n "$1" ] && R=(-R "$1")
  base64 < "$KS" | tr -d '\n' | gh secret set ANDROID_KEYSTORE_BASE64 ${R[@]+"${R[@]}"}
  gh secret set ANDROID_KEYSTORE_PASSWORD ${R[@]+"${R[@]}"} < "$PWF"
  echo "Secrets de signature enregistrés pour ${1:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}."
}
if [ $# -eq 0 ]; then ranger ""; else for d in "$@"; do ranger "YANKAMKEVIN/$d"; done; fi
