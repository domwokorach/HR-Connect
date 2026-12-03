#!/usr/bin/env bash
set -euo pipefail
if ! command -v maestro >/dev/null 2>&1; then
  echo 'BLOCKED: Maestro CLI is not installed. Install it from https://docs.maestro.dev/getting-started/installing-maestro and retry.' >&2
  exit 2
fi
if [[ -z "${MAESTRO_APP_ID:-}" ]]; then
  echo 'BLOCKED: Set MAESTRO_APP_ID to the installed development build bundle/application identifier.' >&2
  exit 2
fi
maestro test -e APP_ID="$MAESTRO_APP_ID" maestro
