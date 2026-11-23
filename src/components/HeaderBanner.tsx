/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Type,
  HelpCircle,
  Sun,
  Moon,
  Gauge,
  Check,
} from 'lucide-react';
import { LearningMode, LEARNING_MODES, LetterData } from '../data/arabicCurriculum';
import { Student, isPhotoUrl } from '../data/studentStorage';
import { soundManager } from '../utils/audioSystem';

interface HeaderBannerProps {
  currentLetter: LetterData;
  currentMode: LearningMode;
  onSelectMode: (mode: LearningMode) => void;
  currentIndex: number;
  totalItems: number;
  isMuted: boolean;
  onToggleMute: () => void;
  speechRate?: number;
  onSpeechRateChange?: (rate: number) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenLetterDrawer: () => void;
  onOpenFontPicker: () => void;
  currentFontName?: string;
  syllableFilter?: 'all' | 'sakina' | 'mushaddada' | 'al';
  onSelectSyllableFilter?: (filter: 'all' | 'sakina' | 'mushaddada' | 'al') => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenStudentModal: () => void;
  onOpenHelpModal: () => void;
  activeStudent?: Student;
}

export const HeaderBanner: React.FC<HeaderBannerProps> = ({
  currentLetter,
  currentMode,
  onSelectMode,
  currentIndex,
  totalItems,
  isMuted,
  onToggleMute,
  speechRate = 0.85,
  onSpeechRateChange,
  isFullscreen,
  onToggleFullscreen,
  onOpenLetterDrawer,
  onOpenFontPicker,
  currentFontName,
  syllableFilter = 'all',
  onSelectSyllableFilter,
  isDarkMode,
  onToggleDarkMode,
  onOpenStudentModal,
  onOpenHelpModal,
  activeStudent,
}) => {
  const [isAudioMenuOpen, setIsAudioMenuOpen] = useState(false);
  const audioMenuRef = useRef<HTMLDivElement>(null);

  // Close audio menu on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (audioMenuRef.current && !audioMenuRef.current.contains(e.target as Node)) {
        setIsAudioMenuOpen(false);
      }
    };
    if (isAudioMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isAudioMenuOpen]);

  const progressPercent = totalItems > 0 ? Math.round(((currentIndex + 1) / totalItems) * 100) : 0;

  // Uniform tactile styling for ALL top icons (No text on or under them)
  const topIconBtnClass = `
    w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center
    border-2 shadow-xs transition duration-150 hover:scale-108 active:scale-95 cursor-pointer shrink-0
    ${
      isDarkMode
        ? 'bg-slate-800/90 hover:bg-slate-750 text-amber-300 border-amber-600/50'
        : 'bg-white/95 hover:bg-white text-amber-950 border-amber-300 hover:border-amber-400'
    }
  `;

  return (
    <header className="relative w-full pt-3 pb-2 px-3 sm:px-6 flex flex-col items-center">
      {/* TOP ROW: Pure Icons Only in exact requested order:
          1. أيقونة الحرف
          2. أيقونة الملف الشخصي
          3. أيقونة الخط
          4. أيقونة وضع الليل نهار
          5. ايقونة تكبير الشاشة
          6. ايقونة كتم الصوت والتحكم درجته
          7. ايقونة معلومات التطبيق */}
      <div className="w-full max-w-4xl flex items-center justify-center gap-2.5 sm:gap-3.5 mb-3 flex-wrap">
        {/* 1. أيقونة الحرف (تظهر الحرف فقط، الضغط عليها يفتح اختيار الحرف) */}
        <button
          onClick={() => {
            soundManager.playClick();
            onOpenLetterDrawer();
          }}
          className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center border-2 border-amber-500 bg-gradient-to-br from-yellow-300 via-amber-400 to-amber-500 shadow-xs transition duration-150 hover:scale-108 active:scale-95 cursor-pointer shrink-0"
          title={`الحرف: ${currentLetter.isolated}`}
          aria-label={`الحرف ${currentLetter.isolated}`}
        >
          <span className="font-arabic-reading text-2xl sm:text-3xl font-black text-amber-950 leading-none select-none">
            {currentLetter.isolated}
          </span>
        </button>

        {/* 2. أيقونة الملف الشخصي (المتعلم: ولد / بنت / صورة حقيقية) */}
        <button
          onClick={() => {
            soundManager.playClick();
            onOpenStudentModal();
          }}
          className={`${topIconBtnClass} relative group overflow-hidden`}
          title={activeStudent ? `الملف الشخصي: ${activeStudent.name}` : 'الملف الشخصي'}
          aria-label="الملف الشخصي"
        >
          {activeStudent && isPhotoUrl(activeStudent.avatar) ? (
            <img
              src={activeStudent.avatar}
              alt="صورة المتعلم"
              className="w-full h-full object-cover rounded-2xl"
            />
          ) : (
            <span className="text-2xl sm:text-3xl leading-none select-none">
              {activeStudent?.avatar === '👧' ? '👧' : '👦'}
            </span>
          )}
          {/* Active status indicator dot */}
          <span className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-500 border-2 border-white rounded-full shadow-xs" />
        </button>

        {/* 3. أيقونة الخط */}
        <button
          onClick={() => {
            soundManager.playClick();
            onOpenFontPicker();
          }}
          className={topIconBtnClass}
          title={`نوع الخط (${currentFontName || 'صقال مجلة'})`}
          aria-label="نوع الخط"
        >
          <Type className="w-5 h-5 sm:w-6 sm:h-6 text-amber-800 dark:text-amber-300 stroke-[2.5]" />
        </button>

        {/* 4. أيقونة وضع الليل نهار */}
        <button
          onClick={() => {
            soundManager.playClick();
            onToggleDarkMode();
          }}
          className={topIconBtnClass}
          title={isDarkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
          aria-label="وضع ليل نهار"
        >
          {isDarkMode ? (
            <Sun className="w-5 h-5 sm:w-6 sm:h-6 text-yellow-400 stroke-[2.5]" />
          ) : (
            <Moon className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-700 stroke-[2.5]" />
          )}
        </button>

        {/* 5. ايقونة تكبير الشاشة */}
        <button
          onClick={() => {
            soundManager.playClick();
            onToggleFullscreen();
          }}
          className={topIconBtnClass}
          title={isFullscreen ? 'الخروج من ملء الشاشة' : 'تكبير الشاشة'}
          aria-label="تكبير الشاشة"
        >
          {isFullscreen ? (
            <Minimize2 className="w-5 h-5 sm:w-6 sm:h-6 text-blue-600 stroke-[2.5]" />
          ) : (
            <Maximize2 className="w-5 h-5 sm:w-6 sm:h-6 text-slate-700 dark:text-slate-200 stroke-[2.5]" />
          )}
        </button>

        {/* 6. ايقونة كتم الصوت والتحكم درجته */}
        <div className="relative" ref={audioMenuRef}>
          <button
            onClick={() => {
              soundManager.playClick();
              setIsAudioMenuOpen((prev) => !prev);
            }}
            className={topIconBtnClass}
            title="كتم الصوت والتحكم بدرجته وسرعته"
            aria-label="الصوت والتحكم بدرجته"
          >
            {isMuted ? (
              <VolumeX className="w-5 h-5 sm:w-6 sm:h-6 text-rose-500 stroke-[2.5]" />
            ) : (
              <Volume2 className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-600 stroke-[2.5]" />
            )}
          </button>

          {/* Audio volume & degree popover control */}
          {isAudioMenuOpen && (
            <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 z-50 w-64 bg-white dark:bg-slate-900 border-2 border-amber-300 dark:border-amber-600/70 rounded-2xl p-3.5 shadow-2xl animate-fadeIn">
              <div className="flex items-center justify-between pb-2 border-b border-amber-100 dark:border-slate-800">
                <span className="text-xs font-black text-amber-950 dark:text-amber-300 flex items-center gap-1.5">
                  <Gauge className="w-4 h-4 text-amber-600" />
                  <span>التحكم في الصوت والنطق</span>
                </span>
                <button
                  onClick={() => setIsAudioMenuOpen(false)}
                  className="text-xs text-slate-400 hover:text-slate-700 p-0.5"
                >
                  ✕
                </button>
              </div>

              {/* Mute / Unmute Button */}
              <div className="pt-2 pb-2">
                <button
                  onClick={() => {
                    onToggleMute();
                    soundManager.playClick();
                  }}
                  className={`w-full py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer ${
                    isMuted
                      ? 'bg-rose-100 text-rose-800 border border-rose-300'
                      : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                  }`}
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  <span>{isMuted ? 'الصوت مكتوم (انقر للتفعيل)' : 'الصوت مُفعّل (انقر للكتم)'}</span>
                </button>
              </div>

              {/* Speech Rate Degree Slider */}
              {onSpeechRateChange && (
                <div className="pt-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    <span>درجة سرعة النطق:</span>
                    <span className="text-amber-700 dark:text-amber-400 font-mono font-black">
                      {speechRate.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.5"
                    max="1.3"
                    step="0.05"
                    value={speechRate}
                    onChange={(e) => onSpeechRateChange(parseFloat(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-500 font-bold mt-1">
                    <span>0.5x (بطيء جداً)</span>
                    <span>0.85x (مناسب للتعلم)</span>
                    <span>1.3x (سريع)</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 7. ايقونة معلومات التطبيق */}
        <button
          onClick={() => {
            soundManager.playClick();
            onOpenHelpModal();
          }}
          className={topIconBtnClass}
          title="معلومات وإرشادات التطبيق"
          aria-label="معلومات التطبيق"
        >
          <HelpCircle className="w-5 h-5 sm:w-6 sm:h-6 text-amber-700 dark:text-amber-300 stroke-[2.5]" />
        </button>
      </div>

      {/* Progress & Item Counter strip */}
      <div className="w-full max-w-xl flex items-center justify-between gap-3 bg-white/80 dark:bg-slate-900/80 backdrop-blur-xs border border-amber-200/80 rounded-xl px-4 py-1.5 shadow-xs mb-2">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200">
          <span className="p-1 bg-amber-100 dark:bg-slate-800 rounded-md">
            {currentMode === 'word' ? '📖' : currentMode === 'syllable' ? '🧩' : '✨'}
          </span>
          <span>
            {currentMode === 'word'
              ? 'الكلمة'
              : currentMode === 'syllable'
              ? 'المقطع'
              : currentMode === 'haraka'
              ? 'الحركة'
              : currentMode === 'madd'
              ? 'المد'
              : 'التنوين'}{' '}
            <span className="text-blue-700 dark:text-blue-400 font-extrabold">{currentIndex + 1}</span> من{' '}
            <span className="text-slate-600 dark:text-slate-400 font-extrabold">{totalItems}</span>
          </span>
        </div>

        <div className="flex-1 max-w-xs">
          <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-200 dark:border-slate-700">
            <div
              className="h-full bg-gradient-to-l from-emerald-500 to-teal-400 rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">{progressPercent}%</span>
      </div>
    </header>
  );
};
