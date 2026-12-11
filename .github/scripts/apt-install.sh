#!/usr/bin/env bash
# Installs packages from Ubuntu's archive: the sources nothing here
# installs from are moved aside first (apt-sources.sh), so that their
# outages don't fail `apt-get update` and the job with it.
#
# Usage: apt-install.sh <package>...
# Overridable, for apt-sources.test.sh: APT_ROOT and SUDO (as in
# apt-sources.sh), APT_GET (apt-get).
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
sudo=${SUDO-sudo}
apt_get=${APT_GET:-apt-get}

bash "$here/apt-sources.sh"
$sudo "$apt_get" update
$sudo "$apt_get" install -y "$@"
