# Pioneer 3-AT Control System

Sistema de controle e teleoperação para o robô **Pioneer 3-AT**: workspace ROS 2 com o driver P2OS e interface web acessada pelo celular via QR Code.

## Demonstração

<p align="center">
  <img src="web-control/frontend/assets/overview.png" alt="Visão geral da estação de controle do Pioneer 3-AT" width="100%" />
</p>

<p align="center">
  <img src="web-control/frontend/assets/telemetria.png" alt="Painel de telemetria e sonares do Pioneer 3-AT" width="100%" />
</p>

## Estrutura

```text
pioneer3at-control-system/
├── start.sh                  # atalho na raiz: executa web-control/start.sh
├── web-control/              # aplicação web (FastAPI + React/Vite)
│   ├── backend/              # API, WebSocket, segurança e ponte ROS 2
│   ├── frontend/             # interface de teleoperação
│   ├── scripts/              # QR Code de acesso no terminal
│   ├── docs/                 # arquitetura, segurança e calibração
│   ├── start.sh              # sobe backend + frontend + imprime o QR Code
│   └── README.md             # documentação completa da aplicação
└── ros2_ws/                  # workspace ROS 2 (P2OS + kdl_parser)
    ├── src/p2os2/            # driver P2OS2 e pacotes ROS 2
    ├── src/kdl_parser/       # dependência de cinemática
    ├── docs/
    │   └── RELATORIO_PREPARACAO_AMBIENTE_ROS2.md
    └── colcon.meta           # configuração do build
```

A raiz divide o projeto em duas camadas com responsabilidades distintas: o **workspace ROS 2** cuida da comunicação com o robô e a **aplicação web** cuida da interface e da lógica de operação.

## Diretórios principais

### `ros2_ws/` — workspace ROS 2 (camada do robô)

**Função:** reunir, compilar e executar os pacotes ROS 2 que conversam diretamente com o Pioneer 3-AT. É a fonte do driver P2OS e das mensagens/tópicos ROS usados pelo restante do sistema.

- `src/p2os2/`: código do driver P2OS2, com os pacotes `p2os_bringup` (launch files, incluindo `p2os_driver_launch.py`), `p2os_driver` (driver e protocolo SIP/ARCOS), `p2os_msgs` (mensagens como `MotorState`, `SonarArray` e `BatteryState`), `p2os_launch`, `p2os_teleop`, `p2os_urdf` e `p2os_doc`. Inclui as adaptações para ROS 2 Lyrical e as correções de reconexão/parâmetros do driver.
- `src/kdl_parser/`: dependência de cinemática usada pelos pacotes do workspace.
- `docs/RELATORIO_PREPARACAO_AMBIENTE_ROS2.md`: preparação do ambiente Lyrical, correções aplicadas aos pacotes e validações realizadas.
- `colcon.meta`: configuração do build (desativa testes/lint do `kdl_parser`).
- `build/`, `install/` e `log/`: gerados pelo `colcon` e recriados a cada compilação.

**O que não fica aqui:** a lógica da interface web, autenticação, WebSocket, QR Code e regras de segurança da teleoperação. O workspace apenas expõe tópicos ROS 2 (`/cmd_vel`, `/cmd_motor_state`, `/motor_state`, `/odom`, `/sonar`, `/battery_state`, `/motor_stall` etc.) e inicia o `p2os_driver`.

### `web-control/` — aplicação web (camada do operador)

**Função:** fornecer a interface de teleoperação no navegador/celular e o backend que valida comandos, aplica as regras de segurança e faz a ponte entre o navegador e o ROS 2.

- `backend/`: API FastAPI, WebSocket `/ws/control`, autenticação por PIN, loop de publicação a 10 Hz, watchdog, parada de emergência, giro 360°, telemetria e ponte `rclpy` (real ou simulada). Também guarda `requirements.txt`, `.env.example`, o `.env` local (PIN e calibração) e `scripts/calibrate_spin.py`.
- `frontend/`: interface React + TypeScript + Vite com botões de movimento, controle de velocidades, giro 360°, painel de telemetria, sonares, bateria, alertas de colisão e tela de conexão por PIN.
- `start.sh`: sobe backend e frontend juntos, carrega o ambiente ROS 2/workspace e imprime o QR Code de acesso; o `start.sh` da raiz é apenas um atalho para este script.
- `scripts/show_access_qr.py`: desenha o QR Code no terminal com o IP local e o link de acesso.
- `docs/`: documentação específica da aplicação (`architecture.md`, `safety.md` e `calibration.md`).
- `README.md`: guia completo de preparação, execução, operação, endpoints e testes.

**O que não fica aqui:** o código do driver P2OS, mensagens ROS ou configuração de compilação do workspace. O backend não fala com a serial do robô diretamente: ele publica/assina tópicos ROS 2 e delega o acesso ao hardware ao `p2os_driver` iniciado a partir de `ros2_ws/`.

### Como as duas camadas se conectam

```text
Celular (navegador)
   │  Wi-Fi + PIN + QR Code
   ▼
web-control/frontend  ──HTTP/WebSocket──▶  web-control/backend
                                                │  tópicos ROS 2 (rclpy)
                                                ▼
                                     ros2_ws (p2os_driver)
                                                │  serial USB
                                                ▼
                                         Pioneer 3-AT
```

A telemetria percorre o caminho inverso: robô → `p2os_driver` (`ros2_ws`) → tópicos ROS 2 → backend (`web-control`) → WebSocket → interface no celular. Por isso `start.sh` carrega o `setup.bash` do ROS 2 e do `ros2_ws` antes de iniciar o backend: sem o workspace instalado, o backend não encontra `p2os_msgs` nem consegue iniciar o driver.

## Execução rápida

A partir da raiz do repositório:

```bash
./start.sh
```

O script carrega o ROS 2 e o workspace, inicia **backend + frontend** no mesmo terminal, lê `web-control/backend/.env` (inclusive `CONTROL_PIN`) e imprime um **QR Code** com o IP da rede local. No celular, conectado à mesma Wi-Fi, escaneie o QR Code e informe o PIN.

- Por padrão, o QR **não** inclui o PIN (mais seguro em rede compartilhada). Para auto-preenchimento em rede confiável: `QR_INCLUDE_PIN=1 ./start.sh`.
- O PIN não é exibido no terminal por padrão; use `SHOW_CONTROL_PIN=1` apenas quando necessário.
- Se a detecção automática escolher o IP errado (VPN, várias interfaces): `PUBLIC_HOST=192.168.0.10 ./start.sh`.
- Portas: backend `8000`, frontend `5173` (o Vite faz proxy de `/api` e `/ws`).
- `Ctrl+C` encerra backend e frontend.

### Modo simulação (sem o robô)

```bash
PIONEER_SIMULATION=1 ./start.sh
```

A interface mostra o selo **SIMULAÇÃO** e o driver nunca abre a porta serial. **Nunca** use simulação para operar o robô real.

### Preparação do ambiente

A configuração detalhada de ROS 2, backend (`.venv`), frontend (`npm install`) e `.env` está em [`web-control/README.md`](web-control/README.md). A preparação do ambiente ROS 2 Lyrical e a compilação do workspace estão descritas em [`ros2_ws/docs/RELATORIO_PREPARACAO_AMBIENTE_ROS2.md`](ros2_ws/docs/RELATORIO_PREPARACAO_AMBIENTE_ROS2.md).

## Documentação

- [`web-control/README.md`](web-control/README.md): operação, endpoints, testes e segurança.
- [`web-control/docs/architecture.md`](web-control/docs/architecture.md): camadas da aplicação e fluxo de controle.
- [`web-control/docs/safety.md`](web-control/docs/safety.md): watchdog, parada de emergência, giro 360° e limites.
- [`web-control/docs/calibration.md`](web-control/docs/calibration.md): calibração do giro de 360° no robô real.
- [`ros2_ws/docs/RELATORIO_PREPARACAO_AMBIENTE_ROS2.md`](ros2_ws/docs/RELATORIO_PREPARACAO_AMBIENTE_ROS2.md): preparação do ambiente ROS 2 e correções nos pacotes P2OS.

## Segurança

- O PIN é obrigatório por padrão e não deve ser exposto à internet; use o servidor apenas em rede local confiável.
- Antes de movimentar o robô real, confirme driver conectado, motores habilitados e telemetria fresca na interface.
- Em emergência, use **PARADA DE EMERGÊNCIA**; solte os botões de movimento para enviar velocidade zero.
