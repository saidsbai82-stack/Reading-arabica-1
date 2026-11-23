/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { X, BookOpen, Volume2, Layers, Check, Sparkles, Mail, Copy } from 'lucide-react';
import { soundManager } from '../utils/audioSystem';

interface HelpGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const HelpGuideModal: React.FC<HelpGuideModalProps> = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState<boolean>(false);
  const contactEmail = 'learnwithbrotes@gmail.com';

  if (!isOpen) return null;

  const handleCopyEmail = async () => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(contactEmail);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = contactEmail;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      soundManager.playSuccess();
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      soundManager.playClick();
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-amber-50 border-3 border-amber-400 rounded-3xl w-full max-w-xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden animate-fadeIn">
        {/* Header */}
        <div className="bg-gradient-to-r from-amber-700 via-amber-800 to-amber-900 text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-amber-600/60 rounded-xl">
              <BookOpen className="w-5 h-5 text-amber-200" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black">إرشادات ودليل تطبيق لعبة القراءة</h2>
              <p className="text-[11px] text-amber-200">دليل المعلم والمتعلم للقراءة التفاعلية وفق القواعد العربية</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl bg-black/20 hover:bg-black/30 text-white transition cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs sm:text-sm text-slate-800">
          {/* Contact Us Card */}
          <div className="bg-gradient-to-br from-blue-50 via-indigo-50/70 to-purple-50 border-2 border-blue-300 rounded-2xl p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <h3 className="font-black text-blue-950 text-sm flex items-center gap-2">
                <div className="p-1.5 bg-blue-600 text-white rounded-lg shadow-xs">
                  <Mail className="w-4 h-4" />
                </div>
                <span>للتواصل معنا</span>
              </h3>
              <span className="text-[10px] font-black bg-blue-200 text-blue-900 px-2.5 py-0.5 rounded-full">
                اقتراحاتكم تهمنا
              </span>
            </div>

            <p className="text-slate-600 text-xs mb-3 leading-relaxed">
              اقتراحاتكم تهمنا — يسعدنا استقبال رسائلكم وملاحظاتكم عبر البريد الإلكتروني التالي:
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-white p-2 rounded-xl border border-blue-200 shadow-inner">
              <a
                href={`mailto:${contactEmail}`}
                dir="ltr"
                className="flex-1 flex items-center gap-2 px-2 py-1 overflow-hidden text-xs font-mono font-bold text-blue-800 hover:text-blue-600 truncate select-all"
              >
                <Mail className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="truncate">{contactEmail}</span>
              </a>

              <button
                onClick={handleCopyEmail}
                className={`flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-black shadow-sm transition hover:scale-105 active:scale-95 cursor-pointer shrink-0 ${
                  copied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>تم نَسْخُ البريد!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 stroke-[2.5]" />
                    <span>نَسْخُ البريد</span>
                  </>
                )}
              </button>
            </div>

            {copied && (
              <p className="text-[11px] font-bold text-emerald-700 mt-2 flex items-center gap-1 animate-fadeIn">
                <Check className="w-3.5 h-3.5" />
                <span>تم نسخ البريد الإلكتروني بنجاح إلى الحافظة.</span>
              </p>
            )}
          </div>

          {/* Welcome Card */}
          <div className="bg-white border-2 border-amber-200 rounded-2xl p-4 shadow-xs">
            <h3 className="font-black text-amber-950 text-sm mb-1.5 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-600" />
              <span>مرحباً بك في لُعْبَةُ القِرَاءَة التفاعلية!</span>
            </h3>
            <p className="text-slate-600 leading-relaxed">
              تطبيق تربوي صُمّم خصيصاً لمساعدة تلاميذ المرحلة الابتدائية على إتقان القراءة والتهجئة العربية والتدرج السليم من الحروف إلى المقاطع ثم الكلمات التامة.
            </p>
          </div>

          {/* Guide Steps */}
          <div className="space-y-3">
            {/* 1. Target Letter & Sun/Moon */}
            <div className="bg-white border border-amber-200 rounded-2xl p-3.5 flex items-start gap-3">
              <span className="text-2xl bg-amber-100 p-2 rounded-xl">🎯</span>
              <div>
                <h4 className="font-black text-slate-900 mb-1">1. اختيار الحرف المستهدف ونوعه</h4>
                <p className="text-slate-600 text-xs leading-relaxed">
                  يمكن اختيار أي حرف من حروف الهجاء الـ 28 مع التعرف على طبيعته: حرف شمسي ☀️ أو حرف قمري 🌙 لتطبيق قواعد الـ التعريف بدقة.
                </p>
              </div>
            </div>

            {/* 2. Skills and Sukoon rule */}
            <div className="bg-white border border-amber-200 rounded-2xl p-3.5 flex items-start gap-3">
              <span className="text-2xl bg-blue-100 p-2 rounded-xl">🔹</span>
              <div>
                <h4 className="font-black text-slate-900 mb-1">2. المهارات وقاعدة السكون والشدة</h4>
                <ul className="text-slate-600 text-xs space-y-1 list-disc list-inside">
                  <li><span className="font-bold">الحركات القصيرة:</span> فتحة، ضمة، كسرة (ولا يُقرأ الحرف ساكناً وحده).</li>
                  <li><span className="font-bold">المقاطع الصوتية:</span> مقطع ساكن (متحرك + ساكن)، مقطع مشدد، والـ التعريف.</li>
                  <li><span className="font-bold">المدود والتنوين:</span> مد الألف والواو والياء، وتنوين الفتح والضم والكسر.</li>
                </ul>
              </div>
            </div>

            {/* 3. Reading Card and Action Buttons */}
            <div className="bg-white border border-amber-200 rounded-2xl p-3.5 flex items-start gap-3">
              <span className="text-2xl bg-emerald-100 p-2 rounded-xl">⚡</span>
              <div>
                <h4 className="font-black text-slate-900 mb-1">3. أزرار التحكم أسفل إطار القراءة</h4>
                <div className="grid grid-cols-2 gap-2 mt-2 text-xs">
                  <div className="flex items-center gap-1.5 bg-yellow-50 p-1.5 rounded-lg border border-yellow-200 text-amber-900 font-bold">
                    <Volume2 className="w-3.5 h-3.5 text-amber-700" />
                    <span>استماع: نطق الكلمة بدقة</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-blue-50 p-1.5 rounded-lg border border-blue-200 text-blue-900 font-bold">
                    <Layers className="w-3.5 h-3.5 text-blue-700" />
                    <span>المقاطع: إظهار التهجئة</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-emerald-50 p-1.5 rounded-lg border border-emerald-200 text-emerald-900 font-bold">
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span>صحيح: تسجيل الإتقان</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-rose-50 p-1.5 rounded-lg border border-rose-200 text-rose-900 font-bold">
                    <X className="w-3.5 h-3.5 text-rose-700" />
                    <span>خطأ: حفظ للتدريب اللاحق</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Top icons: Student profile, Day/Night, Fonts */}
            <div className="bg-white border border-amber-200 rounded-2xl p-3.5 flex items-start gap-3">
              <span className="text-2xl bg-purple-100 p-2 rounded-xl">✨</span>
              <div>
                <h4 className="font-black text-slate-900 mb-1">4. الأيقونات العلوية المتناسقة</h4>
                <p className="text-slate-600 text-xs leading-relaxed">
                  تتيح الأيقونات العلوية تسجيل بيانات المتعلم والمدرسة، التبديل إلى الوضع الليلي المريح لشاشات العرض، التبديل بين الخطوط المدرسية المعتمدة (صقال مجلة، ريديكس، نسخ...)، وملء الشاشة وكتم الصوت.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-amber-100/70 p-3 border-t border-amber-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-amber-700 hover:bg-amber-800 text-white rounded-xl font-bold text-xs sm:text-sm transition cursor-pointer shadow-xs"
          >
            حسناً، فهمت
          </button>
        </div>
      </div>
    </div>
  );
};
