import {useState} from 'react';
import {Download, Share, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-lg bg-[#4C0585] px-3 py-2 text-xs font-semibold text-[#FFFDFE] transition duration-150 hover:bg-[#3B0468] whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="h-3.5 w-3.5" />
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
          className="inline-flex items-center gap-2 rounded-lg border border-[#EBDDF4] bg-[#FFFDFE] px-3 py-2 text-xs font-semibold text-[#4C0585] transition duration-150 hover:bg-[#F3E7FA] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Share className="h-3.5 w-3.5 text-[#4C0585]" />
          تثبيت آيلا
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F0D30]/35 p-4 backdrop-blur-[2px]" dir="rtl">
            <div className="w-full max-w-sm rounded-2xl border border-[#EBDDF4] bg-[#FFFDFE] p-6 shadow-xl shadow-[#4C0585]/15">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold text-[#4C0585]">تثبيت آيلا على iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded-lg p-1 text-[#6E5A7F] hover:bg-[#F6EEFB] hover:text-[#4C0585] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-sm leading-relaxed text-[#6E5A7F]">
                1. اضغط على زر <strong className="text-[#1F0D30]">المشاركة (Share)</strong> في شريط Safari.
                <br />
                2. اختر <strong className="text-[#1F0D30]">إضافة إلى الشاشة الرئيسية</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#4C0585] py-2 text-sm font-semibold text-[#FFFDFE] transition hover:bg-[#3B0468] cursor-pointer"
              >
                حسناً
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
