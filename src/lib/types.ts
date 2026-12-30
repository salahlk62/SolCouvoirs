export type OperatingMode = 'demo' | 'lan' | 'cloud';

export type SpeciesKey = 'chicken' | 'duck' | 'turkey' | 'quail';

export type MetricStatusLevel = 'optimal' | 'warning' | 'danger' | 'offline';

export type AlertSeverity = 'critical' | 'warning' | 'info';

export type NavTab = 'dashboard' | 'reports' | 'fleet' | 'engineering';

/** Exact Sol Couvoirs ESP32 <-> Cloud Data Contract */
export interface CouvoirTelemetry {
  couvoirId: string;
  sensorOk: boolean;
  temp: number;
  hum: number;
  heaterOn: boolean;
  turnerOn: boolean;
  alarm: boolean;
  uptimeSec: number;
  updatedAt: number;
}

export interface HistoryPoint {
  ts: number;
  temp: number;
  hum: number;
  heaterOn: boolean;
  turnerOn: boolean;
  sensorOk: boolean;
  alarm: boolean;
}

export interface Thresholds {
  tempMin: number;
  tempMax: number;
  tempTarget: number;
  humMin: number;
  humMax: number;
  humTarget: number;
  hatchHumMin: number;
  hatchHumMax: number;
}

export interface BatchInfo {
  species: SpeciesKey;
  batchCode: string;
  eggCount: number;
  startedAt: number;
  totalDays: number;
  hatchLockdownDay: number;
}

export interface CouvoirConfig {
  id: string;
  name: string;
  branch: string;
  capacity: number;
  lanIp: string;
  sensorModel: 'SHT30' | 'DHT22';
  controllerModel: string;
  thresholds: Thresholds;
  batch: BatchInfo;
  live: CouvoirTelemetry;
  history: HistoryPoint[];
}

export interface AlertEvent {
  id: string;
  couvoirId: string;
  severity: AlertSeverity;
  code: string;
  title: string;
  message: string;
  ts: number;
  acknowledged: boolean;
}

export interface TelemetryEvaluation {
  tempStatus: MetricStatusLevel;
  humStatus: MetricStatusLevel;
  overallStatus: MetricStatusLevel;
  tempLabel: string;
  humLabel: string;
  overallLabel: string;
  isOffline: boolean;
  ageSec: number;
  activeHumMin: number;
  activeHumMax: number;
  isHatchStage: boolean;
  incubationDay: number;
  reasons: string[];
}

export interface SpeciesPreset {
  key: SpeciesKey;
  label: string;
  totalDays: number;
  hatchLockdownDay: number;
  thresholds: Thresholds;
}
