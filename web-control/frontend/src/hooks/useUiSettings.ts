import { useCallback, useState } from 'react';

const STORAGE_KEY = 'pioneer_ui_settings';

export interface UiSettings {
  collisionAlerts: boolean;
  collisionDistance: number; // meters
}

export const DEFAULT_UI_SETTINGS: UiSettings = {
  collisionAlerts: true,
  collisionDistance: 0.40,
};

function loadSettings(): UiSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_UI_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UiSettings>;
    const distance = parsed.collisionDistance;
    return {
      collisionAlerts:
        typeof parsed.collisionAlerts === 'boolean'
          ? parsed.collisionAlerts
          : DEFAULT_UI_SETTINGS.collisionAlerts,
      collisionDistance:
        typeof distance === 'number' && Number.isFinite(distance) && distance >= 0.2 && distance <= 1.0
          ? distance
          : DEFAULT_UI_SETTINGS.collisionDistance,
    };
  } catch {
    return DEFAULT_UI_SETTINGS;
  }
}

export function useUiSettings() {
  const [settings, setSettings] = useState<UiSettings>(loadSettings);

  const updateSettings = useCallback((patch: Partial<UiSettings>) => {
    setSettings((previous) => {
      const next = { ...previous, ...patch };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage may be unavailable in private browsing; keep in-memory state.
      }
      return next;
    });
  }, []);

  return { settings, updateSettings };
}
