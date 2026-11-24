import React, { useEffect, useState } from 'react';
import { Download, Share, MoreVertical, Smartphone } from 'lucide-react';

// The install prompt can fire before this screen mounts, so capture it at module load.
type DeferredPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferredPrompt: DeferredPrompt | null = null;
const listeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as DeferredPrompt;
    listeners.forEach((fn) => fn());
  });
}

/** True when the page runs as an installed app (home-screen icon / TWA), not in a browser tab. */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false;
  const mq = (q: string) => !!window.matchMedia && window.matchMedia(q).matches;
  return (
    mq('(display-mode: standalone)') ||
    mq('(display-mode: fullscreen)') ||
    (navigator as unknown as { standalone?: boolean }).standalone === true ||
    document.referrer.startsWith('android-app://')
  );
}

/**
 * Browser tabs are asked to install the app. Set VITE_REQUIRE_INSTALL=false in Netlify
 * to turn this off. Note: this is a client-side check, not a security barrier.
 */
export const INSTALL_REQUIRED =
  import.meta.env.PROD && import.meta.env.VITE_REQUIRE_INSTALL !== 'false' && !isInstalledApp();

export const InstallGate: React.FC = () => {
  const [canPrompt, setCanPrompt] = useState<boolean>(deferredPrompt !== null);

  useEffect(() => {
    const update = () => setCanPrompt(deferredPrompt !== null);
    listeners.add(update);
    return () => {
      listeners.delete(update);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice.catch(() => null);
    deferredPrompt = null;
    setCanPrompt(false);
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen w-full flex items-center justify-center p-4 bg-gradient-to-br from-amber-50 via-orange-50 to-amber-100 text-slate-900"
    >
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border-4 border-amber-300 p-6 sm:p-8 text-center space-y-5">
        <img src="/icon-192.png" alt="" className="w-24 h-24 mx-auto rounded-3xl border-2 border-amber-200 shadow-inner" />
        <div className="space-y-2">
          <h1 className="text-xl font-black text-amber-900 leading-relaxed">ثبّت التطبيق على هاتفك لتبدأ</h1>
          <p className="text-sm font-semibold text-slate-600 leading-relaxed">
            هذه اللعبة تعمل كتطبيق على الهاتف. ثبّتها مرة واحدة ثم افتحها من الشاشة الرئيسية.
          </p>
        </div>

        {canPrompt && (
          <button
            onClick={() => void handleInstall()}
            className="w-full bg-amber-700 hover:bg-amber-800 text-white font-black py-3 px-4 rounded-2xl shadow-md transition cursor-pointer text-sm flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            تثبيت التطبيق
          </button>
        )}

        <div className="text-start space-y-3 text-sm font-semibold text-slate-700">
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 space-y-1">
            <div className="flex items-center gap-2 font-black text-amber-900">
              <Smartphone className="w-4 h-4" /> أندرويد (Chrome)
            </div>
            <p className="flex items-center gap-1 flex-wrap">
              اضغط <MoreVertical className="w-4 h-4 inline" /> ثم «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».
            </p>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 space-y-1">
            <div className="flex items-center gap-2 font-black text-amber-900">
              <Smartphone className="w-4 h-4" /> آيفون (Safari)
            </div>
            <p className="flex items-center gap-1 flex-wrap">
              اضغط <Share className="w-4 h-4 inline" /> ثم «إضافة إلى الشاشة الرئيسية».
            </p>
          </div>
        </div>

        <p className="text-xs font-semibold text-slate-500 leading-relaxed">
          هل وصلك رابط وصول مؤقت؟ افتحه مباشرة في هذا المتصفح وسجّل الدخول بحساب جوجل الذي أُنشئ به الرابط.
        </p>
      </div>
    </div>
  );
};
