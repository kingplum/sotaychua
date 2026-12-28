import { Download, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'min-h-[40px] px-3 text-xs' : 'min-h-[44px] px-4 text-sm'
        }`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>Cài ứng dụng</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer ${
            compact ? 'min-h-[40px] px-3 text-xs' : 'min-h-[44px] px-4 text-sm'
          }`}
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          <span>Cài trên iPhone</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-0 sm:p-4">
            <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-white p-6 shadow-xl border border-slate-200 animate-sheet-up sm:animate-fade-in">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">Thêm ra màn hình chính iPhone</h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Làm 3 bước nhỏ dưới đây để mở nhanh như ứng dụng và nhận lời nhắc trên máy.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Đóng hướng dẫn"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <ol className="mt-5 space-y-3 text-sm text-slate-700">
                <li className="flex gap-3">
                  <span className="font-mono font-semibold text-slate-900 shrink-0">01.</span>
                  <span>Chạm vào biểu tượng Chia sẻ ở thanh dưới cùng của trình duyệt Safari.</span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono font-semibold text-slate-900 shrink-0">02.</span>
                  <span>Cuộn xuống và chọn Thêm vào Màn hình chính (Add to Home Screen).</span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono font-semibold text-slate-900 shrink-0">03.</span>
                  <span>Mở ứng dụng Sổ Tay Số từ màn hình chính, vào mục Thông báo và nhấn Bật thông báo.</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full min-h-[44px] rounded-lg bg-slate-900 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
