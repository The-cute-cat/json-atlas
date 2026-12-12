#!/usr/bin/env bash
# Run inside a disposable distro container with the release assets mounted at /packages.
set -euo pipefail

if [[ ${1-} == --launch ]]; then
  sample="$HOME/installation-smoke.json"
  log="$HOME/json-atlas-launch.log"
  printf '%s\n' '{"check":"desktop entry opens a JSON file"}' > "$sample"
  gio launch /usr/share/applications/json-atlas.desktop "$sample" > "$log" 2>&1
  for _ in {1..30}; do
    windows=$(xwininfo -root -children)
    for window in $(awk '$1 ~ /^0x[[:xdigit:]]+$/ {print $1}' <<< "$windows"); do
      title=$(xprop -id "$window" -notype _NET_WM_NAME WM_NAME 2>/dev/null) || continue
      if [[ $title == *installation-smoke.json* && $title == *'JSON Atlas'* ]]; then
        echo "$title"
        exit 0
      fi
    done
    sleep 1
  done
  cat "$log" >&2
  xwininfo -root -tree >&2
  echo 'The installed application did not open the sample JSON file.' >&2
  exit 1
fi

shopt -s nullglob
case ${1-} in
  deb)
    packages=(/packages/*.deb)
    test "${#packages[@]}" = 1
    export DEBIAN_FRONTEND=noninteractive
    apt-get update
    apt-get install -y --no-install-recommends "${packages[0]}" \
      dbus-daemon fonts-dejavu-core libglib2.0-bin passwd util-linux x11-utils xauth xvfb
    ;;
  rpm)
    packages=(/packages/*.rpm)
    test "${#packages[@]}" = 1
    dnf install -y "${packages[0]}" dbus-daemon dejavu-sans-fonts glib2 shadow-utils \
      util-linux xorg-x11-server-Xvfb xprop xwininfo
    ;;
  *) echo 'Usage: check-linux-desktop.sh deb|rpm' >&2; exit 2 ;;
esac

if ! id atlas-smoke >/dev/null 2>&1; then
  useradd --create-home atlas-smoke
fi
# Cleanup must use the desktop user's XDG paths and preserve unrelated files.
runuser -u atlas-smoke -- env HOME=/home/atlas-smoke \
  XDG_CACHE_HOME=/home/atlas-smoke/test-cache XDG_CONFIG_HOME=/home/atlas-smoke/test-config \
  bash -euc '
    indexes="$XDG_CACHE_HOME/io.hopecat.jsonatlas/indexes"
    mkdir -p "$indexes"
    touch "$indexes/12-34-smoke.idx" "$indexes/keep.json"
    json-atlas --clean-index-cache
    test ! -e "$indexes/12-34-smoke.idx"
    test -f "$indexes/keep.json"
    json-atlas --clean-index-cache
  '
# Docker restricts creation of the nested namespaces that WebKit normally uses.
# This process opens only the test file inside the disposable container.
runuser -u atlas-smoke -- env HOME=/home/atlas-smoke GDK_BACKEND=x11 LIBGL_ALWAYS_SOFTWARE=1 \
  WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1 \
  dbus-run-session -- xvfb-run -a bash "$0" --launch
