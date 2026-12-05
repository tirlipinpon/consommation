#!/usr/bin/env bash
# Réécrit la version affichée et le cache du service worker juste avant l'upload Azure.
# Le numéro est le nombre de commits déployés. La date est celle du déploiement (Europe/Paris).
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

version="$(git rev-list --count HEAD)"
released="$(TZ=Europe/Paris date +%Y-%m-%d)"

if ! [[ "$version" =~ ^[0-9]+$ ]]; then
  echo "Numéro de version invalide : $version" >&2
  exit 1
fi
if ! [[ "$released" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
  echo "Date de déploiement invalide : $released" >&2
  exit 1
fi

cat > js/version.js <<EOF
/** Écrit au déploiement Azure (develop ou release). Ne pas modifier à la main. */
export const APP_VERSION = ${version};

/** Date du déploiement, fuseau Europe/Paris (AAAA-MM-JJ). */
export const APP_RELEASE_DATE = '${released}';
EOF

cache="consommation-v${version}-${released}"
sed -i.bak "s/const CACHE = '[^']*';/const CACHE = '${cache}';/" sw.js
rm -f sw.js.bak

if ! grep -q "export const APP_VERSION = ${version};" js/version.js; then
  echo "js/version.js n'a pas été mis à jour" >&2
  exit 1
fi
if ! grep -q "const CACHE = '${cache}';" sw.js; then
  echo "Le cache du service worker n'a pas été mis à jour" >&2
  exit 1
fi

echo "Version ${version} · ${released} (cache ${cache})"
