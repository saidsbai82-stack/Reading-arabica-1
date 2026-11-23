/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Settings, BookmarkX, Trophy, Share2, Clock } from 'lucide-react';
import { soundManager } from '../utils/audioSystem';

interface EvaluationBarProps {
  onSuccess?: () => void;
  onFailure?: () => void;
  missedCount: number;
  earnedBadgesCount?: number;
  onOpenMissedModal: () => void;
  onOpenProgressModal: () => void;
  onOpenSettingsModal: () => void;
  isGuestSession?: boolean;
  guestRemainingSeconds?: number | null;
  onOpenWebShareModal?: () => void;
}

export const EvaluationBar: React.FC<EvaluationBarProps> = ({
  missedCount,
  earnedBadgesCount = 0,
  onOpenMissedModal,
  onOpenProgressModal,
  onOpenSettingsModal,
  isGuestSession = false,
  guestRemainingSeconds = null,
  onOpenWebShareModal,
}) => {
  const remainingMins =
    typeof guestRemainingSeconds === 'number' && guestRemainingSeconds >= 0
      ? Math.max(1, Math.ceil(guestRemainingSeconds / 60))
      : null;

  return (
    <footer className="w-full bg-amber-950/90 backdrop-blur-md border-t-3 border-amber-800 py-2.5 px-3 sm:px-6 shadow-2xl">
      <div className="max-w-6xl mx-auto flex items-center justify-center">
        {/* Actions: Missed Words, Progress, Web Share, Settings */}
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
            <span>مراجعة كلمات التعثّر</span>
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
            <span>التقدّم والأوسمة</span>
            <span className="bg-yellow-400 text-amber-950 px-1.5 py-0.2 rounded-full text-xs font-black">
              {earnedBadgesCount} 🏆
            </span>
          </button>

          {/* Share Reading via Web Button (Primary/Android App only, hidden from temporary Web Guests) */}
          {!isGuestSession && onOpenWebShareModal && (
            <button
              onClick={() => {
                soundManager.playClick();
                onOpenWebShareModal();
              }}
              className="flex items-center gap-1.5 bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-600 hover:to-teal-600 text-white border border-emerald-400/60 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold shadow-xs transition hover:scale-105 active:scale-95 cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-emerald-200" />
              <span>مشاركة القراءة عبر الويب</span>
            </button>
          )}

          {/* Subtle temporary session indicator when viewing via shared Web Link */}
          {isGuestSession && remainingMins !== null && (
            <div className="flex items-center gap-1.5 bg-emerald-950/80 text-emerald-200 border border-emerald-600/50 px-3 py-1.5 rounded-xl text-xs font-bold">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              <span>جلسة ويب مؤقتة ({remainingMins} د)</span>
            </div>
          )}

          {/* Settings Button */}
          <button
            onClick={() => {
              soundManager.playClick();
              onOpenSettingsModal();
            }}
            className="flex items-center gap-1.5 bg-amber-900/80 hover:bg-amber-800 text-amber-100 border border-amber-700/80 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold shadow-xs transition hover:scale-105 active:scale-95 cursor-pointer"
          >
            <Settings className="w-4 h-4 text-amber-300" />
            <span>إعدادات</span>
          </button>
        </div>
      </div>
    </footer>
  );
};
