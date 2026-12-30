import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { EngineeringView } from './components/EngineeringView';
import { FleetView } from './components/FleetView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ReportsView } from './components/ReportsView';
import { useAlarmAudio } from './hooks/useAlarmAudio';
import {
  evaluateTelemetry,
  validateLanHost,
  validateTelemetryPayload,
} from './lib/telemetry';
import type {
  AlertEvent,
  CouvoirConfig,
  HistoryPoint,
  NavTab,
  OperatingMode,
  SpeciesKey,
} from './lib/types';

type FleetItem = Omit<CouvoirConfig, 'history'> & {
  historyCount?: number;
  expiredCount?: number;
};

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'dashboard', label: 'لوحة المراقبة' },
  { id: 'reports', label: 'السجل والتقارير' },
  { id: 'fleet', label: 'الحاضنات' },
  { id: 'engineering', label: 'الدليل الهندسي' },
];

export default function App() {
  const [nav, setNav] = useState<NavTab>('dashboard');
  const [mode, setMode] = useState<OperatingMode>('demo');
  const [couvoirs, setCouvoirs] = useState<FleetItem[]>([]);
  const [activeId, setActiveId] = useState<string>('sol-couvoir-01');
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [totalStored, setTotalStored] = useState(0);
  const [expiredCount, setExpiredCount] = useState(0);
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [rangeHours, setRangeHours] = useState(24);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [cleanupResult, setCleanupResult] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [lastRefreshAt, setLastRefreshAt] = useState(() => Date.now());

  // LAN mode state
  const [lanIpInput, setLanIpInput] = useState('192.168.1.45');
  const [lanError, setLanError] = useState<string | null>(null);
  const [lanConnected, setLanConnected] = useState(false);

  const demoFrozenOfflineRef = useRef(false);
  const pollingInFlightRef = useRef(false);

  const activeCouvoir = useMemo(() => {
    return couvoirs.find((c) => c.id === activeId) || couvoirs[0] || null;
  }, [couvoirs, activeId]);

  const evaluation = useMemo(() => {
    if (!activeCouvoir) return null;
    return evaluateTelemetry(
      activeCouvoir.live,
      activeCouvoir.thresholds,
      activeCouvoir.batch,
      nowMs
    );
  }, [activeCouvoir, nowMs]);

  const activeCouvoirRef = useRef<FleetItem | null>(activeCouvoir);
  const evaluationRef = useRef(evaluation);
  useEffect(() => {
    activeCouvoirRef.current = activeCouvoir;
  }, [activeCouvoir]);
  useEffect(() => {
    evaluationRef.current = evaluation;
  }, [evaluation]);

  const shouldAlarm = !!evaluation && (evaluation.overallStatus === 'danger' || evaluation.isOffline);
  const alarmAudio = useAlarmAudio(shouldAlarm);

  const fetchCouvoirs = useCallback(async (suppressError = false) => {
    try {
      const res = await fetch('/api/couvoirs', { cache: 'no-store' });
      if (!res.ok) throw new Error('تعذّر تحميل بيانات الحاضنات.');
      const data = (await res.json()) as { couvoirs: FleetItem[]; serverTime: number };
      setCouvoirs(data.couvoirs);
      setNowMs(data.serverTime || Date.now());
      setLastRefreshAt(Date.now());
      setApiError(null);
      return data.couvoirs;
    } catch (err) {
      if (!suppressError) {
        setApiError(
          err instanceof Error && !/failed to fetch/i.test(err.message)
            ? err.message
            : 'تعذّر الاتصال بالخادم حالياً. يرجى إعادة المحاولة.'
        );
      }
      return null;
    }
  }, []);

  const fetchHistory = useCallback(async (id: string, hours: number) => {
    try {
      const res = await fetch(`/api/couvoirs/${encodeURIComponent(id)}/history?hours=${hours}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        points: HistoryPoint[];
        totalStored: number;
        expiredCount: number;
      };
      setHistory(data.points);
      setTotalStored(data.totalStored);
      setExpiredCount(data.expiredCount);
    } catch {
      // Keep last known history points on transient network drop
    }
  }, []);

  const fetchAlerts = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/couvoirs/${encodeURIComponent(id)}/alerts`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as { alerts: AlertEvent[] };
      setAlerts(data.alerts);
    } catch {
      // Keep last known alerts on transient network drop
    }
  }, []);

  // Initial load
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const list = await fetchCouvoirs();
        if (!mounted || !list || list.length === 0) return;
        const initialId = list[0].id || 'sol-couvoir-01';
        setActiveId(initialId);
        setLanIpInput(list[0].lanIp || '192.168.1.45');
        await Promise.all([fetchHistory(initialId, 24), fetchAlerts(initialId)]);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [fetchCouvoirs, fetchHistory, fetchAlerts]);

  // Reload history & alerts when active couvoir or chart range changes
  useEffect(() => {
    if (!activeId || loading) return;
    void Promise.all([fetchHistory(activeId, rangeHours), fetchAlerts(activeId)]).catch(() => {});
  }, [activeId, rangeHours, loading, fetchHistory, fetchAlerts]);

  // Keep clock ticking for live 30s Offline detection
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  // Polling loop based on active mode
  const pollLanEndpoint = useCallback(async () => {
    const check = validateLanHost(lanIpInput);
    if (!check.valid) {
      setLanError(check.error || 'عنوان IP غير صالح.');
      setLanConnected(false);
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      check.normalizedUrl.startsWith('http://')
    ) {
      setLanConnected(false);
      setLanError(
        'المتصفح يمنع طلبات HTTP المحلية من داخل صفحة HTTPS. شغّل اللوحة محلياً أو استخدم الوضع السحابي / رابط HTTPS.'
      );
      return;
    }
    setLanError(null);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(check.normalizedUrl, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: unknown = await res.json();
      const validated = validateTelemetryPayload(json, activeId);
      if (validated.valid === false) {
        throw new Error(validated.error);
      }
      setLanConnected(true);
      await fetch(`/api/couvoirs/${encodeURIComponent(activeId)}/telemetry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validated.data),
      });
      await fetchCouvoirs(true);
      await fetchAlerts(activeId);
    } catch {
      setLanConnected(false);
      setLanError(
        'تعذّر الوصول إلى ESP32 عبر الشبكة المحلية (تأكد من العنوان ومن وجود ترويسات CORS في /api/status).'
      );
    } finally {
      window.clearTimeout(timeout);
    }
  }, [lanIpInput, activeId, fetchCouvoirs, fetchAlerts]);

  useEffect(() => {
    if (loading) return;

    const interval = window.setInterval(async () => {
      if (pollingInFlightRef.current) return;
      const current = activeCouvoirRef.current;
      const currentEval = evaluationRef.current;
      if (!current) return;

      pollingInFlightRef.current = true;
      try {
        if (mode === 'lan') {
          await pollLanEndpoint();
        } else if (mode === 'cloud') {
          await Promise.all([fetchCouvoirs(true), fetchAlerts(activeId)]);
        } else if (mode === 'demo' && !demoFrozenOfflineRef.current) {
          // Gentle realistic drift in Demo mode when not holding a simulated offline fault
          if (current.live.sensorOk && !current.live.alarm) {
            const tTarget = current.thresholds.tempTarget;
            const hTarget = currentEval?.isHatchStage
              ? (current.thresholds.hatchHumMin + current.thresholds.hatchHumMax) / 2
              : current.thresholds.humTarget;
            const driftT = Number((tTarget + (Math.random() - 0.5) * 0.24).toFixed(2));
            const driftH = Number((hTarget + (Math.random() - 0.5) * 1.4).toFixed(1));
            const heaterOn = driftT < tTarget;
            const res = await fetch(`/api/couvoirs/${encodeURIComponent(activeId)}/telemetry`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...current.live,
                temp: driftT,
                hum: driftH,
                heaterOn,
                uptimeSec: current.live.uptimeSec + 5,
              }),
            });
            if (res.ok) {
              await fetchCouvoirs(true);
            }
          }
        }
      } catch {
        // Ignore transient background polling failures; next interval retries automatically
      } finally {
        pollingInFlightRef.current = false;
      }
    }, 5000);

    return () => window.clearInterval(interval);
  }, [loading, mode, activeId, pollLanEndpoint, fetchCouvoirs, fetchAlerts]);

  const handleSelectCouvoir = (id: string) => {
    demoFrozenOfflineRef.current = false;
    setActiveId(id);
    setCleanupResult(null);
    const target = couvoirs.find((c) => c.id === id);
    if (target?.lanIp) setLanIpInput(target.lanIp);
  };

  const handleSimulate = async (
    scenario: 'normal' | 'overheat' | 'lowhum' | 'sensor_fault' | 'offline' | 'snapshot'
  ) => {
    demoFrozenOfflineRef.current = scenario === 'offline';
    try {
      await fetch(`/api/couvoirs/${encodeURIComponent(activeId)}/simulate-event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario }),
      });
      await Promise.all([
        fetchCouvoirs(true),
        fetchHistory(activeId, rangeHours),
        fetchAlerts(activeId),
      ]);
    } catch {
      setApiError('تعذّر إرسال أمر المحاكاة إلى الخادم.');
    }
  };

  const handleAckAlert = async (alertId: string) => {
    try {
      await fetch(`/api/couvoirs/${encodeURIComponent(activeId)}/alerts/ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertId }),
      });
      await fetchAlerts(activeId);
    } catch {
      // ignore transient network failure
    }
  };

  const handleAckAllAlerts = async () => {
    try {
      await fetch(`/api/couvoirs/${encodeURIComponent(activeId)}/alerts/ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertId: 'ALL' }),
      });
      await fetchAlerts(activeId);
    } catch {
      // ignore transient network failure
    }
  };

  const handleRunCleanup = async () => {
    try {
      const res = await fetch(`/api/couvoirs/${encodeURIComponent(activeId)}/cleanup`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { removedCount: number; keptCount: number };
      setCleanupResult(
        data.removedCount > 0
          ? `تم حذف ${data.removedCount} نقطة تاريخية أقدم من 48 ساعة بنجاح (المتبقي: ${data.keptCount}).`
          : `لا توجد نقاط أقدم من 48 ساعة حالياً (إجمالي المخزّن: ${data.keptCount}).`
      );
      await Promise.all([fetchCouvoirs(true), fetchHistory(activeId, rangeHours), fetchAlerts(activeId)]);
    } catch {
      setCleanupResult('تعذّر تنفيذ عملية التنظيف حالياً. يرجى المحاولة مجدداً.');
    }
  };

  const handleCreateCouvoir = async (payload: {
    id: string;
    name: string;
    branch: string;
    species: SpeciesKey;
    capacity: number;
    sensorModel: 'SHT30' | 'DHT22';
    lanIp: string;
  }): Promise<string | null> => {
    try {
      const res = await fetch('/api/couvoirs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) return data.error || 'تعذّرت إضافة الحاضنة.';
      await fetchCouvoirs(true);
      return null;
    } catch {
      return 'تعذّر الاتصال بالخادم أثناء إضافة الحاضنة.';
    }
  };

  const handleDeleteCouvoir = async (id: string) => {
    try {
      const res = await fetch(`/api/couvoirs/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) return;
      const list = await fetchCouvoirs(true);
      if (list && activeId === id && list[0]) {
        setActiveId(list[0].id);
      }
    } catch {
      // ignore transient network failure
    }
  };

  const handleSaveThresholds = async (
    id: string,
    thresholds: { tempMin: number; tempMax: number; humMin: number; humMax: number },
    incubationDay: number
  ): Promise<string | null> => {
    try {
      const res = await fetch(`/api/couvoirs/${encodeURIComponent(id)}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ thresholds, incubationDay }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) return data.error || 'تعذّر حفظ الإعدادات.';
      await fetchCouvoirs(true);
      return null;
    } catch {
      return 'تعذّر الاتصال بالخادم أثناء حفظ الإعدادات.';
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1D16] text-[#F3EFE6]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="no-print sticky top-0 z-30 border-b border-[#8C5A32]/50 bg-[#0F2E22]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setNav('dashboard')}
            className="font-display text-xl font-bold tracking-tight text-[#D4AF37] whitespace-nowrap shrink-0"
            dir="ltr"
          >
            Sol Couvoirs
          </button>

          {/* Zone 2: 4 concise single-line nav links (desktop) */}
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden items-center gap-6 md:flex"
          >
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={nav === item.id ? 'page' : undefined}
                onClick={() => setNav(item.id)}
                className={`border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  nav === item.id
                    ? 'border-[#D4AF37] text-[#D4AF37]'
                    : 'border-transparent text-[#B6C5BC] hover:text-[#F3EFE6]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 Primary Action (Explicit Web Audio Alarm Unlock) */}
          <button
            type="button"
            onClick={alarmAudio.toggle}
            aria-pressed={alarmAudio.enabled}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              alarmAudio.enabled
                ? alarmAudio.isSounding
                  ? 'bg-[#E05A47] text-[#F3EFE6]'
                  : 'bg-[#D4AF37] text-[#0B1D16]'
                : 'border border-[#D4AF37] bg-[#0B1D16] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B1D16]'
            }`}
          >
            {alarmAudio.enabled ? (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {alarmAudio.enabled
                ? alarmAudio.isSounding
                  ? 'الإنذار يرن الآن'
                  : 'الإنذار الصوتي مفعّل'
                : 'تفعيل الإنذار'}
            </span>
          </button>
        </div>

        {/* Compact Mobile Tab Strip */}
        <nav
          aria-label="التنقل على الهاتف"
          className="flex items-center gap-1 overflow-x-auto border-t border-[#8C5A32]/30 px-3 py-1.5 md:hidden"
        >
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setNav(item.id)}
              className={`rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                nav === item.id
                  ? 'bg-[#D4AF37] text-[#0B1D16]'
                  : 'text-[#B6C5BC]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {loading ? (
          <div className="space-y-5" aria-busy="true">
            <div className="h-16 animate-pulse rounded-lg border border-[#8C5A32]/30 bg-[#0F2E22]" />
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div className="h-52 animate-pulse rounded-lg border border-[#8C5A32]/30 bg-[#0F2E22]" />
              <div className="h-52 animate-pulse rounded-lg border border-[#8C5A32]/30 bg-[#0F2E22]" />
              <div className="h-52 animate-pulse rounded-lg border border-[#8C5A32]/30 bg-[#0F2E22]" />
            </div>
          </div>
        ) : apiError || !activeCouvoir || !evaluation ? (
          <div className="rounded-lg border border-[#E05A47] bg-[#2D1815] p-6 text-center">
            <p className="font-display text-base font-semibold text-[#F3EFE6]">
              {apiError || 'لا توجد حاضنات مهيأة بعد.'}
            </p>
            <button
              type="button"
              onClick={() => {
                void fetchCouvoirs().then((list) => {
                  if (list && list[0]) {
                    const nextId = list.some((c) => c.id === activeId) ? activeId : list[0].id;
                    setActiveId(nextId);
                    void Promise.all([fetchHistory(nextId, rangeHours), fetchAlerts(nextId)]);
                  }
                });
              }}
              className="mt-4 rounded-md bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-[#0B1D16]"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : nav === 'dashboard' ? (
          <DashboardView
            couvoirs={couvoirs}
            activeCouvoir={activeCouvoir}
            evaluation={evaluation}
            history={history}
            alerts={alerts}
            mode={mode}
            lanIpInput={lanIpInput}
            lanError={lanError}
            lanConnected={lanConnected}
            rangeHours={rangeHours}
            lastRefreshAt={lastRefreshAt}
            onSelectCouvoir={handleSelectCouvoir}
            onModeChange={(nextMode) => {
              demoFrozenOfflineRef.current = false;
              setMode(nextMode);
              setLanError(null);
            }}
            onLanIpChange={setLanIpInput}
            onLanConnect={() => void pollLanEndpoint()}
            onRangeChange={setRangeHours}
            onSimulate={(scenario) => void handleSimulate(scenario)}
            onAckAlert={(alertId) => void handleAckAlert(alertId)}
            onNavigateReports={() => setNav('reports')}
          />
        ) : nav === 'reports' ? (
          <ReportsView
            activeCouvoir={activeCouvoir}
            history={history}
            totalStored={totalStored}
            expiredCount={expiredCount}
            alerts={alerts}
            onRunCleanup={handleRunCleanup}
            cleanupResult={cleanupResult}
            onAckAlert={(alertId) => void handleAckAlert(alertId)}
            onAckAllAlerts={() => void handleAckAllAlerts()}
          />
        ) : nav === 'fleet' ? (
          <FleetView
            couvoirs={couvoirs}
            activeCouvoirId={activeCouvoir.id}
            nowMs={nowMs}
            onSelectAndOpen={(id) => {
              handleSelectCouvoir(id);
              setNav('dashboard');
            }}
            onCreateCouvoir={handleCreateCouvoir}
            onDeleteCouvoir={handleDeleteCouvoir}
            onSaveThresholds={handleSaveThresholds}
          />
        ) : (
          <EngineeringView />
        )}
      </main>

      <footer className="no-print mt-10 border-t border-[#8C5A32]/30 bg-[#0F2E22]/60 py-5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-[#8CA094] sm:px-6">
          <span>
            <strong className="font-display text-[#D4AF37]" dir="ltr">Sol Couvoirs</strong> — منصة المراقبة الذكية للحاضنات (XM-18 + ESP32)
          </span>
          <span>
            وضع الأمان المزدوج · سياسة الاحتفاظ: 48 ساعة · واجهة عربية أصلية (PWA)
          </span>
        </div>
      </footer>

      <OfflineIndicator />
    </div>
  );
}
