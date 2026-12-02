/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Play, Pause, Clock, Plus, Minus, RotateCcw } from 'lucide-react';
import { soundManager } from '../utils/audioSystem';
import { useLanguage } from '../i18n/LanguageContext';

interface PlaybackTimerControlsProps {
  durationSeconds: number;
  onDurationChange: (newDuration: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  remainingTime: number; // in seconds
  onResetTimer: () => void;
}

export const PlaybackTimerControls: React.FC<PlaybackTimerControlsProps> = ({
  durationSeconds,
  onDurationChange,
  isPlaying,
  onTogglePlay,
  remainingTime,
  onResetTimer,
}) => {
  const { t } = useLanguage();
  const percent = Math.min(100, Math.max(0, (remainingTime / durationSeconds) * 100));

  const handleDecrease = () => {
    soundManager.playClick();
    if (durationSeconds > 1) {
      onDurationChange(durationSeconds - 1);
    }
  };

  const handleIncrease = () => {
    soundManager.playClick();
    if (durationSeconds < 20) {
      onDurationChange(durationSeconds + 1);
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto my-2 px-3 flex flex-col gap-2">
      {/* Top Countdown Bar & Digital Display */}
      <div className="flex items-center gap-2 bg-white/80 backdrop-blur-xs border border-amber-200 rounded-2xl px-3 py-1.5 shadow-xs">
        {/* Stopwatch icon + numbers */}
        <div className="flex items-center gap-1.5 shrink-0 bg-rose-50 border border-rose-200 text-rose-700 px-2.5 py-1 rounded-xl font-mono font-black text-sm">
          <Clock className="w-4 h-4 text-rose-600" />
          <span>{remainingTime.toFixed(1)}</span>
          <span className="text-[10px] font-sans">{t.timer.secShort}</span>
        </div>

        {/* Dynamic Countdown Bar */}
        <div className="flex-1 h-3 bg-slate-100 rounded-full overflow-hidden p-0.5 border border-slate-200">
          <div
            className={`h-full rounded-full transition-all duration-100 ${
              percent > 30 ? 'bg-emerald-500' : 'bg-rose-500 animate-pulse'
            }`}
            style={{ width: `${percent}%` }}
          />
        </div>

        <button
          onClick={() => {
            soundManager.playClick();
            onResetTimer();
          }}
          className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 transition cursor-pointer"
          title={t.timer.resetTitle}
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Speed Selector & Play/Pause Button Controls */}
      <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
        {/* Duration Controller with - and + */}
        <div className="flex items-center gap-2 bg-white/90 border border-amber-200 rounded-2xl px-3 py-1.5 shadow-xs">
          <span className="text-xs font-bold text-amber-900">{t.timer.displayDuration}</span>
          <div className="flex items-center gap-1">
            <button
              onClick={handleDecrease}
              disabled={durationSeconds <= 1}
              className="w-7 h-7 bg-amber-100 hover:bg-amber-200 text-amber-900 disabled:opacity-40 rounded-lg flex items-center justify-center font-black transition cursor-pointer"
              title={t.timer.decreaseTime}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="min-w-14 px-1 text-center font-black text-sm text-slate-800">
              {durationSeconds} {t.timer.secondsUnit}
            </span>
            <button
              onClick={handleIncrease}
              disabled={durationSeconds >= 20}
              className="w-7 h-7 bg-amber-100 hover:bg-amber-200 text-amber-900 disabled:opacity-40 rounded-lg flex items-center justify-center font-black transition cursor-pointer"
              title={t.timer.increaseTime}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Play/Pause Slideshow Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              soundManager.playClick();
              onTogglePlay();
            }}
            className={`flex items-center gap-2 px-5 py-2 rounded-2xl font-black text-xs sm:text-sm shadow-md transition cursor-pointer active:scale-95 ${
              isPlaying
                ? 'bg-amber-500 hover:bg-amber-600 text-white border-2 border-amber-600'
                : 'btn-tactile-green text-white border-2 border-emerald-700'
            }`}
          >
            {isPlaying ? (
              <>
                <Pause className="w-4 h-4 fill-white" />
                <span>{t.timer.pause}</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-white" />
                <span>{t.timer.autoPlay}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
