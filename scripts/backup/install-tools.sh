#!/usr/bin/env bash
# GitHub-hosted Ubuntu 24.04 x64 runners only. Run before loading any secrets.
set -euo pipefail
[[ "$RUNNER_OS" == Linux && "$RUNNER_ARCH" == X64 && -n "$RUNNER_TEMP" ]] || exit 1
cd "$RUNNER_TEMP"
curl -fsSL --retry 3 https://github.com/FiloSottile/age/releases/download/v1.4.0/age-v1.4.0-linux-amd64.tar.gz -o age.tar.gz
echo '63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd  age.tar.gz' | sha256sum -c -
tar -xzf age.tar.gz age/age age/age-keygen age/age-inspect
echo "$RUNNER_TEMP/age" >> "$GITHUB_PATH"

# Avoid the image's default pg_dump, which may be older than Neon.
package=postgresql-client-18
binary=pg_dump
if [[ ${1:-} == rehearsal ]]; then package=postgresql-18; binary=initdb; fi
if [[ ! -x "/usr/lib/postgresql/18/bin/$binary" ]]; then
  curl -fsSL --retry 3 https://www.postgresql.org/media/keys/ACCC4CF8.asc -o pgdg.asc
  echo '0144068502a1eddd2a0280ede10ef607d1ec592ce819940991203941564e8e76  pgdg.asc' | sha256sum -c -
  sudo install -m 644 pgdg.asc /usr/share/keyrings/zagafy-pgdg.asc
  echo 'deb [signed-by=/usr/share/keyrings/zagafy-pgdg.asc] https://apt.postgresql.org/pub/repos/apt noble-pgdg main' \
    | sudo tee /etc/apt/sources.list.d/zagafy-pgdg.list >/dev/null
  sudo apt-get update -qq
  sudo apt-get install -y --no-install-recommends "$package"
fi
echo /usr/lib/postgresql/18/bin >> "$GITHUB_PATH"
/usr/lib/postgresql/18/bin/pg_dump --version
./age/age --version
aws --version
