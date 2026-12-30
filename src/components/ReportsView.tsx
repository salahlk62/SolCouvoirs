import React, { useMemo, useState } from 'react';
import { Download, Printer, Trash2 } from 'lucide-react';
import { formatClockAr } from '../lib/telemetry';
import type { AlertEvent, AlertSeverity, CouvoirConfig, HistoryPoint } from '../lib/types';
import { StatusLabel } from './StatusLabel';

interface ReportsViewProps {
  activeCouvoir: Omit<CouvoirConfig, 'history'> & { historyCount?: number; expiredCount?: number };
  history: HistoryPoint[];
  totalStored: number;
  expiredCount: number;
  alerts: AlertEvent[];
  onRunCleanup: () => Promise<void>;
  cleanupResult: string | null;
  onAckAlert: (alertId: string) => void;
  onAckAllAlerts: () => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  activeCouvoir,
  history,
  totalStored,
  expiredCount,
  alerts,
  onRunCleanup,
  cleanupResult,
  onAckAlert,
  onAckAllAlerts,
}) => {
  const [severityFilter, setSeverityFilter] = useState<'all' | AlertSeverity>('all');
  const [cleaning, setCleaning] = useState(false);

  const stats = useMemo(() => {
    const valid = history.filter((p) => p.sensorOk);
    if (valid.length === 0) return null;
    const avgTemp = valid.reduce((sum, p) => sum + p.temp, 0) / valid.length;
    const minTemp = Math.min(...valid.map((p) => p.temp));
    const maxTemp = Math.max(...valid.map((p) => p.temp));
    const avgHum = valid.reduce((sum, p) => sum + p.hum, 0) / valid.length;
    return { avgTemp, minTemp, maxTemp, avgHum };
  }, [history]);

  const filteredAlerts = useMemo(() => {
    if (severityFilter === 'all') return alerts;
    return alerts.filter((a) => a.severity === severityFilter);
  }, [alerts, severityFilter]);

  const handleCleanupClick = async () => {
    setCleaning(true);
    try {
      await onRunCleanup();
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary Header & Actions */}
      <section className="flex flex-col gap-4 rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#D4AF37]">
            السجل الزمني وتقارير الدفعة
          </h1>
          <p className="mt-1 text-sm text-[#B6C5BC]">
            {activeCouvoir.name} ({activeCouvoir.id}) · الدفعة {activeCouvoir.batch.batchCode} · سياسة الاحتفاظ: 48 ساعة
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2.5">
          <a
            href={`/api/couvoirs/${activeCouvoir.id}/export.csv`}
            download={`${activeCouvoir.id}-history.csv`}
            className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#0B1D16] transition-colors hover:bg-[#E5C86B] whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            تصدير تقرير CSV
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-md border border-[#8C5A32] bg-[#163D2E] px-4 py-2 text-xs font-medium text-[#F3EFE6] hover:border-[#D4AF37] whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            طباعة التقرير
          </button>
        </div>
      </section>

      {/* Summary Stats Row */}
      {stats && (
        <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div className="rounded-lg border border-[#8C5A32]/40 bg-[#0F2E22] p-4">
            <p className="text-xs text-[#B6C5BC]">متوسط الحرارة</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#D4AF37] tabular-nums" dir="ltr">
              {stats.avgTemp.toFixed(2)} °C
            </p>
          </div>
          <div className="rounded-lg border border-[#8C5A32]/40 bg-[#0F2E22] p-4">
            <p className="text-xs text-[#B6C5BC]">أدنى / أعلى حرارة</p>
            <p className="mt-1 font-mono text-xl font-semibold text-[#F3EFE6] tabular-nums" dir="ltr">
              {stats.minTemp.toFixed(1)}–{stats.maxTemp.toFixed(1)} °C
            </p>
          </div>
          <div className="rounded-lg border border-[#8C5A32]/40 bg-[#0F2E22] p-4">
            <p className="text-xs text-[#B6C5BC]">متوسط الرطوبة</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#4CC38A] tabular-nums" dir="ltr">
              {stats.avgHum.toFixed(1)} %
            </p>
          </div>
          <div className="rounded-lg border border-[#8C5A32]/40 bg-[#0F2E22] p-4">
            <p className="text-xs text-[#B6C5BC]">عدد السجلات المخزّنة</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-[#F3EFE6] tabular-nums">
              {totalStored}
            </p>
          </div>
        </section>
      )}

      {/* 48-Hour Auto Cleanup Panel */}
      <section className="no-print flex flex-col gap-4 rounded-lg border border-[#8C5A32]/50 bg-[#163D2E]/70 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F3EFE6]">
            التنظيف التلقائي للسجلات الأقدم من 48 ساعة
          </h2>
          <p className="mt-1 text-xs text-[#B6C5BC]">
            يتم إبقاء النقاط الأحدث فقط لتسريع اللوحة على شبكات 4G وتخفيف استهلاك السحابة.
            يوجد حالياً <strong className="font-mono text-[#D4AF37]">{expiredCount}</strong> نقطة منتهية الصلاحية (&gt;48 ساعة).
          </p>
          {cleanupResult && (
            <p className="mt-2 text-xs font-medium text-[#2EB872]" role="status">
              {cleanupResult}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={cleaning}
          onClick={() => void handleCleanupClick()}
          className="inline-flex items-center justify-center gap-2 rounded-md border border-[#D4AF37] bg-[#0B1D16] px-4 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B1D16] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {cleaning ? 'جاري التنظيف...' : 'تنظيف السجلات (+48 ساعة)'}
        </button>
      </section>

      {/* Alert Audit Log */}
      <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#8C5A32]/30 pb-4">
          <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
            سجل التنبيهات والتدقيق (Audit Log)
          </h2>
          <div className="no-print flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center rounded-md border border-[#8C5A32]/50 bg-[#0B1D16] p-1">
              {[
                { key: 'all' as const, label: 'الكل' },
                { key: 'critical' as const, label: 'حرج' },
                { key: 'warning' as const, label: 'تحذير' },
                { key: 'info' as const, label: 'معلومات' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setSeverityFilter(tab.key)}
                  className={`rounded px-3 py-1 text-xs font-medium whitespace-nowrap ${
                    severityFilter === tab.key
                      ? 'bg-[#D4AF37] text-[#0B1D16]'
                      : 'text-[#B6C5BC] hover:text-[#F3EFE6]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onAckAllAlerts}
              className="rounded border border-[#8C5A32]/60 px-3 py-1.5 text-xs text-[#F3EFE6] hover:border-[#D4AF37] hover:text-[#D4AF37] whitespace-nowrap"
            >
              تأكيد الجميع
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-right text-sm">
            <thead>
              <tr className="border-b border-[#8C5A32]/30 text-xs text-[#B6C5BC]">
                <th className="py-3 font-medium">المستوى</th>
                <th className="py-3 font-medium">الحدث</th>
                <th className="py-3 font-medium">التفاصيل</th>
                <th className="py-3 font-medium">الوقت</th>
                <th className="no-print py-3 font-medium">الإجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#8C5A32]/20">
              {filteredAlerts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[#B6C5BC]">
                    لا توجد أحداث تطابق التصفية المختارة.
                  </td>
                </tr>
              ) : (
                filteredAlerts.map((alert) => (
                  <tr key={alert.id} className="hover:bg-[#163D2E]/40">
                    <td className="py-3">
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
                    </td>
                    <td className="py-3 font-medium text-[#F3EFE6]">{alert.title}</td>
                    <td className="py-3 text-xs text-[#B6C5BC]">{alert.message}</td>
                    <td className="py-3 font-mono text-xs text-[#B6C5BC] tabular-nums" dir="ltr">
                      {formatClockAr(alert.ts)}
                    </td>
                    <td className="no-print py-3">
                      {!alert.acknowledged ? (
                        <button
                          type="button"
                          onClick={() => onAckAlert(alert.id)}
                          className="rounded border border-[#8C5A32]/60 px-2.5 py-1 text-xs text-[#F3EFE6] hover:border-[#D4AF37]"
                        >
                          تأكيد
                        </button>
                      ) : (
                        <span className="text-xs text-[#8CA094]">مؤكّد</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Rolling 48h Telemetry History Table */}
      <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5">
        <div className="flex items-center justify-between border-b border-[#8C5A32]/30 pb-3">
          <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
            أحدث قراءات السجل الزمني (كل 15 دقيقة)
          </h2>
          <span className="text-xs text-[#B6C5BC]">
            عرض أحدث {Math.min(history.length, 40)} من أصل {history.length} قراءة نشطة
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-right text-sm">
            <thead>
              <tr className="border-b border-[#8C5A32]/30 text-xs text-[#B6C5BC]">
                <th className="py-3 font-medium">الوقت والتاريخ</th>
                <th className="py-3 font-medium">الحرارة</th>
                <th className="py-3 font-medium">الرطوبة</th>
                <th className="py-3 font-medium">السخان</th>
                <th className="py-3 font-medium">التقليب</th>
                <th className="py-3 font-medium">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#8C5A32]/20 tabular-nums">
              {history
                .slice()
                .reverse()
                .slice(0, 40)
                .map((pt, i) => {
                  const isOut =
                    !pt.sensorOk ||
                    pt.temp > activeCouvoir.thresholds.tempMax ||
                    pt.temp < activeCouvoir.thresholds.tempMin;
                  return (
                    <tr key={`${pt.ts}-${i}`} className="hover:bg-[#163D2E]/40">
                      <td className="py-2.5 font-mono text-xs text-[#B6C5BC]" dir="ltr">
                        {new Date(pt.ts).toLocaleString('en-GB', {
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })}
                      </td>
                      <td className="py-2.5 font-mono text-sm font-medium text-[#D4AF37]" dir="ltr">
                        {pt.sensorOk ? `${pt.temp.toFixed(2)} °C` : '--'}
                      </td>
                      <td className="py-2.5 font-mono text-sm text-[#4CC38A]" dir="ltr">
                        {pt.sensorOk ? `${pt.hum.toFixed(1)} %` : '--'}
                      </td>
                      <td className="py-2.5 text-xs text-[#F3EFE6]">
                        {pt.heaterOn ? 'يعمل' : 'متوقف'}
                      </td>
                      <td className="py-2.5 text-xs text-[#F3EFE6]">
                        {pt.turnerOn ? 'نشط' : 'متوقف'}
                      </td>
                      <td className="py-2.5">
                        <StatusLabel
                          status={!pt.sensorOk || pt.alarm ? 'danger' : isOut ? 'warning' : 'optimal'}
                          label={!pt.sensorOk ? 'عطل حساس' : pt.alarm ? 'إنذار' : isOut ? 'خارج النطاق' : 'مثالية'}
                        />
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
