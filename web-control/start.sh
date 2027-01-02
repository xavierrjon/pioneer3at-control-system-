#!/usr/bin/env bash
# Sobe backend (FastAPI + ROS 2) e frontend (Vite) em um único terminal.
# Ctrl+C encerra os dois processos com segurança.
# ROS setup.bash references unbound variables, so nounset (-u) is intentionally off.
set -eo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(dirname "$ROOT_DIR")"

if [ -f "$ROOT_DIR/backend/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/backend/.env"
  set +a
fi

# Carrega ROS 2 ( bash ) e o workspace com p2os_driver / p2os_msgs.
if [ -n "${ROS_DISTRO:-}" ] && [ -f "/opt/ros/${ROS_DISTRO}/setup.bash" ]; then
  # shellcheck disable=SC1091
  source "/opt/ros/${ROS_DISTRO}/setup.bash"
elif [ -f /opt/ros/lyrical/setup.bash ]; then
  # shellcheck disable=SC1091
  source /opt/ros/lyrical/setup.bash
fi
if [ -f "$REPO_DIR/ros2_ws/install/setup.bash" ]; then
  # shellcheck disable=SC1091
  source "$REPO_DIR/ros2_ws/install/setup.bash"
fi

VENV="$ROOT_DIR/backend/.venv"
VITE="$ROOT_DIR/frontend/node_modules/.bin/vite"

if [ ! -x "$VENV/bin/uvicorn" ]; then
  echo "Erro: backend/.venv não encontrado. Crie-o conforme o README (python3 -m venv --system-site-packages .venv)." >&2
  exit 1
fi
if [ ! -x "$VITE" ]; then
  echo "Erro: frontend/node_modules não encontrado. Rode 'npm install' em web-control/frontend." >&2
  exit 1
fi

# IP que o celular usa para chegar ao notebook (mesma rede Wi-Fi).
# PUBLIC_HOST permite fixar manualmente (ex.: PUBLIC_HOST=192.168.0.10).
detect_lan_ip() {
  local detected=""
  if [ -n "${PUBLIC_HOST:-}" ]; then
    printf '%s\n' "$PUBLIC_HOST"
    return 0
  fi
  if command -v ip >/dev/null 2>&1; then
    detected="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") {print $(i + 1); exit}}' || true)"
  fi
  if [ -z "$detected" ] && command -v hostname >/dev/null 2>&1; then
    detected="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  fi
  if [ -z "$detected" ] && command -v ip >/dev/null 2>&1; then
    detected="$(ip -4 -o addr show scope global 2>/dev/null | awk '$2 !~ /^(lo|docker|br-|veth|virbr|podman|tun|wg|tailscale)/ {split($4, a, "/"); print a[1]; exit}' || true)"
  fi
  printf '%s\n' "$detected"
}
LAN_IP="$(detect_lan_ip)"

BACKEND_PID=""
FRONTEND_PID=""
cleanup() {
  trap - INT TERM EXIT
  echo ""
  echo "Encerrando backend e frontend..."
  [ -n "$BACKEND_PID" ] && kill "$BACKEND_PID" 2>/dev/null || true
  [ -n "$FRONTEND_PID" ] && kill "$FRONTEND_PID" 2>/dev/null || true
  [ -n "$BACKEND_PID" ] && wait "$BACKEND_PID" 2>/dev/null || true
  [ -n "$FRONTEND_PID" ] && wait "$FRONTEND_PID" 2>/dev/null || true
}
trap cleanup INT TERM EXIT

(
  cd "$ROOT_DIR/backend"
  exec "$VENV/bin/uvicorn" app.main:app --host 0.0.0.0 --port 8000
) &
BACKEND_PID=$!

(
  cd "$ROOT_DIR/frontend"
  exec "$VITE" --host 0.0.0.0 --port 5173 --strictPort
) &
FRONTEND_PID=$!

echo "Pioneer 3-AT Web Control rodando:"
echo "  Backend:  http://localhost:8000  (ROS_DISTRO=${ROS_DISTRO:-não carregado})"
echo "  Frontend: http://localhost:5173"
if [ "${SHOW_CONTROL_PIN:-0}" = "1" ]; then
  echo "  PIN: ${CONTROL_PIN:-1234}  |  Ctrl+C encerra os dois"
else
  echo "  PIN: configurado (use SHOW_CONTROL_PIN=1 para exibir)  |  Ctrl+C encerra os dois"
fi
echo "  Simulação: PIONEER_SIMULATION=1 ./start.sh"
echo ""

if [ -n "$LAN_IP" ]; then
  FRONTEND_URL="http://${LAN_IP}:5173"
  # Por padrão o QR Code NÃO inclui o PIN (mais seguro em redes compartilhadas).
  # Use QR_INCLUDE_PIN=1 para incluir ?pin=... e conectar automaticamente.
  if [ "${QR_INCLUDE_PIN:-0}" = "1" ]; then
    "$VENV/bin/python" "$ROOT_DIR/scripts/show_access_qr.py" "$FRONTEND_URL" --pin "${CONTROL_PIN:-}" || true
  else
    "$VENV/bin/python" "$ROOT_DIR/scripts/show_access_qr.py" "$FRONTEND_URL" || true
  fi
else
  echo "  Não foi possível detectar o IP da rede local para gerar o QR Code."
  echo "  Defina PUBLIC_HOST=<IP_DO_NOTEBOOK> ao rodar (ou veja o IP com 'hostname -I')."
fi

# Encerra tudo se qualquer um dos dois processos cair.
wait -n "$BACKEND_PID" "$FRONTEND_PID" || true
