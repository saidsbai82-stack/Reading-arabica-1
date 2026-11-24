/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { ARABIC_LETTERS, LetterData, LearningMode, ReadingItem, getAllOrderedItemsForLetter } from './data/arabicCurriculum';
import { ARABIC_FONTS, ArabicFontOption } from './data/arabicFonts';
import { HeaderBanner } from './components/HeaderBanner';
import { LetterSideSelector } from './components/LetterSideSelector';
import { ReadingFlashcard } from './components/ReadingFlashcard';
import { PlaybackTimerControls } from './components/PlaybackTimerControls';
import { EvaluationBar } from './components/EvaluationBar';
import { MissedItemsModal } from './components/MissedItemsModal';
import { ProgressModal } from './components/ProgressModal';
import { SettingsModal } from './components/SettingsModal';
import { FontPickerModal } from './components/FontPickerModal';
import { StudentProfileModal } from './components/StudentProfileModal';
import { HelpGuideModal } from './components/HelpGuideModal';
import { ElevenLabsStudioModal } from './components/ElevenLabsStudioModal';
import { WebShareModal, ActiveShareLinkSummary } from './components/WebShareModal';
import { WebAccessGate, WebAccessGateState } from './components/WebAccessGate';
import { LicenseGate, LicenseStatusSummary } from './components/LicenseGate';
import { InstallGate, INSTALL_REQUIRED } from './components/InstallGate';
import { authFetch, describeAuthError, getIdTokenOrNull, signInWithGoogle, signOutUser, waitForAuthReady } from './lib/auth';
import { Student, loadStudents, saveStudents, loadActiveStudentId, saveActiveStudentId } from './data/studentStorage';
import { soundManager, triggerCelebrationConfetti, refreshOfflineAudioManifest } from './utils/audioSystem';
import { computeEncouragementBadges } from './data/encouragementBadges';
import { Trophy, Sparkles } from 'lucide-react';

interface ConsumeLinkApiResponse {
  valid?: boolean;
  status?: 'used' | 'expired' | 'revoked' | 'invalid' | 'error' | 'wrong_account' | 'signin_required';
  message?: string;
  sessionId?: string;
  expiresAt?: string;
  remainingSeconds?: number;
}

// StrictMode-safe in-memory cache (never persisted to storage) so one-time token is consumed at most once per load
const inFlightConsumeRequests = new Map<string, Promise<ConsumeLinkApiResponse>>();

function consumeAccessTokenOnce(token: string): Promise<ConsumeLinkApiResponse> {
  const existing = inFlightConsumeRequests.get(token);
  if (existing) return existing;

  const reqPromise = (async (): Promise<ConsumeLinkApiResponse> => {
    try {
      const res = await authFetch('/api/web-share/consume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const rawText = await res.text();
      try {
        return (rawText ? JSON.parse(rawText) : {}) as ConsumeLinkApiResponse;
      } catch {
        return {
          valid: false,
          status: 'error',
          message: 'حدث خطأ في الاتصال.',
        };
      }
    } catch {
      return {
        valid: false,
        status: 'error',
        message: 'حدث خطأ في الاتصال.',
      };
    }
  })();

  inFlightConsumeRequests.set(token, reqPromise);
  // Allow a retry (e.g. after switching Google account) when the attempt did not succeed.
  void reqPromise.then((r) => {
    if (!r.valid) inFlightConsumeRequests.delete(token);
  });
  return reqPromise;
}

interface StudentProgressStats {
  totalSuccessCount: number;
  totalAttempts: number;
  currentStreak: number;
  masteredLetterIds: string[];
  letterSuccessCounts: Record<string, number>;
  missedResolvedCount: number;
}

const loadStatsForStudent = (studentId: string): StudentProgressStats => {
  try {
    const key = `arabic_reading_stats_v3_${studentId}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.totalSuccessCount === 'number') {
        return parsed;
      }
    }
  } catch {
    // Fallback
  }
  return {
    totalSuccessCount: 0,
    totalAttempts: 0,
    currentStreak: 0,
    masteredLetterIds: [],
    letterSuccessCounts: {},
    missedResolvedCount: 0,
  };
};

const saveStatsForStudent = (studentId: string, stats: StudentProgressStats) => {
  try {
    const key = `arabic_reading_stats_v3_${studentId}`;
    localStorage.setItem(key, JSON.stringify(stats));
  } catch {
    // Silent catch
  }
};

export default function App() {
  const [currentLetter, setCurrentLetter] = useState<LetterData>(ARABIC_LETTERS[0]); // Default 'د' (first letter in new order)
  const [syllableFilter, setSyllableFilter] = useState<'all' | 'sakina' | 'mushaddada' | 'al'>('all');
  const [currentIndex, setCurrentIndex] = useState<number>(0);

  // Registered Students State
  const [students, setStudents] = useState<Student[]>(() => loadStudents());
  const [activeStudentId, setActiveStudentId] = useState<string>(() => loadActiveStudentId(students));
  const activeStudent = useMemo(
    () => students.find((s) => s.id === activeStudentId) || students[0],
    [students, activeStudentId]
  );

  // Initial persistent stats for current active student
  const initialStats = useMemo(() => loadStatsForStudent(activeStudentId), [activeStudentId]);

  // Appearance & Theme State (Day / Night Mode)
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);

  // Font Selection State (Defaults to Sakkal Majalla as requested!)
  const [selectedFont, setSelectedFont] = useState<ArabicFontOption>(ARABIC_FONTS[0]);
  const [isFontModalOpen, setIsFontModalOpen] = useState<boolean>(false);

  // Focused practice mode (for missed words)
  const [customItems, setCustomItems] = useState<ReadingItem[] | null>(null);

  // Timer & Slideshow Playback State
  const [durationSeconds, setDurationSeconds] = useState<number>(5);
  const [remainingTime, setRemainingTime] = useState<number>(5);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  // Settings State
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [speechRate, setSpeechRate] = useState<number>(0.85);
  const [colorCoded, setColorCoded] = useState<boolean>(true);

  // Student Authentic Practice Progress (Earned strictly through real effort)
  const [masteredLetterIds, setMasteredLetterIds] = useState<Set<string>>(
    () => new Set(initialStats.masteredLetterIds)
  );
  const [letterSuccessCounts, setLetterSuccessCounts] = useState<Record<string, number>>(
    () => initialStats.letterSuccessCounts
  );
  const [missedItems, setMissedItems] = useState<ReadingItem[]>([]);
  const [totalSuccessCount, setTotalSuccessCount] = useState<number>(() => initialStats.totalSuccessCount);
  const [totalAttempts, setTotalAttempts] = useState<number>(() => initialStats.totalAttempts);
  const [currentStreak, setCurrentStreak] = useState<number>(() => initialStats.currentStreak);
  const [missedResolvedCount, setMissedResolvedCount] = useState<number>(() => initialStats.missedResolvedCount);
  const [unlockedBadgeToast, setUnlockedBadgeToast] = useState<{ id: string; title: string; icon: string } | null>(null);

  // Sync state if active student changes
  useEffect(() => {
    const loaded = loadStatsForStudent(activeStudentId);
    setTotalSuccessCount(loaded.totalSuccessCount);
    setTotalAttempts(loaded.totalAttempts);
    setCurrentStreak(loaded.currentStreak);
    setMasteredLetterIds(new Set(loaded.masteredLetterIds));
    setLetterSuccessCounts(loaded.letterSuccessCounts);
    setMissedResolvedCount(loaded.missedResolvedCount);
  }, [activeStudentId]);

  // Compute total earned badges based on authentic challenging criteria
  const earnedBadgesCount = useMemo(() => {
    const badges = computeEncouragementBadges({
      totalSuccessCount,
      totalAttempts,
      masteredLetterCount: masteredLetterIds.size,
      currentStreak,
      missedResolvedCount,
    });
    return badges.filter((b) => b.earned).length;
  }, [totalSuccessCount, totalAttempts, masteredLetterIds.size, currentStreak, missedResolvedCount]);

  // Modals & Drawers
  const [isLetterDrawerOpen, setIsLetterDrawerOpen] = useState<boolean>(false);
  const [isMissedModalOpen, setIsMissedModalOpen] = useState<boolean>(false);
  const [isProgressModalOpen, setIsProgressModalOpen] = useState<boolean>(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
  const [isStudentModalOpen, setIsStudentModalOpen] = useState<boolean>(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState<boolean>(false);
  const [isVoiceStudioOpen, setIsVoiceStudioOpen] = useState<boolean>(false);
  const [isWebShareModalOpen, setIsWebShareModalOpen] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Web Share & Temporary Web Session State
  const initialAccessTokenRef = useRef<string | null>(
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('access') : null
  );
  const retryConsumeRef = useRef<((forceSignIn: boolean) => Promise<void>) | null>(null);
  const [gateState, setGateState] = useState<WebAccessGateState | null>(() =>
    initialAccessTokenRef.current !== null ? 'verifying' : null
  );
  const [gateCustomMessage, setGateCustomMessage] = useState<string | null>(null);
  const [sessionMode, setSessionMode] = useState<'loading' | 'app' | 'guest'>(() =>
    initialAccessTokenRef.current !== null ? 'guest' : 'loading'
  );
  const [guestExpiresAt, setGuestExpiresAt] = useState<string | null>(null);
  const [guestRemainingSeconds, setGuestRemainingSeconds] = useState<number | null>(null);
  const [activeShareLink, setActiveShareLink] = useState<ActiveShareLinkSummary | null>(null);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatusSummary | null>(null);

  // Initialize One-Time Web Link Consumption OR Current Session Mode
  useEffect(() => {
    let cancelled = false;
    let openingTimer: number | undefined;

    const accessToken = initialAccessTokenRef.current;

    if (accessToken !== null) {
      // Remove token from address bar immediately so refreshes/bookmarks don't replay it
      try {
        const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
        window.history.replaceState({}, '', cleanUrl);
      } catch {
        // Ignore history restrictions
      }

      const runConsume = async (forceSignIn: boolean) => {
        if (cancelled) return;
        setGateState('verifying');
        setGateCustomMessage(null);

        // The link only works for the Google account it was created with.
        await waitForAuthReady();
        let idToken = await getIdTokenOrNull();
        if (!idToken && forceSignIn) {
          try {
            await signInWithGoogle();
            idToken = await getIdTokenOrNull();
          } catch (e) {
            if (!cancelled) {
              setGateState('signin');
              setGateCustomMessage(`لم يكتمل تسجيل الدخول. ${describeAuthError(e)}`);
            }
            return;
          }
        }
        if (!idToken) {
          if (!cancelled) setGateState('signin');
          return;
        }

        const result = await consumeAccessTokenOnce(accessToken.trim());
        if (cancelled) return;

        if (result.valid) {
          setGateState('opening');
          setGateCustomMessage(result.message || 'الرابط صالح، جارٍ فتح التطبيق...');
          setSessionMode('guest');
          if (result.expiresAt) setGuestExpiresAt(result.expiresAt);
          if (typeof result.remainingSeconds === 'number') {
            setGuestRemainingSeconds(result.remainingSeconds);
          }

          openingTimer = window.setTimeout(() => {
            if (!cancelled) {
              setGateState(null);
              setGateCustomMessage(null);
            }
          }, 850);
          return;
        }

        const mappedState: WebAccessGateState =
          result.status === 'expired' ||
          result.status === 'used' ||
          result.status === 'revoked' ||
          result.status === 'invalid' ||
          result.status === 'error' ||
          result.status === 'wrong_account'
            ? result.status
            : result.status === 'signin_required'
            ? 'signin'
            : 'error';
        setGateState(mappedState);
        setGateCustomMessage(result.message || null);
      };

      retryConsumeRef.current = runConsume;
      void runConsume(false);

      return () => {
        cancelled = true;
        if (openingTimer !== undefined) window.clearTimeout(openingTimer);
      };
    }

    // Standard launch without ?access=: check if user is in an active/expired temporary Web Session or primary App
    void fetch('/api/web-share/session', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('session_fetch_failed');
        return (await res.json()) as {
          mode?: 'app' | 'guest';
          active?: boolean;
          expired?: boolean;
          message?: string;
          expiresAt?: string;
          remainingSeconds?: number;
          activeLink?: ActiveShareLinkSummary | null;
        };
      })
      .then((data) => {
        if (cancelled) return;

        if (data.mode === 'guest') {
          setSessionMode('guest');
          if (!data.active || data.expired) {
            setIsPlaying(false);
            setGateState('session_expired');
            setGateCustomMessage(data.message || 'انتهت جلسة الويب، يرجى إنشاء رابط جديد من التطبيق');
          } else {
            if (data.expiresAt) setGuestExpiresAt(data.expiresAt);
            if (typeof data.remainingSeconds === 'number') {
              setGuestRemainingSeconds(data.remainingSeconds);
            }
          }
          return;
        }

        setSessionMode('app');
        setActiveShareLink(data.activeLink || null);
      })
      .catch(() => {
        if (!cancelled) {
          // Allow local/offline reading fallback if server check fails when no access link was requested
          setSessionMode('app');
        }
      });

    // Fetch standalone License Key status (optional by default, required only when LICENSE_ENFORCEMENT=required)
    void fetch('/api/license/status', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((licData: LicenseStatusSummary | null) => {
        if (!cancelled && licData) {
          setLicenseStatus(licData);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  // Monitor 60-minute Guest Web Session expiration locally & on tab focus
  useEffect(() => {
    if (sessionMode !== 'guest' || !guestExpiresAt || gateState !== null) return;

    const checkExpiry = () => {
      const expMs = Date.parse(guestExpiresAt);
      if (!Number.isFinite(expMs)) return;
      const secs = Math.max(0, Math.floor((expMs - Date.now()) / 1000));
      setGuestRemainingSeconds(secs);
      if (secs <= 0) {
        setIsPlaying(false);
        setGateState('session_expired');
        setGateCustomMessage('انتهت جلسة الويب، يرجى إنشاء رابط جديد من التطبيق');
      }
    };

    checkExpiry();
    const countdownInterval = window.setInterval(checkExpiry, 5000);

    const verifyWithServer = () => {
      void fetch('/api/web-share/session', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { mode?: string; active?: boolean; expired?: boolean; message?: string; remainingSeconds?: number } | null) => {
          if (!data) return;
          if (data.mode === 'guest' && (!data.active || data.expired)) {
            setIsPlaying(false);
            setGateState('session_expired');
            setGateCustomMessage(data.message || 'انتهت جلسة الويب، يرجى إنشاء رابط جديد من التطبيق');
          } else if (typeof data.remainingSeconds === 'number') {
            setGuestRemainingSeconds(data.remainingSeconds);
          }
        })
        .catch(() => {});
    };

    const serverPollInterval = window.setInterval(verifyWithServer, 60000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkExpiry();
        verifyWithServer();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(countdownInterval);
      window.clearInterval(serverPollInterval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sessionMode, guestExpiresAt, gateState]);

  // Register offline service worker automatically when offline audio integration is active
  useEffect(() => {
    void refreshOfflineAudioManifest().then((status) => {
      if (status.offlineIntegrated && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      }
    });
  }, []);

  // Compute active item list in automatic sequential order:
  // 1. الحركة -> 2. المد -> 3. التنوين -> 4. قراءة مقاطع -> 5. قراءة كلمات (20+ كلمة)
  const activeItems: ReadingItem[] = useMemo(() => {
    if (customItems && customItems.length > 0) {
      return customItems;
    }
    return getAllOrderedItemsForLetter(currentLetter, syllableFilter);
  }, [currentLetter, syllableFilter, customItems]);

  // Ensure current index is valid
  const currentItem: ReadingItem = useMemo(() => {
    if (activeItems.length === 0) {
      return {
        id: 'fallback',
        type: 'word',
        categoryTitle: 'قراءة',
        text: currentLetter.isolated,
        targetLetter: currentLetter.isolated,
      };
    }
    const safeIdx = Math.min(currentIndex, activeItems.length - 1);
    return activeItems[safeIdx];
  }, [activeItems, currentIndex, currentLetter]);

  // Automatically derive current stage from the active item being read
  const currentStage: LearningMode = currentItem ? currentItem.type : 'haraka';

  // Reset timer whenever item changes
  const resetTimer = useCallback(() => {
    setRemainingTime(durationSeconds);
  }, [durationSeconds]);

  // Navigation handlers
  const handleNext = useCallback(() => {
    if (activeItems.length === 0) return;
    setCurrentIndex((prev) => (prev + 1) % activeItems.length);
    resetTimer();
  }, [activeItems.length, resetTimer]);

  const handlePrev = useCallback(() => {
    if (activeItems.length === 0) return;
    setCurrentIndex((prev) => (prev - 1 + activeItems.length) % activeItems.length);
    resetTimer();
  }, [activeItems.length, resetTimer]);

  // Evaluation actions
  const handleSuccess = () => {
    const nextSuccess = totalSuccessCount + 1;
    const nextAttempts = totalAttempts + 1;
    const nextStreak = currentStreak + 1;

    setTotalSuccessCount(nextSuccess);
    setTotalAttempts(nextAttempts);
    setCurrentStreak(nextStreak);

    // Track stumbled words resolved
    const wasStumbled = missedItems.some((item) => item.id === currentItem.id);
    const nextMissedResolved = wasStumbled ? missedResolvedCount + 1 : missedResolvedCount;
    if (wasStumbled) {
      setMissedResolvedCount(nextMissedResolved);
    }

    // If item was in missed list, remove it
    setMissedItems((prev) => prev.filter((item) => item.id !== currentItem.id));

    // Update letter success counts (requires 15 successes per letter to master it!)
    const currentLetterSuccess = (letterSuccessCounts[currentLetter.id] || 0) + 1;
    const nextLetterCounts = {
      ...letterSuccessCounts,
      [currentLetter.id]: currentLetterSuccess,
    };
    setLetterSuccessCounts(nextLetterCounts);

    // Check if current letter should be marked as mastered (only after 15 correct readings!)
    const nextMasteredSet = new Set(masteredLetterIds);
    if (currentLetterSuccess >= 15 && !nextMasteredSet.has(currentLetter.id)) {
      nextMasteredSet.add(currentLetter.id);
      setMasteredLetterIds(nextMasteredSet);
    }
    const nextMasteredCount = nextMasteredSet.size;

    // Check if a new encouragement badge is earned!
    try {
      const prevBadges = computeEncouragementBadges({
        totalSuccessCount,
        totalAttempts,
        masteredLetterCount: masteredLetterIds.size,
        currentStreak,
        missedResolvedCount,
      });
      const newBadges = computeEncouragementBadges({
        totalSuccessCount: nextSuccess,
        totalAttempts: nextAttempts,
        masteredLetterCount: nextMasteredCount,
        currentStreak: nextStreak,
        missedResolvedCount: nextMissedResolved,
      });

      const newlyUnlocked = newBadges.find(
        (nb) => nb.earned && !prevBadges.find((ob) => ob.id === nb.id && ob.earned)
      );

      if (newlyUnlocked) {
        soundManager.playFanfare();
        triggerCelebrationConfetti();
        setUnlockedBadgeToast({
          id: newlyUnlocked.id,
          title: newlyUnlocked.title,
          icon: newlyUnlocked.icon,
        });
      }
    } catch {
      // Non-blocking fallback
    }

    // Persist updated stats
    saveStatsForStudent(activeStudentId, {
      totalSuccessCount: nextSuccess,
      totalAttempts: nextAttempts,
      currentStreak: nextStreak,
      masteredLetterIds: Array.from(nextMasteredSet),
      letterSuccessCounts: nextLetterCounts,
      missedResolvedCount: nextMissedResolved,
    });

    handleNext();
  };

  const handleFailure = () => {
    const nextAttempts = totalAttempts + 1;
    setTotalAttempts(nextAttempts);
    setCurrentStreak(0); // Reset streak on mistake

    // Add to missed list if not already present
    if (!missedItems.some((item) => item.id === currentItem.id)) {
      setMissedItems((prev) => [...prev, currentItem]);
    }

    // Persist updated attempts and reset streak
    saveStatsForStudent(activeStudentId, {
      totalSuccessCount,
      totalAttempts: nextAttempts,
      currentStreak: 0,
      masteredLetterIds: Array.from(masteredLetterIds),
      letterSuccessCounts,
      missedResolvedCount,
    });

    handleNext();
  };

  // Letter & Stage selection:
  // Jumps directly to the selected stage while maintaining the complete automatic sequence!
  const handleSelectLetter = (letter: LetterData) => {
    setCustomItems(null);
    setCurrentLetter(letter);
    setCurrentIndex(0);
    resetTimer();
  };

  const handleSelectStage = (stage: LearningMode) => {
    setCustomItems(null);
    const targetIdx = activeItems.findIndex((item) => item.type === stage);
    if (targetIdx !== -1) {
      setCurrentIndex(targetIdx);
    }
    resetTimer();
  };

  const handleSelectSyllableFilter = (filter: 'all' | 'sakina' | 'mushaddada' | 'al') => {
    setCustomItems(null);
    setSyllableFilter(filter);
    // Find first syllable item
    const targetIdx = activeItems.findIndex((item) => item.type === 'syllable');
    if (targetIdx !== -1) {
      setCurrentIndex(targetIdx);
    }
    resetTimer();
  };

  // Student Profile Management Handlers
  const handleAddStudent = (name: string, school: string, avatar: string) => {
    const newStudent: Student = {
      id: `student-${Date.now()}`,
      name,
      school,
      avatar,
      createdAt: Date.now(),
    };
    const updated = [...students, newStudent];
    setStudents(updated);
    saveStudents(updated);
    setActiveStudentId(newStudent.id);
    saveActiveStudentId(newStudent.id);
  };

  const handleUpdateStudent = (id: string, name: string, school: string, avatar: string) => {
    const updated = students.map((s) => (s.id === id ? { ...s, name, school, avatar } : s));
    setStudents(updated);
    saveStudents(updated);
  };

  const handleDeleteStudent = (id: string) => {
    const updated = students.filter((s) => s.id !== id);
    setStudents(updated);
    saveStudents(updated);
    if (activeStudentId === id && updated.length > 0) {
      setActiveStudentId(updated[0].id);
      saveActiveStudentId(updated[0].id);
    }
  };

  const handleSelectStudent = (id: string) => {
    setActiveStudentId(id);
    saveActiveStudentId(id);
  };

  // Start focused practice on missed items
  const handleStartFocusedPractice = () => {
    if (missedItems.length > 0) {
      setCustomItems(missedItems);
      setCurrentIndex(0);
      resetTimer();
    }
  };

  // Slideshow Timer Countdown loop
  useEffect(() => {
    if (!isPlaying) return;

    const interval = setInterval(() => {
      setRemainingTime((prev) => {
        if (prev <= 0.1) {
          handleNext();
          return durationSeconds;
        }
        return Math.max(0, prev - 0.1);
      });
    }, 100);

    return () => clearInterval(interval);
  }, [isPlaying, durationSeconds, handleNext]);

  // Sync remaining time if duration changes
  useEffect(() => {
    setRemainingTime(durationSeconds);
  }, [durationSeconds]);

  // Fullscreen toggle
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Auto-dismiss unlocked badge toast
  useEffect(() => {
    if (!unlockedBadgeToast) return;
    const timer = setTimeout(() => {
      setUnlockedBadgeToast(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [unlockedBadgeToast]);

  // Keyboard accessibility shortcuts (Right/Left arrows, Space)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if gate screen is active or user is typing in an input
      if (gateState !== null) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'ArrowLeft') {
        handleNext(); // التالي (تقدم لليسار باتجاه القراءة العربية)
      } else if (e.key === 'ArrowRight') {
        handlePrev(); // السابق (رجوع لليمين)
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNext, handlePrev, gateState]);

  // Show One-Time Access Link Gate / Verification / Expired Session Screen when active
  if (gateState !== null) {
    return (
      <WebAccessGate
        state={gateState}
        customMessage={gateCustomMessage}
        onSignIn={() => void retryConsumeRef.current?.(true)}
        onSwitchAccount={() => void signOutUser().then(() => retryConsumeRef.current?.(true))}
      />
    );
  }

  // In a normal browser tab (not an installed app) ask the visitor to install the app.
  // Temporary web sessions created from a link are allowed through.
  if (INSTALL_REQUIRED) {
    if (sessionMode === 'loading') return <div className="min-h-screen bg-amber-50" />;
    if (sessionMode === 'app') return <InstallGate />;
  }

  // Show standalone License Key activation gate ONLY when LICENSE_ENFORCEMENT=required and user is not licensed/guest
  if (
    sessionMode !== 'guest' &&
    licenseStatus &&
    licenseStatus.enforcement === 'required' &&
    !licenseStatus.accessGranted
  ) {
    return <LicenseGate status={licenseStatus} onActivated={setLicenseStatus} />;
  }

  return (
    <div
      className={`relative min-h-screen flex flex-col justify-between overflow-x-hidden transition-colors duration-500 ${
        isDarkMode ? 'dark bg-slate-950 text-slate-100' : 'bg-amber-50/20 text-slate-900'
      }`}
    >
      {/* Background Wallpaper with theme overlay (Landscape on wide screens, portrait on narrow screens) */}
      <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden">
        {/* Desktop & Tablet Widescreen Wallpaper */}
        <div
          className="hidden sm:block absolute inset-0 bg-cover bg-center transition-all duration-700"
          style={{
            backgroundImage: `url('/assets/aistudio/file_000000008ea481f4b9d23a543e241d0c_e239942c.png')`,
          }}
        />
        {/* Mobile Portrait Screen Wallpaper */}
        <div
          className="block sm:hidden absolute inset-0 bg-cover bg-center transition-all duration-700"
          style={{
            backgroundImage: `url('/assets/aistudio/file_00000000cf4081f4ad2bd03e5a5f1941_ec82fd00.png')`,
          }}
        />
        {/* Harmonious theme overlay for optimal contrast & reading comfort */}
        <div
          className={`absolute inset-0 transition-colors duration-500 backdrop-blur-2xs ${
            isDarkMode ? 'bg-slate-950/85' : 'bg-amber-50/70'
          }`}
        />
      </div>

      {/* Header Bar */}
      <HeaderBanner
        currentLetter={currentLetter}
        currentMode={currentStage}
        onSelectMode={handleSelectStage}
        currentIndex={currentIndex}
        totalItems={activeItems.length}
        isMuted={isMuted}
        onToggleMute={() => setIsMuted(soundManager.toggleMute())}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        onOpenLetterDrawer={() => setIsLetterDrawerOpen(true)}
        onOpenFontPicker={() => setIsFontModalOpen(true)}
        currentFontName={selectedFont.name}
        syllableFilter={syllableFilter}
        onSelectSyllableFilter={handleSelectSyllableFilter}
        isDarkMode={isDarkMode}
        onToggleDarkMode={() => setIsDarkMode((prev) => !prev)}
        onOpenStudentModal={() => setIsStudentModalOpen(true)}
        onOpenHelpModal={() => setIsHelpModalOpen(true)}
        activeStudent={activeStudent}
        speechRate={speechRate}
        onSpeechRateChange={setSpeechRate}
      />

      {/* Main Game Arena */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-2 sm:px-4 py-1 flex items-center justify-center">
        <div className="w-full flex flex-col lg:flex-row items-center lg:items-stretch justify-center gap-3 sm:gap-6">
          {/* Side Alphabet Selector (On the RIGHT in RTL, matching the screenshot!) */}
          <LetterSideSelector
            currentLetter={currentLetter}
            onSelectLetter={handleSelectLetter}
            masteredLetterIds={masteredLetterIds}
            isOpen={isLetterDrawerOpen}
            onClose={() => setIsLetterDrawerOpen(false)}
            currentMode={currentStage}
            onSelectMode={handleSelectStage}
            syllableFilter={syllableFilter}
            onSelectSyllableFilter={handleSelectSyllableFilter}
          />

          {/* Main Flashcard & Timer Column (In the center/left) */}
          <div className="flex-1 w-full flex flex-col justify-center items-center">
            {/* Custom practice alert banner */}
            {customItems && (
              <div className="w-full max-w-xl bg-rose-100 border border-rose-300 text-rose-900 rounded-2xl px-4 py-1.5 mb-2 text-xs font-black flex items-center justify-between shadow-xs">
                <span>🎯 جلسة تدريب مركّزة على كلمات التعثّر ({customItems.length} عنصر)</span>
                <button
                  onClick={() => setCustomItems(null)}
                  className="bg-white hover:bg-rose-50 text-rose-700 px-2 py-0.5 rounded-lg border border-rose-200 transition"
                >
                  العودة للدرس الأصلي
                </button>
              </div>
            )}

            {/* Flashcard Component */}
            <ReadingFlashcard
              item={currentItem}
              targetLetterChar={currentLetter.isolated}
              onNext={handleNext}
              onPrev={handlePrev}
              onSuccess={handleSuccess}
              onFailure={handleFailure}
              speechRate={speechRate}
              colorCoded={colorCoded}
              fontClass={selectedFont.cssClass}
              fontName={selectedFont.name}
              onOpenFontPicker={() => setIsFontModalOpen(true)}
            />

            {/* Timer & Play/Pause Controls */}
            <PlaybackTimerControls
              durationSeconds={durationSeconds}
              onDurationChange={setDurationSeconds}
              isPlaying={isPlaying}
              onTogglePlay={() => setIsPlaying(!isPlaying)}
              remainingTime={remainingTime}
              onResetTimer={resetTimer}
            />
          </div>
        </div>
      </main>

      {/* Newly Earned Encouragement Badge Celebration Toast */}
      {unlockedBadgeToast && (
        <div className="fixed top-18 sm:top-20 left-1/2 -translate-x-1/2 z-50 animate-bounce max-w-sm sm:max-w-md w-full px-4">
          <button
            onClick={() => {
              soundManager.playClick();
              setUnlockedBadgeToast(null);
              setIsProgressModalOpen(true);
            }}
            className="w-full bg-gradient-to-r from-amber-600 via-yellow-500 to-amber-600 text-amber-950 font-black px-4 py-3 rounded-2xl shadow-2xl border-2 border-yellow-200 flex items-center justify-between gap-3 cursor-pointer hover:scale-102 active:scale-98 transition ring-4 ring-yellow-400/40"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-3xl filter drop-shadow-sm">{unlockedBadgeToast.icon}</span>
              <div className="text-right">
                <div className="text-[10px] text-amber-900 font-extrabold flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-amber-900 animate-spin" />
                  <span>وسام تشجيع جديد مكتسب!</span>
                </div>
                <div className="text-sm sm:text-base font-black text-slate-950 leading-tight">
                  {unlockedBadgeToast.title}
                </div>
              </div>
            </div>
            <span className="text-xs bg-amber-950 text-yellow-300 px-3 py-1 rounded-xl font-bold shrink-0 shadow-xs">
              عرض الأوسمة 🏆
            </span>
          </button>
        </div>
      )}

      {/* Bottom Evaluation Bar */}
      <EvaluationBar
        missedCount={missedItems.length}
        earnedBadgesCount={earnedBadgesCount}
        onOpenMissedModal={() => setIsMissedModalOpen(true)}
        onOpenProgressModal={() => setIsProgressModalOpen(true)}
        onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
        isGuestSession={sessionMode === 'guest'}
        guestRemainingSeconds={guestRemainingSeconds}
        onOpenWebShareModal={sessionMode === 'app' ? () => setIsWebShareModalOpen(true) : undefined}
      />

      {/* Modals */}
      <MissedItemsModal
        isOpen={isMissedModalOpen}
        onClose={() => setIsMissedModalOpen(false)}
        missedItems={missedItems}
        onRemoveMissedItem={(id) => setMissedItems((prev) => prev.filter((i) => i.id !== id))}
        onClearAllMissed={() => setMissedItems([])}
        onStartFocusedPractice={handleStartFocusedPractice}
        speechRate={speechRate}
      />

      <ProgressModal
        isOpen={isProgressModalOpen}
        onClose={() => setIsProgressModalOpen(false)}
        masteredLetterIds={masteredLetterIds}
        totalSuccessCount={totalSuccessCount}
        totalAttempts={totalAttempts}
        currentStreak={currentStreak}
        missedResolvedCount={missedResolvedCount}
        letterSuccessCounts={letterSuccessCounts}
        onResetStats={() => {
          setTotalSuccessCount(0);
          setTotalAttempts(0);
          setCurrentStreak(0);
          setMissedResolvedCount(0);
          setMasteredLetterIds(new Set());
          setLetterSuccessCounts({});
          saveStatsForStudent(activeStudentId, {
            totalSuccessCount: 0,
            totalAttempts: 0,
            currentStreak: 0,
            masteredLetterIds: [],
            letterSuccessCounts: {},
            missedResolvedCount: 0,
          });
        }}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        isMuted={isMuted}
        onToggleMute={() => setIsMuted(soundManager.toggleMute())}
        speechRate={speechRate}
        onSpeechRateChange={setSpeechRate}
        colorCoded={colorCoded}
        onToggleColorCoded={() => setColorCoded(!colorCoded)}
        durationSeconds={durationSeconds}
        onDurationChange={setDurationSeconds}
        selectedFontId={selectedFont.id}
        onOpenFontPicker={() => setIsFontModalOpen(true)}
        onOpenVoiceStudio={() => setIsVoiceStudioOpen(true)}
        isGuestSession={sessionMode === 'guest'}
        licenseStatus={licenseStatus}
        onLicenseStatusUpdated={setLicenseStatus}
      />

      <FontPickerModal
        isOpen={isFontModalOpen}
        onClose={() => setIsFontModalOpen(false)}
        selectedFontId={selectedFont.id}
        onSelectFont={(font) => setSelectedFont(font)}
        sampleText={currentItem.text}
      />

      {/* Student Profile Registration & Management Modal */}
      <StudentProfileModal
        isOpen={isStudentModalOpen}
        onClose={() => setIsStudentModalOpen(false)}
        students={students}
        activeStudentId={activeStudentId}
        onSelectStudent={handleSelectStudent}
        onAddStudent={handleAddStudent}
        onUpdateStudent={handleUpdateStudent}
        onDeleteStudent={handleDeleteStudent}
      />

      {/* App Guide & Instructions Modal */}
      <HelpGuideModal
        isOpen={isHelpModalOpen}
        onClose={() => setIsHelpModalOpen(false)}
      />

      {/* ElevenLabs Voice Studio Modal */}
      <ElevenLabsStudioModal
        isOpen={isVoiceStudioOpen}
        onClose={() => setIsVoiceStudioOpen(false)}
      />

      {/* Web Share One-Time Access Link Modal (Primary/Android App only) */}
      {sessionMode === 'app' && (
        <WebShareModal
          isOpen={isWebShareModalOpen}
          onClose={() => setIsWebShareModalOpen(false)}
          initialActiveLink={activeShareLink}
          onActiveLinkChange={setActiveShareLink}
        />
      )}
    </div>
  );
}
