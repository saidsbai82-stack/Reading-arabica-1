/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { X, Volume2, Gauge, Palette, Check } from 'lucide-react';
import { soundManager } from '../utils/audioSystem';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  autoSpeak?: boolean;
  onToggleAutoSpeak?: () => void;
  speechRate: number;
  onSpeechRateChange: (rate: number) => void;
  colorCoded: boolean;
  onToggleColorCoded: () => void;
  durationSeconds: number;
  onDurationChange: (duration: number) => void;
  teacherTitle?: string;
  onTeacherTitleChange?: (title: string) => void;
  selectedFontId?: string;
  onOpenFontPicker?: () => void;
  onOpenVoiceStudio?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  isMuted,
  onToggleMute,
  autoSpeak = true,
  onToggleAutoSpeak,
  speechRate,
  onSpeechRateChange,
  colorCoded,
  onToggleColorCoded,
  durationSeconds,
  onDurationChange,
  teacherTitle,
  onTeacherTitleChange,
  selectedFontId: _selectedFontId,
  onOpenFontPicker,
  onOpenVoiceStudio: _onOpenVoiceStudio,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-amber-50 border-3 border-amber-400 rounded-3xl w-full max-w-lg max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-fadeIn">
        {/* Header */}
        <div className="bg-gradient-to-r from-amber-700 to-amber-900 text-white p-4 flex items-center justify-between">
          <h2 className="text-lg font-black flex items-center gap-2">
            <span>⚙️</span>
            <span>إعدادات وتخصيص اللعبة</span>
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-xl bg-black/20 hover:bg-black/30 transition cursor-pointer"
          >
            <X className="w-5 h-5 text-white" />
          </button>
        </div>

        {/* Settings Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Audio Effects Toggle */}
          <div className="bg-white p-3.5 rounded-2xl border border-amber-200 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-100 text-amber-800 rounded-xl">
                <Volume2 className="w-5 h-5" />
              </div>
              <div>
                <span className="text-sm font-bold text-slate-900 block">المؤثرات الصوتية</span>
                <span className="text-xs text-slate-500">أصوات التشجيع والتحفيز والنقر</span>
              </div>
            </div>

            <button
              onClick={() => {
                soundManager.playClick();
                onToggleMute();
              }}
              className={`w-12 h-6 rounded-full p-1 transition cursor-pointer ${
                !isMuted ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            >
              <div
                className={`bg-white w-4 h-4 rounded-full shadow-md transform transition ${
                  !isMuted ? '-translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Interactive Auto-Pronunciation Toggle */}
          {onToggleAutoSpeak && (
            <div className="bg-white p-3.5 rounded-2xl border border-amber-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-emerald-100 text-emerald-800 rounded-xl">
                  <Volume2 className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-sm font-bold text-slate-900 block">النطق الصوتي التفاعلي</span>
                  <span className="text-xs text-slate-500">نطق الحرف أو الكلمة تلقائياً عند الاختيار</span>
                </div>
              </div>

              <button
                onClick={() => {
                  soundManager.playClick();
                  onToggleAutoSpeak();
                }}
                className={`w-12 h-6 rounded-full p-1 transition cursor-pointer ${
                  autoSpeak ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition ${
                    autoSpeak ? '-translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          )}

          {/* Voice Speech Speed */}
          <div className="bg-white p-3.5 rounded-2xl border border-amber-200">
            <div className="flex items-center gap-3 mb-2.5">
              <div className="p-2 bg-blue-100 text-blue-800 rounded-xl">
                <Gauge className="w-5 h-5" />
              </div>
              <div>
                <span className="text-sm font-bold text-slate-900 block">سرعة النطق الصوتي</span>
                <span className="text-xs text-slate-500">نطق هادئ مناسب لتهجئة الطفل</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'متأنٍ (0.7x)', val: 0.7 },
                { label: 'معتدل (0.85x)', val: 0.85 },
                { label: 'سريع (1.0x)', val: 1.0 },
              ].map((opt) => (
                <button
                  key={opt.val}
                  onClick={() => {
                    soundManager.playClick();
                    onSpeechRateChange(opt.val);
                  }}
                  className={`py-1.5 px-2 rounded-xl text-xs font-black transition cursor-pointer border ${
                    speechRate === opt.val
                      ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tashkeel & Target Letter Coloring */}
          <div className="bg-white p-3.5 rounded-2xl border border-amber-200 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-rose-100 text-rose-800 rounded-xl">
                <Palette className="w-5 h-5" />
              </div>
              <div>
                <span className="text-sm font-bold text-slate-900 block">تلوين الحركات والحرف</span>
                <span className="text-xs text-slate-500">تمييز الحرف باللون الأزرق والحركات بالأحمر</span>
              </div>
            </div>

            <button
              onClick={() => {
                soundManager.playClick();
                onToggleColorCoded();
              }}
              className={`w-12 h-6 rounded-full p-1 transition cursor-pointer ${
                colorCoded ? 'bg-blue-600' : 'bg-slate-300'
              }`}
            >
              <div
                className={`bg-white w-4 h-4 rounded-full shadow-md transform transition ${
                  colorCoded ? '-translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Arabic Font Selection */}
          <div className="bg-white p-3.5 rounded-2xl border border-amber-200 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-100 text-amber-800 rounded-xl">
                <span className="text-base">🔤</span>
              </div>
              <div>
                <span className="text-sm font-bold text-slate-900 block">خط القراءة والتهجئة</span>
                <span className="text-xs text-slate-500">صقال مجلة، ريديكس برو، نسخ، وغيرها</span>
              </div>
            </div>

            {onOpenFontPicker && (
              <button
                onClick={() => {
                  soundManager.playClick();
                  onOpenFontPicker();
                }}
                className="bg-amber-100 hover:bg-amber-200 text-amber-950 font-black text-xs px-3.5 py-1.5 rounded-xl border border-amber-300 transition cursor-pointer"
              >
                تغيير الخط 👈
              </button>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="bg-amber-100/80 p-3 border-t border-amber-200 flex justify-end">
          <button
            onClick={() => {
              soundManager.playClick();
              onClose();
            }}
            className="bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs sm:text-sm px-6 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>حفظ وإغلاق</span>
          </button>
        </div>
      </div>
    </div>
  );
};
