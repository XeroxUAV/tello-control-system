export type ConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "streaming"
  | "flying"
  | "landing"
  | "connection_lost"
  | "error";

export type DroneModel =
  | "tello_standard_sdk13"
  | "tello_standard_sdk20"
  | "tello_edu_sdk20";

export type AlertSeverity = "info" | "warning" | "critical";

export interface HardwareCapabilities {
  model: DroneModel;
  model_name: string;
  sdk_version: string;
  supports_takeoff_land: boolean;
  supports_basic_move: boolean;
  supports_rotate: boolean;
  supports_rc: boolean;
  supports_flip: boolean;
  supports_go_xyz: boolean;
  supports_curve: boolean;
  supports_video_stream: boolean;
  supports_mission_pads: boolean;
  supports_pad_jump: boolean;
  supports_swarm_ap: boolean;
  supports_sdk_query: boolean;
  supports_wifi_config: boolean;
  notes: string[];
}

export interface TelemetryData {
  timestamp: number;
  is_stale: boolean;
  battery: number | null;
  height_cm: number | null;
  tof_cm: number | null;
  barometer_cm: number | null;
  pitch: number | null;
  roll: number | null;
  yaw: number | null;
  vgx: number | null;
  vgy: number | null;
  vgz: number | null;
  agx: number | null;
  agy: number | null;
  agz: number | null;
  temp_low_c: number | null;
  temp_high_c: number | null;
  flight_time_s: number | null;
  wifi_snr: number | null;
  sdk_version: string | null;
  mission_pad_id: number | null;
  mission_pad_x: number | null;
  mission_pad_y: number | null;
  mission_pad_z: number | null;
}

export interface VideoStatus {
  streaming: boolean;
  recording: boolean;
  recording_file: string | null;
  recording_duration_s: number;
  fps: number;
  width: number | null;
  height: number | null;
  latency_ms: number | null;
  frames_received: number;
  error: string | null;
}

export interface SafetyAlert {
  id: string;
  severity: AlertSeverity;
  code: string;
  message: string;
  timestamp: number;
  acknowledged: boolean;
}

export interface SystemStatus {
  connection_state: ConnectionState;
  model: DroneModel;
  backend_connected: boolean;
  control_owner_id: string | null;
  flight_duration_s: number;
  is_flying: boolean;
  last_command: string | null;
  last_response: string | null;
  video: VideoStatus;
  telemetry: TelemetryData | null;
  capabilities: HardwareCapabilities;
  alerts: SafetyAlert[];
}

export interface LogEntry {
  id: string;
  timestamp: number;
  level: AlertSeverity;
  category: string;
  message: string;
}

export interface AppConfig {
  drone_ip: string;
  command_port: number;
  state_port: number;
  video_port: number;
  command_timeout_s: number;
  telemetry_stale_s: number;
  rc_rate_hz: number;
  default_move_cm: number;
  default_rotate_deg: number;
  default_speed_cms: number;
  rc_sensitivity: number;
  max_rc_speed: number;
  max_height_cm: number;
  battery_warn_pct: number;
  battery_critical_pct: number;
  min_takeoff_battery_pct: number;
  recording_dir: string;
  units: string;
  language: string;
  theme: string;
}
