#!/usr/bin/env bash
# Prompts on the owner's terminal. No password arguments, environment variables or logs.
set -euo pipefail
umask 077
ulimit -c 0
fail() { echo "[recovery] $1" >&2; exit 1; }
[[ $# == 1 && "$1" == /* && -d "$1" && ! -L "$1" ]] || fail 'Choose the absolute private backup directory.'
cd "$1"
for file in recovery.agekey recipient.txt; do
  [[ -s "$file" && -f "$file" && -O "$file" && ! -L "$file" ]] || fail 'Missing or unsafe key material.'
done
for item in . recovery.agekey; do
  [[ -O "$item" && "$(LC_ALL=C ls -ld "$item" | cut -c5-10)" == '------' ]] || fail 'Only your user should have access to the directory and original key.'
done
age-keygen -y recovery.agekey 2>/dev/null | cmp -s - recipient.txt || fail 'The recovery identity does not match the public recipient.'
output=recovery-key.age
[[ ! -e "$output" && ! -L "$output" ]] || fail 'A sealed key already exists. Verify it before making a replacement.'
[[ -t 0 && -t 1 ]] || fail 'Run this directly in a private terminal.'
work=$(mktemp -d .seal.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
echo 'Zagafy | Protect the staging recovery key'
echo 'Use a unique long passphrase that you can retrieve without this Mac or Google.'
echo 'Keep it separately on paper in a safe or in an independent password manager.'
echo 'Type it here and confirm. Characters stay hidden. Do not send it in chat.'
age -p -o "$work/key.age" recovery.agekey || fail 'Could not encrypt the key.'
echo 'Now re-enter the passphrase from your separate record to test it.'
age -d "$work/key.age" | cmp -s - recovery.agekey || fail 'The recovery test failed. Run again.'
ln "$work/key.age" "$output" || fail 'Could not publish the encrypted key safely.'
echo 'Verified. Your original key is unchanged. You may close this window.'
