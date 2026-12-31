#!/usr/bin/env bash
# Napíše výsledek požadavku do issue a zavře ho. Důvod „not planned“ = něco se nepovedlo (web to ukáže).
set -eu
vysledek=${RUNNER_TEMP:?}/vysledek.md
[ -s "$vysledek" ] || echo "- ❌ Požadavek se nepovedlo zpracovat, zkuste to prosím znovu." > "$vysledek"
duvod=completed
if grep -q "❌" "$vysledek"; then duvod="not planned"; fi
gh issue comment "$CISLO" --body-file "$vysledek"
gh issue close "$CISLO" --reason "$duvod"
