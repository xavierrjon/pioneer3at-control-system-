# Calibração do giro 360°

## Resultado calibrado (Pioneer 3-AT, 2026-12-30)

Valores persistidos em `backend/.env` (carregados automaticamente por `start.sh`):

```text
SPIN_CALIBRATION_GAIN=1.0
SPIN_COMPLETE_TOLERANCE_RAD=0.02
SPIN_APPROACH_RAD=0.60
```

Medições no robô real com `backend/scripts/calibrate_spin.py`:

| Velocidade | Sentido | Ângulo medido | Desvio | Conferência visual no piso |
|---|---|---|---|---|
| 0,20 rad/s | esquerda | 358,9° | -1,1° | alinhado (±2°) |
| 0,40 rad/s | direita | 359,0° | -1,0° | alinhado (±2°) |

Antes da calibração, o giro parava em ~354,4° (tolerância antiga de 0,10 rad ≈ 5,7° e sem desaceleração final). Se o alinhamento mudar após ajustes mecânicos ou de piso, repita o procedimento abaixo.

O Pioneer 3-AT desta instalação reporta `pose.pose.orientation` (yaw) constantemente em `0`, mesmo enquanto gira, mas `/odom.twist.twist.angular.z` mede a rotação pelos encoders (~0,185 rad/s a 0,20 rad/s comandados). O giro 360° integra essa taxa medida; ainda assim, fatores como inércia, atraso de frenagem e escala dos encoders fazem o robô parar alguns graus antes ou depois do alvo.

## Ajustes disponíveis

Variáveis em `web-control/backend/.env` (também ajustáveis em tempo real via `/api/control/calibration` durante uma sessão):

| Variável | Padrão | Efeito |
|---|---|---|
| `SPIN_CALIBRATION_GAIN` | `1.0` | Multiplica `angular.z` antes de integrar. **< 1,0 faz o robô girar mais** (corrige parada "torta" para menos de 360°); **> 1,0 faz parar mais cedo** (corrige excesso). Faixa: `0,7–1,5`. |
| `SPIN_COMPLETE_TOLERANCE_RAD` | `0.02` | Tolerância para encerrar (~1,1°). Antes era `0,10 rad` (~5,7°), o que por si só fazia o giro parar ~5,6° curto. |
| `SPIN_APPROACH_RAD` | `0.60` | Nos últimos ~34°, a velocidade comandada cai proporcionalmente até 20% para reduzir o deslize/sobra da frenagem. |

O resultado de cada giro aparece na interface (`Último giro: concluído (359,2°, desvio -0,8°)`) e no log do backend.

## Procedimento

1. **Referência física**: ligue o robô, coloque-o em espaço livre e marque no piso (fita ou linha) o alinhamento inicial do eixo frontal.
2. **Iniciar o sistema** (um terminal):
   ```bash
   cd ~/Projetos/pioneer3-lab
   CONTROL_PIN=3312 ./start.sh
   ```
3. **Medir 1 giro a uma velocidade fixa** (use a mesma velocidade em todas as iterações; recomenda-se `0,20 rad/s` para maior precisão):
   ```bash
   cd ~/Projetos/pioneer3-lab/web-control/backend
   .venv/bin/python scripts/calibrate_spin.py --pin 3312 --speed 0.20 --direction left
   ```
   O script liga o driver, habilita os motores, libera o watchdog se necessário, executa o giro, imprime o ângulo/desvio medido e ao final para, desabilita os motores e desliga o driver.
4. **Comparar com a marca no piso**: observe se o robô parou **curto** (ex.: ~355°) ou **passou** (ex.: ~363°) em relação à linha.
5. **Calcular e aplicar o ganho** com o ângulo físico observado:
   ```bash
   .venv/bin/python scripts/calibrate_spin.py --pin 3312 --turns 0 --observed-degrees 355
   # Ganho sugerido: SPIN_CALIBRATION_GAIN=0.9861
   ```
   Com `--apply`, o ganho é aplicado imediatamente na sessão em execução; para torná-lo permanente, adicione `SPIN_CALIBRATION_GAIN=...` em `backend/.env` e reinicie `./start.sh`.
   - Fórmula: `novo_ganho = ganho_atual × ângulo_físico_observado / 360`.
   - Parou curto (`355°`) → ganho < 1 → gira mais.
   - Passou do ponto (`363°`) → ganho > 1 → para mais cedo.
6. **Repetir** passos 3–5 até o desvio visual ficar dentro de ~±2°. Para iterar sem desligar o driver a cada vez, use `--keep-active` e `--turns 3` (com `--direction alternate` para validar ambos os sentidos).

> **Nota**: calibre na velocidade em que normalmente usa o giro (o padrão da interface agora é `0,40 rad/s`). Se alterar muito a velocidade, a frenagem muda e pode exigir um pequeno reajuste do ganho.
