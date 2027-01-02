export type Direction = 'forward' | 'backward' | 'left' | 'right';
export type DriverState = 'stopped' | 'starting' | 'connected' | 'stopping' | 'error';

export type TelemetryQuality = 'fresh' | 'stale' | 'unavailable' | 'invalid';
export type BatteryLevel = 'low' | 'medium' | 'high' | 'unknown';
export type SonarSensorState =
  | 'valid'
  | 'no_echo'
  | 'no_reading'
  | 'invalid'
  | 'stale'
  | 'unavailable';
export type MotorTelemetryState = 'enabled' | 'disabled' | 'unknown' | 'stale' | 'invalid';

export interface TelemetryTimeouts {
  odom: number;
  battery: number;
  sonar: number;
  motor: number;
  stall: number;
}

export interface BatteryInfo {
  voltage: number | null;
  level: BatteryLevel;
  quality: TelemetryQuality;
  reason: string | null;
  age_ms: number | null;
  thresholds: { low: number; high: number; hysteresis: number };
}

export interface OrientationInfo {
  reliable: boolean;
  source: 'measured' | 'integrated';
  yaw: number;
  reason: string | null;
}

export interface OdometryInfo {
  quality: TelemetryQuality;
  reason: string | null;
  age_ms: number | null;
  linear_velocity: number;
  angular_velocity: number;
  pose: { x: number; y: number; yaw: number };
  orientation: OrientationInfo;
}

export interface SonarSensor {
  index: number;
  range: number | null;
  state: SonarSensorState;
}

export interface SonarInfo {
  quality: TelemetryQuality;
  age_ms: number | null;
  sensors: SonarSensor[];
  counts: Record<SonarSensorState, number>;
}

export interface MotorStateInfo {
  state: MotorTelemetryState;
  enabled: boolean | null;
  quality: TelemetryQuality;
  age_ms: number | null;
  reason: string | null;
  raw: number | null;
}

export interface StallInfo {
  quality: TelemetryQuality;
  reason: string | null;
  age_ms: number | null;
  left: boolean | null;
  right: boolean | null;
  left_vel: number | null;
  right_vel: number | null;
}

export interface DriverStatus {
  state: DriverState;
  connected: boolean;
  error: string | null;
  pid: number | null;
  port: string;
  simulation: boolean;
  telemetry_ok?: boolean;
}

export interface SpinStatus {
  active: boolean;
  progress: number;
  direction: 'left' | 'right' | null;
  last_result: string | null;
}

export interface Status {
  driver: DriverStatus;
  driver_connected: boolean;
  ros_connected: boolean;
  motor_enabled: boolean;
  motor_state?: MotorStateInfo;
  estop_active: boolean;
  watchdog_locked: boolean;
  watchdog_reason: string | null;
  active_direction: Direction | null;
  selected_linear_speed: number;
  selected_angular_speed: number;
  limits: { linear: number; angular: number };
  publish_hz: number;
  command_timeout: number;
  simulation: boolean;
  active_client_id: string | null;
  control_owner_present?: boolean;
  spin: SpinStatus;
}

export interface TelemetryMessage {
  type: 'telemetry';
  simulation: boolean;
  status: Status;
  timeouts?: TelemetryTimeouts;
  battery_voltage: number | null;
  motor_enabled: boolean;
  linear_velocity: number;
  angular_velocity: number;
  pose: { x: number; y: number; yaw: number };
  sonar: number[];
  stall: { left: boolean; right: boolean; left_vel: number; right_vel: number };
  driver_connected: boolean;
  ros_connected: boolean;
  battery: BatteryInfo;
  odometry: OdometryInfo;
  sonar_info: SonarInfo;
  motor_state: MotorStateInfo;
  stall_info: StallInfo;
}

export type ServerMessage =
  | TelemetryMessage
  | { type: 'connected'; active: boolean }
  | { type: 'ack'; action: string; direction?: string }
  | { type: 'error'; message: string }
  | { type: 'pong' };
