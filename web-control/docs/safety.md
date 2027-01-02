# Segurança

## Condições para movimento

Todas devem ser verdadeiras a cada ciclo de publicação (10 Hz):

- driver em estado `connected` e telemetria recente do Pioneer (`TELEMETRY_TIMEOUT`, padrão 2 s);
- `/motor_state` fresco (`MOTOR_TIMEOUT`, padrão 1,5 s), sem valor inválido, confirmando motores habilitados;
- parada de emergência **não** travada;
- watchdog **não** travado;
- comando válido, com velocidades dentro dos limites do backend.

Caso qualquer condição falhe, o backend publica `linear.x = 0, angular.z = 0` e cancela comandos/giro ativos.

## Watchdog de comando

- Botões direcionais funcionam por pressão contínua: o frontend reenvia o comando a cada 50 ms e envia `stop` ao soltar.
- Se nenhum comando chegar por mais de `COMMAND_TIMEOUT` (padrão 200 ms), o backend publica velocidade zero, limpa o comando ativo e **trava** novos comandos (`watchdog_locked = true`).
- Perda da conexão WebSocket também publica zero e trava o controle.
- A retomada exige uma ação explícita do operador (`resume` via botão "Retomar controle" ou `POST /api/control/resume`), com driver conectado e sem e-stop ativo.
- O watchdog de 0,2 s do `p2os_driver` (`cmd_vel_timeout`) atua como segunda camada caso o backend falhe.

## Parada de emergência

`estop` (botão fixo vermelho ou `POST /api/control/estop`):

1. cancela comando direcional e giro 360° ativos;
2. publica velocidade zero em `/cmd_vel`;
3. publica `state: 0` em `/cmd_motor_state`;
4. trava novos comandos de movimento e a habilitação de motores até `reset_estop`;
5. após `reset_estop`, os motores continuam desabilitados e precisam ser habilitados explicitamente.

**A parada por software NÃO substitui o interruptor físico de emergência do Pioneer.** Em risco real, use primeiro o e-stop físico/dispositivo de corte de energia. A parada por software depende de backend, ROS 2, driver e link serial ativos.

## Controle ativo (handover)

- Apenas um cliente WebSocket recebe controle ativo por vez.
- Quando o operador ativo desconecta, o backend zera movimento, trava watchdog e **não promove automaticamente** outro cliente.
- Um cliente em leitura pode assumir o controle explicitamente (`claim_control`) somente quando não há operador ativo.
- Ações HTTP sensíveis (`resume`, `reset_estop`, `spin_360`) são bloqueadas quando há operador WebSocket ativo, para evitar conflito. `stop` e `estop` permanecem permitidos por segurança.

## Alerta de colisão (informativo)

O frontend monitora os 16 canais de sonar da telemetria e exibe **⚠ RISCO DE COLISÃO** somente quando o grupo está fresco e há leituras válidas (ignorando `5,0 m`, sem eco, dados inválidos, sem leitura ou desatualizados). O aviso é acionado quando a leitura mais próxima fica abaixo do limiar padrão de `0,40 m` por duas amostras consecutivas (~400 ms); se a telemetria parar de chegar, o alerta é limpo ao expirar o timeout de sonar. O aviso mostra a distância em cm e o índice do sensor, e destaca as barras correspondentes em Telemetria.

É **apenas um alerta visual**: não altera comandos nem bloqueia o movimento. Pode ser desativado ou ter o limiar ajustado (0,20–1,00 m) no menu **⚙ Configurações**, com persistência local no navegador.

## Validação de entradas

O backend rejeita mensagens malformadas, tipos desconhecidos, direções inválidas, velocidades não finitas/negativas ou acima de `MAX_LINEAR_SPEED` / `MAX_ANGULAR_SPEED`, comandos sem driver/motores, e comandos de um cliente que não seja o operador ativo.

## Giro 360°

Antes de iniciar, exige odometria disponível, válida e fresca (`SPIN_ODOM_TIMEOUT`, padrão 0,6 s). Durante o giro, integra `/odom.twist.twist.angular.z` (rotação medida pelos encoders) e monitora a atualização de `/odom` e a rotação efetiva (`SPIN_STALL_TIMEOUT`, padrão 3 s); sem odometria fresca/válida ou sem rotação detectada, aborta e zera velocidade. É interrompido por `stop`, `estop`, desabilitação dos motores, parada do driver ou desconexão do operador.

## Encerramento do driver

`POST /api/driver/stop` executa: parada de movimento → `state: 0` em `/cmd_motor_state` → espera confirmação fresca em `/motor_state` (até `MOTOR_CONFIRM_TIMEOUT`) → mantém `/cmd_vel` zero por alguns ciclos → encerra o processo do driver. Se a confirmação de motores desabilitados falhar, a operação retorna erro e **mantém o driver ativo** para não deixar o robô em estado indefinido. O status do driver também detecta o encerramento inesperado do processo e o expõe como estado `error`.

## Acesso

PIN obrigatório por padrão (`CONTROL_PIN=1234`), enviado no cabeçalho `X-Control-Pin` ou na query do WebSocket. WebSocket com PIN incorreto é aceito e fechado com `1008 / PIN inválido` (evitando HTTP 403 que o navegador reporta como `1006` e gera reconexão infinita); o frontend usa backoff exponencial para quedas reais e limpa o PIN salvo em caso de rejeição.

Hardening local:
- tentativas de PIN falhas recebem rate limit por IP (`PIN_RATE_LIMIT_*`);
- por padrão o QR Code **não** inclui o PIN e o terminal não o exibe (`QR_INCLUDE_PIN=1` / `SHOW_CONTROL_PIN=1` para habilitar explicitamente);
- altere o PIN antes de usar em rede compartilhada e nunca exponha o servidor diretamente à internet.
