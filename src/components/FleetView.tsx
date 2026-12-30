import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { evaluateTelemetry, SPECIES_PRESETS } from '../lib/telemetry';
import type { CouvoirConfig, SpeciesKey } from '../lib/types';
import { StatusLabel } from './StatusLabel';

type FleetCouvoir = Omit<CouvoirConfig, 'history'> & { historyCount?: number; expiredCount?: number };

interface FleetViewProps {
  couvoirs: FleetCouvoir[];
  activeCouvoirId: string;
  nowMs: number;
  onSelectAndOpen: (id: string) => void;
  onCreateCouvoir: (payload: {
    id: string;
    name: string;
    branch: string;
    species: SpeciesKey;
    capacity: number;
    sensorModel: 'SHT30' | 'DHT22';
    lanIp: string;
  }) => Promise<string | null>;
  onDeleteCouvoir: (id: string) => Promise<void>;
  onSaveThresholds: (
    id: string,
    thresholds: { tempMin: number; tempMax: number; humMin: number; humMax: number },
    incubationDay: number
  ) => Promise<string | null>;
}

export const FleetView: React.FC<FleetViewProps> = ({
  couvoirs,
  activeCouvoirId,
  nowMs,
  onSelectAndOpen,
  onCreateCouvoir,
  onDeleteCouvoir,
  onSaveThresholds,
}) => {
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [branch, setBranch] = useState('');
  const [species, setSpecies] = useState<SpeciesKey>('chicken');
  const [capacity, setCapacity] = useState('528');
  const [sensorModel, setSensorModel] = useState<'SHT30' | 'DHT22'>('SHT30');
  const [lanIp, setLanIp] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Threshold editor for selected couvoir
  const active = couvoirs.find((c) => c.id === activeCouvoirId) || couvoirs[0];
  const [tMin, setTMin] = useState(String(active.thresholds.tempMin));
  const [tMax, setTMax] = useState(String(active.thresholds.tempMax));
  const [hMin, setHMin] = useState(String(active.thresholds.humMin));
  const [hMax, setHMax] = useState(String(active.thresholds.humMax));
  const [incDay, setIncDay] = useState(
    String(evaluateTelemetry(active.live, active.thresholds, active.batch, nowMs).incubationDay)
  );
  const [thMsg, setThMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setTMin(String(active.thresholds.tempMin));
    setTMax(String(active.thresholds.tempMax));
    setHMin(String(active.thresholds.humMin));
    setHMax(String(active.thresholds.humMax));
    setIncDay(
      String(evaluateTelemetry(active.live, active.thresholds, active.batch, Date.now()).incubationDay)
    );
    setThMsg(null);
  }, [active.id]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    if (!id.trim() || !name.trim()) {
      setFormError('يرجى إدخال معرّف الحاضنة واسمها.');
      return;
    }
    setSubmitting(true);
    try {
      const err = await onCreateCouvoir({
        id: id.trim().toLowerCase(),
        name: name.trim(),
        branch: branch.trim(),
        species,
        capacity: Number(capacity),
        sensorModel,
        lanIp: lanIp.trim(),
      });
      if (err) {
        setFormError(err);
      } else {
        setFormSuccess(`تمت إضافة الحاضنة ${name.trim()} بنجاح.`);
        setId('');
        setName('');
        setBranch('');
        setLanIp('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setThMsg(null);
    const err = await onSaveThresholds(
      active.id,
      {
        tempMin: Number(tMin),
        tempMax: Number(tMax),
        humMin: Number(hMin),
        humMax: Number(hMax),
      },
      Number(incDay)
    );
    if (err) {
      setThMsg({ type: 'err', text: err });
    } else {
      setThMsg({ type: 'ok', text: 'تم حفظ حدود الأمان ويوم الدفعة بنجاح.' });
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5">
        <h1 className="font-display text-2xl font-semibold text-[#D4AF37]">
          إدارة الحاضنات والفروع المتعددة
        </h1>
        <p className="mt-1 text-sm text-[#B6C5BC]">
          نموذج بيانات متعدد الوحدات (<code dir="ltr">/couvoirs/{'{couvoirId}'}</code>) لدعم خطوط إنتاج أو فروع إضافية
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {couvoirs.map((c) => {
            const evalRes = evaluateTelemetry(c.live, c.thresholds, c.batch, nowMs);
            const isSelected = c.id === activeCouvoirId;
            return (
              <article
                key={c.id}
                className={`flex flex-col justify-between rounded-lg border p-5 transition-colors ${
                  isSelected
                    ? 'border-[#D4AF37] bg-[#163D2E]'
                    : 'border-[#8C5A32]/50 bg-[#0B1D16] hover:border-[#8C5A32]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[#F3EFE6]">
                        {c.name}
                      </h2>
                      <p className="mt-0.5 font-mono text-xs text-[#8CA094]" dir="ltr">
                        {c.id}
                      </p>
                    </div>
                    <StatusLabel status={evalRes.overallStatus} label={evalRes.overallLabel} />
                  </div>

                  <p className="mt-3 text-xs text-[#B6C5BC]">
                    {c.branch} · {SPECIES_PRESETS[c.batch.species].label} · اليوم{' '}
                    <span className="font-mono tabular-nums">{evalRes.incubationDay}</span>/{c.batch.totalDays}
                  </p>

                  <div className="mt-4 flex items-center gap-6 border-t border-[#8C5A32]/25 pt-3 tabular-nums" dir="ltr">
                    <div>
                      <span className="block text-[11px] text-[#8CA094]">TEMP</span>
                      <span className="font-mono text-xl font-semibold text-[#D4AF37]">
                        {c.live.sensorOk ? `${c.live.temp.toFixed(1)}°C` : '--'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#8CA094]">HUM</span>
                      <span className="font-mono text-xl font-semibold text-[#4CC38A]">
                        {c.live.sensorOk ? `${c.live.hum.toFixed(1)}%` : '--'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#8CA094]">CAP</span>
                      <span className="font-mono text-base font-medium text-[#F3EFE6]">
                        {c.capacity}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectAndOpen(c.id)}
                    className="flex-1 rounded-md bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-[#0B1D16] hover:bg-[#E5C86B]"
                  >
                    فتح لوحة المراقبة
                  </button>
                  {couvoirs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void onDeleteCouvoir(c.id)}
                      aria-label={`حذف حاضنة ${c.name}`}
                      className="rounded-md border border-[#8C5A32]/60 p-2 text-[#B6C5BC] hover:border-[#E05A47] hover:text-[#E05A47]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Add New Couvoir Form */}
        <form
          onSubmit={(e) => void handleAddSubmit(e)}
          className="space-y-4 rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5"
        >
          <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
            إضافة حاضنة جديدة
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-id" className="block text-xs text-[#B6C5BC]">
                المعرّف التقني (ID)
              </label>
              <input
                id="new-id"
                type="text"
                dir="ltr"
                value={id}
                onChange={(e) => setId(e.target.value)}
                placeholder="sol-couvoir-04"
                className="mt-1 w-full rounded-md border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-2 font-mono text-sm text-[#F3EFE6]"
              />
            </div>
            <div>
              <label htmlFor="new-name" className="block text-xs text-[#B6C5BC]">
                اسم الحاضنة
              </label>
              <input
                id="new-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="حاضنة الرومي — وحدة 4"
                className="mt-1 w-full rounded-md border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-2 text-sm text-[#F3EFE6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-branch" className="block text-xs text-[#B6C5BC]">
                الفرع / الموقع
              </label>
              <input
                id="new-branch"
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="مزرعة الشمال"
                className="mt-1 w-full rounded-md border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-2 text-sm text-[#F3EFE6]"
              />
            </div>
            <div>
              <label htmlFor="new-species" className="block text-xs text-[#B6C5BC]">
                نوع البيض (يضبط الحدود تلقائياً)
              </label>
              <select
                id="new-species"
                value={species}
                onChange={(e) => setSpecies(e.target.value as SpeciesKey)}
                className="mt-1 w-full rounded-md border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-2 text-sm text-[#F3EFE6]"
              >
                {Object.values(SPECIES_PRESETS).map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label} ({p.totalDays} يوماً)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="new-cap" className="block text-xs text-[#B6C5BC]">
                السعة (بيضة)
              </label>
              <input
                id="new-cap"
                type="number"
                min={10}
                max={100000}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-2 font-mono text-sm text-[#F3EFE6]"
              />
            </div>
            <div>
              <label htmlFor="new-sensor" className="block text-xs text-[#B6C5BC]">
                نوع الحساس
              </label>
              <select
                id="new-sensor"
                value={sensorModel}
                onChange={(e) => setSensorModel(e.target.value as 'SHT30' | 'DHT22')}
                className="mt-1 w-full rounded-md border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-2 text-sm text-[#F3EFE6]"
              >
                <option value="SHT30">SHT30 (مفضّل)</option>
                <option value="DHT22">DHT22 (اقتصادي)</option>
              </select>
            </div>
            <div>
              <label htmlFor="new-ip" className="block text-xs text-[#B6C5BC]">
                عنوان LAN (اختياري)
              </label>
              <input
                id="new-ip"
                type="text"
                dir="ltr"
                value={lanIp}
                onChange={(e) => setLanIp(e.target.value)}
                placeholder="192.168.1.50"
                className="mt-1 w-full rounded-md border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-2 font-mono text-sm text-[#F3EFE6]"
              />
            </div>
          </div>

          {formError && <p className="text-xs text-[#E05A47]" role="alert">{formError}</p>}
          {formSuccess && <p className="text-xs text-[#2EB872]" role="status">{formSuccess}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#0B1D16] hover:bg-[#E5C86B] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {submitting ? 'جاري التسجيل...' : 'تسجيل الحاضنة'}
          </button>
        </form>

        {/* Thresholds Editor for Active Couvoir */}
        <form
          onSubmit={(e) => void handleSaveSettings(e)}
          className="space-y-4 rounded-lg border border-[#8C5A32]/50 bg-[#0F2E22] p-5"
        >
          <h2 className="font-display text-lg font-semibold text-[#D4AF37]">
            تعديل حدود الأمان — {active.name}
          </h2>
          <p className="text-xs text-[#B6C5BC]">
            تُستخدم هذه الحدود لتحديد شارات الحالة (مثالية / خارج النطاق / تنبيه حرج) وإطلاق الإنذار الصوتي.
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="th-tmin" className="block text-xs text-[#B6C5BC]">
                الحد الأدنى للحرارة (°C)
              </label>
              <input
                id="th-tmin"
                type="number"
                step="0.1"
                value={tMin}
                onChange={(e) => setTMin(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-2 font-mono text-sm text-[#F3EFE6]"
              />
            </div>
            <div>
              <label htmlFor="th-tmax" className="block text-xs text-[#B6C5BC]">
                الحد الأقصى للحرارة (°C)
              </label>
              <input
                id="th-tmax"
                type="number"
                step="0.1"
                value={tMax}
                onChange={(e) => setTMax(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-2 font-mono text-sm text-[#F3EFE6]"
              />
            </div>
            <div>
              <label htmlFor="th-hmin" className="block text-xs text-[#B6C5BC]">
                الحد الأدنى للرطوبة (%)
              </label>
              <input
                id="th-hmin"
                type="number"
                step="1"
                value={hMin}
                onChange={(e) => setHMin(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-2 font-mono text-sm text-[#F3EFE6]"
              />
            </div>
            <div>
              <label htmlFor="th-hmax" className="block text-xs text-[#B6C5BC]">
                الحد الأقصى للرطوبة (%)
              </label>
              <input
                id="th-hmax"
                type="number"
                step="1"
                value={hMax}
                onChange={(e) => setHMax(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-2 font-mono text-sm text-[#F3EFE6]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="th-day" className="block text-xs text-[#B6C5BC]">
              اليوم الحالي من دورة التفقيس (من 1 إلى {active.batch.totalDays})
            </label>
            <input
              id="th-day"
              type="number"
              min={1}
              max={active.batch.totalDays}
              value={incDay}
              onChange={(e) => setIncDay(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#8C5A32]/60 bg-[#0B1D16] px-3 py-2 font-mono text-sm text-[#F3EFE6]"
            />
          </div>

          {thMsg && (
            <p className={`text-xs ${thMsg.type === 'ok' ? 'text-[#2EB872]' : 'text-[#E05A47]'}`}>
              {thMsg.text}
            </p>
          )}

          <button
            type="submit"
            className="rounded-md border border-[#D4AF37] bg-[#163D2E] px-5 py-2.5 text-sm font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#0B1D16]"
          >
            حفظ الحدود وإعدادات الدفعة
          </button>
        </form>
      </div>
    </div>
  );
};
