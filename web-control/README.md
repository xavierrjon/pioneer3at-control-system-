# Pioneer 3-AT Web Control

Interface web para teleoperação do **Pioneer 3-AT** via ROS 2 / P2OS, com backend FastAPI e frontend React + TypeScript.

**Fluxo:** Smartphone → Wi-Fi → FastAPI/WebSocket → ROS 2 (`/cmd_vel`, `/cmd_motor_state`) → `p2os_driver` → Serial USB → Pioneer 3-AT.

## Estrutura

```text
start.sh                            # atalho na raiz (executa web-control/start.sh)
web-control/
├── start.sh                        # sobe backend + frontend + imprime QR Code de acesso
├── scripts/
│   └── show_access_qr.py           # desenha o QR Code no terminal
├── backend/
│   ├── app/
│   │   ├── main.py                 # FastAPI, lifespan, loop de controle 10 Hz
│   │   ├── config.py               # configuração por variáveis de ambiente
│   │   ├── state.py                # snapshot de telemetria
│   │   ├── ros_bridge.py           # rclpy (real) e bridge simulada (opt-in)
│   │   ├── driver_manager.py       # ciclo de vida do p2os_driver
│   │   ├── safety.py               # validação, watchdog, e-stop, giro 360°
│   │   ├── auth.py                 # autenticação por PIN
│   │   ├── api/                    # driver, motors, control, telemetry
│   │   └── websocket/control.py    # /ws/control
│   ├── tests/
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/components/
│   ├── src/hooks/useRobotControl.ts
│   ├── src/services/api.ts
│   └── src/types/robot.ts
└── docs/
```

## Preparação do ambiente

### 1. ROS 2 (zsh, Fedora)

```bash
source /opt/ros/lyrical/setup.zsh
source ~/Projetos/pioneer3-lab/ros2_ws/install/setup.zsh
echo $ROS_DISTRO   # lyrical
```

Verifique o adaptador serial:

```bash
ls -l /dev/serial/by-id/
# usb-1a86_USB2.0-Ser_-if00-port0 -> ../../ttyUSB0
```

### 2. Backend

Use o Python compatível com o ROS 2 (o mesmo que fornece `rclpy`):

```bash
cd ~/Projetos/pioneer3-lab/web-control/backend
python3 -m venv --system-site-packages .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Opcionalmente copie `.env.example` para `.env` e carregue com `set -a; source .env; set +a`.

### 3. Frontend

```bash
cd ~/Projetos/pioneer3-lab/web-control/frontend
npm install
```

## Execução (um único terminal)

A partir da raiz do repositório (ou de `web-control/`):

```bash
cd ~/Projetos/pioneer3-lab
CONTROL_PIN=3312 ./start.sh
```

O script carrega automaticamente o ambiente ROS 2 e o workspace, lê `web-control/backend/.env` se existir, e inicia **backend + frontend juntos**. `Ctrl+C` encerra os dois processos.

- Portas: backend `8000`, frontend `5173` (Vite faz proxy de `/api` e `/ws`; a porta 5173 é obrigatória para não gerar um QR Code apontando para a porta errada).
- PIN padrão: `1234` (defina `CONTROL_PIN` ou `CONTROL_PIN=3312` no comando / no `.env`).
- **QR Code no terminal:** a cada execução o script detecta o IP da rede local e imprime um QR Code para abrir a interface no celular (mesma Wi-Fi).
  - Por padrão, o QR **não** inclui o PIN (mais seguro em rede compartilhada). Para auto-preenchimento em rede confiável: `QR_INCLUDE_PIN=1 ./start.sh`.
  - O PIN não é exibido no terminal por padrão; use `SHOW_CONTROL_PIN=1` apenas quando necessário.
  - Se a detecção automática escolher o IP errado (VPN, várias redes), fixe o IP: `PUBLIC_HOST=192.168.0.10 ./start.sh`.
  - O QR é desenhado com cores ANSI explícitas (módulos escuros em fundo claro), funcionando em terminais claros ou escuros. Em execuções sem terminal interativo (logs), imprime uma versão em blocos simples e o link.

Para rodar separadamente (opcional):

```bash
# Terminal A
cd ~/Projetos/pioneer3-lab/web-control/backend && source .venv/bin/activate
uvicorn app.main:app --host 0.0.0.0 --port 8000

# Terminal B
cd ~/Projetos/pioneer3-lab/web-control/frontend && npm run dev -- --host 0.0.0.0
```

Alternativamente, rode `npm run build` e acesse `http://<IP>:8000` diretamente: o backend serve `frontend/dist` quando existe.

### Modo simulação (sem robô)

Para testar a interface, o WebSocket e a lógica de segurança sem enviar comandos ao Pioneer:

```bash
PIONEER_SIMULATION=1 ./start.sh
```

A interface exibe o selo **SIMULAÇÃO** e o driver nunca abre a porta serial. **Nunca** use simulação para operar o robô real.

## Operação

1. Conectar ao backend (PIN). Por padrão o QR Code abre a interface e você informa o PIN manualmente; em rede confiável é possível usar `QR_INCLUDE_PIN=1` para pré-preencher.
2. **Ligar Driver** → inicia `ros2 launch p2os_bringup p2os_driver_launch.py` com `port:=<serial>` e `use_sonar:=True`. O driver **não** habilita os motores automaticamente.
3. Aguardar "Pioneer: Conectado" (confirmado por telemetria ROS 2).
4. **Habilitar** motores (confirmação em `/motor_state`).
5. Ajustar velocidades linear e angular (padrão `0,15 m/s` e `0,40 rad/s`; limites `0,40 m/s` e `0,80 rad/s`, configuráveis por `MAX_LINEAR_SPEED` / `MAX_ANGULAR_SPEED`, limitados ao teto do driver).
6. Pressionar e segurar **Frente / Ré / Esquerda / Direita**; ao soltar, velocidade zero é enviada.
   - **Alerta de colisão**: quando um sonar detecta objeto a ≤ 40 cm (padrão), aparece o aviso **⚠ RISCO DE COLISÃO** com a distância e o sensor. É apenas visual (não interrompe o movimento) e pode ser desativado ou ajustado em **⚙ Configurações** no topo da tela; a preferência fica salva no navegador.
7. **Girar 360°**: botão dedicado com escolha de sentido (esquerda/direita). O backend integra a velocidade angular medida em `/odom` (`twist.twist.angular.z`, derivada dos encoders) até completar 2π e então publica velocidade zero; o progresso aparece na interface. Pressione **Parar** ou **Parada de Emergência** para cancelar a qualquer momento.
8. **Parar** ou **PARADA DE EMERGÊNCIA** (emergência trava novos comandos e desabilita os motores; exige liberação explícita).
9. **Desabilitar** motores e **Desligar Driver** (só conclui após confirmar motores desabilitados).

## Endpoints

| Método | Endpoint | Função |
|---|---|---|
| GET | `/api/health` | Healthcheck sem autenticação |
| GET | `/api/status` | Estado geral |
| GET | `/api/telemetry` | Última telemetria |
| POST | `/api/driver/start` | Iniciar `p2os_driver` |
| POST | `/api/driver/stop` | Parada segura + encerrar driver |
| POST | `/api/motors/enable` | `state: 1` em `/cmd_motor_state` |
| POST | `/api/motors/disable` | `state: 0` em `/cmd_motor_state` |
| POST | `/api/control/stop` | Zerar velocidades / cancelar giro |
| POST | `/api/control/estop` | Parada de emergência travada |
| POST | `/api/control/reset-estop` | Liberar travamento de emergência |
| POST | `/api/control/resume` | Liberar travamento do watchdog |
| POST | `/api/control/spin-360` | Iniciar giro de 360° |
| WS | `/ws/control?pin=<PIN>` | Comandos de movimento + telemetria (5 Hz) |

Todas as rotas `/api/*` (exceto `/api/health`) exigem o cabeçalho `X-Control-Pin`.

### Mensagens WebSocket

Enviar:

```json
{"type": "movement", "direction": "forward", "linear_speed": 0.15, "angular_speed": 0.4}
{"type": "stop"}
{"type": "spin_360", "direction": "left", "angular_speed": 0.4}
{"type": "estop"}
{"type": "reset_estop"}
{"type": "resume"}
{"type": "ping"}
```

Receber: `telemetry` (status + bateria + odometria + sonares + travamentos), `connected`, `ack`, `error`, `pong`.

## Telemetria e qualidade dos dados

- **Frescor por tópico**: cada grupo (`/odom`, `/battery_state`, `/sonar`, `/motor_state`, `/motor_stall`) recebe timestamp de recebimento e é classificado como `fresh`, `stale`, `unavailable` ou `invalid`, com `age_ms`. Os limites são configuráveis em `.env` (`ODOM_TIMEOUT=0.6`, `BATTERY_TIMEOUT=1.5`, `SONAR_TIMEOUT=1.5`, `MOTOR_TIMEOUT=1.5`, `STALL_TIMEOUT=1.5`).
- **Bateria qualitativa**: a interface mostra a tensão do conjunto (resolução real de 0,1 V no ARCOS) e um nível qualitativo — **BAIXA**, **MÉDIA** ou **BEM CARREGADA** — sem inventar porcentagem ou química. Padrões: `BATTERY_LOW_VOLTAGE=11.8`, `BATTERY_HIGH_VOLTAGE=12.5`, `BATTERY_HYSTERESIS=0.2`, `BATTERY_RECOVERY_HOLD_S=3.0`, faixa plausível `BATTERY_PLAUSIBLE_MIN_V=9.0` a `BATTERY_PLAUSIBLE_MAX_V=15.0`. Quedas para baixa são imediatas; subidas exigem leitura sustentada. Leituras fora da faixa ou inválidas não são classificadas.
- **Sonares**: os 16 canais são exibidos no layout físico (frente 0–7 e traseira 15–8, ambos da esquerda para a direita) e distinguem leitura válida, sem eco (`5,0 m`), sem leitura, inválida, desatualizada e indisponível. O alerta de colisão ignora dados antigos, inválidos ou sem leitura.
- **Orientação**: se o yaw medido em `/odom` ficar estático durante uma rotação, a interface marca a orientação como não confiável e exibe uma estimativa integrada de `angular.z`, explicitamente rotulada como **estimada**.
- **Segurança**: decisões de movimento e a confirmação de habilitação/desabilitação de motores usam apenas leituras frescas de `/motor_state`; odometria inválida ou desatualizada bloqueia o início do giro 360°.

## Segurança

- Limites de velocidade validados **no backend** (padrão 0,40 m/s e 0,80 rad/s; teto do driver P2OS: 0,5 m/s e 1,7453 rad/s).
- Publicação a 10 Hz; watchdog de comando de 200 ms (configurável).
- Perda de conexão WebSocket ou timeout de comando → velocidade zero e bloqueio até `resume` explícito.
- Botão de emergência trava comandos, publica zero e desabilita os motores; requer `reset_estop` + nova habilitação dos motores. **E-stop de software NÃO substitui o e-stop físico do Pioneer.**
- Watchdog do driver P2OS (`cmd_vel_timeout=0.2`) permanece ativo como segunda camada.
- Giro 360° aborta automaticamente se a odometria ficar desatualizada ou se nenhuma rotação for medida por mais de `SPIN_STALL_TIMEOUT` (padrão 3 s).
- WebSocket com PIN inválido é encerrado com código `1008` (`PIN inválido`), sem loop de reconexão; tentativas repetidas recebem rate limit por IP; quedas temporárias usam backoff exponencial e exigem `Retomar controle` após a reconexão.
- Apenas um operador WebSocket ativo por vez; desconexão não promove controle automaticamente (handover explícito por "Assumir controle"). Ações HTTP sensíveis são bloqueadas quando há operador WS ativo.
- Alerta de risco de colisão por sonar é **informativo** (pode ser desativado em Configurações); a parada automática continua sendo responsabilidade do operador ou da parada de emergência.
- PIN obrigatório por padrão; não exponha o servidor à internet.

Veja `docs/architecture.md` e `docs/safety.md` para detalhes.

## Testes

```bash
source /opt/ros/lyrical/setup.zsh
source ~/Projetos/pioneer3-lab/ros2_ws/install/setup.zsh
cd ~/Projetos/pioneer3-lab/web-control/backend
.venv/bin/python -m pytest -q
```

```bash
cd ~/Projetos/pioneer3-lab/web-control/frontend
npm run build
```
