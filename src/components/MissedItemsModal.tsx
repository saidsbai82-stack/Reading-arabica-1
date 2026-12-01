/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { X, Volume2, CheckCircle2, RotateCcw, AlertTriangle } from 'lucide-react';
import { ReadingItem } from '../data/arabicCurriculum';
import { speakArabic, soundManager } from '../utils/audioSystem';

interface MissedItemsModalProps {
  isOpen: boolean;
  onClose: () => void;
  missedItems: ReadingItem[];
  onRemoveMissedItem: (id: string) => void;
  onClearAllMissed: () => void;
  onStartFocusedPractice: () => void;
  speechRate: number;
}

export const MissedItemsModal: React.FC<MissedItemsModalProps> = ({
  isOpen,
  onClose,
  missedItems,
  onRemoveMissedItem,
  onClearAllMissed,
  onStartFocusedPractice,
  speechRate,
}) => {
  const [speakingItemId, setSpeakingItemId] = React.useState<string | null>(null);

  if (!isOpen) return null;

  const handlePlayItem = (item: ReadingItem) => {
    soundManager.playClick();
    setSpeakingItemId(item.id);
    speakArabic(item.audioPrompt || item.text, speechRate, () => {
      setSpeakingItemId((prev) => (prev === item.id ? null : prev));
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-amber-50 border-3 border-amber-400 rounded-3xl w-full max-w-xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-fadeIn">
        {/* Header */}
        <div className="bg-gradient-to-r from-rose-600 to-amber-600 text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-yellow-300" />
            <h2 className="text-lg font-black">مراجعة كلمات ومقاطع التعثّر ({missedItems.length})</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-xl bg-black/20 hover:bg-black/30 transition cursor-pointer"
          >
            <X className="w-5 h-5 text-white" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {missedItems.length === 0 ? (
            <div className="py-12 text-center flex flex-col items-center">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center text-3xl mb-3">
                🎉
              </div>
              <h3 className="text-lg font-black text-emerald-800">رائع جداً! لا توجد كلمات تعثّر حالياً</h3>
              <p className="text-sm text-slate-600 mt-1">لقد قرأ الطالب جميع الكلمات والمقاطع ببراعة تامة!</p>
            </div>
          ) : (
            <>
              <p className="text-xs sm:text-sm font-bold text-amber-900 bg-amber-100/80 p-3 rounded-2xl border border-amber-200">
                هذه القائمة تضم العناصر التي واجه الطالب صعوبة في قراءتها. يمكنك الاستماع إليها أو بدء جلسة تدريب مكثفة خاصة بها:
              </p>

              {missedItems.map((item) => {
                const isSpeaking = speakingItemId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`bg-white border-2 rounded-2xl p-3 flex items-center justify-between shadow-2xs transition ${
                      isSpeaking
                        ? 'border-amber-500 ring-2 ring-amber-200 bg-amber-50/40'
                        : 'border-rose-200 hover:border-rose-400'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handlePlayItem(item)}
                      className="flex items-center gap-3 flex-1 text-right cursor-pointer rounded-xl py-0.5 transition hover:opacity-90"
                      title={`استماع إلى ${item.text}`}
                    >
                      <span className="font-arabic-reading text-3xl font-black text-rose-700 w-20 text-center shrink-0">
                        {item.text}
                      </span>
                      <div>
                        <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                          {item.categoryTitle}
                        </span>
                        {item.explanation && (
                          <p className="text-[11px] text-slate-500 mt-0.5 font-medium">{item.explanation}</p>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePlayItem(item)}
                        className={`p-2 rounded-xl transition cursor-pointer ${
                          isSpeaking
                            ? 'bg-amber-100 text-amber-700 animate-pulse'
                            : 'bg-blue-50 hover:bg-blue-100 text-blue-700'
                        }`}
                        title="استماع"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playSuccess();
                          onRemoveMissedItem(item.id);
                        }}
                        className="p-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl transition cursor-pointer"
                        title="تم إتقانها"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Footer Actions */}
        {missedItems.length > 0 && (
          <div className="bg-amber-100/80 p-3 border-t border-amber-200 flex items-center justify-between gap-2">
            <button
              onClick={() => {
                soundManager.playClick();
                onClearAllMissed();
              }}
              className="text-xs font-bold text-rose-700 hover:text-rose-800 p-2 rounded-xl hover:bg-rose-100 transition cursor-pointer"
            >
              مسح القائمة
            </button>

            <button
              onClick={() => {
                soundManager.playClick();
                onStartFocusedPractice();
                onClose();
              }}
              className="btn-tactile-yellow px-5 py-2 rounded-xl text-white font-black text-xs sm:text-sm border border-amber-600 flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>بدء تدريب مركّز على هذه الكلمات</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
