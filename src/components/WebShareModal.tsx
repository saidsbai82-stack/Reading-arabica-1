/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  X,
  Share2,
  Copy,
  Check,
  RefreshCw,
  ShieldCheck,
  Clock,
  Ban,
  AlertTriangle,
  Link2,
} from 'lucide-react';
import { soundManager } from '../utils/audioSystem';
import { authFetch, describeAuthError, ensureSignedIn } from '../lib/auth';

export interface ActiveShareLinkSummary {
  id: string;
  status: 'active' | 'used' | 'expired' | 'revoked';
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
}

interface WebShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialActiveLink: ActiveShareLinkSummary | null;
  onActiveLinkChange?: (link: ActiveShareLinkSummary | null) => void;
}

function formatSecondsMMSS(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const WebShareModal: React.FC<WebShareModalProps> = ({
  isOpen,
  onClose,
  initialActiveLink,
  onActiveLinkChange,
}) => {
  const [linkSummary, setLinkSummary] = useState<ActiveShareLinkSummary | null>(initialActiveLink);
  const [generatedShareUrl, setGeneratedShareUrl] = useState<string>('');
  const [revokePrevious, setRevokePrevious] = useState<boolean>(true);
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [isRevoking, setIsRevoking] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdNotice, setCreatedNotice] = useState<string | null>(null);
  const [previewHostWarning, setPreviewHostWarning] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);

  const onActiveLinkChangeRef = useRef(onActiveLinkChange);
  onActiveLinkChangeRef.current = onActiveLinkChange;

  useEffect(() => {
    setLinkSummary(initialActiveLink);
  }, [initialActiveLink]);

  // Keep live countdown for an active 10-minute link
  useEffect(() => {
    if (!isOpen || !linkSummary || linkSummary.status !== 'active') {
      setRemainingSeconds(0);
      return;
    }

    const updateRemaining = () => {
      const expMs = Date.parse(linkSummary.expiresAt);
      if (!Number.isFinite(expMs)) {
        setRemainingSeconds(0);
        return;
      }
      const diff = Math.max(0, Math.floor((expMs - Date.now()) / 1000));
      setRemainingSeconds(diff);
      if (diff === 0 && linkSummary.status === 'active') {
        const expiredSummary: ActiveShareLinkSummary = { ...linkSummary, status: 'expired' };
        setLinkSummary(expiredSummary);
        onActiveLinkChangeRef.current?.(null);
      }
    };

    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [isOpen, linkSummary]);

  // Poll live status while modal is open so creator sees immediately if link was used or expired
  useEffect(() => {
    if (!isOpen || !linkSummary?.id || linkSummary.status !== 'active') return;

    const pollStatus = async () => {
      try {
        const res = await authFetch(`/api/web-share/status/${encodeURIComponent(linkSummary.id)}`, {
          method: 'GET',
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as { link?: ActiveShareLinkSummary };
        if (data.link) {
          setLinkSummary(data.link);
          if (data.link.status !== 'active') {
            onActiveLinkChangeRef.current?.(null);
            if (data.link.status === 'used') {
              setGeneratedShareUrl('');
            }
          }
        }
      } catch {
        // Silent retry on next tick
      }
    };

    const interval = setInterval(() => {
      void pollStatus();
    }, 4000);

    return () => clearInterval(interval);
  }, [isOpen, linkSummary?.id, linkSummary?.status]);

  const handleCreateLink = useCallback(async () => {
    soundManager.playClick();
    setIsCreating(true);
    setErrorMessage(null);
    setCreatedNotice(null);
    setPreviewHostWarning(false);
    setCopied(false);

    try {
      try {
        await ensureSignedIn();
      } catch (e) {
        setErrorMessage(`يلزم تسجيل الدخول بحساب جوجل لإنشاء الرابط. ${describeAuthError(e)}`);
        return;
      }

      const res = await authFetch('/api/web-share/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revokePrevious }),
      });

      const rawText = await res.text();
      let data: {
        link?: ActiveShareLinkSummary;
        sharePath?: string;
        shareUrl?: string;
        isPreviewHost?: boolean;
        email?: string;
        error?: string;
        errorCode?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }

      if (!res.ok || !data.link || !data.sharePath) {
        const reason =
          data.error ||
          `تعذر إنشاء رابط المشاركة (رمز الاستجابة ${res.status}).`;
        const codeTag = data.errorCode ? ` [${data.errorCode}]` : '';
        setErrorMessage(`${reason}${codeTag}`);
        return;
      }

      const fullUrl =
        typeof data.shareUrl === 'string' && data.shareUrl.startsWith('http')
          ? data.shareUrl
          : `${window.location.origin}${data.sharePath}`;
      setLinkSummary(data.link);
      setGeneratedShareUrl(fullUrl);
      setCreatedNotice(
        data.email
          ? `تم إنشاء الرابط وربطه بالبريد ${data.email}. لا يعمل إلا بعد تسجيل الدخول بنفس الحساب، ولمرة واحدة خلال 10 دقائق.`
          : 'تم إنشاء رابط المشاركة المؤقت بنجاح (صالح لمرة واحدة لمدة 10 دقائق).'
      );
      setPreviewHostWarning(Boolean(data.isPreviewHost));
      onActiveLinkChangeRef.current?.(data.link);
    } catch {
      setErrorMessage('تعذر الاتصال بالخادم لإنشاء الرابط. تحقق من الاتصال أو من تشغيل الخادم ثم أعد المحاولة.');
    } finally {
      setIsCreating(false);
    }
  }, [revokePrevious]);

  const handleRevokeLink = useCallback(async () => {
    if (!linkSummary?.id) return;
    soundManager.playClick();
    setIsRevoking(true);
    setErrorMessage(null);
    setCreatedNotice(null);

    try {
      const res = await authFetch('/api/web-share/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ linkId: linkSummary.id }),
      });

      const rawText = await res.text();
      let data: {
        link?: ActiveShareLinkSummary;
        error?: string;
        errorCode?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }

      if (!res.ok || !data.link) {
        const reason = data.error || `تعذر إلغاء الرابط (رمز الاستجابة ${res.status}).`;
        const codeTag = data.errorCode ? ` [${data.errorCode}]` : '';
        setErrorMessage(`${reason}${codeTag}`);
        return;
      }

      setLinkSummary(data.link);
      setGeneratedShareUrl('');
      onActiveLinkChangeRef.current?.(null);
    } catch {
      setErrorMessage('تعذر الاتصال بالخادم لإلغاء الرابط. يرجى المحاولة مجدداً.');
    } finally {
      setIsRevoking(false);
    }
  }, [linkSummary?.id]);

  const handleCopyUrl = useCallback(async () => {
    if (!generatedShareUrl) return;
    soundManager.playClick();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(generatedShareUrl);
      } else {
        const tempInput = document.createElement('input');
        tempInput.value = generatedShareUrl;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setErrorMessage('تعذر نسخ الرابط تلقائياً، يمكنك تحديده ونسخه يدوياً.');
    }
  }, [generatedShareUrl]);

  const handleNativeShare = useCallback(async () => {
    if (!generatedShareUrl) return;
    soundManager.playClick();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'مشاركة القراءة عبر الويب - براعم',
          text: 'رابط مؤقت لمرة واحدة لفتح القراءة التفاعلية عبر الويب (صالح لمدة 10 دقائق):',
          url: generatedShareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }
    await handleCopyUrl();
  }, [generatedShareUrl, handleCopyUrl]);

  if (!isOpen) return null;

  const isActive = linkSummary?.status === 'active';
  const isUsed = linkSummary?.status === 'used';
  const isRevoked = linkSummary?.status === 'revoked';
  const isExpired = linkSummary?.status === 'expired';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs"
      dir="rtl"
    >
      <div className="bg-white rounded-3xl shadow-2xl border-4 border-amber-300 w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-l from-amber-700 via-amber-800 to-amber-900 text-white px-5 py-4 flex items-center justify-between border-b-2 border-amber-400">
          <div className="flex items-center gap-2.5">
            <div className="bg-amber-400/20 p-2 rounded-xl border border-amber-300/40">
              <Share2 className="w-5 h-5 text-amber-200" />
            </div>
            <div>
              <h2 className="text-lg font-black leading-tight">مشاركة القراءة عبر الويب</h2>
              <p className="text-xs text-amber-200 font-bold">رابط وصول مؤقت للاستخدام مرة واحدة فقط</p>
            </div>
          </div>
          <button
            onClick={() => {
              soundManager.playClick();
              onClose();
            }}
            aria-label="إغلاق"
            className="bg-white/15 hover:bg-white/25 p-2 rounded-xl transition cursor-pointer"
          >
            <X className="w-5 h-5 text-white" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-slate-800">
          {/* Security & Usage Info Box */}
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs sm:text-sm text-amber-950 space-y-1.5">
            <div className="flex items-center gap-2 font-black text-amber-900">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>ضوابط الحماية والخصوصية</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-xs font-semibold text-amber-900/90 pr-1">
              <li>يُنشأ الرابط عبر الخادم برمز عشوائي مشفّر ويبقى صالحاً لمدة 10 دقائق قبل الفتح.</li>
              <li>يُستهلك الرابط تلقائياً عند أول فتح ناجح ولا يمكن إعادة استخدامه مرة أخرى.</li>
              <li>بعد فتح الرابط، تعمل جلسة الويب الكاملة لمدة 60 دقيقة ثم تنتهي تلقائياً.</li>
            </ul>
          </div>

          {/* Option to revoke previous unused link */}
          <label className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={revokePrevious}
              onChange={(e) => setRevokePrevious(e.target.checked)}
              className="w-4 h-4 accent-amber-700 rounded cursor-pointer"
            />
            <span className="text-xs sm:text-sm font-bold text-slate-700">
              إلغاء أي رابط سابق غير مستعمل تلقائياً عند إنشاء رابط جديد
            </span>
          </label>

          {/* Success Notice */}
          {createdNotice && !errorMessage && (
            <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-bold flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{createdNotice}</span>
            </div>
          )}

          {/* Optional warning when running on preview host without PUBLIC_APP_URL */}
          {previewHostWarning && (
            <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl px-4 py-2.5 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                أنت حالياً على رابط معاينة؛ عند ضبط متغير PUBLIC_APP_URL (مثل https://qiraa.brotes.com) سيُصدر الرابط على النطاق المستقل تلقائياً.
              </span>
            </div>
          )}

          {/* Error Notice */}
          {errorMessage && (
            <div className="bg-rose-50 border border-rose-300 text-rose-800 rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Status Cards for existing/consumed/revoked/expired link */}
          {isUsed && (
            <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-2xl p-3.5 text-xs sm:text-sm font-bold flex items-center gap-2.5">
              <Check className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <div>تم استعمال هذا الرابط مسبقاً.</div>
                <div className="text-xs font-semibold text-emerald-700 mt-0.5">
                  تم فتح جلسة الويب المؤقتة وتعطيل الرابط نهائياً. يمكنك إنشاء رابط جديد عند الحاجة.
                </div>
              </div>
            </div>
          )}

          {isRevoked && (
            <div className="bg-amber-100 border border-amber-300 text-amber-950 rounded-2xl p-3.5 text-xs sm:text-sm font-bold flex items-center gap-2.5">
              <Ban className="w-5 h-5 text-amber-700 shrink-0" />
              <div>الرابط ملغى.</div>
            </div>
          )}

          {isExpired && (
            <div className="bg-slate-100 border border-slate-300 text-slate-800 rounded-2xl p-3.5 text-xs sm:text-sm font-bold flex items-center gap-2.5">
              <Clock className="w-5 h-5 text-slate-600 shrink-0" />
              <div>انتهت صلاحية الرابط.</div>
            </div>
          )}

          {/* Active Link Display */}
          {isActive && (
            <div className="bg-blue-50/80 border-2 border-blue-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-black text-blue-900">
                  <Link2 className="w-4 h-4 text-blue-600" />
                  <span>الرابط المؤقت نشط الآن</span>
                </span>
                <span className="inline-flex items-center gap-1 bg-blue-900 text-white px-2.5 py-1 rounded-lg text-xs font-black tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-amber-300" />
                  <span>{formatSecondsMMSS(remainingSeconds)}</span>
                </span>
              </div>

              {generatedShareUrl ? (
                <>
                  <div
                    dir="ltr"
                    className="bg-white border border-blue-200 rounded-xl px-3 py-2.5 text-xs font-mono text-slate-700 break-all select-all shadow-2xs"
                  >
                    {generatedShareUrl}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => void handleCopyUrl()}
                      className="flex items-center justify-center gap-1.5 bg-blue-700 hover:bg-blue-800 text-white px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer shadow-xs"
                    >
                      {copied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                      <span>{copied ? 'تم نسخ الرابط' : 'نسخ الرابط'}</span>
                    </button>

                    <button
                      onClick={() => void handleNativeShare()}
                      className="flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer shadow-xs"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>مشاركة الرابط</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="bg-white/90 border border-blue-200 rounded-xl p-3 text-xs font-bold text-slate-600">
                  يوجد رابط نشط مسبقاً لهذا الجهاز. لأسباب أمنية لا يُحفظ الرمز الأصلي على الخادم بعد الإغلاق؛ يمكنك إلغاؤه أو إنشاء رابط جديد.
                </div>
              )}

              {/* Manual Revocation */}
              <button
                onClick={() => void handleRevokeLink()}
                disabled={isRevoking}
                className="w-full flex items-center justify-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer disabled:opacity-60"
              >
                <Ban className="w-4 h-4" />
                <span>{isRevoking ? 'جارٍ إلغاء الرابط...' : 'إلغاء الرابط يدوياً'}</span>
              </button>
            </div>
          )}

          {/* Create / Regenerate Button */}
          <button
            onClick={() => void handleCreateLink()}
            disabled={isCreating}
            className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white font-black px-4 py-3 rounded-2xl shadow-md transition active:scale-98 cursor-pointer disabled:opacity-60 text-sm sm:text-base"
          >
            <RefreshCw className={`w-4 h-4 ${isCreating ? 'animate-spin' : ''}`} />
            <span>
              {isCreating
                ? 'جارٍ إنشاء الرابط المؤقت...'
                : isActive
                ? 'إنشاء رابط ويب مؤقت جديد'
                : 'إنشاء رابط ويب مؤقت (10 دقائق)'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
