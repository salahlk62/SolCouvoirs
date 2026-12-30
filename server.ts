import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  DAY_MS,
  evaluateTelemetry,
  generateCsvContent,
  pruneHistoryOlderThan48h,
  RETENTION_WINDOW_MS,
  SPECIES_PRESETS,
  validateTelemetryPayload,
} from './src/lib/telemetry';
import type {
  AlertEvent,
  AlertSeverity,
  CouvoirConfig,
  HistoryPoint,
  SpeciesKey,
} from './src/lib/types';

interface PersistedStore {
  couvoirs: Record<string, CouvoirConfig>;
  alerts: AlertEvent[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'sol-couvoirs-store.json');
const PORT = Number(process.env.PORT) || 3000;

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function buildSeedHistory(
  seed: number,
  targetTemp: number,
  targetHum: number,
  now: number,
  includeExpiredSample: boolean
): HistoryPoint[] {
  const rand = seededRandom(seed);
  const points: HistoryPoint[] = [];
  const stepMs = 15 * 60 * 1000; // 15-min interval (matches ESP32 firmware)
  const startOffsetHours = includeExpiredSample ? 52 : 36;
  const totalSteps = Math.floor((startOffsetHours * 60 * 60 * 1000) / stepMs);

  for (let i = totalSteps; i >= 0; i--) {
    const ts = now - i * stepMs;
    const wave = Math.sin(i * 0.25) * 0.16;
    const humWave = Math.cos(i * 0.2) * 2.2;
    const temp = Number((targetTemp + wave + (rand() - 0.5) * 0.14).toFixed(2));
    const hum = Number((targetHum + humWave + (rand() - 0.5) * 2.0).toFixed(1));
    const heaterOn = temp < targetTemp + 0.04;
    const turnerOn = i % 8 === 0;
    points.push({
      ts,
      temp,
      hum,
      heaterOn,
      turnerOn,
      sensorOk: true,
      alarm: false,
    });
  }
  return points;
}

function createInitialStore(): PersistedStore {
  const now = Date.now();
  const c1: CouvoirConfig = {
    id: 'sol-couvoir-01',
    name: 'حاضنة النور الرئيسية',
    branch: 'الفرع الرئيسي — جناح التفقيس أ',
    capacity: 1056,
    lanIp: '192.168.1.45',
    sensorModel: 'SHT30',
    controllerModel: 'XM-18 + ESP32-WROOM',
    thresholds: { ...SPECIES_PRESETS.chicken.thresholds },
    batch: {
      species: 'chicken',
      batchCode: 'SC-2026-014',
      eggCount: 980,
      startedAt: now - 11 * DAY_MS,
      totalDays: 21,
      hatchLockdownDay: 18,
    },
    live: {
      couvoirId: 'sol-couvoir-01',
      sensorOk: true,
      temp: 37.6,
      hum: 56.5,
      heaterOn: true,
      turnerOn: false,
      alarm: false,
      uptimeSec: 14820,
      updatedAt: now - 2_000,
    },
    // Includes a few >48h points so the 48h auto-cleanup action demonstrates real pruning immediately
    history: buildSeedHistory(101, 37.6, 56.0, now, true),
  };

  const c2: CouvoirConfig = {
    id: 'sol-couvoir-02',
    name: 'حاضنة الواحة للبط',
    branch: 'الفرع الرئيسي — جناح التفقيس ب',
    capacity: 528,
    lanIp: '192.168.1.46',
    sensorModel: 'SHT30',
    controllerModel: 'XM-18 + ESP32-WROOM',
    thresholds: { ...SPECIES_PRESETS.duck.thresholds },
    batch: {
      species: 'duck',
      batchCode: 'SC-2026-019',
      eggCount: 460,
      startedAt: now - 25 * DAY_MS, // Hatching lockdown stage
      totalDays: 28,
      hatchLockdownDay: 25,
    },
    live: {
      couvoirId: 'sol-couvoir-02',
      sensorOk: true,
      temp: 37.5,
      hum: 73.2,
      heaterOn: false,
      turnerOn: false,
      alarm: false,
      uptimeSec: 42150,
      updatedAt: now - 3_000,
    },
    history: buildSeedHistory(202, 37.5, 72.5, now, false),
  };

  const c3: CouvoirConfig = {
    id: 'sol-couvoir-03',
    name: 'حاضنة السمان شبه الصناعية',
    branch: 'مزرعة الجنوب — الوحدة 2',
    capacity: 1200,
    lanIp: '192.168.1.48',
    sensorModel: 'DHT22',
    controllerModel: 'XM-18 + ESP32-S3',
    thresholds: { ...SPECIES_PRESETS.quail.thresholds },
    batch: {
      species: 'quail',
      batchCode: 'SC-2026-022',
      eggCount: 1120,
      startedAt: now - 5 * DAY_MS,
      totalDays: 17,
      hatchLockdownDay: 14,
    },
    live: {
      couvoirId: 'sol-couvoir-03',
      sensorOk: true,
      temp: 38.05,
      hum: 46.8,
      heaterOn: false,
      turnerOn: true,
      alarm: false,
      uptimeSec: 9410,
      updatedAt: now - 4_000,
    },
    history: buildSeedHistory(303, 37.7, 52.0, now, false),
  };

  const alerts: AlertEvent[] = [
    {
      id: 'alt-seed-1',
      couvoirId: 'sol-couvoir-03',
      severity: 'warning',
      code: 'HUM_LOW',
      title: 'انخفاض الرطوبة عن النطاق',
      message: 'حاضنة السمان سجّلت 46.8% مقارنة بالحد الأدنى 48%. يُنصح بفحص خزان المرطّب.',
      ts: now - 14 * 60 * 1000,
      acknowledged: false,
    },
    {
      id: 'alt-seed-2',
      couvoirId: 'sol-couvoir-02',
      severity: 'info',
      code: 'HATCH_STAGE',
      title: 'دخول مرحلة التفقيس النهائي',
      message: 'الدفعة SC-2026-019 وصلت إلى اليوم 26 وتم تفعيل نطاق الرطوبة المرتفع (70%–80%).',
      ts: now - 3 * 60 * 60 * 1000,
      acknowledged: true,
    },
    {
      id: 'alt-seed-3',
      couvoirId: 'sol-couvoir-01',
      severity: 'info',
      code: 'TURNER_CYCLE',
      title: 'اكتملت دورة التقليب الآلي',
      message: 'تم التحقق من استجابة محرك التقليب عبر العازل الضوئي PC817 (GPIO 19).',
      ts: now - 55 * 60 * 1000,
      acknowledged: true,
    },
  ];

  return {
    couvoirs: {
      [c1.id]: c1,
      [c2.id]: c2,
      [c3.id]: c3,
    },
    alerts,
  };
}

let store: PersistedStore;

function loadStore(): PersistedStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedStore;
      if (parsed && parsed.couvoirs && Object.keys(parsed.couvoirs).length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Could not read persisted store, re-seeding:', err);
  }
  const initial = createInitialStore();
  saveStore(initial);
  return initial;
}

function saveStore(next: PersistedStore): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(next, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Could not persist store:', err);
  }
}

function appendAlert(
  couvoirId: string,
  severity: AlertSeverity,
  code: string,
  title: string,
  message: string
): AlertEvent {
  const now = Date.now();
  const entry: AlertEvent = {
    id: `alt-${now}-${Math.floor(Math.random() * 1000)}`,
    couvoirId,
    severity,
    code,
    title,
    message,
    ts: now,
    acknowledged: false,
  };
  store.alerts.unshift(entry);
  if (store.alerts.length > 200) {
    store.alerts = store.alerts.slice(0, 200);
  }
  return entry;
}

function safeCouvoirId(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{2,47}$/.test(trimmed)) return null;
  return trimmed;
}

function isValidLanIpOrEmpty(raw: unknown): boolean {
  if (typeof raw !== 'string' || !raw.trim()) return true;
  const host = raw.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').split(':')[0];
  if (/^[a-z0-9-]+\.local$/i.test(host)) return true;
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(host)) return false;
  return host.split('.').map(Number).every((n) => n >= 0 && n <= 255);
}

store = loadStore();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'sol-couvoirs', time: Date.now() });
  });

  app.get('/api/couvoirs', (_req, res) => {
    const now = Date.now();
    const list = Object.values(store.couvoirs).map((c) => {
      const pruned = pruneHistoryOlderThan48h(c.history, now);
      return {
        ...c,
        historyCount: c.history.length,
        expiredCount: pruned.removedCount,
        history: undefined,
      };
    });
    res.json({ couvoirs: list, serverTime: now });
  });

  app.post('/api/couvoirs', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const id = typeof body.id === 'string' ? safeCouvoirId(body.id) : null;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const branch = typeof body.branch === 'string' ? body.branch.trim() : '';
    const speciesRaw = typeof body.species === 'string' ? body.species : 'chicken';
    const capacity = Number(body.capacity);
    const sensorModel = body.sensorModel === 'DHT22' ? 'DHT22' : 'SHT30';
    const lanIp = typeof body.lanIp === 'string' ? body.lanIp.trim() : '';

    if (!id) {
      res.status(400).json({ error: 'المعرّف يجب أن يحتوي على أحرف إنجليزية صغيرة وأرقام وشرطات فقط (مثل sol-couvoir-04).' });
      return;
    }
    if (store.couvoirs[id]) {
      res.status(409).json({ error: 'يوجد بالفعل حاضنة بهذا المعرّف.' });
      return;
    }
    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'يرجى إدخال اسم واضح للحاضنة.' });
      return;
    }
    if (!Number.isFinite(capacity) || capacity < 10 || capacity > 100000) {
      res.status(400).json({ error: 'السعة يجب أن تكون بين 10 و 100,000 بيضة.' });
      return;
    }
    if (!isValidLanIpOrEmpty(lanIp)) {
      res.status(400).json({ error: 'عنوان IP المحلي غير صالح.' });
      return;
    }
    const species: SpeciesKey =
      speciesRaw === 'duck' || speciesRaw === 'turkey' || speciesRaw === 'quail'
        ? speciesRaw
        : 'chicken';
    const preset = SPECIES_PRESETS[species];
    const now = Date.now();
    const created: CouvoirConfig = {
      id,
      name,
      branch: branch || 'الفرع الرئيسي',
      capacity: Math.floor(capacity),
      lanIp,
      sensorModel,
      controllerModel: 'XM-18 + ESP32-WROOM',
      thresholds: { ...preset.thresholds },
      batch: {
        species,
        batchCode: `SC-${new Date(now).getFullYear()}-${String(Object.keys(store.couvoirs).length + 15).padStart(3, '0')}`,
        eggCount: Math.min(Math.floor(capacity), Math.floor(capacity * 0.9)),
        startedAt: now,
        totalDays: preset.totalDays,
        hatchLockdownDay: preset.hatchLockdownDay,
      },
      live: {
        couvoirId: id,
        sensorOk: true,
        temp: preset.thresholds.tempTarget,
        hum: preset.thresholds.humTarget,
        heaterOn: true,
        turnerOn: false,
        alarm: false,
        uptimeSec: 120,
        updatedAt: now,
      },
      history: buildSeedHistory(now % 9999, preset.thresholds.tempTarget, preset.thresholds.humTarget, now, false),
    };
    store.couvoirs[id] = created;
    appendAlert(id, 'info', 'COUVOIR_ADDED', 'تمت إضافة حاضنة جديدة', `تم تسجيل ${name} (${id}) بسعة ${capacity} بيضة.`);
    saveStore(store);
    res.status(201).json({ couvoir: { ...created, history: undefined, historyCount: created.history.length, expiredCount: 0 } });
  });

  app.delete('/api/couvoirs/:id', (req, res) => {
    const id = safeCouvoirId(req.params.id);
    if (!id || !store.couvoirs[id]) {
      res.status(404).json({ error: 'الحاضنة غير موجودة.' });
      return;
    }
    if (Object.keys(store.couvoirs).length <= 1) {
      res.status(400).json({ error: 'لا يمكن حذف آخر حاضنة في المنصة.' });
      return;
    }
    delete store.couvoirs[id];
    store.alerts = store.alerts.filter((a) => a.couvoirId !== id);
    saveStore(store);
    res.json({ deleted: id });
  });

  app.put('/api/couvoirs/:id/settings', (req, res) => {
    const id = safeCouvoirId(req.params.id);
    const couvoir = id ? store.couvoirs[id] : undefined;
    if (!couvoir) {
      res.status(404).json({ error: 'الحاضنة غير موجودة.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    if (typeof body.name === 'string' && body.name.trim().length >= 2) {
      couvoir.name = body.name.trim().slice(0, 80);
    }
    if (typeof body.branch === 'string' && body.branch.trim()) {
      couvoir.branch = body.branch.trim().slice(0, 80);
    }
    if (typeof body.lanIp === 'string') {
      if (!isValidLanIpOrEmpty(body.lanIp)) {
        res.status(400).json({ error: 'عنوان IP المحلي غير صالح.' });
        return;
      }
      couvoir.lanIp = body.lanIp.trim();
    }
    if (body.thresholds && typeof body.thresholds === 'object') {
      const th = body.thresholds as Record<string, unknown>;
      const tMin = Number(th.tempMin);
      const tMax = Number(th.tempMax);
      const hMin = Number(th.humMin);
      const hMax = Number(th.humMax);
      if (
        !Number.isFinite(tMin) ||
        !Number.isFinite(tMax) ||
        tMin < 30 ||
        tMax > 42 ||
        tMin >= tMax
      ) {
        res.status(400).json({ error: 'نطاق الحرارة غير منطقي (الحد الأدنى يجب أن يكون أقل من الأقصى بين 30 و 42).' });
        return;
      }
      if (
        !Number.isFinite(hMin) ||
        !Number.isFinite(hMax) ||
        hMin < 15 ||
        hMax > 95 ||
        hMin >= hMax
      ) {
        res.status(400).json({ error: 'نطاق الرطوبة غير منطقي (بين 15% و 95%).' });
        return;
      }
      couvoir.thresholds = {
        ...couvoir.thresholds,
        tempMin: Number(tMin.toFixed(1)),
        tempMax: Number(tMax.toFixed(1)),
        tempTarget: Number(((tMin + tMax) / 2).toFixed(1)),
        humMin: Math.round(hMin),
        humMax: Math.round(hMax),
        humTarget: Math.round((hMin + hMax) / 2),
      };
    }
    if (typeof body.incubationDay === 'number' && Number.isFinite(body.incubationDay)) {
      const day = Math.max(1, Math.min(couvoir.batch.totalDays, Math.floor(body.incubationDay)));
      couvoir.batch.startedAt = Date.now() - (day - 1) * DAY_MS;
    }
    saveStore(store);
    res.json({ couvoir: { ...couvoir, history: undefined, historyCount: couvoir.history.length } });
  });

  app.get('/api/couvoirs/:id/history', (req, res) => {
    const id = safeCouvoirId(req.params.id);
    const couvoir = id ? store.couvoirs[id] : undefined;
    if (!couvoir) {
      res.status(404).json({ error: 'الحاضنة غير موجودة.' });
      return;
    }
    const now = Date.now();
    const hours = Number(req.query.hours) || 24;
    const clampedHours = Math.max(1, Math.min(48, hours));
    const pruned = pruneHistoryOlderThan48h(couvoir.history, now);
    const windowCutoff = now - clampedHours * 60 * 60 * 1000;
    const points = pruned.kept.filter((pt) => pt.ts >= windowCutoff);
    res.json({
      couvoirId: id,
      points,
      totalStored: couvoir.history.length,
      expiredCount: pruned.removedCount,
      retentionCutoffTs: now - RETENTION_WINDOW_MS,
      serverTime: now,
    });
  });

  app.post('/api/couvoirs/:id/telemetry', (req, res) => {
    const id = safeCouvoirId(req.params.id);
    const couvoir = id ? store.couvoirs[id] : undefined;
    if (!id || !couvoir) {
      res.status(404).json({ error: 'الحاضنة غير موجودة.' });
      return;
    }
    const validation = validateTelemetryPayload(req.body, id);
    if (validation.valid === false) {
      res.status(400).json({ error: validation.error });
      return;
    }
    const data = validation.data;
    const now = Date.now();
    // Use server timestamp when client payload omits updatedAt or is from simulator
    const updatedAt = req.query.preserveTs === '1' ? data.updatedAt : now;
    couvoir.live = { ...data, couvoirId: id, updatedAt };

    const recordHistory = req.query.history === '1' || data.alarm || !data.sensorOk;
    if (recordHistory) {
      couvoir.history.push({
        ts: updatedAt,
        temp: data.temp,
        hum: data.hum,
        heaterOn: data.heaterOn,
        turnerOn: data.turnerOn,
        sensorOk: data.sensorOk,
        alarm: data.alarm,
      });
    }

    const evaluation = evaluateTelemetry(couvoir.live, couvoir.thresholds, couvoir.batch, now);
    if (evaluation.overallStatus === 'danger') {
      appendAlert(
        id,
        'critical',
        !data.sensorOk ? 'SENSOR_FAULT' : 'CRITICAL_RANGE',
        !data.sensorOk ? 'عطل في حساس SHT30/DHT22' : 'تنبيه حرج في قراءات الحاضنة',
        evaluation.reasons[0] || `حرارة ${data.temp}°C / رطوبة ${data.hum}%`
      );
    } else if (evaluation.overallStatus === 'warning') {
      appendAlert(
        id,
        'warning',
        'OUT_OF_RANGE',
        'القراءات خارج النطاق المثالي',
        evaluation.reasons[0] || `حرارة ${data.temp}°C / رطوبة ${data.hum}%`
      );
    }

    saveStore(store);
    res.json({ live: couvoir.live, evaluation, serverTime: now });
  });

  app.post('/api/couvoirs/:id/simulate-event', (req, res) => {
    const id = safeCouvoirId(req.params.id);
    const couvoir = id ? store.couvoirs[id] : undefined;
    if (!id || !couvoir) {
      res.status(404).json({ error: 'الحاضنة غير موجودة.' });
      return;
    }
    const scenario = String((req.body as Record<string, unknown>)?.scenario || 'normal');
    const now = Date.now();
    const t = couvoir.thresholds;
    let next = { ...couvoir.live, couvoirId: id, uptimeSec: couvoir.live.uptimeSec + 5, updatedAt: now };

    if (scenario === 'normal') {
      next = {
        ...next,
        sensorOk: true,
        temp: t.tempTarget,
        hum: t.humTarget,
        heaterOn: true,
        turnerOn: false,
        alarm: false,
      };
      appendAlert(id, 'info', 'SIM_NORMAL', 'عودة القراءات إلى الوضع المثالي', `استقرت الحرارة عند ${t.tempTarget}°C والرطوبة عند ${t.humTarget}%.`);
    } else if (scenario === 'overheat') {
      next = {
        ...next,
        sensorOk: true,
        temp: Number((t.tempMax + 0.9).toFixed(1)),
        hum: t.humTarget,
        heaterOn: false,
        alarm: true,
      };
      appendAlert(id, 'critical', 'TEMP_HIGH', 'ارتفاع حرج في الحرارة', `تم رصد ${next.temp}°C داخل ${couvoir.name}. تفعيل جرس الإنذار المحلي.`);
    } else if (scenario === 'lowhum') {
      next = {
        ...next,
        sensorOk: true,
        temp: t.tempTarget,
        hum: Math.max(25, t.humMin - 12),
        heaterOn: true,
        alarm: true,
      };
      appendAlert(id, 'critical', 'HUM_CRITICAL', 'جفاف حرج داخل الحاضنة', `هبطت الرطوبة إلى ${next.hum}% — تحقق من المرطّب ومستوى الماء فوراً.`);
    } else if (scenario === 'sensor_fault') {
      next = {
        ...next,
        sensorOk: false,
        temp: 0,
        hum: 0,
        alarm: true,
      };
      appendAlert(id, 'critical', 'SENSOR_FAIL', 'انقطاع قراءة الحساس المستقل', 'عطل في اتصال SHT30 (isnan). يتحكم XM-18 حالياً بشكل مستقل (Fail-safe).');
    } else if (scenario === 'offline') {
      next = {
        ...next,
        updatedAt: now - 48_000,
      };
      appendAlert(id, 'warning', 'STREAM_OFFLINE', 'انقطع بث البيانات (>30 ثانية)', 'لم يتم استلام حزمة JSON جديدة منذ 48 ثانية. تم تفعيل مؤشر Offline.');
    } else if (scenario === 'snapshot') {
      couvoir.history.push({
        ts: now,
        temp: next.temp,
        hum: next.hum,
        heaterOn: next.heaterOn,
        turnerOn: next.turnerOn,
        sensorOk: next.sensorOk,
        alarm: next.alarm,
      });
      saveStore(store);
      res.json({ live: next, addedHistory: true, totalStored: couvoir.history.length });
      return;
    }

    couvoir.live = next;
    if (scenario !== 'offline') {
      couvoir.history.push({
        ts: now,
        temp: next.temp,
        hum: next.hum,
        heaterOn: next.heaterOn,
        turnerOn: next.turnerOn,
        sensorOk: next.sensorOk,
        alarm: next.alarm,
      });
    }
    saveStore(store);
    res.json({ live: couvoir.live, serverTime: now });
  });

  app.post('/api/couvoirs/:id/cleanup', (req, res) => {
    const id = safeCouvoirId(req.params.id);
    const couvoir = id ? store.couvoirs[id] : undefined;
    if (!id || !couvoir) {
      res.status(404).json({ error: 'الحاضنة غير موجودة.' });
      return;
    }
    const now = Date.now();
    const { kept, removedCount, cutoffTs } = pruneHistoryOlderThan48h(couvoir.history, now);
    couvoir.history = kept;
    if (removedCount > 0) {
      appendAlert(
        id,
        'info',
        'RETENTION_CLEANUP',
        'تنظيف تلقائي للسجل الزمني (+48 ساعة)',
        `تم حذف ${removedCount} نقطة تاريخية أقدم من 48 ساعة والاحتفاظ بـ ${kept.length} نقطة.`
      );
    }
    saveStore(store);
    res.json({ removedCount, keptCount: kept.length, cutoffTs });
  });

  app.get('/api/couvoirs/:id/alerts', (req, res) => {
    const id = safeCouvoirId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'معرّف غير صالح.' });
      return;
    }
    const list = req.params.id === 'all' ? store.alerts : store.alerts.filter((a) => a.couvoirId === id);
    res.json({ alerts: list.slice(0, 60) });
  });

  app.post('/api/couvoirs/:id/alerts/ack', (req, res) => {
    const alertId = String((req.body as Record<string, unknown>)?.alertId || '');
    if (alertId === 'ALL') {
      const id = safeCouvoirId(req.params.id);
      store.alerts.forEach((a) => {
        if (!id || a.couvoirId === id) a.acknowledged = true;
      });
    } else {
      const target = store.alerts.find((a) => a.id === alertId);
      if (target) target.acknowledged = true;
    }
    saveStore(store);
    res.json({ ok: true });
  });

  app.get('/api/couvoirs/:id/export.csv', (req, res) => {
    const id = safeCouvoirId(req.params.id);
    const couvoir = id ? store.couvoirs[id] : undefined;
    if (!id || !couvoir) {
      res.status(404).json({ error: 'الحاضنة غير موجودة.' });
      return;
    }
    const pruned = pruneHistoryOlderThan48h(couvoir.history, Date.now());
    const csv = generateCsvContent(id, pruned.kept, couvoir.thresholds);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${id}-history.csv"`);
    res.send(csv);
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Sol Couvoirs server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
