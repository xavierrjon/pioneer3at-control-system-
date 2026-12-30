# Arquitetura

## Camadas

1. **Frontend (React + TypeScript + Vite + Tailwind CSS)**
   - `useRobotControl` mantém o WebSocket `/ws/control`, reconexão automática, envio de comandos de movimento a cada 50 ms enquanto um botão direcional está pressionado e envio imediato de `stop` ao soltar, perder foco, ocultar a aba ou desconectar.
   - `useUiSettings` persiste as preferências da interface no `localStorage`; `useCollisionAlert` avalia os 16 sonares com debounce de 2 amostras e aciona `CollisionAlert` quando o objeto mais próximo está abaixo do limiar configurado. `SettingsMenu` permite desativar os alertas ou ajustar a distância.
   - Componentes por área: `ConnectionStatus`, `MotorControls`, `SpeedSelector`, `DirectionControls` (inclui 360°), `BatteryStatus`, `TelemetryPanel`, `CollisionAlert`, `SettingsMenu`.
   - `start.sh` (na raiz e em `web-control/`) carrega ROS 2 + workspace, inicia backend e frontend em um único terminal, encerrando ambos no `Ctrl+C`, e imprime no terminal um QR Code com a URL da interface para abrir no celular. O IP local vem da rota padrão (ou de `PUBLIC_HOST`); `scripts/show_access_qr.py` desenha o QR e o link inclui `?pin=` por padrão (`QR_INCLUDE_PIN=0` omite).
   - `useRobotControl` lê `?pin=` uma vez ao abrir a página, remove o parâmetro da barra de endereço e conecta automaticamente; o PIN fica salvo apenas no `sessionStorage`.
   - O Vite faz proxy de `/api` e `/ws` para `127.0.0.1:8000`, permitindo acesso pelo celular na porta 5173 sem configuração de CORS.

2. **Backend (FastAPI + Python)**
   - `config.py`: limites, timeouts, porta serial, PIN e modo simulação via variáveis de ambiente.
   - `ros_bridge.py`: nó `rclpy` em thread própria. Publica `/cmd_vel` (`geometry_msgs/Twist`) e `/cmd_motor_state` (`p2os_msgs/MotorState`); assina `/motor_state`, `/battery_state`, `/odom`, `/sonar` e `/motor_stall`.
   - `driver_manager.py`: inicia `ros2 launch p2os_bringup p2os_driver_launch.py` em grupo de processos próprio, aguarda confirmação de telemetria e encerra de forma controlada (zero → motores desabilitados → confirmação → SIGINT/SIGTERM/SIGKILL).
   - `safety.py`: autoridade única para movimento. Valida limites, estados e locks; roda o loop de publicação a 10 Hz; implementa watchdog, parada de emergência e a máquina de estados do giro de 360°.
   - `auth.py`: PIN via `X-Control-Pin` (HTTP) e `?pin=` (WebSocket), comparado com `secrets.compare_digest`.
   - `websocket/control.py`: telemetria a 5 Hz + comandos; um operador ativo por vez, demais clientes recebem telemetria somente leitura.

3. **ROS 2 / P2OS**
   - Driver `p2os_driver` (workspace `ros2_ws`), com `/pose` remapeado para `/odom` pelo launch `p2os_bringup`.
   - `cmd_vel_timeout=0.2` no driver permanece ativo como watchdog independente.

## Giro de 360°

O botão **Girar 360°** envia `{"type":"spin_360","direction":"left"|"right","angular_speed":...}`.
O backend:

- exige driver conectado, motores habilitados, sem e-stop/watchdog e odometria disponível;
- integra `∫ angular.z · dt` a partir de `/odom.twist.twist.angular.z` (taxa medida pelos encoders) entre amostras consecutivas, acumulando o giro no sentido escolhido. Isso é necessário porque neste Pioneer o yaw de `pose.pose.orientation` permanece em 0 mesmo durante a rotação, enquanto `twist.angular.z` reporta a rotação real (~0,185 rad/s);
- publica `angular.z = ±angular_speed` a 10 Hz até acumular ≥ 2π (tolerância de 0,10 rad) e então publica zero;
- aborta com velocidade zero se a odometria ficar desatualizada por mais de `SPIN_ODOM_TIMEOUT`, se nenhuma rotação for medida por mais de `SPIN_STALL_TIMEOUT`, se o operador desconectar, pressionar Parar/Emergência ou se os motores forem desabilitados;
- reporta progresso (`0..1`) e resultado em `status.spin`.

A precisão depende da odometria por encoders do Pioneer; após o giro completo o robô pode ficar com pequeno desvio angular.

## Modo simulação

`PIONEER_SIMULATION=1` substitui apenas `ros_bridge.py` por `SimulatedRosBridge`, com cinemática diferencial simples, bateria e sonares sintéticos. Todo o restante (API, autenticação, validação, watchdog, e-stop, giro 360°) executa exatamente o mesmo código. O modo é sinalizado na API, no WebSocket e na interface.
