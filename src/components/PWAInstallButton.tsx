import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-2 rounded-md border border-[#8C5A32] bg-[#163D2E] px-3 py-2 text-xs font-medium text-[#F3EFE6] transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37] whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        تثبيت التطبيق
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 rounded-md border border-[#8C5A32] bg-[#163D2E] px-3 py-2 text-xs font-medium text-[#F3EFE6] transition-colors hover:border-[#D4AF37] whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          تثبيت على iOS
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-lg border border-[#8C5A32] bg-[#0F2E22] p-6 text-[#F3EFE6]">
              <div className="flex items-center justify-between gap-4">
                <h3 id="ios-install-title" className="font-display text-lg font-semibold text-[#D4AF37]">
                  تثبيت Sol Couvoirs على الآيفون
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="إغلاق دليل التثبيت"
                  className="rounded p-1 text-[#B6C5BC] hover:text-[#F3EFE6]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-4 space-y-2 text-sm leading-relaxed text-[#F3EFE6]">
                <li>1. اضغط على زر المشاركة (Share) في شريط Safari.</li>
                <li>2. اختر &laquo;إضافة إلى الشاشة الرئيسية&raquo; (Add to Home Screen).</li>
                <li>3. أكّد الإضافة لتشغيل اللوحة كتطبيق مستقل.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-md bg-[#D4AF37] py-2 text-sm font-semibold text-[#0B1D16] hover:bg-[#E5C86B]"
              >
                فهمت
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-md border border-[#E5A93B] bg-[#0F2E22] px-4 py-2 text-xs font-medium text-[#F3EFE6]"
    >
      <WifiOff className="h-4 w-4 text-[#E5A93B]" aria-hidden="true" />
      وضع عدم الاتصال بالإنترنت — يتم عرض البيانات المخزنة مؤقتاً
    </div>
  );
};
