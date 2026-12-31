#!/usr/bin/env bash
# Spustí příkaz, který mění data/katalog.xlsx, a výsledek uloží do repozitáře.
# Když mezitím zapsal někdo jiný, začne znovu nad jeho verzí (dva Excely sloučit nejde).
# Použití: bash scripts/zapsat.sh "Popis změny" příkaz [argumenty…]
set -u
popis=$1; shift
vetev=${GITHUB_REF_NAME:?}
git config user.name "github-actions[bot]"
git config user.email "41898699+github-actions[bot]@users.noreply.github.com"
for pokus in 1 2 3 4 5 6 7 8; do
  git fetch -q origin "$vetev" && git reset -q --hard FETCH_HEAD || exit 1
  "$@" || exit $?
  git add data/katalog.xlsx
  git diff --cached --quiet && exit 0
  git commit -q -m "$popis"
  git push -q origin "HEAD:$vetev" && exit 0
  echo "Katalog mezitím změnil jiný požadavek, zkouším znovu ($pokus)"
  sleep $((RANDOM % 5 + 1))
done
rm -f "${RUNNER_TEMP:-/tmp}/vysledek.md" # nic se neuložilo, výsledek posledního pokusu neplatí
exit 1
