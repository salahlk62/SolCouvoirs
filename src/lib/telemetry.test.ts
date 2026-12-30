import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateTelemetry,
  generateCsvContent,
  isOfflineTelemetry,
  pruneHistoryOlderThan48h,
  SPECIES_PRESETS,
  validateLanHost,
  validateTelemetryPayload,
  RETENTION_WINDOW_MS,
  OFFLINE_THRESHOLD_MS,
} from './telemetry';
import type { BatchInfo, CouvoirTelemetry, HistoryPoint } from './types';

const now = 1_766_368_000_000;
const chickenThresholds = SPECIES_PRESETS.chicken.thresholds;
const activeBatch: BatchInfo = {
  species: 'chicken',
  batchCode: 'SC-2026-01',
  eggCount: 520,
  startedAt: now - 11 * 24 * 60 * 60 * 1000, // Day 12
  totalDays: 21,
  hatchLockdownDay: 18,
};

const baseLive: CouvoirTelemetry = {
  couvoirId: 'sol-couvoir-01',
  sensorOk: true,
  temp: 37.6,
  hum: 58.0,
  heaterOn: true,
  turnerOn: false,
  alarm: false,
  uptimeSec: 14820,
  updatedAt: now - 3_000,
};

test('evaluateTelemetry reports optimal status within safe range', () => {
  const result = evaluateTelemetry(baseLive, chickenThresholds, activeBatch, now);
  assert.equal(result.overallStatus, 'optimal');
  assert.equal(result.tempStatus, 'optimal');
  assert.equal(result.humStatus, 'optimal');
  assert.equal(result.isOffline, false);
  assert.equal(result.incubationDay, 12);
  assert.equal(result.isHatchStage, false);
});

test('evaluateTelemetry flags critical overheat and buzzer alarm', () => {
  const result = evaluateTelemetry(
    { ...baseLive, temp: 38.8, alarm: true },
    chickenThresholds,
    activeBatch,
    now
  );
  assert.equal(result.tempStatus, 'danger');
  assert.equal(result.overallStatus, 'danger');
  assert.equal(result.overallLabel, 'تنبيه حرج');
  assert.ok(result.reasons.length >= 2);
});

test('evaluateTelemetry flags offline strictly past 30 seconds', () => {
  assert.equal(isOfflineTelemetry(now - OFFLINE_THRESHOLD_MS, now), false);
  assert.equal(isOfflineTelemetry(now - OFFLINE_THRESHOLD_MS - 1, now), true);

  const result = evaluateTelemetry(
    { ...baseLive, updatedAt: now - 45_000 },
    chickenThresholds,
    activeBatch,
    now
  );
  assert.equal(result.isOffline, true);
  assert.equal(result.overallStatus, 'offline');
});

test('evaluateTelemetry applies hatch-stage humidity window on day 18+', () => {
  const hatchBatch: BatchInfo = {
    ...activeBatch,
    startedAt: now - 19 * 24 * 60 * 60 * 1000, // Day 20
  };
  const result = evaluateTelemetry({ ...baseLive, hum: 70 }, chickenThresholds, hatchBatch, now);
  assert.equal(result.isHatchStage, true);
  assert.equal(result.humStatus, 'optimal');
  assert.equal(result.activeHumMin, 65);
});

test('pruneHistoryOlderThan48h removes expired points and keeps recent ones', () => {
  const points: HistoryPoint[] = [
    { ts: now - RETENTION_WINDOW_MS - 60_000, temp: 37.5, hum: 55, heaterOn: false, turnerOn: false, sensorOk: true, alarm: false },
    { ts: now - RETENTION_WINDOW_MS + 60_000, temp: 37.6, hum: 56, heaterOn: true, turnerOn: false, sensorOk: true, alarm: false },
    { ts: now - 10_000, temp: 37.7, hum: 57, heaterOn: true, turnerOn: true, sensorOk: true, alarm: false },
  ];
  const { kept, removedCount } = pruneHistoryOlderThan48h(points, now);
  assert.equal(removedCount, 1);
  assert.equal(kept.length, 2);
  assert.ok(kept[0].ts < kept[1].ts);
});

test('validateTelemetryPayload accepts exact Data Contract and rejects bad values', () => {
  const good = validateTelemetryPayload(baseLive, 'sol-couvoir-01');
  assert.equal(good.valid, true);
  const badTemp = validateTelemetryPayload({ ...baseLive, temp: 120 }, 'sol-couvoir-01');
  assert.equal(badTemp.valid, false);
  const badSensor = validateTelemetryPayload({ ...baseLive, sensorOk: 'yes' }, 'sol-couvoir-01');
  assert.equal(badSensor.valid, false);
});

test('validateLanHost validates IPv4 and .local addresses safely', () => {
  assert.equal(validateLanHost('192.168.1.45').normalizedUrl, 'http://192.168.1.45/api/status');
  assert.equal(validateLanHost('couvoir01.local').valid, true);
  assert.equal(validateLanHost('999.1.1.1').valid, false);
  assert.equal(validateLanHost('javascript:alert(1)').valid, false);
});

test('generateCsvContent prepends UTF-8 BOM and neutralizes formula prefixes', () => {
  const csv = generateCsvContent(
    '=BAD()',
    [{ ts: now, temp: 37.6, hum: 58, heaterOn: true, turnerOn: false, sensorOk: true, alarm: false }],
    chickenThresholds
  );
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\'=BAD()"'));
  assert.ok(csv.includes('37.60'));
});
