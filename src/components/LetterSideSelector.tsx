/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ARABIC_LETTERS, LetterData, LearningMode } from '../data/arabicCurriculum';
import { Check, X } from 'lucide-react';
import { soundManager } from '../utils/audioSystem';

interface LetterSideSelectorProps {
  currentLetter: LetterData;
  onSelectLetter: (letter: LetterData) => void;
  masteredLetterIds: Set<string>;
  isOpen: boolean;
  onClose: () => void;
  currentMode: LearningMode;
  onSelectMode: (mode: LearningMode) => void;
  syllableFilter?: 'all' | 'sakina' | 'mushaddada' | 'al';
  onSelectSyllableFilter?: (filter: 'all' | 'sakina' | 'mushaddada' | 'al') => void;
}

export const LetterSideSelector: React.FC<LetterSideSelectorProps> = ({
  currentLetter,
  onSelectLetter,
  masteredLetterIds,
  isOpen,
  onClose,
  currentMode,
  onSelectMode,
  syllableFilter = 'all',
  onSelectSyllableFilter,
}) => {
  return (
    <>
      {/* Mobile Backdrop overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden backdrop-blur-2xs transition-opacity"
          onClick={onClose}
        />
      )}

      {/* Drawer / Sidebar container */}
      <aside
        className={`fixed top-0 bottom-0 right-0 z-50 w-72 sm:w-80 bg-amber-50/95 backdrop-blur-md border-l-3 border-amber-300 shadow-2xl p-4 flex flex-col transition-transform duration-300 lg:static lg:w-72 xl:w-80 lg:shadow-md lg:rounded-3xl lg:border-3 lg:my-auto lg:h-[calc(100vh-140px)] lg:max-h-[640px] ${
          isOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b-2 border-amber-200">
          <div className="flex items-center gap-2">
            <span className="text-xl">🎯</span>
            <h2 className="text-base sm:text-lg font-black text-amber-900">اختر الحرف المستهدف</h2>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-amber-200 transition"
            aria-label="إغلاق القائمة"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3 Core Quick Filters + Sub-options */}
        <div className="pt-2 pb-3 border-b border-amber-200">
          <span className="text-xs font-bold text-amber-800 block mb-1.5">المهارة المستهدفة:</span>
          <div className="grid grid-cols-3 gap-1.5 mb-2">
            <button
              onClick={() => {
                soundManager.playClick();
                onSelectMode('haraka');
              }}
              className={`py-1.5 px-2 rounded-xl text-xs font-extrabold transition cursor-pointer text-center ${
                currentMode === 'haraka'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-white hover:bg-amber-100 text-slate-700 border border-amber-200'
              }`}
            >
              الحركة
            </button>
            <button
              onClick={() => {
                soundManager.playClick();
                onSelectMode('madd');
              }}
              className={`py-1.5 px-2 rounded-xl text-xs font-extrabold transition cursor-pointer text-center ${
                currentMode === 'madd'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-white hover:bg-amber-100 text-slate-700 border border-amber-200'
              }`}
            >
              المد
            </button>
            <button
              onClick={() => {
                soundManager.playClick();
                onSelectMode('tanween');
              }}
              className={`py-1.5 px-2 rounded-xl text-xs font-extrabold transition cursor-pointer text-center ${
                currentMode === 'tanween'
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-white hover:bg-amber-100 text-slate-700 border border-amber-200'
              }`}
            >
              التنوين
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => {
                soundManager.playClick();
                onSelectMode('syllable');
              }}
              className={`py-1.5 px-2 rounded-xl text-xs font-extrabold transition cursor-pointer text-center ${
                currentMode === 'syllable'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-white hover:bg-amber-100 text-slate-700 border border-amber-200'
              }`}
            >
              مقطع صوتي 🧩
            </button>
            <button
              onClick={() => {
                soundManager.playClick();
                onSelectMode('word');
              }}
              className={`py-1.5 px-2 rounded-xl text-xs font-extrabold transition cursor-pointer text-center ${
                currentMode === 'word'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-white hover:bg-amber-100 text-slate-700 border border-amber-200'
              }`}
            >
              قراءة كلمات 📖
            </button>
          </div>
        </div>

        {/* Selected letter classification banner */}
        <div className="py-2 flex items-center justify-between text-xs font-bold text-amber-950">
          <span>الحروف الهجائية:</span>
          <span className={`text-[11px] px-2 py-0.5 rounded-full flex items-center gap-1 ${
            currentLetter.isSun
              ? 'bg-amber-100 text-amber-900 border border-amber-300'
              : 'bg-teal-100 text-teal-900 border border-teal-300'
          }`}>
            <span>{currentLetter.isSun ? '☀️ حرف شمسي' : '🌙 حرف قمري'}</span>
          </span>
        </div>
        <div className="flex-1 overflow-y-auto py-3 pr-1 scrollbar-thin scrollbar-thumb-amber-300">
          <div className="grid grid-cols-4 sm:grid-cols-4 gap-2">
            {ARABIC_LETTERS.map((letter) => {
              const isSelected = currentLetter.id === letter.id;
              const isMastered = masteredLetterIds.has(letter.id);

              return (
                <button
                  key={letter.id}
                  onClick={() => {
                    soundManager.playClick();
                    onSelectLetter(letter);
                    if (window.innerWidth < 1024) onClose();
                  }}
                  className={`relative aspect-square flex flex-col items-center justify-center rounded-2xl transition duration-150 cursor-pointer ${
                    isSelected
                      ? 'bg-yellow-300 border-3 border-amber-500 shadow-md scale-105'
                      : 'bg-white hover:bg-amber-100/80 border-2 border-slate-200/90 shadow-2xs hover:border-amber-300'
                  }`}
                  title={`حرف ${letter.name}`}
                >
                  {/* Mastered checkmark badge as shown in user photo */}
                  {isMastered && (
                    <span className="absolute -top-1.5 -left-1.5 bg-emerald-500 text-white rounded-full p-0.5 shadow-xs border border-white">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                  )}

                  {/* Letter Character with large calligraphic font */}
                  <span
                    className={`font-arabic-reading text-2xl sm:text-3xl font-extrabold leading-none ${
                      isSelected ? 'text-blue-800' : 'text-slate-800'
                    }`}
                  >
                    {letter.isolated}
                  </span>

                  <span className="text-[10px] text-slate-500 mt-1 font-bold leading-none">
                    {letter.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer info: Letter stats */}
        <div className="pt-2 border-t border-amber-200 text-center text-xs font-semibold text-amber-800">
          تم إتقان <span className="text-emerald-700 font-black">{masteredLetterIds.size}</span> من 28 حرفاً
        </div>
      </aside>
    </>
  );
};
