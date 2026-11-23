/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { KeyRound, ShieldCheck, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { soundManager } from '../utils/audioSystem';

export interface LicenseStatusSummary {
  enforcement: 'optional' | 'required';
  licensed: boolean;
  accessGranted: boolean;
  configuredDomain: string | null;
  license: {
    id: string;
    keyPrefix: string;
    label: string;
    status: string;
    maxActivations: number;
    activationsUsed: number;
    allowAnyDomain: boolean;
    allowedDomain: string | null;
    expiresAt: string | null;
  } | null;
}

interface LicenseActivationCardProps {
  status: LicenseStatusSummary | null;
  onStatusUpdated: (next: LicenseStatusSummary) => void;
}

export const LicenseActivationCard: React.FC<LicenseActivationCardProps> = ({ status, onStatusUpdated }) => {
  const [inputKey, setInputKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputKey.trim().toUpperCase();
    if (!trimmed) return;

    soundManager.playClick();
    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/license/activate', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey: trimmed }),
      });
      const data = (await res.json()) as {
        valid?: boolean;
        message?: string;
        license?: LicenseStatusSummary['license'];
      };

      if (!res.ok || !data.valid) {
        setFeedback({ ok: false, text: data.message || 'تعذر التحقق من مفتاح الترخيص.' });
        return;
      }

      setInputKey('');
      setFeedback({ ok: true, text: data.message || 'تم تفعيل الترخيص بنجاح.' });
      const statusRes = await fetch('/api/license/status', { credentials: 'include', cache: 'no-store' });
      if (statusRes.ok) {
        onStatusUpdated((await statusRes.json()) as LicenseStatusSummary);
      } else if (data.license) {
        onStatusUpdated({
          enforcement: status?.enforcement || 'optional',
          licensed: true,
          accessGranted: true,
          configuredDomain: status?.configuredDomain || null,
          license: data.license,
        });
      }
    } catch {
      setFeedback({ ok: false, text: 'حدث خطأ في الاتصال بالخادم.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white p-4 rounded-2xl border border-amber-200 space-y-3" dir="rtl">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-emerald-100 text-emerald-800 rounded-xl">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <span className="text-sm font-bold text-slate-900 block">الترخيص المستقل للتطبيق</span>
            <span className="text-xs text-slate-500">مفاتيح ترخيص مستقلة لا تعتمد على روابط AI Studio</span>
          </div>
        </div>
        {status?.licensed && (
          <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full text-xs font-black">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>مفعّل</span>
          </span>
        )}
      </div>

      {status?.licensed && status.license ? (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs space-y-1 text-emerald-950">
          <div className="font-black">{status.license.label}</div>
          <div dir="ltr" className="font-mono text-emerald-800 text-right">
            {status.license.keyPrefix}
          </div>
          <div className="text-emerald-700 font-semibold">
            الأجهزة المفعّلة: {status.license.activationsUsed} / {status.license.maxActivations || 'غير محدود'}
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleActivate(e)} className="space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              dir="ltr"
              value={inputKey}
              onChange={(e) => setInputKey(e.target.value)}
              placeholder="BRM-XXXX-XXXX-XXXX-XXXX"
              className="flex-1 bg-slate-50 border border-slate-300 focus:border-amber-600 focus:outline-none rounded-xl px-3 py-2 text-xs font-mono text-slate-900"
            />
            <button
              type="submit"
              disabled={submitting || !inputKey.trim()}
              className="bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-black px-3.5 py-2 rounded-xl transition cursor-pointer shrink-0"
            >
              {submitting ? 'جارٍ التحقق...' : 'تفعيل'}
            </button>
          </div>
          {feedback && (
            <div
              className={`text-xs font-bold flex items-center gap-1.5 ${
                feedback.ok ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {feedback.ok ? <ShieldCheck className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}
        </form>
      )}
    </div>
  );
};

interface LicenseGateProps {
  status: LicenseStatusSummary;
  onActivated: (next: LicenseStatusSummary) => void;
}

export const LicenseGate: React.FC<LicenseGateProps> = ({ status, onActivated }) => {
  const [inputKey, setInputKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputKey.trim().toUpperCase();
    if (!trimmed) return;

    soundManager.playClick();
    setSubmitting(true);
    setErrorText(null);

    try {
      const res = await fetch('/api/license/activate', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey: trimmed }),
      });
      const data = (await res.json()) as {
        valid?: boolean;
        message?: string;
        license?: LicenseStatusSummary['license'];
      };
      if (!res.ok || !data.valid) {
        setErrorText(data.message || 'مفتاح الترخيص غير صالح.');
        return;
      }
      onActivated({
        ...status,
        licensed: true,
        accessGranted: true,
        license: data.license || null,
      });
    } catch {
      setErrorText('حدث خطأ في الاتصال بالخادم.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen w-full flex items-center justify-center p-4 bg-gradient-to-br from-amber-50 via-orange-50 to-amber-100 text-slate-900"
    >
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border-4 border-amber-300 p-6 sm:p-8 space-y-5 text-center">
        <div className="w-20 h-20 mx-auto rounded-3xl bg-amber-50 border-2 border-amber-200 flex items-center justify-center">
          <KeyRound className="w-10 h-10 text-amber-700" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-black text-amber-950">تفعيل تطبيق براعم القراءة التفاعلية</h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-600">
            أدخل مفتاح الترخيص المستقل للمتابعة على هذا الجهاز.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-right">
          <input
            type="text"
            dir="ltr"
            value={inputKey}
            onChange={(e) => setInputKey(e.target.value)}
            placeholder="BRM-XXXX-XXXX-XXXX-XXXX"
            className="w-full text-center bg-slate-50 border-2 border-amber-200 focus:border-amber-600 focus:outline-none rounded-2xl px-4 py-3 text-sm font-mono font-bold text-slate-900"
          />

          {errorText && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl p-2.5 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorText}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !inputKey.trim()}
            className="w-full flex items-center justify-center gap-2 bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white font-black py-3 rounded-2xl shadow-md transition cursor-pointer"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            <span>{submitting ? 'جارٍ التحقق...' : 'تفعيل الترخيص'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
