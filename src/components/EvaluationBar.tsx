/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Settings, BookmarkX, Trophy } from 'lucide-react';
import { soundManager } from '../utils/audioSystem';
import { useLanguage } from '../i18n/LanguageContext';

interface EvaluationBarProps {
  onSuccess?: () => void;
  onFailure?: () => void;
  missedCount: number;
  earnedBadgesCount?: number;
  onOpenMissedModal: () => void;
  onOpenProgressModal: () => void;
  onOpenSettingsModal: () => void;
}

export const EvaluationBar: React.FC<EvaluationBarProps> = ({
  missedCount,
  earnedBadgesCount = 0,
  onOpenMissedModal,
  onOpenProgressModal,
  onOpenSettingsModal,
}) => {
  const { t } = useLanguage();

  return (
    <footer className="w-full bg-amber-950/90 backdrop-blur-md border-t-3 border-amber-800 py-2.5 px-3 sm:px-6 shadow-2xl">
      <div className="max-w-6xl mx-auto flex items-center justify-center">
        {/* Actions: Missed Words, Progress, Settings */}
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap justify-center">
          {/* Review Stumbled / Missed Words Button */}
          <button
            onClick={() => {
              soundManager.playClick();
              onOpenMissedModal();
            }}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold shadow-xs transition hover:scale-105 active:scale-95 cursor-pointer border ${
              missedCount > 0
                ? 'bg-rose-900/80 hover:bg-rose-800 text-rose-100 border-rose-600 animate-pulse'
                : 'bg-amber-900/80 hover:bg-amber-800 text-amber-100 border-amber-700/80'
            }`}
          >
            <BookmarkX className={`w-4 h-4 ${missedCount > 0 ? 'text-rose-400' : 'text-amber-300'}`} />
            <span>{t.evalBar.reviewMissed}</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-xs font-black ${
                missedCount > 0 ? 'bg-rose-500 text-white' : 'bg-amber-800 text-amber-300'
              }`}
            >
              {missedCount}
            </span>
          </button>

          {/* Progress & Encouragement Badges Button */}
          <button
            onClick={() => {
              soundManager.playClick();
              onOpenProgressModal();
            }}
            className="flex items-center gap-1.5 bg-gradient-to-r from-blue-900/80 to-indigo-900/80 hover:from-blue-800 hover:to-indigo-800 text-blue-100 border border-blue-500/50 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold shadow-xs transition hover:scale-105 active:scale-95 cursor-pointer"
          >
            <Trophy className="w-4 h-4 text-yellow-400" />
            <span>{t.evalBar.progressBadges}</span>
            <span className="bg-yellow-400 text-amber-950 px-1.5 py-0.2 rounded-full text-xs font-black">
              {earnedBadgesCount} 🏆
            </span>
          </button>

          {/* Settings Button */}
          <button
            onClick={() => {
              soundManager.playClick();
              onOpenSettingsModal();
            }}
            className="flex items-center gap-1.5 bg-amber-900/80 hover:bg-amber-800 text-amber-100 border border-amber-700/80 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold shadow-xs transition hover:scale-105 active:scale-95 cursor-pointer"
          >
            <Settings className="w-4 h-4 text-amber-300" />
            <span>{t.evalBar.settings}</span>
          </button>
        </div>
      </div>
    </footer>
  );
};
