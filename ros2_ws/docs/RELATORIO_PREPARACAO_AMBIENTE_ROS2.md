# Relatório de Preparação do Ambiente ROS 2 para o Pioneer 3-AT (P2OS2)

**Data:** 17 de dezembro de 2026  
**Sistema:** Fedora 45 Workstation, x86_64, kernel `7.3.9-300.fc45.x86_64`  
**Workspace:** `/home/johnny/Projetos/pioneer3-lab/ros2_ws`  
**Repositório do driver:** `/home/johnny/Projetos/pioneer3-lab/ros2_ws/src/p2os2`  
**Distribuição ROS 2:** Lyrical, instalada em `/opt/ros/lyrical`

---

## 1. Objetivo, escopo e restrições de segurança

O objetivo foi preparar e corrigir o ambiente ROS 2 Lyrical no Fedora 45 para compilar o driver P2OS2 do Pioneer 3-AT, preservando a arquitetura do repositório, seus pacotes, interfaces e funcionalidades. Também foi necessário validar o máximo possível sem o robô e sem o cabo USB-serial.

Restrições respeitadas durante todo o procedimento:

- Nenhum comando de movimento foi enviado ao robô.
- Os motores não foram habilitados.
- Nenhuma comunicação física com o Pioneer 3-AT foi simulada ou declarada como validada.
- Nenhuma alteração de firmware, configuração elétrica ou parâmetro físico do robô foi realizada.
- O driver e os launch files não foram executados com hardware ausente, evitando abertura de porta serial e publicação de comandos de motor.
- Funcionalidades e pacotes existentes foram preservados; erros foram corrigidos, não ocultados por remoção de código.
- As alterações locais no repositório `p2os2` foram registradas em commit local, sem `push`.

O cabo USB-serial e o robô não estavam disponíveis. Portanto, a validação física e a comunicação serial real permanecem bloqueadas.

---

## 2. Auditoria do ambiente inicial

### 2.1 Sistema e ferramentas

| Item | Versão / resultado |
|---|---|
| Sistema operacional | Fedora release 45 (Forty Five) |
| Arquitetura | x86_64 |
| Kernel | `7.3.9-300.fc45.x86_64` |
| CMake | 4.3.0 |
| GCC/G++ | 16.2.1 20261029 (Red Hat 16.2.1-3) |
| Python | 3.15.3 |
| Git | 2.56.1 |
| colcon-core | 0.21.3 |
| colcon-cmake | 0.2.30 |
| ROS 2 | Lyrical (`ROS_DISTRO=lyrical`) |
| CLI `ros2` | Funcional |
| Pacotes indexados em `/opt/ros/lyrical` | 168 recursos de pacote após as instalações |

### 2.2 Estado inicial do workspace

O workspace já continha o repositório `src/p2os2`, além de um diretório `src/log` gerado anteriormente por `colcon version-check`. Esse diretório não interfere no `colcon list` e não foi removido.

Pacotes ROS 2 do projeto identificados pelo `colcon list`:

```text
kdl_parser      src/kdl_parser
p2os_bringup    src/p2os2/p2os_bringup
p2os_doc        src/p2os2/p2os_doc
p2os_driver     src/p2os2/p2os_driver
p2os_launch     src/p2os2/p2os_launch
p2os_msgs       src/p2os2/p2os_msgs
p2os_teleop     src/p2os2/p2os_teleop
p2os_urdf       src/p2os2/p2os_urdf
```

### 2.3 Problemas identificados na auditoria

1. `ament_target_dependencies()` não existe mais no ROS 2 Lyrical instalado.
   - Evidência: `/opt/ros/lyrical/share/ament_cmake_target_dependencies/cmake/ament_cmake_target_dependencies-extras.cmake` fornece somente `ament_get_recursive_properties`.
   - Pacote instalado: `ros-lyrical-ament-cmake-target-dependencies 2.8.10-1.fc45`.
2. `kdl_parser` não estava disponível no DNF nem nos COPRs configurados.
3. Os `CMakeLists.txt` do projeto usavam C++14, mas `rclcpp`/`ament_ros_defaults` no Lyrical exige `cxx_std_20`.
4. Includes TF2 antigos não existem ou estão marcados como obsoletos no Lyrical:
   - `tf2/LinearMath/Quaternion.h` → existe apenas `Quaternion.hpp`.
   - `tf2_ros/transform_broadcaster.h` e `tf2_ros/static_transform_broadcaster.h` → headers `.hpp` recomendados.
5. Alguns `CMakeLists.txt` chamavam `ament_package()` antes de `install()` e exportavam alvos/bibliotecas inválidos, como `ament_export_libraries(p2os_driver)` e `ament_export_libraries(lib)`.
6. Dependências de manifesto ausentes ou incompletas em `p2os_driver`, `p2os_urdf` e `p2os_bringup`.
7. Pacotes ROS de runtime usados por launch files não estão disponíveis no ambiente: `robot_state_publisher`, `xacro`, `joint_state_publisher`, `joint_state_publisher_gui`, `joy`, `gazebo_ros` e `ros_gz_sim`.

---

## 3. Backups, versionamento e registro das alterações

### 3.1 Backup antes das correções

Durante a preparação foi criado um diretório de backup dos pacotes afetados (removido posteriormente). Conteúdo originalmente preservado:

- `CMakeLists.txt` e `package.xml` originais dos pacotes afetados;
- `git_HEAD_baseline.txt` com o commit inicial;
- `git_status_baseline.txt`;
- cópia dos logs antigos do colcon em `colcon_logs_anterior/`.

### 3.2 Estado Git do repositório `p2os2`

| Item | Valor |
|---|---|
| Branch | `main` |
| Commit base | `50740792e651ff929ade0f5d117d23b663518cdc` |
| Commit das correções | `507856f68dd71f2e2aee5fecfe8540336ccfae7b` |
| Mensagem | `Adapt p2os packages for ROS 2 Lyrical build` |
| Remoto | `https://github.com/pondersome/p2os2.git` |
| Push | Não realizado |

O commit local contém 16 arquivos alterados, com 103 inserções e 47 remoções. A árvore de trabalho do `p2os2` ficou limpa após o commit.

O clone do `kdl_parser` em `src/kdl_parser` é um recurso do workspace e não faz parte do repositório `p2os2`. Ele permaneceu limpo, sem alterações locais.

---

## 4. Correções aplicadas

### 4.1 Substituição de `ament_target_dependencies()`

Nos pacotes `p2os_driver`, `p2os_teleop` e `p2os_urdf`, as chamadas a `ament_target_dependencies()` foram substituídas por `target_link_libraries()` com alvos CMake importados, por exemplo:

```cmake
target_link_libraries(p2os_driver
  rclcpp::rclcpp
  p2os_msgs::p2os_msgs
  tf2::tf2
  tf2_ros::tf2_ros
  tf2_geometry_msgs::tf2_geometry_msgs
  geometry_msgs::geometry_msgs
  nav_msgs::nav_msgs
  sensor_msgs::sensor_msgs
  std_msgs::std_msgs
)
```

No `p2os_urdf`, o alvo `kdl_parser::kdl_parser` foi incluído explicitamente nos três executáveis.

### 4.2 Padrão C++

Os pacotes C++ do projeto passaram a usar C++20:

- `p2os_driver`
- `p2os_teleop`
- `p2os_urdf`
- `p2os_msgs`

Justificativa: `rclcpp` no Lyrical propaga `cxx_std_20` por meio de `ament_cmake_ros_core::ament_ros_defaults`. O padrão anterior, C++14, era incompatível com essa exigência.

### 4.3 Ordem de `ament_package()` e exports inválidos

- `ament_package()` foi movido para o final dos `CMakeLists.txt` de `p2os_driver`, `p2os_teleop`, `p2os_urdf`, `p2os_launch` e `p2os_doc`.
- Foram removidos exports inválidos:
  - `ament_export_libraries(p2os_driver)` em `p2os_driver`;
  - `ament_export_libraries(lib)` em `p2os_teleop`.
- `cmake_minimum_required` foi padronizado para `3.10` nos pacotes que ainda usavam versões anteriores.

### 4.4 Headers TF2 atualizados para o Lyrical

| Arquivo | Alteração |
|---|---|
| `p2os_driver/src/p2os.cpp` | `tf2/LinearMath/Quaternion.h` → `tf2/LinearMath/Quaternion.hpp` |
| `p2os_driver/src/sip.cpp` | `tf2/LinearMath/Quaternion.h` → `tf2/LinearMath/Quaternion.hpp` |
| `p2os_driver/include/p2os_driver/p2os.hpp` | `tf2_ros/transform_broadcaster.h` e `static_transform_broadcaster.h` → `.hpp` |
| `p2os_urdf/src/publisher.cc` | `tf2_ros/transform_broadcaster.h` → `.hpp` |
| `p2os_urdf/src/publisher3at.cc` | `tf2_ros/transform_broadcaster.h` → `.hpp` |
| `p2os_urdf/src/publisher3dx.cc` | `tf2_ros/transform_broadcaster.h` → `.hpp` |

### 4.5 Dependências de manifesto

- `p2os_driver/package.xml`:
  - adicionados `tf2`, `tf2_geometry_msgs` e `rcl_interfaces`.
- `p2os_urdf/package.xml`:
  - adicionado `rclcpp`;
  - adicionados `launch` e `launch_ros` como dependências de execução.
- `p2os_bringup/package.xml`:
  - adicionados `launch` e `launch_ros` como dependências de execução.

### 4.6 `kdl_parser` como pacote do workspace

Como `kdl_parser` não existe no DNF/COPR disponível, foi compilado o upstream oficial:

| Item | Valor |
|---|---|
| Repositório | `ros/kdl_parser` |
| Branch | `lyrical` |
| Versão | 3.0.1 |
| Commit | `92cbd6e5d6b2d41dc360e102bc71b00a0f20e3f2` |
| Local | `/home/johnny/Projetos/pioneer3-lab/ros2_ws/src/kdl_parser` |

Foi criado o arquivo `/home/johnny/Projetos/pioneer3-lab/ros2_ws/colcon.meta` para desativar **somente** os testes/lint do `kdl_parser`:

```json
{
  "names": {
    "kdl_parser": {
      "cmake-args": [
        "-DBUILD_TESTING=OFF"
      ]
    }
  }
}
```

Motivo: com `BUILD_TESTING=ON`, o upstream exige `ament_lint_auto`, que não está disponível no COPR utilizado. Isso não desativa testes do P2OS2; os pacotes do projeto não definem testes automatizados no CMake. Nenhuma funcionalidade do driver foi removida.

---

## 5. Pacotes e recursos instalados

### 5.1 Instalação principal

| Pacote | Versão | Origem / justificativa |
|---|---|---|
| `ros-lyrical-ament-cmake-ros` | 0.15.8-1.fc45 | COPR `hellaenergy/ros2`; necessário para compilar `kdl_parser`, que usa `ament_cmake_ros` |
| `ros-lyrical-ament-cmake-ros-core` | 0.15.8-1.fc45 | Dependência do anterior |
| `gtest`, `gtest-devel` | 1.17.0-3.fc45 | Disponibilizados na transação; dependências de teste do ecossistema ROS |
| `gmock`, `gmock-devel` | 1.17.0-3.fc45 | Idem |
| `ros-lyrical-ament-cmake-gtest` | 2.8.10-1.fc45 | Idem |
| `ros-lyrical-ament-cmake-gmock` | 2.8.10-1.fc45 | Idem |
| `ros-lyrical-ament-cmake-pytest` | 2.8.10-1.fc45 | Idem |
| `python3-pytest` | 9.1.1-1.fc45 | Idem |

A origem dos pacotes ROS é o COPR:

```text
copr:copr.fedorainfracloud.org:hellaenergy:ros2
```

### 5.2 Dependências já presentes e verificadas

| Pacote | Versão |
|---|---|
| `ros-lyrical-rosidl-default-generators` | 1.8.1-1.fc45 |
| `ros-lyrical-rclcpp` | 32.0.7-1.fc45 |
| `ros-lyrical-tf2` | 0.45.12-1.fc45 |
| `ros-lyrical-tf2-ros` | 0.45.12-1.fc45 |
| `ros-lyrical-urdf` | 2.13.2-1.fc45 |
| `orocos-kdl-devel` | 1.5.3-4.fc45 |
| `eigen3-devel` | 5.0.1-4.fc45 |
| `python3-pyserial` | 3.5-25.fc45 |

### 5.3 Ferramentas seriais

Já estavam presentes e foram verificadas:

| Ferramenta | Versão / resultado |
|---|---|
| `minicom` | 2.11.1 |
| `picocom` | v2024-07 |
| `socat` | Presente em `/usr/bin/socat` |
| `lsusb` (usbutils) | Presente em `/usr/bin/lsusb` |
| `udevadm` | Presente em `/usr/bin/udevadm` |
| `python3-pyserial` | 3.5 |

### 5.4 Permissão de acesso serial

O usuário `johnny` foi adicionado ao grupo `dialout`:

```text
dialout:x:18:johnny
```

A alteração é persistente, mas só passa a valer plenamente em uma nova sessão de login. Na sessão em que a auditoria foi feita, `groups` ainda não listava `dialout`.

---

## 6. Compilação do workspace

### 6.1 Comando utilizado

```bash
source /opt/ros/lyrical/setup.bash
cd /home/johnny/Projetos/pioneer3-lab/ros2_ws
rm -rf build install log
colcon build
```

A remoção de `build`, `install` e `log` foi feita apenas para garantir uma compilação limpa. Os logs antigos relevantes já haviam sido copiados para o diretório de backup.

### 6.2 Resultado final

```text
Summary: 8 packages finished [47.5s]
  3 packages had stderr output: p2os_driver p2os_teleop p2os_urdf
```

Código de saída: `0`.

Pacotes concluídos com sucesso:

- `kdl_parser`
- `p2os_msgs`
- `p2os_teleop`
- `p2os_doc`
- `p2os_driver`
- `p2os_urdf`
- `p2os_bringup`
- `p2os_launch`

Os `stderr` dos três pacotes continham apenas avisos não fatais, descritos na seção 6.3. Nenhum pacote falhou.

### 6.3 Avisos remanescentes

| Pacote | Aviso | Situação |
|---|---|---|
| `p2os_driver` | `rclcpp::spin_some()` obsoleto em `p2osnode.cpp:132` | Não fatal; compila e gera executável |
| `p2os_teleop` | `rclcpp::spin_some()` obsoleto em `p2os_teleop.cc:278` | Não fatal; compila e gera executável |
| `p2os_driver` | `packet.cpp:46,57`: endereço de array nunca é nulo (`-Waddress`) | Código legado; não fatal |
| `p2os_driver` | `p2os_ptz.cpp:750,756`: aritmética entre enum e `double` obsoleta | Código legado; não fatal |
| `p2os_driver` / `p2os_urdf` | Aviso CMake dev de `Eigen3` vs. `orocos_kdl` em `FindEigen3.cmake` | Originado pelo pacote de sistema `orocos_kdl`; não fatal |

Esses avisos não impedem a geração dos binários e não foram mascarados. A modernização de `spin_some()` e dos demais pontos fica registrada como melhoria futura, não como requisito para esta preparação.

---

## 7. Validação dos artefatos e interfaces

### 7.1 Pacotes reconhecidos pelo ROS 2

Após `source install/setup.bash`:

```text
kdl_parser
p2os_bringup
p2os_doc
p2os_driver
p2os_launch
p2os_msgs
p2os_teleop
p2os_urdf
```

Todos os oito pacotes são encontrados por `ros2 pkg list` e `ros2 pkg prefix`.

### 7.2 Executáveis instalados

```text
p2os_driver  p2os_driver
p2os_teleop  p2os_teleop
p2os_urdf    p2os_publisher
p2os_urdf    p2os_publisher_3at
p2os_urdf    p2os_publisher_3dx
```

Os arquivos estão instalados em:

```text
install/p2os_driver/lib/p2os_driver/p2os_driver
install/p2os_teleop/lib/p2os_teleop/p2os_teleop
install/p2os_urdf/lib/p2os_urdf/p2os_publisher
install/p2os_urdf/lib/p2os_urdf/p2os_publisher_3at
install/p2os_urdf/lib/p2os_urdf/p2os_publisher_3dx
```

### 7.3 Resolução de bibliotecas com `ldd`

Com o ambiente carregado (`source /opt/ros/lyrical/setup.bash` e `source install/setup.bash`), todos os binários foram verificados:

- `p2os_driver`: todas as bibliotecas resolvidas, incluindo `libp2os_msgs__*.so` a partir de `install/p2os_msgs/lib`;
- `p2os_teleop`: todas as bibliotecas resolvidas;
- `p2os_publisher`, `p2os_publisher_3at`, `p2os_publisher_3dx`: todas as bibliotecas resolvidas, incluindo `libkdl_parser.so` a partir de `install/kdl_parser/lib`.

Nenhum binário apresentou `not found` quando o ambiente do workspace estava carregado.

### 7.4 Recursos instalados

- Arquivos de launch, configuração, XML e worlds instalados nos diretórios `share/*/launch`: 55.
- Malhas do `p2os_urdf`: 32 arquivos.
- Arquivos `defs` do `p2os_urdf`: 6.
- Arquivos de documentação do `p2os_doc`: 251.

Os modelos e malhas do Pioneer 3-AT e Pioneer 3DX foram instalados em `install/p2os_urdf/share/p2os_urdf/`.

### 7.5 Mensagens `p2os_msgs`

Foram geradas e importadas com sucesso as 13 mensagens:

```text
AIO
ArmState
BatteryState
DIO
GripState
GripperState
LiftState
MotorStall
MotorState
PTZState
SonarArray
TCMState
WheelCmd
```

Além da listagem por `ros2 interface list`, foi validado o import em Python e a leitura dos campos de cada tipo. Exemplo:

```python
from p2os_msgs.msg import BatteryState, MotorState, SonarArray
```

---

## 8. Testes e validações estáticas

### 8.1 `colcon test`

Comando executado:

```bash
source /opt/ros/lyrical/setup.bash
source install/setup.bash
colcon test
colcon test-result --verbose
```

Resultado real:

```text
Summary: 0 tests, 0 errors, 0 failures, 0 skipped
```

Código de saída: `0`.

Os pacotes do P2OS2 não possuem testes automatizados configurados no CMake. O arquivo `tests/test.py` é um script legado de ROS 1/Dashing que depende de `superflore` e Docker para rodar `ament_uncrustify`, `ament_cppcheck` e `ament_cpplint`; ele não é descoberto nem executado pelo `colcon test` deste workspace. Portanto, não foi tratado como teste automatizado válido para o Lyrical.

### 8.2 Validação estática de arquivos Python

Todos os 14 arquivos Python do repositório foram compilados em memória com `compile()`:

- 7 launch files em `p2os_bringup`;
- 2 launch files em `p2os_launch`;
- 4 launch files em `p2os_urdf`;
- `tests/test.py`.

Resultado: **14 OK, 0 erros de sintaxe**.

Isso valida sintaxe Python, não a execução dos launch files.

### 8.3 Validação estática de XML, URDF e Xacro

Foram analisados 45 arquivos XML/Xacro/launch XML com `xml.etree.ElementTree`:

- 45 OK, 0 erros de parsing.

Isso inclui `package.xml`, launch files XML, arquivos `defs/*.xacro` e `upload_*.xml`. A expansão Xacro não foi executada porque `xacro` não está instalado.

### 8.4 Validação estática de YAML

Os 9 arquivos YAML do repositório foram carregados com `yaml.safe_load_all`:

- 9 OK, 0 erros.

### 8.5 Teste funcional do `kdl_parser`

Foi compilado um pequeno programa C++ de teste, sem hardware, usando a biblioteca `kdl_parser` instalada no workspace:

```text
treeFromString=1 segments=2 joints=0 base_link=1 laser=1 camera=1
KDL_TEST_EXIT=0
```

O teste confirma que:

- o header `kdl_parser/kdl_parser.hpp` é encontrado;
- a biblioteca `libkdl_parser.so` é resolvida em `install/kdl_parser/lib`;
- `kdl_parser::treeFromString()` processa uma URDF de teste e encontra as links `base_link`, `laser` e `camera`.

### 8.6 Arquivos ROS 1 legados

O pacote `p2os_launch` contém diversos arquivos `.launch` no formato ROS 1. Eles passaram na validação XML, mas não são executáveis diretamente por `ros2 launch`. Os launch files ROS 2 em Python estão em `p2os_bringup`, `p2os_launch` e `p2os_urdf`.

---

## 9. Preparação da comunicação serial (sem hardware)

### 9.1 Estado dos dispositivos

Comandos verificados:

```bash
ls -l /dev/ttyUSB* /dev/ttyACM*
ls /dev/ttyS*
lsusb
```

Resultado:

- Não existe `/dev/ttyUSB*`.
- Não existe `/dev/ttyACM*`.
- Existem 32 dispositivos legados `/dev/ttyS*`.
- O `lsusb` não mostra adaptador USB-serial conectado.

Consequência: nenhuma porta do robô foi identificada, nenhum dispositivo foi aberto e nenhum byte foi enviado ou recebido.

### 9.2 Permissão e grupo

```text
dialout:x:18:johnny
```

O usuário está no grupo `dialout`. Para a sessão atual, é necessário sair e entrar novamente, ou usar um mecanismo equivalente de renovação de grupo, antes de acessar dispositivos seriais sem `sudo`.

### 9.3 `ModemManager`

```text
ModemManager.service: active
ModemManager.service: enabled
```

O serviço está ativo e pode tentar sondar dispositivos USB-serial quando o cabo for conectado. Isso deve ser observado na validação futura. Não foi desativado nem alterado nesta etapa.

### 9.4 Procedimento seguro para quando o cabo e o robô estiverem disponíveis

Sem executar comandos de movimento:

```bash
# 1. Conectar o cabo USB-serial e observar a criação do dispositivo
dmesg -w

# 2. Em outro terminal, identificar o adaptador
lsusb
ls -l /dev/ttyUSB* /dev/ttyACM*

# 3. Inspecionar o dispositivo, sem abrir a porta
udevadm info -q property -n /dev/ttyUSB0

# 4. Confirmar que a sessão possui o grupo dialout
id -nG
```

Somente depois disso o parâmetro `port` do driver deve ser configurado com a porta real identificada. O valor padrão dos launch files é `/dev/ttyUSB0`, mas ele **não foi validado** para este robô.

### 9.5 Motivo para não executar o driver ou os launch files agora

Os launch files de bringup usam, por padrão:

- `P2OS_Driver=1`;
- `enableMotor=1`;
- `port=/dev/ttyUSB0`.

Executá-los sem o robô e sem a porta correta poderia iniciar tentativas de abertura serial e publicação de comandos de motor. Por segurança, a validação ficou limitada a build, análise estática e teste isolado do `kdl_parser`.

---

## 10. Pendências, limitações, reprodução e status final

### 10.1 Pacotes de runtime ausentes

Não estão disponíveis no ambiente nem no repositório DNF/COPR consultado:

```text
robot_state_publisher
xacro
joint_state_publisher
joint_state_publisher_gui
joy
gazebo_ros
ros_gz_sim
diagnostics_agg
```

Consequências:

- `p2os_urdf/launch/pioneer3at_urdf_launch.py` usa `xacro` e `robot_state_publisher`;
- `p2os_urdf/launch/pioneer3at_launch.py`, `pioneer3at.gazebo_launch.py` e `pioneer3at.gz.launch.py` dependem de `gazebo_ros` ou `ros_gz_sim`;
- `p2os_bringup/launch/teleop_joy_launch.py` e `p2os_launch/launch/teleop_joy_launch.py` referenciam o pacote `joy` e o executável `joy_node`;
- `p3at_launch.py` inclui incondicionalmente `pioneer3at_urdf_launch.py`, portanto não pode ser executado com sucesso sem `xacro` e `robot_state_publisher`.

Esses pacotes não foram compilados de fonte nesta etapa para não ampliar desnecessariamente o escopo e o risco do ambiente. A compilação futura deve ser decidida e registrada separadamente.

### 10.2 Referências ausentes em launch files

`p2os_bringup/launch/p3at_launch.py` referencia:

```text
hokuyo_launch.py
sicklms_launch.py
```

Esses arquivos não existem em `p2os_bringup/launch`. As inclusões são condicionais (`HokuyoLaser` e `SICKLMSLaser`, ambos com padrão `0`), então isso não afetou a compilação. Se forem habilitadas, a execução falhará por arquivo ausente.

### 10.3 Limitações de validação

- Não houve validação física do Pioneer 3-AT.
- Não houve abertura de porta serial.
- Não houve verificação de firmware, baud rate real, cabos ou alimentação.
- Não houve envio de comandos de velocidade, motor, sonar ou qualquer atuador.
- Não houve execução de launch files com hardware.
- Não houve validação de `robot_state_publisher`, `xacro`, `joy`, Gazebo ou `ros_gz_sim`.
- Os launch files ROS 1 do `p2os_launch` não foram convertidos nem executados.

### 10.4 Comandos de reprodução

```bash
# Ambiente base
source /opt/ros/lyrical/setup.bash

# Compilação limpa do workspace
cd /home/johnny/Projetos/pioneer3-lab/ros2_ws
rm -rf build install log
colcon build

# Validação de pacotes e executáveis
source install/setup.bash
ros2 pkg list | grep -E '^(kdl_parser|p2os_)'
ros2 pkg executables | grep -E '^(p2os_|kdl)'

# Testes disponíveis
colcon test
colcon test-result --verbose

# Registro Git local
git -C src/p2os2 log -1 --oneline
git -C src/p2os2 status --short
```

### 10.5 Tabela final de status

| Item | Status |
|---|---|
| Auditoria do ambiente inicial | Concluído |
| Backup de arquivos e logs anteriores | Concluído |
| Correção dos `CMakeLists.txt`, `package.xml` e includes TF2 | Concluído |
| Compilação do `kdl_parser` como pacote do workspace | Concluído |
| Compilação completa dos 8 pacotes do workspace | Concluído |
| Verificação de pacotes, executáveis e bibliotecas com `ldd` | Concluído |
| Geração e importação das mensagens `p2os_msgs` | Concluído |
| Validação estática de Python, XML, URDF/Xacro e YAML | Concluído |
| Teste funcional isolado do `kdl_parser` | Concluído |
| Registro local das alterações no Git do `p2os2` | Concluído |
| Ferramentas seriais verificadas e usuário no grupo `dialout` | Concluído |
| Testes automatizados via `colcon test` | Parcialmente concluído |
| Identificação da porta serial do Pioneer 3-AT | Bloqueado |
| Comunicação serial real com o Pioneer 3-AT | Bloqueado |
| Execução dos launch files com hardware | Não validado |
| Pacotes de runtime para URDF, teleop e simulação | Pendente |
| Movimentação ou energização do robô | Bloqueado |
| Relatório final de preparação | Concluído |

**Conclusão:** o workspace compila integralmente no ROS 2 Lyrical, com os oito pacotes finalizados, executáveis gerados, mensagens importáveis, dependências de link resolvidas e correções registradas em commit local. A preparação para a etapa física está concluída no que depende de software. A validação com o Pioneer 3-AT permanece bloqueada pela ausência do cabo USB-serial e do robô, e os pacotes de runtime para URDF/teleoperação/simulação ainda precisam ser obtidos ou compilados antes da execução completa dos launch files.
