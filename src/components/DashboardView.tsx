import React, { useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Droplets,
  Flame,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  Thermometer,
  Wifi,
} from 'lucide-react';
import {
  buildGaugePercent,
  formatClockAr,
  formatUptimeAr,
  SPECIES_PRESETS,
} from '../lib/telemetry';
import type {
  AlertEvent,
  CouvoirConfig,
  HistoryPoint,
  OperatingMode,
  TelemetryEvaluation,
} from '../lib/types';
import { PWAInstallButton } from './PWAInstallButton';
import { StatusLabel } from './StatusLabel';
import { TelemetryChart } from './TelemetryChart';

interface DashboardViewProps {
  couvoirs: Array<Omit<CouvoirConfig, 'history'> & { historyCount?: number; expiredCount?: number }>;
  activeCouvoir: Omit<CouvoirConfig, 'history'> & { historyCount?: number; expiredCount?: number };
  evaluation: TelemetryEvaluation;
  history: HistoryPoint[];
  alerts: AlertEvent[];
  mode: OperatingMode;
  lanIpInput: string;
  lanError: string | null;
  lanConnected: boolean;
  rangeHours: number;
  lastRefreshAt: number;
  onSelectCouvoir: (id: string) => void;
  onModeChange: (mode: OperatingMode) => void;
  onLanIpChange: (val: string) => void;
  onLanConnect: () => void;
  onRangeChange: (hours: number) => void;
  onSimulate: (scenario: 'normal' | 'overheat' | 'lowhum' | 'sensor_fault' | 'offline' | 'snapshot') => void;
  onAckAlert: (alertId: string) => void;
  onNavigateReports: () => void;
}

const CHAMBER_IMAGE_SRC = '/src/assets/images/sol_incubator_chamber_1797904382517.jpg';

export const DashboardView: React.FC<DashboardViewProps> = ({
  couvoirs,
  activeCouvoir,
  evaluation,
  history,
  alerts,
  mode,
  lanIpInput,
  lanError,
  lanConnected,
  rangeHours,
  lastRefreshAt,
  onSelectCouvoir,
  onModeChange,
  onLanIpChange,
  onLanConnect,
  onRangeChange,
  onSimulate,
  onAckAlert,
  onNavigateReports,
}) => {
  const [copiedJson, setCopiedJson] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const { live, thresholds, batch } = activeCouvoir;
  const speciesLabel = SPECIES_PRESETS[batch.species].label;
  const batchProgress = Math.min(100, Math.round((evaluation.incubationDay / batch.totalDays) * 100));

  const tempGaugePos = buildGaugePercent(
    live.sensorOk ? live.temp : thresholds.tempMin - 1.5,
    thresholds.tempMin - 1.5,
    thresholds.tempMax + 1.5
  );
  const tempSafeStart = buildGaugePercent(thresholds.tempMin, thresholds.tempMin - 1.5, thresholds.tempMax + 1.5);
  const tempSafeWidth =
    buildGaugePercent(thresholds.tempMax, thresholds.tempMin - 1.5, thresholds.tempMax + 1.5) - tempSafeStart;

  const humGaugePos = buildGaugePercent(live.sensorOk ? live.hum : 20, 20, 95);
  const humSafeStart = buildGaugePercent(evaluation.activeHumMin, 20, 95);
  const humSafeWidth = buildGaugePercent(evaluation.activeHumMax, 20, 95) - humSafeStart;

  const jsonContractText = JSON.stringify(live, null, 2);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonContractText);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      setCopiedJson(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Workspace Toolbar: Couvoir Selector + Mode Switch + Freshness */}
      <section
        aria-label="شريط التحكم بوضع التشغيل"
        className="flex flex-col gap-4 rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-4 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex w-full flex-wrap items-center gap-3 lg:w-auto">
          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
            <label htmlFor="couvoir-select" className="text-xs font-medium text-[#B6C5BC] whitespace-nowrap shrink-0">
              الحاضنة:
            </label>
            <select
              id="couvoir-select"
              value={activeCouvoir.id}
              onChange={(e) => onSelectCouvoir(e.target.value)}
              className="w-full min-w-0 max-w-full rounded-md border border-[#8C5A32]/70 bg-[#0B1D16] px-3 py-2 text-sm font-medium text-[#F3EFE6] focus:border-[#D4AF37] sm:w-auto"
            >
              {couvoirs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.id})
                </option>
              ))}
            </select>
          </div>

          <div
            className="inline-flex items-center rounded-md border border-[#8C5A32]/50 bg-[#0B1D16] p-1"
            role="group"
            aria-label="وضع التشغيل"
          >
            {[
              { id: 'demo' as const, label: 'محاكاة' },
              { id: 'lan' as const, label: 'محلي LAN' },
              { id: 'cloud' as const, label: 'سحابي' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={mode === opt.id}
                onClick={() => onModeChange(opt.id)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === opt.id
                    ? 'bg-[#D4AF37] text-[#0B1D16]'
                    : 'text-[#B6C5BC] hover:text-[#F3EFE6]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#B6C5BC]">
          <StatusLabel status={evaluation.overallStatus} label={evaluation.overallLabel} size="md" />
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            آخر تحديث:{' '}
            <strong className="font-mono text-[#F3EFE6]" dir="ltr">
              {formatClockAr(live.updatedAt || lastRefreshAt)}
            </strong>
            {evaluation.isOffline && (
              <span className="mr-1 text-[#E05A47]">({evaluation.ageSec}ث)</span>
            )}
          </span>
          <PWAInstallButton />
        </div>
      </section>

      {/* LAN IP configuration drawer when LAN mode active */}
      {mode === 'lan' && (
        <section
          aria-label="إعدادات الاتصال المحلي LAN"
          className="flex flex-col gap-3 rounded-lg border border-[#8C5A32] bg-[#163D2E] p-4 sm:flex-row sm:items-end"
        >
          <div className="flex-1">
            <label htmlFor="lan-ip-input" className="block text-xs font-medium text-[#D4AF37]">
              عنوان ESP32 على الشبكة المحلية (يجلب مباشرة من <code dir="ltr">/api/status</code> مع CORS)
            </label>
            <input
              id="lan-ip-input"
              type="text"
              dir="ltr"
              value={lanIpInput}
              onChange={(e) => onLanIpChange(e.target.value)}
              placeholder="192.168.1.45"
              className="mt-1.5 w-full rounded-md border border-[#8C5A32]/70 bg-[#0B1D16] px-3 py-2 font-mono text-sm text-[#F3EFE6] placeholder:text-[#8CA094]"
            />
            {lanError && <p className="mt-1.5 text-xs text-[#E05A47]">{lanError}</p>}
            {!lanError && lanConnected && (
              <p className="mt-1.5 text-xs text-[#2EB872]">تم الاتصال بنجاح بنقطة البث المحلية /api/status.</p>
            )}
          </div>
          <button
            type="button"
            onClick={onLanConnect}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-[#0B1D16] transition-colors hover:bg-[#E5C86B] whitespace-nowrap shrink-0"
          >
            <Wifi className="h-4 w-4" aria-hidden="true" />
            اتصال وقراءة الآن
          </button>
        </section>
      )}

      {/* Critical Alert / Offline Banner */}
      {(evaluation.overallStatus === 'danger' || evaluation.overallStatus === 'offline') && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E05A47] bg-[#2D1815] px-5 py-3.5 text-[#F3EFE6]"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#E05A47]" aria-hidden="true" />
            <div>
              <p className="font-display text-sm font-semibold text-[#F3EFE6]">
                {evaluation.overallStatus === 'offline'
                  ? 'تحذير: انقطاع بث البيانات لأكثر من 30 ثانية (Offline)'
                  : 'تنبيه أمان نشط — يرجى فحص الحاضنة فوراً'}
              </p>
              <p className="mt-0.5 text-xs text-[#E5B8B1]">
                {evaluation.reasons.join(' · ') || 'تم رصد حالة غير طبيعية من متحكم ESP32.'}
              </p>
            </div>
          </div>
          {mode === 'demo' && (
            <button
              type="button"
              onClick={() => onSimulate('normal')}
              className="rounded-md border border-[#F3EFE6]/40 bg-[#0B1D16] px-4 py-1.5 text-xs font-medium text-[#F3EFE6] hover:border-[#D4AF37] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
            >
              إعادة للوضع الطبيعي
            </button>
          )}
        </div>
      )}

      {/* Primary Focal KPI Band: Temperature & Humidity + Live Chamber Visual */}
      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
        {/* Temperature Card */}
        <article className="flex flex-col justify-between rounded-lg border border-[#8C5A32]/60 bg-[#0F2E22] p-6 lg:col-span-4">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-sm font-medium text-[#B6C5BC]">
              <Thermometer className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              الحرارة الحالية
            </span>
            <StatusLabel status={evaluation.tempStatus} label={evaluation.tempLabel} />
          </div>

          <div className="my-5 flex items-baseline gap-2" dir="ltr">
            <span
              data-testid="live-temp"
              className="font-mono text-5xl font-semibold tracking-tight text-[#D4AF37] tabular-nums"
            >
              {live.sensorOk ? live.temp.toFixed(1) : '--.-'}
            </span>
            <span className="font-mono text-lg text-[#B6C5BC]">°C</span>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs text-[#B6C5BC]">
              <span>النطاق المثالي</span>
              <span className="font-mono tabular-nums" dir="ltr">
                {thresholds.tempMin.toFixed(1)}°C – {thresholds.tempMax.toFixed(1)}°C
              </span>
            </div>
            <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-sm bg-[#0B1D16]" dir="ltr">
              <div
                className="absolute top-0 h-full bg-[#2EB872]/35"
                style={{ left: `${tempSafeStart}%`, width: `${tempSafeWidth}%` }}
              />
              <div
                className={`absolute top-0 h-full w-1.5 -translate-x-1/2 rounded-sm transition-all duration-200 ${
                  evaluation.tempStatus === 'optimal'
                    ? 'bg-[#D4AF37]'
                    : evaluation.tempStatus === 'warning'
                    ? 'bg-[#E5A93B]'
                    : 'bg-[#E05A47]'
                }`}
                style={{ left: `${tempGaugePos}%` }}
              />
            </div>
          </div>
        </article>

        {/* Humidity Card */}
        <article className="flex flex-col justify-between rounded-lg border border-[#8C5A32]/60 bg-[#0F2E22] p-6 lg:col-span-4">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-sm font-medium text-[#B6C5BC]">
              <Droplets className="h-4 w-4 text-[#4CC38A]" aria-hidden="true" />
              الرطوبة النسبية
            </span>
            <StatusLabel status={evaluation.humStatus} label={evaluation.humLabel} />
          </div>

          <div className="my-5 flex items-baseline gap-2" dir="ltr">
            <span
              data-testid="live-hum"
              className="font-mono text-5xl font-semibold tracking-tight text-[#F3EFE6] tabular-nums"
            >
              {live.sensorOk ? live.hum.toFixed(1) : '--.-'}
            </span>
            <span className="font-mono text-lg text-[#B6C5BC]">%</span>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs text-[#B6C5BC]">
              <span>{evaluation.isHatchStage ? 'نطاق التفقيس النهائي' : 'النطاق المستهدف'}</span>
              <span className="font-mono tabular-nums" dir="ltr">
                {evaluation.activeHumMin}% – {evaluation.activeHumMax}%
              </span>
            </div>
            <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-sm bg-[#0B1D16]" dir="ltr">
              <div
                className="absolute top-0 h-full bg-[#4CC38A]/35"
                style={{ left: `${humSafeStart}%`, width: `${humSafeWidth}%` }}
              />
              <div
                className={`absolute top-0 h-full w-1.5 -translate-x-1/2 rounded-sm transition-all duration-200 ${
                  evaluation.humStatus === 'optimal'
                    ? 'bg-[#4CC38A]'
                    : evaluation.humStatus === 'warning'
                    ? 'bg-[#E5A93B]'
                    : 'bg-[#E05A47]'
                }`}
                style={{ left: `${humGaugePos}%` }}
              />
            </div>
          </div>
        </article>

        {/* Active Batch & Hatchery Chamber Visual Card */}
        <article className="relative flex min-h-[210px] flex-col justify-end overflow-hidden rounded-lg border border-[#8C5A32]/60 bg-[#0F2E22] lg:col-span-4">
          {!imgFailed ? (
            <img
              src={CHAMBER_IMAGE_SRC}
              alt={`صورة حاضنة ${activeCouvoir.name}`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#163D2E] via-[#0F2E22] to-[#0B1D16]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1D16] via-[#0B1D16]/75 to-[#0B1D16]/10" />
          <div className="relative z-10 p-5">
            <p className="text-xs text-[#D4AF37]">
              الدفعة {batch.batchCode} · {speciesLabel}
            </p>
            <h3 className="mt-1 font-display text-lg font-semibold text-[#F3EFE6]">
              {activeCouvoir.name}
            </h3>
            <div className="mt-3 flex items-center justify-between text-xs text-[#F3EFE6]">
              <span>
                اليوم <strong className="font-mono tabular-nums">{evaluation.incubationDay}</strong> من{' '}
                <span className="font-mono tabular-nums">{batch.totalDays}</span>
              </span>
              <span className="text-[#B6C5BC]">
                {evaluation.isHatchStage ? 'مرحلة التفقيس (إيقاف التقليب)' : 'مرحلة الحضانة النشطة'}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-[#163D2E]">
              <div
                className="h-full bg-[#D4AF37] transition-all duration-300"
                style={{ width: `${batchProgress}%` }}
              />
            </div>
          </div>
        </article>
      </div>

      {/* Hardware Subsystems Strip (Fail-Safe Optocoupler Readouts) */}
      <section
        aria-label="حالة الوحدات المعزولة كهربائياً"
        className="grid grid-cols-2 divide-y divide-[#8C5A32]/30 rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] sm:grid-cols-5 sm:divide-x sm:divide-y-0 sm:divide-x-reverse"
      >
        <div className="flex flex-col gap-1 p-4">
          <span className="inline-flex items-center gap-1.5 text-xs text-[#B6C5BC]">
            <Flame className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
            السخان (GPIO 18)
          </span>
          <span className={`text-sm font-semibold ${live.heaterOn ? 'text-[#D4AF37]' : 'text-[#B6C5BC]'}`}>
            {live.heaterOn ? 'يعمل الآن' : 'متوقف'}
          </span>
        </div>
        <div className="flex flex-col gap-1 p-4">
          <span className="inline-flex items-center gap-1.5 text-xs text-[#B6C5BC]">
            <RotateCw className="h-3.5 w-3.5 text-[#4CC38A]" aria-hidden="true" />
            التقليب (GPIO 19)
          </span>
          <span className={`text-sm font-semibold ${live.turnerOn ? 'text-[#2EB872]' : 'text-[#B6C5BC]'}`}>
            {live.turnerOn ? 'نشط' : 'في الانتظار'}
          </span>
        </div>
        <div className="flex flex-col gap-1 p-4">
          <span className="text-xs text-[#B6C5BC]">الحساس ({activeCouvoir.sensorModel})</span>
          <span className={`text-sm font-semibold ${live.sensorOk ? 'text-[#2EB872]' : 'text-[#E05A47]'}`}>
            {live.sensorOk ? 'سليم ومتصل' : 'عطل قراءة'}
          </span>
        </div>
        <div className="flex flex-col gap-1 p-4">
          <span className="inline-flex items-center gap-1.5 text-xs text-[#B6C5BC]">
            <Bell className="h-3.5 w-3.5 text-[#E5A93B]" aria-hidden="true" />
            الجرس (GPIO 23)
          </span>
          <span className={`text-sm font-semibold ${live.alarm ? 'text-[#E05A47]' : 'text-[#2EB872]'}`}>
            {live.alarm ? 'إنذار نشط' : 'وضع آمن'}
          </span>
        </div>
        <div className="col-span-2 flex flex-col gap-1 p-4 sm:col-span-1">
          <span className="text-xs text-[#B6C5BC]">زمن تشغيل ESP32</span>
          <span className="font-mono text-sm font-semibold text-[#F3EFE6] tabular-nums">
            {formatUptimeAr(live.uptimeSec)}
          </span>
        </div>
      </section>

      {/* Demo Mode Simulation Controls */}
      {mode === 'demo' && (
        <section
          aria-label="أدوات اختبار المحاكاة والأمان المزدوج"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#8C5A32]/40 bg-[#163D2E]/60 px-4 py-3"
        >
          <span className="text-xs font-medium text-[#D4AF37]">
            اختبار حالات الطوارئ (وضع المحاكاة):
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSimulate('normal')}
              className="rounded border border-[#8C5A32]/60 bg-[#0F2E22] px-3 py-1.5 text-xs text-[#F3EFE6] hover:border-[#2EB872] hover:text-[#2EB872]"
            >
              وضع طبيعي
            </button>
            <button
              type="button"
              onClick={() => onSimulate('overheat')}
              className="rounded border border-[#8C5A32]/60 bg-[#0F2E22] px-3 py-1.5 text-xs text-[#F3EFE6] hover:border-[#E05A47] hover:text-[#E05A47]"
            >
              ارتفاع حرارة
            </button>
            <button
              type="button"
              onClick={() => onSimulate('lowhum')}
              className="rounded border border-[#8C5A32]/60 bg-[#0F2E22] px-3 py-1.5 text-xs text-[#F3EFE6] hover:border-[#E5A93B] hover:text-[#E5A93B]"
            >
              جفاف حرج
            </button>
            <button
              type="button"
              onClick={() => onSimulate('sensor_fault')}
              className="rounded border border-[#8C5A32]/60 bg-[#0F2E22] px-3 py-1.5 text-xs text-[#F3EFE6] hover:border-[#E05A47] hover:text-[#E05A47]"
            >
              عطل حساس
            </button>
            <button
              type="button"
              onClick={() => onSimulate('offline')}
              className="rounded border border-[#8C5A32]/60 bg-[#0F2E22] px-3 py-1.5 text-xs text-[#F3EFE6] hover:border-[#B6C5BC]"
            >
              محاكاة انقطاع
            </button>
            <button
              type="button"
              onClick={() => onSimulate('snapshot')}
              className="inline-flex items-center gap-1 rounded border border-[#D4AF37]/60 bg-[#0B1D16] px-3 py-1.5 text-xs text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B1D16]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              حفظ نقطة تاريخية
            </button>
          </div>
        </section>
      )}

      {/* 24-Hour Dual-Axis Chart */}
      <TelemetryChart
        points={history}
        thresholds={thresholds}
        activeHumMin={evaluation.activeHumMin}
        activeHumMax={evaluation.activeHumMax}
        rangeHours={rangeHours}
        onRangeChange={onRangeChange}
      />

      {/* Bottom Asymmetric Split: Live Alert Feed + Live JSON Data Contract */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-4 border-b border-[#8C5A32]/30 pb-3">
            <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
              سجل الأحداث المباشر
            </h2>
            <button
              type="button"
              onClick={onNavigateReports}
              className="text-xs font-medium text-[#B6C5BC] underline-offset-4 hover:text-[#D4AF37] hover:underline whitespace-nowrap"
            >
              عرض السجل الكامل والتقارير
            </button>
          </div>

          {alerts.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#B6C5BC]">
              لا توجد تنبيهات مسجّلة لهذه الحاضنة حالياً.
            </p>
          ) : (
            <ul className="divide-y divide-[#8C5A32]/25" data-testid="live-alerts-list">
              {alerts.slice(0, 6).map((alert) => (
                <li key={alert.id} className="flex items-start justify-between gap-4 py-3.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusLabel
                        status={
                          alert.severity === 'critical'
                            ? 'danger'
                            : alert.severity === 'warning'
                            ? 'warning'
                            : 'optimal'
                        }
                        label={
                          alert.severity === 'critical'
                            ? 'حرج'
                            : alert.severity === 'warning'
                            ? 'تحذير'
                            : 'معلومات'
                        }
                      />
                      <span className="text-sm font-semibold text-[#F3EFE6]">{alert.title}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#B6C5BC]">{alert.message}</p>
                    <p className="mt-1 font-mono text-[11px] text-[#8CA094]" dir="ltr">
                      {formatClockAr(alert.ts)}
                    </p>
                  </div>
                  {!alert.acknowledged ? (
                    <button
                      type="button"
                      onClick={() => onAckAlert(alert.id)}
                      className="rounded border border-[#8C5A32]/60 px-2.5 py-1 text-xs text-[#F3EFE6] hover:border-[#D4AF37] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
                    >
                      تأكيد الاطلاع
                    </button>
                  ) : (
                    <span className="text-[11px] text-[#8CA094] whitespace-nowrap shrink-0">
                      مؤكّد
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col justify-between rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-[#8C5A32]/30 pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
                  العقد البرمجي للبيانات
                </h2>
                <p className="text-xs text-[#B6C5BC]">
                  المسار السحابي: <code dir="ltr">/couvoirs/{activeCouvoir.id}/live</code>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="inline-flex items-center gap-1.5 rounded border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-1.5 text-xs text-[#F3EFE6] hover:border-[#D4AF37] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
              >
                {copiedJson ? <Check className="h-3.5 w-3.5 text-[#2EB872]" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                {copiedJson ? 'تم النسخ' : 'نسخ JSON'}
              </button>
            </div>
            <pre
              dir="ltr"
              className="mt-4 overflow-x-auto rounded-md border border-[#8C5A32]/30 bg-[#0B1D16] p-4 font-mono text-xs leading-relaxed text-[#E5C86B]"
            >
              {jsonContractText}
            </pre>
          </div>
          <p className="mt-3 text-xs text-[#8CA094]">
            متحكم التشغيل: {activeCouvoir.controllerModel} · السعة: {activeCouvoir.capacity.toLocaleString('en-US')} بيضة · {activeCouvoir.branch}
          </p>
        </section>
      </div>
    </div>
  );
};
