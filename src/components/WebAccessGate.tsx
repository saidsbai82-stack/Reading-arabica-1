/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Loader2, CheckCircle2, Clock, Ban, ShieldAlert, WifiOff, LogIn, UserX } from 'lucide-react';

export type WebAccessGateState =
  | 'verifying'
  | 'opening'
  | 'expired'
  | 'used'
  | 'revoked'
  | 'invalid'
  | 'error'
  | 'session_expired'
  | 'signin'
  | 'wrong_account';

interface WebAccessGateProps {
  state: WebAccessGateState;
  customMessage?: string | null;
  onSignIn?: () => void;
  onSwitchAccount?: () => void;
}

const STATE_CONFIG: Record<
  WebAccessGateState,
  {
    title: string;
    subtitle: string;
    tone: 'loading' | 'success' | 'warning' | 'danger';
  }
> = {
  verifying: {
    title: 'التحقق من الرابط...',
    subtitle: 'يتم الآن فحص صلاحية رابط الوصول المؤقت عبر الخادم بشكل آمن.',
    tone: 'loading',
  },
  opening: {
    title: 'الرابط صالح، جارٍ فتح التطبيق...',
    subtitle: 'تم تفعيل جلسة الويب المؤقتة لمدة 60 دقيقة، استعد للقراءة!',
    tone: 'success',
  },
  expired: {
    title: 'انتهت صلاحية الرابط.',
    subtitle: 'تبلغ مدة صلاحية الرابط 10 دقائق قبل الفتح. يرجى طلب رابط جديد من تطبيق Android.',
    tone: 'warning',
  },
  used: {
    title: 'تم استعمال هذا الرابط مسبقاً.',
    subtitle: 'هذا الرابط مخصص للاستخدام مرة واحدة فقط وقد تم فتحه وتعطيله نهائياً.',
    tone: 'danger',
  },
  revoked: {
    title: 'الرابط ملغى.',
    subtitle: 'تم إلغاء هذا الرابط من التطبيق قبل استخدامه ولا يمكن فتحه.',
    tone: 'danger',
  },
  invalid: {
    title: 'الرابط غير صالح.',
    subtitle: 'تأكد من نسخ الرابط كاملاً أو اطلب رابطاً جديداً من التطبيق.',
    tone: 'danger',
  },
  error: {
    title: 'حدث خطأ في الاتصال.',
    subtitle: 'تعذر التحقق من الخادم حالياً. تأكد من اتصالك بالإنترنت ثم أعد المحاولة.',
    tone: 'warning',
  },
  session_expired: {
    title: 'انتهت جلسة الويب، يرجى إنشاء رابط جديد من التطبيق',
    subtitle: 'انتهت مدة الجلسة المؤقتة المخصصة للقراءة عبر الويب (60 دقيقة).',
    tone: 'warning',
  },
  signin: {
    title: 'سجّل الدخول بحساب جوجل لفتح الرابط',
    subtitle: 'هذا الرابط خاص، ولا يعمل إلا بالحساب الذي أُنشئ به.',
    tone: 'warning',
  },
  wrong_account: {
    title: 'هذا الحساب لا يطابق الرابط',
    subtitle: 'الرابط مرتبط ببريد جوجل آخر. سجّل الدخول بالحساب الذي أُنشئ به الرابط. لم يُستهلك الرابط بعد.',
    tone: 'danger',
  },
};

export const WebAccessGate: React.FC<WebAccessGateProps> = ({ state, customMessage, onSignIn, onSwitchAccount }) => {
  const cfg = STATE_CONFIG[state];
  const displayTitle = customMessage?.trim() || cfg.title;

  const renderIcon = () => {
    switch (state) {
      case 'verifying':
        return <Loader2 className="w-12 h-12 text-amber-600 animate-spin" />;
      case 'opening':
        return <CheckCircle2 className="w-12 h-12 text-emerald-600 animate-bounce" />;
      case 'expired':
      case 'session_expired':
        return <Clock className="w-12 h-12 text-amber-600" />;
      case 'used':
      case 'revoked':
        return <Ban className="w-12 h-12 text-rose-600" />;
      case 'error':
        return <WifiOff className="w-12 h-12 text-amber-600" />;
      case 'signin':
        return <LogIn className="w-12 h-12 text-amber-600" />;
      case 'wrong_account':
        return <UserX className="w-12 h-12 text-rose-600" />;
      case 'invalid':
      default:
        return <ShieldAlert className="w-12 h-12 text-rose-600" />;
    }
  };

  const borderClass =
    cfg.tone === 'success'
      ? 'border-emerald-300'
      : cfg.tone === 'danger'
      ? 'border-rose-300'
      : 'border-amber-300';

  const iconBgClass =
    cfg.tone === 'success'
      ? 'bg-emerald-50 border-emerald-200'
      : cfg.tone === 'danger'
      ? 'bg-rose-50 border-rose-200'
      : 'bg-amber-50 border-amber-200';

  return (
    <div
      dir="rtl"
      className="min-h-screen w-full flex items-center justify-center p-4 bg-gradient-to-br from-amber-50 via-orange-50 to-amber-100 text-slate-900"
    >
      <div
        className={`w-full max-w-md bg-white rounded-3xl shadow-2xl border-4 ${borderClass} p-6 sm:p-8 text-center space-y-5`}
      >
        <div className="flex flex-col items-center gap-2">
          <div className="text-2xl font-black text-amber-900 tracking-tight">براعم القراءة التفاعلية</div>
          <div className="text-xs font-bold text-amber-700 bg-amber-100 px-3 py-1 rounded-full">
            بوابة الدخول عبر الويب
          </div>
        </div>

        <div className={`w-24 h-24 mx-auto rounded-3xl border-2 ${iconBgClass} flex items-center justify-center shadow-inner`}>
          {renderIcon()}
        </div>

        <div className="space-y-2">
          <h1 className="text-lg sm:text-xl font-black text-slate-900 leading-relaxed">
            {displayTitle}
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-600 leading-relaxed">
            {cfg.subtitle}
          </p>
        </div>

        {state === 'signin' && onSignIn && (
          <button
            onClick={onSignIn}
            className="w-full bg-amber-700 hover:bg-amber-800 text-white font-black py-3 px-4 rounded-2xl shadow-md transition cursor-pointer text-sm"
          >
            تسجيل الدخول بحساب جوجل
          </button>
        )}

        {state === 'wrong_account' && onSwitchAccount && (
          <button
            onClick={onSwitchAccount}
            className="w-full bg-amber-700 hover:bg-amber-800 text-white font-black py-3 px-4 rounded-2xl shadow-md transition cursor-pointer text-sm"
          >
            تبديل حساب جوجل
          </button>
        )}

        {state === 'error' && (
          <button
            onClick={() => window.location.reload()}
            className="w-full bg-amber-700 hover:bg-amber-800 text-white font-black py-3 px-4 rounded-2xl shadow-md transition cursor-pointer text-sm"
          >
            إعادة المحاولة
          </button>
        )}
      </div>
    </div>
  );
};
