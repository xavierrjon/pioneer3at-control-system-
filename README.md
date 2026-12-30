# Pioneer 3-AT Lab

Laboratório de controle do robô **Pioneer 3-AT**: workspace ROS 2 com o driver P2OS e interface web de teleoperação acessada pelo celular via QR Code.

## Estrutura

```text
pioneer3-lab/
├── start.sh                  # atalho na raiz: executa web-control/start.sh
├── web-control/              # aplicação web (FastAPI + React/Vite)
│   ├── backend/              # API, WebSocket, segurança e ponte ROS 2
│   ├── frontend/             # interface de teleoperação
│   ├── scripts/              # QR Code de acesso no terminal
│   ├── docs/                 # arquitetura, segurança e calibração
│   ├── start.sh              # sobe backend + frontend + imprime o QR Code
│   └── README.md             # documentação completa da aplicação
├── ros2_ws/                  # workspace ROS 2 (P2OS + kdl_parser)
│   ├── src/p2os2/            # clone local do driver P2OS2 (git próprio)
│   ├── src/kdl_parser/       # clone local do kdl_parser (git próprio)
│   └── colcon.meta           # configuração do build
├── docs/
│   └── RELATORIO_PREPARACAO_AMBIENTE_ROS2.md
└── archive/
    └── backup_pre_correcoes_20261217/
```

- `web-control/` é autossuficiente: código, dependências, scripts e documentação da interface.
- `ros2_ws/` é o workspace ROS 2. As pastas `build/`, `install/` e `log/` são geradas pelo `colcon` e não são versionadas.
- `docs/` guarda documentação geral do laboratório; a documentação específica da aplicação fica em `web-control/docs/`.
- `archive/` preserva o backup original dos pacotes P2OS feito antes das correções do ambiente ROS 2.

> **Sobre o workspace ROS no Git:** `ros2_ws/src/p2os2` e `ros2_ws/src/kdl_parser` são clones de repositórios upstream com `.git` próprio, e `p2os2` contém alterações locais. Por isso eles não são versionados neste repositório raiz. Para levar o workspace ao GitHub, é preciso decidir entre submódulos ou incorporar o código como um monorepo (veja a seção [Versionamento](#versionamento)).

## Execução rápida

A partir da raiz do repositório:

```bash
./start.sh
```

O script carrega o ROS 2 e o workspace, inicia **backend + frontend** no mesmo terminal, lê `web-control/backend/.env` (inclusive `CONTROL_PIN`) e imprime um **QR Code** com o IP da rede local. No celular, conectado à mesma Wi-Fi, basta escanear o QR Code: o PIN vai no link e a interface conecta automaticamente.

- O PIN é removido da barra de endereço após a leitura e salvo apenas na sessão do navegador.
- Se a detecção automática escolher o IP errado (VPN, várias interfaces): `PUBLIC_HOST=192.168.0.10 ./start.sh`.
- Para gerar o QR sem o PIN no link: `QR_INCLUDE_PIN=0 ./start.sh`.
- Portas: backend `8000`, frontend `5173` (o Vite faz proxy de `/api` e `/ws`).
- `Ctrl+C` encerra backend e frontend.

### Modo simulação (sem o robô)

```bash
PIONEER_SIMULATION=1 ./start.sh
```

A interface mostra o selo **SIMULAÇÃO** e o driver nunca abre a porta serial. **Nunca** use simulação para operar o robô real.

### Preparação do ambiente

A configuração detalhada de ROS 2, backend (`.venv`), frontend (`npm install`) e `.env` está em [`web-control/README.md`](web-control/README.md). O histórico de preparação e correção do ambiente ROS 2 Lyrical está em [`docs/RELATORIO_PREPARACAO_AMBIENTE_ROS2.md`](docs/RELATORIO_PREPARACAO_AMBIENTE_ROS2.md).

## Documentação

- [`web-control/README.md`](web-control/README.md): operação, endpoints, testes e segurança.
- [`web-control/docs/architecture.md`](web-control/docs/architecture.md): camadas da aplicação e fluxo de controle.
- [`web-control/docs/safety.md`](web-control/docs/safety.md): watchdog, parada de emergência, giro 360° e limites.
- [`web-control/docs/calibration.md`](web-control/docs/calibration.md): calibração do giro de 360° no robô real.
- [`docs/RELATORIO_PREPARACAO_AMBIENTE_ROS2.md`](docs/RELATORIO_PREPARACAO_AMBIENTE_ROS2.md): preparação do ambiente ROS 2 e correções nos pacotes P2OS.

## Versionamento

O repositório raiz usa `.gitignore` para não versionar dependências, builds, segredos locais e clones Git incorporados:

- não versionados: `web-control/backend/.venv/`, `web-control/backend/.env`, `web-control/frontend/node_modules/`, `web-control/frontend/dist/`, `ros2_ws/build/`, `ros2_ws/install/`, `ros2_ws/log/`, `ros2_ws/src/p2os2/`, `ros2_ws/src/kdl_parser/`;
- versionados: `start.sh`, `web-control/` (código, docs, scripts, `requirements.txt`, `.env.example`, `package.json`), `docs/`, `archive/`, `ros2_ws/colcon.meta` e este README.

Depois de clonar o repositório em outra máquina, recrie o ambiente conforme o `web-control/README.md` e os clones ROS 2 conforme o relatório em `docs/`. Para publicar o workspace ROS junto no GitHub, os clones `p2os2` e `kdl_parser` precisam virar submódulos (com as alterações locais commitadas e enviadas a um fork) ou ser incorporados ao repositório raiz.

## Segurança

- O PIN é obrigatório por padrão e não deve ser exposto à internet; use o servidor apenas em rede local confiável.
- Antes de movimentar o robô real, confirme driver conectado, motores habilitados e telemetria fresca na interface.
- Em emergência, use **PARADA DE EMERGÊNCIA**; solte os botões de movimento para enviar velocidade zero.
