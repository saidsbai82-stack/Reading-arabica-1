/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import { ChevronRight, ChevronLeft, Volume2, Sparkles, Layers, Check, X } from 'lucide-react';
import { ReadingItem } from '../data/arabicCurriculum';
import {
  speakArabic,
  speakSyllable,
  hasArabicMadd,
  soundManager,
  triggerCelebrationConfetti,
  subscribeAudioPlayback,
  getAudioPlaybackState,
} from '../utils/audioSystem';
import { renderArabicHighlighted } from '../utils/arabicHighlighter';
import { WordCartoonIllustration } from './WordCartoonIllustration';

interface ReadingFlashcardProps {
  item: ReadingItem;
  targetLetterChar: string;
  onNext: () => void;
  onPrev: () => void;
  onSuccess: () => void;
  onFailure: () => void;
  speechRate?: number;
  colorCoded?: boolean;
  fontClass?: string;
  fontName?: string;
  onOpenFontPicker?: () => void;
}

export const ReadingFlashcard: React.FC<ReadingFlashcardProps> = ({
  item,
  targetLetterChar,
  onNext,
  onPrev,
  onSuccess,
  onFailure,
  speechRate = 0.85,
  colorCoded = true,
  fontClass = 'font-sakkal',
  fontName = 'صقال مجلة',
  onOpenFontPicker,
}) => {
  const [isSpeaking, setIsSpeaking] = useState(() => {
    const state = getAudioPlaybackState();
    return state.isPlaying && state.sourceTag !== 'syllable';
  });
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [speakingSyllableIndex, setSpeakingSyllableIndex] = useState<number | null>(null);
  const playbackTokenRef = useRef(0);

  const isWordWithMadd =
    item.type === 'madd' ||
    item.categoryTitle?.includes('مد') ||
    hasArabicMadd(item.text);

  // Sync visual speaking state across all interactive triggers (sidebar letter selection, arrows, card tap)
  React.useEffect(() => {
    return subscribeAudioPlayback((state) => {
      if (!state.isPlaying) {
        setIsSpeaking(false);
        return;
      }
      if (state.sourceTag === 'syllable') {
        setIsSpeaking(false);
      } else {
        setIsSpeaking(true);
      }
    });
  }, []);

  // Reset breakdown when switching to a new card (audio switching is coordinated cleanly by caller)
  React.useEffect(() => {
    playbackTokenRef.current += 1;
    setShowBreakdown(false);
    setSpeakingSyllableIndex(null);
  }, [item.id]);

  const handleSpeak = () => {
    soundManager.playClick();
    const token = ++playbackTokenRef.current;
    setSpeakingSyllableIndex(null);
    setIsSpeaking(true);
    speakArabic(
      item.audioPrompt || item.text,
      speechRate,
      () => {
        if (playbackTokenRef.current === token) {
          setIsSpeaking(false);
        }
      },
      isWordWithMadd,
      { sourceTag: 'card' }
    );
  };

  const handleSyllableClick = (syl: string, index: number) => {
    soundManager.playClick();
    const token = ++playbackTokenRef.current;
    setIsSpeaking(false);
    setSpeakingSyllableIndex(index);
    speakSyllable(syl, speechRate, () => {
      if (playbackTokenRef.current === token) {
        setSpeakingSyllableIndex(null);
      }
    });
  };

  const handleSuccessClick = () => {
    soundManager.playSuccess();
    triggerCelebrationConfetti();
    onSuccess();
  };

  const handleFailureClick = () => {
    soundManager.playEncourage();
    onFailure();
  };

  return (
    <div className="relative w-full max-w-4xl mx-auto flex flex-col md:flex-row items-center justify-center gap-4 sm:gap-6 py-2 px-2 sm:px-4">
      {/* Main Flashcard Column with Right & Left Navigation Arrows and Action Icons below */}
      <div className="relative flex-1 w-full flex flex-col items-center gap-3 order-1 md:order-1">
        {/* The Card Board Stage with Navigation Arrows (Left is Next, Right is Previous in Arabic RTL) */}
        <div className="relative w-full flex items-center justify-between gap-1 sm:gap-3">
          {/* Right Arrow (Previous / السابق - رجوع للخلف نحو اليمين) */}
          <button
            onClick={() => {
              soundManager.playClick();
              onPrev();
            }}
            className="btn-tactile-yellow shrink-0 w-11 h-11 sm:w-14 sm:h-14 rounded-full flex items-center justify-center text-white border-2 border-amber-600 shadow-md cursor-pointer z-10 transition hover:scale-105 active:scale-95"
            title="العنصر السابق (رجوع لليمين)"
            aria-label="السابق"
          >
            <ChevronRight className="w-7 h-7 sm:w-8 sm:h-8 stroke-[3]" />
          </button>

          {/* The Orange Card Board - ONLY what must be read! */}
          <div className="card-stage relative flex-1 min-h-[220px] sm:min-h-[260px] md:min-h-[290px] rounded-3xl p-5 sm:p-8 flex flex-col items-center justify-center overflow-hidden">
            <div
              key={item.id || item.text}
              dir="rtl"
              lang="ar"
              className="text-center select-text my-auto animate-slide-rtl w-full"
            >
              {!showBreakdown ? (
                /* Pure connected Arabic text with target letter highlighted — tap directly to hear pronunciation */
                <div className="flex flex-col items-center">
                  <button
                    type="button"
                    onClick={handleSpeak}
                    className={`group rounded-3xl px-4 py-2 transition duration-200 cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 active:scale-95 ${
                      isSpeaking ? 'scale-105 bg-amber-100/40 dark:bg-amber-900/20' : 'hover:scale-103 hover:bg-amber-50/40 dark:hover:bg-slate-800/30'
                    }`}
                    title="اضغط للاستماع إلى النطق"
                    aria-label={`اضغط للاستماع: ${item.text}`}
                  >
                    <div
                      className={`${fontClass} text-6xl sm:text-7xl md:text-8xl lg:text-9xl font-black leading-tight text-center tracking-normal drop-shadow-xs transition duration-200`}
                    >
                      {renderArabicHighlighted(
                        item.text,
                        targetLetterChar,
                        'text-rose-600 dark:text-rose-400 font-black',
                        'text-blue-700 dark:text-blue-300'
                      )}
                    </div>
                  </button>
                </div>
              ) : (
                /* Word header (optional full-word tap) + separated interactive syllable cards (tap plays ONLY that syllable) */
                <div className="flex flex-col items-center justify-center my-auto w-full gap-4 sm:gap-5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSpeak();
                    }}
                    className={`${fontClass} inline-flex items-center gap-2 px-4 py-1.5 rounded-2xl border-2 text-2xl sm:text-3xl font-black transition cursor-pointer shadow-xs ${
                      isSpeaking
                        ? 'bg-amber-100 dark:bg-amber-900/60 border-amber-500 ring-2 ring-amber-300'
                        : 'bg-white/80 hover:bg-amber-50 dark:bg-slate-800/80 border-amber-200 dark:border-slate-600'
                    }`}
                    title="استمع للكلمة كاملة"
                    aria-label={`استمع للكلمة كاملة ${item.text}`}
                  >
                    {renderArabicHighlighted(
                      item.text,
                      targetLetterChar,
                      'text-rose-600 dark:text-rose-400 font-black',
                      'text-blue-800 dark:text-blue-200'
                    )}
                    <Volume2
                      className={`w-4 h-4 sm:w-5 sm:h-5 ${
                        isSpeaking ? 'text-amber-600 animate-bounce' : 'text-amber-500'
                      }`}
                    />
                  </button>

                  {item.breakdown && item.breakdown.length > 0 && (
                    <div className="flex items-center justify-center gap-2.5 sm:gap-4 flex-wrap select-text">
                      {item.breakdown.map((syl, i) => (
                        <React.Fragment key={`${syl}-${i}`}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSyllableClick(syl, i);
                            }}
                            className={`${fontClass} text-4xl sm:text-5xl md:text-6xl font-black rounded-2xl px-4 py-2.5 sm:px-6 sm:py-3.5 shadow-md transition transform hover:scale-108 active:scale-95 cursor-pointer border-3 ${
                              speakingSyllableIndex === i
                                ? 'bg-amber-100 dark:bg-amber-900/60 border-amber-500 ring-4 ring-amber-300 ring-offset-2 scale-105 animate-pulse text-amber-950'
                                : 'bg-white hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-slate-700 border-blue-400 dark:border-blue-500'
                            }`}
                            title={`استمع للمقطع فقط: ${syl}`}
                            aria-label={`نطق المقطع ${syl} فقط`}
                          >
                            <span className="inline-flex items-center gap-2">
                              {renderArabicHighlighted(
                                syl,
                                targetLetterChar,
                                'text-rose-600 dark:text-rose-400 font-black',
                                'text-blue-900 dark:text-blue-100'
                              )}
                              <Volume2
                                className={`w-5 h-5 sm:w-6 sm:h-6 shrink-0 ${
                                  speakingSyllableIndex === i
                                    ? 'text-amber-600 animate-bounce'
                                    : 'text-blue-500'
                                }`}
                              />
                            </span>
                          </button>
                          {i < item.breakdown!.length - 1 && (
                            <span className="text-amber-500 font-black text-2xl sm:text-4xl select-none">
                              +
                            </span>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Left Arrow (Next / التالي - تقدم للأمام نحو اليسار كما في القراءة العربية) */}
          <button
            onClick={() => {
              soundManager.playClick();
              onNext();
            }}
            className="btn-tactile-yellow shrink-0 w-11 h-11 sm:w-14 sm:h-14 rounded-full flex items-center justify-center text-white border-2 border-amber-600 shadow-md cursor-pointer z-10 transition hover:scale-105 active:scale-95"
            title="العنصر التالي (تقدم لليسار)"
            aria-label="التالي"
          >
            <ChevronLeft className="w-7 h-7 sm:w-8 sm:h-8 stroke-[3]" />
          </button>
        </div>

        {/* Action Row Underneath the Orange Frame:
            /ايقونات صحيح/خطأ/ عرض المقاطع/قراءة
            متناسقة بنفس الحجم والشكل ونفس المسافة بينها تماماً:
            - أيقونة صحيح
            - أيقونة عرض المقاطع
            - أيقونة قراءة / استماع
            - أيقونة خطأ */}
        <div className="w-full max-w-md flex items-center justify-center gap-3 sm:gap-4 px-1">
          {/* أيقونة صحيح */}
          <button
            onClick={handleSuccessClick}
            className="btn-tactile-green w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center text-white border-2 border-emerald-800 shadow-md transition hover:scale-108 active:scale-95 cursor-pointer shrink-0"
            title="صحيح"
            aria-label="صحيح"
          >
            <Check className="w-6 h-6 sm:w-7 sm:h-7 stroke-[3]" />
          </button>

          {/* أيقونة عرض المقاطع (تظهر فقط أثناء قراءة الكلمات) */}
          {item.type === 'word' && (
            <button
              onClick={() => {
                soundManager.playClick();
                setShowBreakdown(!showBreakdown);
              }}
              className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center border-2 transition hover:scale-108 active:scale-95 cursor-pointer shadow-md shrink-0 ${
                showBreakdown
                  ? 'bg-blue-600 hover:bg-blue-700 text-white border-blue-800 ring-2 ring-blue-300'
                  : 'bg-white hover:bg-blue-50 text-blue-900 border-blue-300'
              }`}
              title={showBreakdown ? 'إخفاء المقاطع' : 'عرض المقاطع'}
              aria-label="عرض المقاطع"
            >
              <Layers className="w-6 h-6 sm:w-7 sm:h-7 text-current stroke-[2.5]" />
            </button>
          )}

          {/* أيقونة قراءة / استماع (نفس الحجم والشكل بالضبط) */}
          <button
            onClick={handleSpeak}
            className={`btn-tactile-yellow w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center text-white border-2 border-amber-600 shadow-md transition hover:scale-108 active:scale-95 cursor-pointer shrink-0 ${
              isSpeaking ? 'ring-4 ring-yellow-400 ring-offset-2 animate-pulse' : ''
            }`}
            title="قراءة / استماع"
            aria-label="قراءة"
          >
            <Volume2 className={`w-6 h-6 sm:w-7 sm:h-7 ${isSpeaking ? 'animate-bounce text-amber-950' : 'text-white'} stroke-[2.5]`} />
          </button>

          {/* أيقونة خطأ */}
          <button
            onClick={handleFailureClick}
            className="btn-tactile-red w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center text-white border-2 border-rose-800 shadow-md transition hover:scale-108 active:scale-95 cursor-pointer shrink-0"
            title="خطأ"
            aria-label="خطأ"
          >
            <X className="w-6 h-6 sm:w-7 sm:h-7 stroke-[3]" />
          </button>
        </div>
      </div>

      {/* Cartoon illustration for children:
          ONLY appears when reaching word reading stage (item.type === 'word')!
          Pure image only, without any helper textual explanations or captions! */}
      {item.type === 'word' && (
        <div className="flex flex-col items-center shrink-0 w-36 sm:w-44 md:w-52 relative order-2 md:order-2 my-2 sm:my-0 animate-fadeIn">
          <div className="relative group">
            <div className="w-32 h-32 sm:w-40 sm:h-40 md:w-48 md:h-48 rounded-3xl overflow-hidden border-4 border-amber-300 dark:border-amber-500/60 shadow-lg bg-amber-50 dark:bg-slate-800 transition transform hover:scale-105 flex items-center justify-center p-2">
              <WordCartoonIllustration
                wordText={item.text}
                wordMeaning={item.meaning}
                icon={item.icon}
                imageUrl={item.imageUrl}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
