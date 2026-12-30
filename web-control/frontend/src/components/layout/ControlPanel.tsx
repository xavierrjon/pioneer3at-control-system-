import { useCallback, useState } from 'react';
import { useCollisionAlert } from '../../hooks/useCollisionAlert';
import { useUiSettings } from '../../hooks/useUiSettings';
import type { useRobotControl } from '../../hooks/useRobotControl';
import { AlertStack } from '../feedback/AlertStack';
import { ConnectionScreen } from '../controls/ConnectionScreen';
import { EmergencyStation } from '../controls/EmergencyStation';
import { DriverPanel, MotorPanel } from '../controls/EquipmentPanels';
import { MovementPanel } from '../controls/MovementPanel';
import { RotationPanel } from '../controls/RotationPanel';
import { OperationalChain } from '../status/OperationalChain';
import { TelemetryPanel } from '../telemetry/TelemetryPanel';
import { AppHeader } from './AppHeader';
import { SettingsDialog } from './SettingsDialog';

type Control = ReturnType<typeof useRobotControl>;

export function ControlPanel({ control }: { control: Control }) {
  const { telemetry, telemetryReceivedAt, error, clearError, connected, active } = control;
  const status = telemetry?.status ?? null;
  const { settings, updateSettings } = useUiSettings();
  const collisionRisk = useCollisionAlert(connected ? telemetry : null, settings, telemetryReceivedAt);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const connect = useCallback(() => control.connect(), [control]);

  const estopActive = Boolean(connected && status?.estop_active);
  const shellClass = [
    'app-shell',
    connected ? 'app-shell--operator' : '',
    estopActive ? 'app-shell--estop' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const emergency = (
    <EmergencyStation
      active={Boolean(status?.estop_active)}
      busy={control.busy}
      emergencyStop={control.emergencyStop}
      resetEstop={control.resetEstop}
    />
  );

  return (
    <div className={shellClass}>
      <div className="app-frame">
        <AppHeader onOpenSettings={openSettings} />

        <main className="app-main">
          <OperationalChain
            connected={connected}
            active={active}
            reconnecting={control.reconnecting}
            telemetry={telemetry}
          />

          <AlertStack
            connected={connected}
            active={active}
            reconnecting={control.reconnecting}
            error={error}
            clearError={clearError}
            telemetry={telemetry}
            busy={control.busy}
            resume={control.resume}
          />

          {connected ? (
            <div className="workspace">
              <aside className="workspace__side" aria-label="Segurança e equipamentos">
                {emergency}
                <DriverPanel
                  status={status}
                  connected={connected}
                  busy={control.busy}
                  startDriver={control.startDriver}
                  stopDriver={control.stopDriver}
                />
                <MotorPanel
                  status={status}
                  connected={connected}
                  busy={control.busy}
                  motorStateInfo={telemetry?.motor_state ?? null}
                  stallInfo={telemetry?.stall_info ?? null}
                  enableMotors={control.enableMotors}
                  disableMotors={control.disableMotors}
                />
              </aside>

              <div className="workspace__main">
                <MovementPanel
                  status={status}
                  telemetry={telemetry}
                  connected={connected}
                  active={active}
                  canMove={control.canMove}
                  busy={control.busy}
                  pressedDirection={control.pressedDirection}
                  linearSpeed={control.linearSpeed}
                  angularSpeed={control.angularSpeed}
                  collisionRisk={collisionRisk}
                  startHold={control.startHold}
                  endHold={control.endHold}
                  stop={control.stop}
                  setLinearSpeed={control.setLinearSpeed}
                  setAngularSpeed={control.setAngularSpeed}
                  onOpenSettings={openSettings}
                />
                <RotationPanel
                  status={status}
                  canMove={control.canMove}
                  busy={control.busy}
                  spinDirection={control.spinDirection}
                  setSpinDirection={control.setSpinDirection}
                  spin360={control.spin360}
                  stop={control.stop}
                />
                <TelemetryPanel
                  telemetry={telemetry}
                  receivedAt={telemetryReceivedAt}
                  alertThreshold={settings.collisionAlerts ? settings.collisionDistance : null}
                />
              </div>
            </div>
          ) : (
            <ConnectionScreen
              pinInput={control.pinInput}
              setPinInput={control.setPinInput}
              connect={connect}
              reconnecting={control.reconnecting}
            />
          )}
        </main>
      </div>

      {connected && <div className="emergency-dock">{emergency}</div>}

      <SettingsDialog
        open={settingsOpen}
        settings={settings}
        updateSettings={updateSettings}
        onClose={closeSettings}
        connected={connected}
        onDisconnect={control.disconnect}
      />
    </div>
  );
}
