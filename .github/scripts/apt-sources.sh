#!/usr/bin/env bash
# Moves aside the runner image's apt sources that nothing here installs
# from, before anything runs `apt-get update`.
#
# packages.microsoft.com's source on the Ubuntu images answers 403
# (2026-12-11), apt calls it "no longer signed", and `apt-get update`
# exits 100 for it, failing the job (hal-c2/ljos-web#431's site / check).
# No package here comes from it, so each source file naming it on a line
# that is not a comment is renamed with a .disabled suffix, which apt
# does not read, with a warning naming the file. Safe to run again.
#
# Overridable, for apt-sources.test.sh: APT_ROOT (/etc/apt), SUDO (sudo;
# empty runs without it).
set -euo pipefail

apt_root=${APT_ROOT:-/etc/apt}
sudo=${SUDO-sudo}

for f in "$apt_root"/sources.list "$apt_root"/sources.list.d/*.list "$apt_root"/sources.list.d/*.sources; do
  [ -f "$f" ] || continue
  if grep -Eqs '^[^#]*packages\.microsoft\.com' "$f"; then
    echo "::warning::moving aside $f: it names packages.microsoft.com, which nothing here installs from and whose failures break apt-get update" >&2
    $sudo mv -- "$f" "$f.disabled"
  fi
done
