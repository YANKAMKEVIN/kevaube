#!/usr/bin/env bash
# Génère toutes les illustrations puis les copie (en WebP si cwebp est installé) dans public/illustrations/.
# À lancer sur le Mac où Codex est installé : ./art/tout.sh
set -uo pipefail
cd "$(dirname "$0")"
for f in prompts/*.txt; do
  id="$(basename "$f" .txt)"
  [[ "$id" == _ADN ]] && continue
  [[ -f "out/$id.png" ]] && continue
  ./generer.sh "$id" || echo "échec : $id"
done
mkdir -p ../public/illustrations
for p in out/*.png; do
  id="$(basename "$p" .png)"
  if command -v cwebp >/dev/null; then cwebp -quiet -q 82 -resize 1280 0 "$p" -o "../public/illustrations/$id.webp"
  else sips -s format jpeg -Z 1280 "$p" --out "../public/illustrations/$id.jpg" >/dev/null; fi
done
( cd ../public/illustrations && ls *.webp *.jpg 2>/dev/null | python3 -c "import sys,json; print(json.dumps(sorted(l.strip() for l in sys.stdin if l.strip())))" > index.json )
echo "Illustrations prêtes dans public/illustrations/. Le jeu les affiche automatiquement."
