#!/usr/bin/env bash
# Atalho na raiz do repositório: executa web-control/start.sh
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/web-control/start.sh" "$@"
