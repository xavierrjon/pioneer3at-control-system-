import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCollisionAlert } from '../../hooks/useCollisionAlert';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import type { RobotControl } from '../../hooks/useRobotControl';
import { useTelemetryView } from '../../hooks/useTelemetryView';
import { useUiSettings } from '../../hooks/useUiSettings';
import { deriveReadiness } from '../../lib/readiness';
import { AlertStack } from '../feedback/AlertStack';
import { ConnectionScreen } from '../controls/ConnectionScreen';
import { EmergencyStation } from '../controls/EmergencyStation';
import type { HardwareMode } from '../status/HardwareBadge';
import { AppHeader } from './AppHeader';
import { DesktopDashboard } from './DesktopDashboard';
import { MobileShell } from './MobileShell';
import { SettingsDialog } from './SettingsDialog';

interface Props {
  control: RobotControl;
}

export function ControlPanel({ control }: Props) {
  const { telemetry, telemetryReceivedAt, error, clearError, connected, active } = control;
  const status = telemetry?.status ?? null;
  const { settings, updateSettings } = useUiSettings();
  const isMobile = useMediaQuery('(max-width: 900px)');
  const view = useTelemetryView(telemetry, telemetryReceivedAt);
  const collisionRisk = useCollisionAlert(connected ? telemetry : null, settings, telemetryReceivedAt);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const readiness = useMemo(
    () =>
      deriveReadiness({
        connected,
        active,
        reconnecting: control.reconnecting,
        error,
        telemetry,
      }),
    [connected, active, control.reconnecting, error, telemetry],
  );

  const mode: HardwareMode =
    !connected || !status ? 'unknown' : status.simulation ? 'simulation' : 'hardware';

  // Se o backend bloquear o movimento, solte imediatamente qualquer comando retido localmente.
  useEffect(() => {
    if (!control.canMove) control.endHold();
  }, [control.canMove, control.endHold]);

  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const connect = useCallback(() => control.connect(), [control]);

  const estopActive = Boolean(connected && status?.estop_active);
  const shellClass = [
    'app-shell',
    connected ? 'app-shell--operator' : '',
    connected && isMobile ? 'app-shell--mobile' : '',
    connected && !isMobile ? 'app-shell--desktop' : '',
    estopActive ? 'app-shell--estop' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const alertThreshold = settings.collisionAlerts ? settings.collisionDistance : null;

  const emergencyProps = {
    active: Boolean(status?.estop_active),
    busy: control.busy,
    emergencyStop: control.emergencyStop,
    resetEstop: control.resetEstop,
  };

  const desktopEmergency = connected ? <EmergencyStation {...emergencyProps} variant="header" /> : undefined;

  const telemetryAgeMs =
    connected && telemetryReceivedAt > 0 ? Math.max(0, Date.now() - telemetryReceivedAt) : null;

  return (
    <div className={shellClass}>
      <div className="app-frame">
        <AppHeader
          mode={mode}
          onOpenSettings={openSettings}
          emergency={isMobile ? undefined : desktopEmergency}
          telemetryConnected={connected}
          telemetryAgeMs={telemetryAgeMs}
        />

        <main className="app-main">
          <AlertStack
            connected={connected}
            active={active}
            reconnecting={control.reconnecting}
            error={error}
            clearError={clearError}
            telemetry={telemetry}
            busy={control.busy}
            resume={control.resume}
            claimControl={control.claimControl}
          />

          {!connected ? (
            <ConnectionScreen
              pinInput={control.pinInput}
              setPinInput={control.setPinInput}
              connect={connect}
              reconnecting={control.reconnecting}
            />
          ) : isMobile ? (
            <MobileShell
              control={control}
              readiness={readiness}
              view={view}
              collisionRisk={collisionRisk}
              alertThreshold={alertThreshold}
              onOpenSettings={openSettings}
            />
          ) : (
            <DesktopDashboard
              control={control}
              readiness={readiness}
              view={view}
              collisionRisk={collisionRisk}
              alertThreshold={alertThreshold}
              onOpenSettings={openSettings}
            />
          )}
        </main>
      </div>

      {connected && isMobile && (
        <div className="emergency-dock emergency-dock--mobile">
          <EmergencyStation {...emergencyProps} variant="mobile" />
        </div>
      )}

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
