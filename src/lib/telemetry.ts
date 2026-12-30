import type {
  BatchInfo,
  CouvoirTelemetry,
  HistoryPoint,
  MetricStatusLevel,
  SpeciesKey,
  SpeciesPreset,
  TelemetryEvaluation,
  Thresholds,
} from './types';

export const OFFLINE_THRESHOLD_MS = 30_000;
export const RETENTION_WINDOW_MS = 48 * 60 * 60 * 1000; // 48 hours
export const DAY_MS = 24 * 60 * 60 * 1000;

export const SPECIES_PRESETS: Record<SpeciesKey, SpeciesPreset> = {
  chicken: {
    key: 'chicken',
    label: 'دجاج',
    totalDays: 21,
    hatchLockdownDay: 18,
    thresholds: {
      tempMin: 37.2,
      tempMax: 37.9,
      tempTarget: 37.6,
      humMin: 50,
      humMax: 60,
      humTarget: 55,
      hatchHumMin: 65,
      hatchHumMax: 75,
    },
  },
  duck: {
    key: 'duck',
    label: 'بط',
    totalDays: 28,
    hatchLockdownDay: 25,
    thresholds: {
      tempMin: 37.1,
      tempMax: 37.8,
      tempTarget: 37.5,
      humMin: 55,
      humMax: 65,
      humTarget: 60,
      hatchHumMin: 70,
      hatchHumMax: 80,
    },
  },
  turkey: {
    key: 'turkey',
    label: 'ديك رومي',
    totalDays: 28,
    hatchLockdownDay: 25,
    thresholds: {
      tempMin: 37.2,
      tempMax: 37.8,
      tempTarget: 37.5,
      humMin: 52,
      humMax: 62,
      humTarget: 57,
      hatchHumMin: 68,
      hatchHumMax: 76,
    },
  },
  quail: {
    key: 'quail',
    label: 'سمان',
    totalDays: 17,
    hatchLockdownDay: 14,
    thresholds: {
      tempMin: 37.3,
      tempMax: 38.0,
      tempTarget: 37.7,
      humMin: 48,
      humMax: 58,
      humTarget: 53,
      hatchHumMin: 65,
      hatchHumMax: 74,
    },
  },
};

export function getIncubationDay(batch: BatchInfo, nowMs: number = Date.now()): number {
  const elapsed = Math.max(0, nowMs - batch.startedAt);
  const day = Math.floor(elapsed / DAY_MS) + 1;
  return Math.min(batch.totalDays, Math.max(1, day));
}

export function isOfflineTelemetry(updatedAt: number, nowMs: number = Date.now()): boolean {
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) return true;
  return nowMs - updatedAt > OFFLINE_THRESHOLD_MS;
}

export function evaluateTelemetry(
  live: CouvoirTelemetry,
  thresholds: Thresholds,
  batch: BatchInfo,
  nowMs: number = Date.now()
): TelemetryEvaluation {
  const ageSec = Math.max(0, Math.floor((nowMs - live.updatedAt) / 1000));
  const isOffline = isOfflineTelemetry(live.updatedAt, nowMs);
  const incubationDay = getIncubationDay(batch, nowMs);
  const isHatchStage = incubationDay >= batch.hatchLockdownDay;
  const activeHumMin = isHatchStage ? thresholds.hatchHumMin : thresholds.humMin;
  const activeHumMax = isHatchStage ? thresholds.hatchHumMax : thresholds.humMax;
  const reasons: string[] = [];

  if (isOffline) {
    reasons.push(`انقطع البث منذ أكثر من 30 ثانية (${ageSec} ثانية)`);
  }

  if (!live.sensorOk) {
    reasons.push('عطل في قراءة حساس الحرارة والرطوبة المستقل');
  }

  let tempStatus: MetricStatusLevel = 'optimal';
  let tempLabel = 'مثالية';
  if (isOffline) {
    tempStatus = 'offline';
    tempLabel = 'بيانات قديمة';
  } else if (!live.sensorOk || !Number.isFinite(live.temp)) {
    tempStatus = 'danger';
    tempLabel = 'عطل حساس';
  } else if (live.temp >= thresholds.tempMax + 0.5 || live.temp <= thresholds.tempMin - 0.7) {
    tempStatus = 'danger';
    tempLabel = live.temp > thresholds.tempMax ? 'ارتفاع حرج' : 'انخفاض حرج';
    reasons.push(
      live.temp > thresholds.tempMax
        ? `الحرارة (\u2066${live.temp.toFixed(1)}°C\u2069) تجاوزت الحد الأقصى بشكل حرج`
        : `الحرارة (\u2066${live.temp.toFixed(1)}°C\u2069) هبطت دون الحد الأدنى بشكل حرج`
    );
  } else if (live.temp > thresholds.tempMax || live.temp < thresholds.tempMin) {
    tempStatus = 'warning';
    tempLabel = live.temp > thresholds.tempMax ? 'فوق النطاق' : 'دون النطاق';
    reasons.push(
      live.temp > thresholds.tempMax
        ? `الحرارة أعلى من النطاق المثالي (\u2066${thresholds.tempMax.toFixed(1)}°C\u2069)`
        : `الحرارة أقل من النطاق المثالي (\u2066${thresholds.tempMin.toFixed(1)}°C\u2069)`
    );
  }

  let humStatus: MetricStatusLevel = 'optimal';
  let humLabel = 'مثالية';
  if (isOffline) {
    humStatus = 'offline';
    humLabel = 'بيانات قديمة';
  } else if (!live.sensorOk || !Number.isFinite(live.hum)) {
    humStatus = 'danger';
    humLabel = 'عطل حساس';
  } else if (live.hum >= activeHumMax + 10 || live.hum <= activeHumMin - 10) {
    humStatus = 'danger';
    humLabel = live.hum > activeHumMax ? 'رطوبة مرتفعة جداً' : 'جفاف حرج';
    reasons.push(
      live.hum > activeHumMax
        ? `الرطوبة (\u2066${live.hum.toFixed(0)}%\u2069) مرتفعة بشكل حرج`
        : `الرطوبة (\u2066${live.hum.toFixed(0)}%\u2069) منخفضة بشكل حرج`
    );
  } else if (live.hum > activeHumMax || live.hum < activeHumMin) {
    humStatus = 'warning';
    humLabel = live.hum > activeHumMax ? 'فوق النطاق' : 'دون النطاق';
    reasons.push(
      live.hum > activeHumMax
        ? `الرطوبة أعلى من النطاق المستهدف (\u2066${activeHumMax}%\u2069)`
        : `الرطوبة أقل من النطاق المستهدف (\u2066${activeHumMin}%\u2069)`
    );
  }

  if (live.alarm && !isOffline) {
    reasons.push('مؤشر الإنذار المحلي (Buzzer) مفعّل');
  }

  let overallStatus: MetricStatusLevel = 'optimal';
  let overallLabel = 'مثالية ومستقرة';
  if (isOffline) {
    overallStatus = 'offline';
    overallLabel = 'منقطع (Offline)';
  } else if (
    !live.sensorOk ||
    live.alarm ||
    tempStatus === 'danger' ||
    humStatus === 'danger'
  ) {
    overallStatus = 'danger';
    overallLabel = 'تنبيه حرج';
  } else if (tempStatus === 'warning' || humStatus === 'warning') {
    overallStatus = 'warning';
    overallLabel = 'خارج النطاق';
  }

  return {
    tempStatus,
    humStatus,
    overallStatus,
    tempLabel,
    humLabel,
    overallLabel,
    isOffline,
    ageSec,
    activeHumMin,
    activeHumMax,
    isHatchStage,
    incubationDay,
    reasons,
  };
}

export function pruneHistoryOlderThan48h(
  history: HistoryPoint[],
  nowMs: number = Date.now()
): { kept: HistoryPoint[]; removedCount: number; cutoffTs: number } {
  const cutoffTs = nowMs - RETENTION_WINDOW_MS;
  const kept = history.filter((pt) => pt.ts >= cutoffTs).sort((a, b) => a.ts - b.ts);
  return {
    kept,
    removedCount: Math.max(0, history.length - kept.length),
    cutoffTs,
  };
}

export function formatUptimeAr(uptimeSec: number): string {
  const total = Math.max(0, Math.floor(uptimeSec));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days}ي ${hours}س ${minutes}د`;
  if (hours > 0) return `${hours}س ${String(minutes).padStart(2, '0')}د`;
  return `${minutes}د`;
}

export function formatClockAr(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '--:--';
  return new Date(ts).toLocaleTimeString('ar-MA', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatShortTime(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '--:--';
  return new Date(ts).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function validateTelemetryPayload(
  input: unknown,
  expectedCouvoirId: string
): { valid: true; data: CouvoirTelemetry } | { valid: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { valid: false, error: 'صيغة البيانات يجب أن تكون كائن JSON.' };
  }
  const obj = input as Record<string, unknown>;
  const couvoirId = typeof obj.couvoirId === 'string' && obj.couvoirId.trim()
    ? obj.couvoirId.trim()
    : expectedCouvoirId;

  if (!/^[a-z0-9][a-z0-9-]{2,47}$/i.test(couvoirId)) {
    return { valid: false, error: 'معرّف الحاضنة (couvoirId) غير صالح.' };
  }
  if (typeof obj.sensorOk !== 'boolean') {
    return { valid: false, error: 'الحقل sensorOk يجب أن يكون boolean.' };
  }
  const temp = Number(obj.temp);
  const hum = Number(obj.hum);
  if (!Number.isFinite(temp) || temp < -10 || temp > 80) {
    return { valid: false, error: 'قيمة الحرارة خارج النطاق المسموح (-10 إلى 80).' };
  }
  if (!Number.isFinite(hum) || hum < 0 || hum > 100) {
    return { valid: false, error: 'قيمة الرطوبة خارج النطاق المسموح (0 إلى 100).' };
  }
  if (typeof obj.heaterOn !== 'boolean' || typeof obj.turnerOn !== 'boolean' || typeof obj.alarm !== 'boolean') {
    return { valid: false, error: 'حالات السخان والتقليب والإنذار يجب أن تكون boolean.' };
  }
  const uptimeSec = Number(obj.uptimeSec ?? 0);
  if (!Number.isFinite(uptimeSec) || uptimeSec < 0) {
    return { valid: false, error: 'قيمة uptimeSec غير صالحة.' };
  }
  const updatedAtRaw = obj.updatedAt !== undefined ? Number(obj.updatedAt) : Date.now();
  const updatedAt = Number.isFinite(updatedAtRaw) && updatedAtRaw > 0 ? updatedAtRaw : Date.now();

  return {
    valid: true,
    data: {
      couvoirId,
      sensorOk: obj.sensorOk,
      temp: Number(temp.toFixed(2)),
      hum: Number(hum.toFixed(1)),
      heaterOn: obj.heaterOn,
      turnerOn: obj.turnerOn,
      alarm: obj.alarm,
      uptimeSec: Math.floor(uptimeSec),
      updatedAt,
    },
  };
}

export function validateLanHost(rawHost: string): { valid: boolean; normalizedUrl: string; error?: string } {
  const trimmed = rawHost.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: false, normalizedUrl: '', error: 'أدخل عنوان IP الخاص بشريحة ESP32.' };
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, normalizedUrl: '', error: 'يدعم البروتوكول http أو https فقط.' };
    }
    const host = parsed.hostname;
    const isIpv4 = /^(\d{1,3}\.){3}\d{1,3}$/.test(host);
    const isLocalName = /^[a-z0-9-]+\.local$/i.test(host);
    if (!isIpv4 && !isLocalName) {
      return { valid: false, normalizedUrl: '', error: 'أدخل عنوان IPv4 صحيحاً (مثل 192.168.1.45) أو اسم .local.' };
    }
    if (isIpv4) {
      const octets = host.split('.').map(Number);
      if (octets.some((n) => n < 0 || n > 255)) {
        return { valid: false, normalizedUrl: '', error: 'عنوان IPv4 يحتوي على رقم خارج النطاق 0-255.' };
      }
    }
    return { valid: true, normalizedUrl: `${parsed.origin}/api/status` };
  } catch {
    return { valid: false, normalizedUrl: '', error: 'صيغة عنوان الشبكة المحلية غير صحيحة.' };
  }
}

export function generateCsvContent(
  couvoirId: string,
  history: HistoryPoint[],
  thresholds: Thresholds
): string {
  const escape = (val: string | number) => {
    const str = String(val);
    // Neutralize formula injection in spreadsheet cells
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const header = [
    'معرّف الحاضنة',
    'التاريخ والوقت (ISO)',
    'الحرارة (°C)',
    'الرطوبة (%)',
    'السخان',
    'التقليب',
    'الحساس',
    'الإنذار',
    'حالة الحرارة',
  ].map(escape).join(',');

  const rows = history
    .slice()
    .sort((a, b) => b.ts - a.ts)
    .map((pt) => {
      const tempState = !pt.sensorOk
        ? 'عطل حساس'
        : pt.temp > thresholds.tempMax
        ? 'مرتفعة'
        : pt.temp < thresholds.tempMin
        ? 'منخفضة'
        : 'مثالية';
      return [
        couvoirId,
        new Date(pt.ts).toISOString(),
        pt.temp.toFixed(2),
        pt.hum.toFixed(1),
        pt.heaterOn ? 'يعمل' : 'متوقف',
        pt.turnerOn ? 'يعمل' : 'متوقف',
        pt.sensorOk ? 'سليم' : 'عطل',
        pt.alarm ? 'نعم' : 'لا',
        tempState,
      ].map(escape).join(',');
    });

  // Prepend UTF-8 BOM so Microsoft Excel reads Arabic cleanly
  return `\uFEFF${[header, ...rows].join('\n')}`;
}

export function buildGaugePercent(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || max <= min) return 0;
  return Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
}
