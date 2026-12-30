import React, { useEffect, useState } from 'react';
import { Check, CheckSquare, Copy, Download, ShieldAlert, Square } from 'lucide-react';
import {
  ESP32_FIRMWARE_CODE,
  FIREBASE_RTDB_RULES,
  PINOUT_TABLE,
  QA_CHECKLIST_ITEMS,
  TIMESCALEDB_MIGRATION_SQL,
} from '../lib/engineeringContent';

type EngTab = 'hardware' | 'firmware' | 'security' | 'qa';

const QA_STORAGE_KEY = 'sol-couvoirs-qa-checklist-v1';

export const EngineeringView: React.FC = () => {
  const [tab, setTab] = useState<EngTab>('hardware');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(QA_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(QA_STORAGE_KEY, JSON.stringify(checkedIds));
    } catch {
      // ignore storage errors
    }
  }, [checkedIds]);

  const copyText = async (key: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  const downloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const completedCount = QA_CHECKLIST_ITEMS.filter((item) => checkedIds[item.id]).length;
  const qaPercent = Math.round((completedCount / QA_CHECKLIST_ITEMS.length) * 100);

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#D4AF37]">
              الدليل الهندسي ومعمارية الأمان المزدوج
            </h1>
            <p className="mt-1 text-sm text-[#B6C5BC]">
              توثيق العزل الكهربائي <span dir="ltr">XM-18 ↔ ESP32</span>، الشيفرة البرمجية، قواعد الأمن، وقائمة التحقق الميدانية
            </p>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 rounded-md border border-[#8C5A32]/50 bg-[#0B1D16] p-1">
            {[
              { id: 'hardware' as const, label: 'العتاد والعزل' },
              { id: 'firmware' as const, label: 'كود ESP32' },
              { id: 'security' as const, label: 'الأمن وقواعد البيانات' },
              { id: 'qa' as const, label: 'اختبار الجودة QA' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-[#D4AF37] text-[#0B1D16]'
                    : 'text-[#B6C5BC] hover:text-[#F3EFE6]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {tab === 'hardware' && (
        <div className="space-y-5">
          {/* Mandatory High-Voltage Warning */}
          <div className="flex items-start gap-3 rounded-lg border border-[#E05A47] bg-[#2D1815] p-4 text-[#F3EFE6]">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#E05A47]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-sm font-semibold">
                تحذير سلامة كهربائية إلزامي
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#E5B8B1]">
                يُمنع منعاً باتاً توصيل خط <span dir="ltr">220V AC</span> الخارج من متحكم <span dir="ltr">XM-18</span> مباشرة بأطراف شريحة <span dir="ltr">ESP32 (3.3V)</span>.
                يجب استخدام عزل ضوئي كامل عبر <strong dir="ltr">Optocoupler PC817</strong> أو ريلاي معزول <span dir="ltr">220V</span> لحماية الشريحة والمشغّل.
              </p>
            </div>
          </div>

          {/* Inline SVG Isolation Schematic */}
          <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5">
            <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
              مخطط العزل الكهربائي <span dir="ltr">(XM-18 ↔ PC817 ↔ ESP32)</span>
            </h2>
            <div className="mt-4 overflow-x-auto" dir="ltr">
              <svg
                viewBox="0 0 880 280"
                className="mx-auto h-auto w-full min-w-[680px]"
                role="img"
                aria-label="مخطط العزل الكهربائي بين متحكم XM-18 وشريحة ESP32"
              >
                {/* High Voltage Zone */}
                <rect x="20" y="24" width="220" height="232" rx="8" fill="#1C1410" stroke="#E05A47" strokeWidth="1.5" />
                <text x="130" y="52" textAnchor="middle" className="fill-[#E05A47] font-mono text-xs font-semibold">
                  220V AC CONTROL
                </text>
                <text x="130" y="72" textAnchor="middle" className="fill-[#F3EFE6] text-sm font-bold">
                  XM-18 Controller
                </text>
                <rect x="44" y="96" width="172" height="38" rx="4" fill="#0B1D16" stroke="#8C5A32" />
                <text x="130" y="120" textAnchor="middle" className="fill-[#D4AF37] font-mono text-xs">
                  Heater Relay (220V)
                </text>
                <rect x="44" y="152" width="172" height="38" rx="4" fill="#0B1D16" stroke="#8C5A32" />
                <text x="130" y="176" textAnchor="middle" className="fill-[#4CC38A] font-mono text-xs">
                  Turner Motor (220V)
                </text>
                <text x="130" y="226" textAnchor="middle" className="fill-[#B6C5BC] text-[11px]">
                  Autonomous Fail-Safe Loop
                </text>

                {/* Isolation Barrier */}
                <rect x="310" y="24" width="210" height="232" rx="8" fill="#0B1D16" stroke="#D4AF37" strokeDasharray="6 4" strokeWidth="2" />
                <text x="415" y="52" textAnchor="middle" className="fill-[#D4AF37] font-mono text-xs font-semibold">
                  GALVANIC ISOLATION
                </text>
                <rect x="342" y="96" width="146" height="38" rx="4" fill="#163D2E" stroke="#D4AF37" />
                <text x="415" y="120" textAnchor="middle" className="fill-[#F3EFE6] font-mono text-xs">
                  PC817 Opto #1
                </text>
                <rect x="342" y="152" width="146" height="38" rx="4" fill="#163D2E" stroke="#D4AF37" />
                <text x="415" y="176" textAnchor="middle" className="fill-[#F3EFE6] font-mono text-xs">
                  PC817 Opto #2
                </text>
                <text x="415" y="226" textAnchor="middle" className="fill-[#E5C86B] font-mono text-[10px]">
                  NO DIRECT 220V TO ESP32
                </text>

                {/* ESP32 Low Voltage Zone */}
                <rect x="590" y="24" width="270" height="232" rx="8" fill="#0F2E22" stroke="#2EB872" strokeWidth="1.5" />
                <text x="725" y="52" textAnchor="middle" className="fill-[#2EB872] font-mono text-xs font-semibold">
                  3.3V DC EDGE TELEMETRY
                </text>
                <text x="725" y="72" textAnchor="middle" className="fill-[#F3EFE6] text-sm font-bold">
                  ESP32-WROOM / S3
                </text>
                <rect x="614" y="96" width="222" height="28" rx="4" fill="#0B1D16" stroke="#8C5A32" />
                <text x="725" y="114" textAnchor="middle" className="fill-[#D4AF37] font-mono text-[11px]">
                  GPIO 18 ← Heater Sense (LOW)
                </text>
                <rect x="614" y="132" width="222" height="28" rx="4" fill="#0B1D16" stroke="#8C5A32" />
                <text x="725" y="150" textAnchor="middle" className="fill-[#4CC38A] font-mono text-[11px]">
                  GPIO 19 ← Turner Sense (LOW)
                </text>
                <rect x="614" y="168" width="222" height="28" rx="4" fill="#0B1D16" stroke="#8C5A32" />
                <text x="725" y="186" textAnchor="middle" className="fill-[#F3EFE6] font-mono text-[11px]">
                  GPIO 21/22 (or 4) ↔ SHT30 Sensor
                </text>
                <rect x="614" y="204" width="222" height="28" rx="4" fill="#0B1D16" stroke="#E05A47" />
                <text x="725" y="222" textAnchor="middle" className="fill-[#E5B8B1] font-mono text-[11px]">
                  GPIO 23 → Active Buzzer Alarm
                </text>

                {/* Connecting Lines */}
                <line x1="216" y1="115" x2="342" y2="115" stroke="#E05A47" strokeWidth="2" />
                <line x1="216" y1="171" x2="342" y2="171" stroke="#E05A47" strokeWidth="2" />
                <line x1="488" y1="115" x2="614" y2="110" stroke="#D4AF37" strokeWidth="2" />
                <line x1="488" y1="171" x2="614" y2="146" stroke="#4CC38A" strokeWidth="2" />
              </svg>
            </div>
          </section>

          {/* GPIO Pinout Table */}
          <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5">
            <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
              جدول توزيع الأطراف (ESP32 Pinout)
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[600px] text-right text-sm">
                <thead>
                  <tr className="border-b border-[#8C5A32]/30 text-xs text-[#B6C5BC]">
                    <th className="py-2.5 font-medium">الطرف</th>
                    <th className="py-2.5 font-medium">الإشارة</th>
                    <th className="py-2.5 font-medium">العزل الكهربائي</th>
                    <th className="py-2.5 font-medium">ملاحظة هندسية</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#8C5A32]/20">
                  {PINOUT_TABLE.map((row) => (
                    <tr key={row.pin}>
                      <td className="py-3 font-mono text-xs text-[#D4AF37]" dir="ltr">{row.pin}</td>
                      <td className="py-3 text-xs text-[#F3EFE6]">{row.signal}</td>
                      <td className="py-3 text-xs text-[#E5C86B]">{row.isolation}</td>
                      <td className="py-3 text-xs text-[#B6C5BC]">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Sensor placement & Emergency Guide */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5">
              <h2 className="font-display text-base font-semibold text-[#D4AF37]">
                تثبيت الحساس والمعايرة
              </h2>
              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#F3EFE6]">
                <li>• يُثبّت حساس SHT30 على ارتفاع منتصف صواني البيض بعيداً عن السخان وفتحة المروحة المباشرة.</li>
                <li>• تُجرى المعايرة مقابل ترمومتر مرجعي دقيق (±0.1°C) بعد استقرار الحاضنة لمدة 45 دقيقة.</li>
                <li>• في حال تجاوز الفارق ±0.3°C عن قراءة XM-18، يتم ضبط معامل الإزاحة (Offset) في Firmware.</li>
              </ul>
            </section>
            <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5">
              <h2 className="font-display text-base font-semibold text-[#D4AF37]">
                إجراءات الطوارئ (Fail-Safe Runbook)
              </h2>
              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#F3EFE6]">
                <li>• عند انقطاع الإنترنت: يواصل XM-18 التحكم بالحرارة والرطوبة، ويبقى جرس ESP32 المحلي يعمل.</li>
                <li>• عند تعطل ESP32: لا يتأثر عمل السخان أو التقليب إطلاقاً بفضل فصل طبقة التحكم.</li>
                <li>• عند انقطاع الكهرباء: استخدم بطارية UPS للوحة ESP32 لتستقبل تنبيه Offline خلال 30 ثانية.</li>
              </ul>
            </section>
          </div>
        </div>
      )}

      {tab === 'firmware' && (
        <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#8C5A32]/30 pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
                شيفرة ESP32 (Arduino / PlatformIO)
              </h2>
              <p className="mt-1 text-xs text-[#B6C5BC]">
                تشمل: إعادة اتصال Wi-Fi تلقائي · Watchdog · بث محلي <code dir="ltr">/api/status</code> مع CORS · رفع كل 5ث وسجل كل 15د · تحديث OTA
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void copyText('fw', ESP32_FIRMWARE_CODE)}
                className="inline-flex items-center gap-1.5 rounded border border-[#8C5A32] bg-[#0B1D16] px-3 py-1.5 text-xs text-[#F3EFE6] hover:border-[#D4AF37]"
              >
                {copiedId === 'fw' ? <Check className="h-3.5 w-3.5 text-[#2EB872]" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                {copiedId === 'fw' ? 'تم النسخ' : 'نسخ الكود'}
              </button>
              <button
                type="button"
                onClick={() => downloadFile('sol-couvoirs-esp32.ino', ESP32_FIRMWARE_CODE)}
                className="inline-flex items-center gap-1.5 rounded bg-[#D4AF37] px-3 py-1.5 text-xs font-semibold text-[#0B1D16] hover:bg-[#E5C86B]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                تحميل .ino
              </button>
            </div>
          </div>
          <pre
            dir="ltr"
            className="mt-4 max-h-[540px] overflow-auto rounded-md border border-[#8C5A32]/30 bg-[#0B1D16] p-4 font-mono text-xs leading-relaxed text-[#E5C86B]"
          >
            {ESP32_FIRMWARE_CODE}
          </pre>
        </section>
      )}

      {tab === 'security' && (
        <div className="space-y-5">
          <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#8C5A32]/30 pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
                  قواعد أمان Firebase Realtime Database (الإنتاج)
                </h2>
                <p className="text-xs text-[#B6C5BC]">
                  تمنع القراءة أو الكتابة المفتوحة وتفرض التحقق من الهوية ونطاق القيم (RBAC / Device Token)
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyText('rtdb', FIREBASE_RTDB_RULES)}
                className="inline-flex items-center gap-1.5 rounded border border-[#8C5A32] bg-[#0B1D16] px-3 py-1.5 text-xs text-[#F3EFE6] hover:border-[#D4AF37]"
              >
                {copiedId === 'rtdb' ? <Check className="h-3.5 w-3.5 text-[#2EB872]" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                {copiedId === 'rtdb' ? 'تم النسخ' : 'نسخ القواعد'}
              </button>
            </div>
            <pre
              dir="ltr"
              className="mt-4 overflow-x-auto rounded-md border border-[#8C5A32]/30 bg-[#0B1D16] p-4 font-mono text-xs leading-relaxed text-[#E5C86B]"
            >
              {FIREBASE_RTDB_RULES}
            </pre>
          </section>

          <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#8C5A32]/30 pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
                  مسار الترحيل المؤسسي: PostgreSQL + TimescaleDB
                </h2>
                <p className="text-xs text-[#B6C5BC]">
                  يتضمن سياسة احتفاظ آلية (48 ساعة) مطابقة لسلوك لوحة Sol Couvoirs
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyText('sql', TIMESCALEDB_MIGRATION_SQL)}
                className="inline-flex items-center gap-1.5 rounded border border-[#8C5A32] bg-[#0B1D16] px-3 py-1.5 text-xs text-[#F3EFE6] hover:border-[#D4AF37]"
              >
                {copiedId === 'sql' ? <Check className="h-3.5 w-3.5 text-[#2EB872]" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                {copiedId === 'sql' ? 'تم النسخ' : 'نسخ SQL'}
              </button>
            </div>
            <pre
              dir="ltr"
              className="mt-4 overflow-x-auto rounded-md border border-[#8C5A32]/30 bg-[#0B1D16] p-4 font-mono text-xs leading-relaxed text-[#E5C86B]"
            >
              {TIMESCALEDB_MIGRATION_SQL}
            </pre>
          </section>
        </div>
      )}

      {tab === 'qa' && (
        <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#8C5A32]/30 pb-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
                قائمة فحص الجودة والاختبار الميداني (QA)
              </h2>
              <p className="mt-1 text-xs text-[#B6C5BC]">
                مكتمل {completedCount} من {QA_CHECKLIST_ITEMS.length} بنداً ({qaPercent}%) — تُحفظ حالتك تلقائياً في المتصفح
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCheckedIds({})}
              className="rounded border border-[#8C5A32]/60 px-3 py-1.5 text-xs text-[#B6C5BC] hover:border-[#D4AF37] hover:text-[#F3EFE6]"
            >
              إعادة تعيين
            </button>
          </div>

          <div className="mt-3 h-2 w-full overflow-hidden rounded-sm bg-[#0B1D16]">
            <div
              className="h-full bg-[#2EB872] transition-all duration-200"
              style={{ width: `${qaPercent}%` }}
            />
          </div>

          <ul className="mt-4 divide-y divide-[#8C5A32]/25">
            {QA_CHECKLIST_ITEMS.map((item) => {
              const checked = !!checkedIds[item.id];
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setCheckedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                    }
                    className="flex w-full items-start gap-3 py-3.5 text-right transition-colors hover:bg-[#163D2E]/40"
                  >
                    {checked ? (
                      <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#2EB872]" aria-hidden="true" />
                    ) : (
                      <Square className="mt-0.5 h-4 w-4 shrink-0 text-[#8C5A32]" aria-hidden="true" />
                    )}
                    <div>
                      <span className="text-[11px] text-[#D4AF37]">{item.category}</span>
                      <p
                        className={`text-sm ${
                          checked ? 'text-[#8CA094] line-through' : 'text-[#F3EFE6]'
                        }`}
                      >
                        {item.title}
                      </p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
};
