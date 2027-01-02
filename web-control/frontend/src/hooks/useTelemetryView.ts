import { useEffect, useMemo, useState } from 'react';
import type { TelemetryMessage } from '../types/robot';
import { deriveTelemetryView } from '../lib/telemetryView';

export function useTelemetryView(telemetry: TelemetryMessage | null, receivedAt: number) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
  }, [receivedAt]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  return useMemo(() => deriveTelemetryView(telemetry, receivedAt, now), [telemetry, receivedAt, now]);
}
