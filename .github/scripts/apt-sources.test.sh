#!/usr/bin/env bash
# apt-sources.sh and apt-install.sh against a scratch /etc/apt and a
# stubbed apt-get: a source naming packages.microsoft.com, one-line or
# deb822, is moved aside and kept as it was; a commented-out one and
# every other source are left alone; apt-install.sh moves them before
# apt-get update and installs what it is given.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

mkdir "$work/bin"
cat > "$work/bin/apt-get" <<'STUB'
#!/usr/bin/env bash
# Records each call, and fails `update` while a Microsoft source is
# still read, as the runner's does.
if [ "$1" = update ] && grep -Eqs '^[^#]*packages\.microsoft\.com' "$APT_ROOT"/sources.list.d/*.list "$APT_ROOT"/sources.list.d/*.sources; then
  echo "E: Failed to fetch https://packages.microsoft.com/ubuntu/24.04/prod/dists/noble/InRelease  403  Forbidden" >&2
  exit 100
fi
echo "$*" >> "$APT_ROOT/calls"
STUB
chmod +x "$work/bin/apt-get"

# Each check is a string eval'd by check(), which reads the variables set
# here when it runs.
# shellcheck disable=SC2016,SC2034
fail=0
check() { if eval "$2"; then echo "ok - $1"; else echo "not ok - $1"; fail=1; fi; }

fresh() {
  export APT_ROOT="$work/$1"
  mkdir -p "$APT_ROOT/sources.list.d"
  printf 'Types: deb\nURIs: http://azure.archive.ubuntu.com/ubuntu/\nSuites: noble\nComponents: main\n' > "$APT_ROOT/sources.list.d/ubuntu.sources"
}
export SUDO='' APT_GET="$work/bin/apt-get"

fresh one-line
line='deb [arch=amd64,arm64,armhf] https://packages.microsoft.com/ubuntu/24.04/prod noble main'
echo "$line" > "$APT_ROOT/sources.list.d/microsoft-prod.list"
err=$(bash "$here/apt-sources.sh" 2>&1)
check "a one-line Microsoft source is moved aside" '[ ! -e "$APT_ROOT/sources.list.d/microsoft-prod.list" ]'
check "and kept as it was" '[ "$(cat "$APT_ROOT/sources.list.d/microsoft-prod.list.disabled")" = "$line" ]'
check "with a warning naming it" '[[ $err == *"::warning::moving aside $APT_ROOT/sources.list.d/microsoft-prod.list"* ]]'
check "the archive's source is left alone" '[ -e "$APT_ROOT/sources.list.d/ubuntu.sources" ]'
bash "$here/apt-sources.sh"
check "running it again changes nothing" '[ -e "$APT_ROOT/sources.list.d/microsoft-prod.list.disabled" ] && [ ! -e "$APT_ROOT/sources.list.d/microsoft-prod.list.disabled.disabled" ]'

fresh deb822
printf 'Types: deb\nURIs: https://packages.microsoft.com/ubuntu/24.04/prod\nSuites: noble\nComponents: main\n' > "$APT_ROOT/sources.list.d/microsoft-prod.sources"
bash "$here/apt-sources.sh" 2> /dev/null
check "a deb822 Microsoft source is moved aside" '[ ! -e "$APT_ROOT/sources.list.d/microsoft-prod.sources" ] && [ -e "$APT_ROOT/sources.list.d/microsoft-prod.sources.disabled" ]'

fresh commented
printf '# deb https://packages.microsoft.com/ubuntu/24.04/prod noble main\ndeb http://azure.archive.ubuntu.com/ubuntu/ noble main\n' > "$APT_ROOT/sources.list.d/other.list"
err=$(bash "$here/apt-sources.sh" 2>&1)
check "a commented-out Microsoft line is left alone" '[ -e "$APT_ROOT/sources.list.d/other.list" ] && [[ $err != *"moving aside"* ]]'

fresh install
echo "$line" > "$APT_ROOT/sources.list.d/microsoft-prod.list"
check "apt-get update fails while the Microsoft source is read (the stub, as on the runner)" '! "$APT_GET" update 2> /dev/null'
check "apt-install.sh succeeds" 'bash "$here/apt-install.sh" libfontconfig1-dev pkg-config 2> /dev/null'
check "it updates, then installs what it was given" '[ "$(cat "$APT_ROOT/calls")" = "$(printf "update\ninstall -y libfontconfig1-dev pkg-config")" ]'

exit "$fail"
