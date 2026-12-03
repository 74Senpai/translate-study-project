import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import {
  X,
  HelpCircle,
  Trophy,
  Award,
  Clock,
  ChevronRight,
  Brain,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  RotateCcw,
  Zap,
  Volume2,
  VolumeX,
  Sparkles,
  Star,
  Check,
  History,
  Crown,
  Flame,
  SkipForward,
  Ban,
  Flag,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import axiosInstance from "@/services/axiosInstance";
import confetti from "canvas-confetti";
import { useAuth } from "@/hooks/useAuth";
import { useSettings } from "@/contexts/SettingsContext";
import { speakWord } from "@/utils/speech";

// Device Detection — used for platform-specific audio strategies
const _ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
const isIOSDevice = /iPad|iPhone|iPod/.test(_ua) && !window.MSStream;
const hasSpeechSupport =
  typeof window !== "undefined" && !!window.speechSynthesis;

// Kiểm tra có voices thực sự không (speech synthesis có thể tồn tại nhưng không có voices)
const checkHasVoices = () => {
  if (!hasSpeechSupport) return false;
  try {
    const voices = window.speechSynthesis.getVoices();
    return Boolean(voices && voices.length > 0);
  } catch {
    return false;
  }
};

// Ưu tiên phát file audio_url nếu có, fallback về TTS speakWord
const playCardAudio = (targetCard) => {
  if (!targetCard) return;
  if (targetCard.audio_url) {
    try {
      const audio = new Audio(targetCard.audio_url);
      audio.play().catch(() => speakWord(targetCard.word));
      return;
    } catch {
      // Fallback
    }
  }
  speakWord(targetCard.word);
};

// Global Unlocked AudioContext Manager for iOS/Chrome/Safari Gesture Compliance
let globalAudioCtx = null;
let _iosKeepAliveInterval = null;

const getAudioContext = () => {
  if (!globalAudioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      try {
        globalAudioCtx = new AudioContextClass();
      } catch (e) {
        console.warn("AudioContext creation failed:", e);
        return null;
      }
    }
  }
  if (globalAudioCtx && globalAudioCtx.state === "suspended") {
    globalAudioCtx
      .resume()
      .catch((err) => console.warn("Failed to resume AudioContext:", err));
  }
  // iOS: periodically nudge AudioContext to prevent auto-suspension between interactions
  if (isIOSDevice && globalAudioCtx && !_iosKeepAliveInterval) {
    _iosKeepAliveInterval = setInterval(() => {
      if (!globalAudioCtx) return;
      if (globalAudioCtx.state === "suspended") {
        globalAudioCtx.resume().catch(() => {});
      } else if (globalAudioCtx.state === "running") {
        try {
          const buf = globalAudioCtx.createBuffer(1, 1, 22050);
          const src = globalAudioCtx.createBufferSource();
          src.buffer = buf;
          src.connect(globalAudioCtx.destination);
          src.start(0);
        } catch {
          console.warn("Failed to play silent buffer");
        }
      }
    }, 20000);
  }
  return globalAudioCtx;
};

// Dynamic pitch audio generator for custom sound designer parameters
const playCorrectSound = (streak, soundConfig) => {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const config = soundConfig?.correct;
    const pitchFactor = 1 + Math.min((streak - 1) * 0.05, 0.6);
    const volFactor = 1 + Math.min((streak - 1) * 0.04, 0.4);

    if (config) {
      let notes = config.notes_by_streak?.default || [261.63, 329.63];
      if (streak >= 10 && config.notes_by_streak?.x10) {
        notes = config.notes_by_streak.x10;
      } else if (streak >= 5 && config.notes_by_streak?.x5) {
        notes = config.notes_by_streak.x5;
      } else if (config.notes_by_streak?.[`x${streak}`]) {
        notes = config.notes_by_streak[`x${streak}`];
      }

      notes.forEach((freq, noteIdx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        if (streak >= 10) {
          osc.type = noteIdx % 2 === 0 ? "triangle" : "square";
        } else {
          osc.type = config.wave || "sine";
        }

        const delay = config.note_delay || 0.12;
        const startTime = ctx.currentTime + noteIdx * delay;
        osc.frequency.setValueAtTime(freq * pitchFactor, startTime);

        const duration = config.duration || 0.45;
        const peakVol = Math.min(0.85, (config.volume || 0.12) * volFactor);

        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(peakVol, startTime + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startTime);
        osc.stop(startTime + duration);
      });
      return;
    }

    if (streak >= 10) {
      const godlikeFrequencies = [
        523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98,
      ];
      godlikeFrequencies.forEach((freq, noteIdx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = noteIdx % 2 === 0 ? "triangle" : "square";
        osc.frequency.setValueAtTime(
          freq * pitchFactor,
          ctx.currentTime + noteIdx * 0.075,
        );
        const startTime = ctx.currentTime + noteIdx * 0.075;
        const duration = 0.25;
        const peakVol = Math.min(0.85, 0.08 * volFactor);
        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(peakVol, startTime + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + duration);
      });
      return;
    }

    const scale = [
      [261.63, 329.63],
      [329.63, 392.0],
      [392.0, 493.88],
      [493.88, 587.33],
      [587.33, 698.46, 880.0],
    ];
    const index = Math.min(streak - 1, scale.length - 1);
    const notes = scale[index] || scale[0];

    notes.forEach((freq, noteIdx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(
        freq * pitchFactor,
        ctx.currentTime + noteIdx * 0.12,
      );
      const startTime = ctx.currentTime + noteIdx * 0.12;
      const duration = 0.45;
      const peakVol = Math.min(0.85, 0.12 * volFactor);
      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(peakVol, startTime + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration);
    });
  } catch (err) {
    console.error("Failed to play correct sound:", err);
  }
};

const playWrongSound = (soundConfig) => {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const config = soundConfig?.wrong;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (config) {
      osc.type = config.wave || "triangle";
      const freqs = config.frequencies || [150, 85];
      const duration = config.duration || 0.25;
      const vol = config.volume || 0.18;

      osc.frequency.setValueAtTime(freqs[0], ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(
        freqs[1],
        ctx.currentTime + duration,
      );

      gain.gain.setValueAtTime(vol, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        ctx.currentTime + duration,
      );

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + duration);
      return;
    }

    osc.type = "triangle";
    osc.frequency.setValueAtTime(150, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(85, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch (err) {
    console.error("Failed to play wrong sound:", err);
  }
};

const playTickSound = (timeLeft, initialTimer, soundConfig) => {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const config = soundConfig?.tick;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const ratio = timeLeft / initialTimer;

    if (config) {
      const freqRange = config.frequency_range || [95, 285];
      const volRange = config.volume_range || [0.04, 0.19];
      const baseFreq =
        freqRange[0] + (1 - ratio) * (freqRange[1] - freqRange[0]);
      osc.type = config.wave || (ratio < 0.28 ? "triangle" : "sine");
      osc.frequency.setValueAtTime(baseFreq, ctx.currentTime);

      const maxVolume = volRange[0] + (1 - ratio) * (volRange[1] - volRange[0]);
      const duration = config.duration || 0.15;

      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(maxVolume, ctx.currentTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        ctx.currentTime + duration,
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
      return;
    }

    const baseFreq = 95 + (1 - ratio) * 190;
    osc.type = ratio < 0.28 ? "triangle" : "sine";
    osc.frequency.setValueAtTime(baseFreq, ctx.currentTime);
    const maxVolume = 0.04 + (1 - ratio) * 0.15;
    const duration = 0.15;
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(maxVolume, ctx.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (err) {
    console.error("Failed to play tick sound:", err);
  }
};

const playFinisherSound = (soundConfig) => {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const config = soundConfig?.finisher;
    let notes = [];

    if (config) {
      if (config.preset_type === "arcade") {
        notes = [
          { freq: 130.81, time: 0.0, dur: 0.15, wave: "square" },
          { freq: 196.0, time: 0.1, dur: 0.15, wave: "square" },
          { freq: 261.63, time: 0.2, dur: 0.15, wave: "square" },
          { freq: 392.0, time: 0.3, dur: 0.15, wave: "square" },
          { freq: 523.25, time: 0.4, dur: 0.4, wave: "square" },
          { freq: 783.99, time: 0.4, dur: 0.4, wave: "square" },
        ];
      } else if (config.preset_type === "zen") {
        notes = [
          { freq: 329.63, time: 0.0, dur: 1.5, wave: "sine" },
          { freq: 392.0, time: 0.3, dur: 1.5, wave: "sine" },
          { freq: 440.0, time: 0.6, dur: 1.5, wave: "sine" },
          { freq: 523.25, time: 0.9, dur: 2.0, wave: "sine" },
        ];
      } else if (config.preset_type === "scifi") {
        notes = [
          { freq: 440.0, time: 0.0, dur: 0.15, wave: "sine" },
          { freq: 587.33, time: 0.1, dur: 0.15, wave: "sine" },
          { freq: 880.0, time: 0.2, dur: 0.15, wave: "sine" },
          { freq: 1174.66, time: 0.3, dur: 0.4, wave: "sine" },
          { freq: 1760.0, time: 0.3, dur: 0.4, wave: "triangle" },
        ];
      } else if (config.preset_type === "guitar") {
        notes = [
          { freq: 164.81, time: 0.0, dur: 1.0, wave: "triangle" },
          { freq: 220.0, time: 0.2, dur: 1.0, wave: "triangle" },
          { freq: 277.18, time: 0.4, dur: 1.0, wave: "triangle" },
          { freq: 329.63, time: 0.6, dur: 1.2, wave: "triangle" },
          { freq: 440.0, time: 0.8, dur: 1.5, wave: "triangle" },
        ];
      } else if (config.preset_type === "epic") {
        notes = [
          { freq: 261.63, time: 0.0, dur: 0.2, wave: "sine" },
          { freq: 349.23, time: 0.1, dur: 0.2, wave: "sine" },
          { freq: 392.0, time: 0.2, dur: 0.2, wave: "sine" },
          { freq: 523.25, time: 0.3, dur: 0.4, wave: "sine" },
          { freq: 523.25, time: 0.5, dur: 0.2, wave: "sine" },
          { freq: 587.33, time: 0.6, dur: 0.2, wave: "sine" },
          { freq: 659.25, time: 0.7, dur: 0.2, wave: "sine" },
          { freq: 783.99, time: 0.8, dur: 1.8, wave: "sine" },
          { freq: 523.25, time: 0.8, dur: 1.8, wave: "triangle" },
          { freq: 349.23, time: 0.8, dur: 1.8, wave: "sine" },
        ];
      } else {
        notes = [
          { freq: 261.63, time: 0.0, dur: 0.3, wave: "sine" },
          { freq: 329.63, time: 0.15, dur: 0.3, wave: "sine" },
          { freq: 392.0, time: 0.3, dur: 0.3, wave: "sine" },
          { freq: 523.25, time: 0.45, dur: 0.3, wave: "sine" },
          { freq: 659.25, time: 0.6, dur: 0.45, wave: "triangle" },
          { freq: 783.99, time: 0.75, dur: 0.5, wave: "triangle" },
          { freq: 523.25, time: 0.95, dur: 1.6, wave: "sine" },
          { freq: 659.25, time: 0.95, dur: 1.6, wave: "triangle" },
          { freq: 783.99, time: 0.95, dur: 1.6, wave: "sine" },
          { freq: 1046.5, time: 0.95, dur: 1.8, wave: "triangle" },
        ];
      }

      notes.forEach((note) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = note.wave || config.wave || "sine";
        osc.frequency.setValueAtTime(note.freq, ctx.currentTime + note.time);

        const startTime = ctx.currentTime + note.time;
        const volume = config.volume || 0.1;

        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(volume, startTime + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + note.dur);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startTime);
        osc.stop(startTime + note.dur);
      });
      return;
    }

    notes = [
      { freq: 261.63, time: 0.0, dur: 0.3, type: "sine" },
      { freq: 329.63, time: 0.15, dur: 0.3, type: "sine" },
      { freq: 392.0, time: 0.3, dur: 0.3, type: "sine" },
      { freq: 523.25, time: 0.45, dur: 0.3, type: "sine" },
      { freq: 659.25, time: 0.6, dur: 0.45, type: "triangle" },
      { freq: 783.99, time: 0.75, dur: 0.5, type: "triangle" },
      { freq: 523.25, time: 0.95, dur: 1.6, type: "sine" },
      { freq: 659.25, time: 0.95, dur: 1.6, type: "triangle" },
      { freq: 783.99, time: 0.95, dur: 1.6, type: "sine" },
      { freq: 1046.5, time: 0.95, dur: 1.8, type: "triangle" },
    ];

    notes.forEach((note) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type;
      osc.frequency.setValueAtTime(note.freq, ctx.currentTime + note.time);
      const startTime = ctx.currentTime + note.time;
      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(0.08, startTime + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + note.dur);
    });
  } catch (err) {
    console.error("Failed to play finisher sound:", err);
  }
};

const TYPING_TASK_TYPES = [
  "fill",
  "listen_write",
  "def_write",
  "context_def_vi",
  "context_def_en",
];

// Mask target word inside context sentence when audio mode hasn't revealed it yet
const maskWordInContext = (context, word) => {
  if (!context || !word) return context;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`\\b${escaped}\\b`, "gi");
  return context.replace(regex, "_____");
};

export default function FlashcardPlayerPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const extSessionId = location.state?.extensionSessionId;

  const { isAuthenticated } = useAuth();
  const { localProficiency, addLocalResult } = useSettings();

  const [showLimitModal, setShowLimitModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [set, setSet] = useState(null);
  const [currentCardIdx, setCurrentCardIdx] = useState(0);
  const [showExitModal, setShowExitModal] = useState(false);
  const [showInvalidModal, setShowInvalidModal] = useState(false);
  const [invalidatingCard, setInvalidatingCard] = useState(null);
  const [isMarkingInvalid, setIsMarkingInvalid] = useState(false);
  const [maxStreak, setMaxStreak] = useState(0);
  const [errorModal, setErrorModal] = useState({
    show: false,
    message: "",
    navigateBack: false,
  });
  const [dynamicHint, setDynamicHint] = useState("");
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);
  const [sessionXpGained, setSessionXpGained] = useState(null);
  const [newXpTotal, setNewXpTotal] = useState(null);
  const [updatedStreak, setUpdatedStreak] = useState(null);
  const [gameState, setGameState] = useState("start"); // start, fastcard, playing, feedback, finished
  const [sessionId, setSessionId] = useState(null);
  const [userAnswer, setUserAnswer] = useState(null);
  const userAnswerRef = useRef(userAnswer);
  const timeoutHandledRef = useRef(false);

  useEffect(() => {
    userAnswerRef.current = userAnswer;
  }, [userAnswer]);

  const [isCorrect, setIsCorrect] = useState(null);
  const [showHint, setShowHint] = useState(false);
  const [activeTaskType, setActiveTaskType] = useState(null);

  const [audioModeEnabled, setAudioModeEnabled] = useState(() => {
    if (!hasSpeechSupport) return false;
    try {
      const saved = localStorage.getItem("audio_mode_enabled");
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });
  const [isAudioMode, setIsAudioMode] = useState(false);
  const [wordRevealed, setWordRevealed] = useState(false);

  const toggleAudioMode = () => {
    const nextVal = !audioModeEnabled;
    setAudioModeEnabled(nextVal);
    try {
      localStorage.setItem("audio_mode_enabled", JSON.stringify(nextVal));
    } catch (e) {
      console.error(e);
    }
    if (!nextVal) {
      setIsAudioMode(false);
    }
  };

  // Auto-focus input when starting a new card or task
  useEffect(() => {
    if (gameState === "playing") {
      const timer = setTimeout(() => {
        if (TYPING_TASK_TYPES.includes(activeTaskType)) {
          document.getElementById("fill-input")?.focus();
        } else if (activeTaskType === "complete") {
          document.getElementById("complete-input-0")?.focus();
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [gameState, currentCardIdx, activeTaskType]);

  // Auto-speak in Audio Listening Mode hoặc các task nghe
  useEffect(() => {
    const isListenTask =
      activeTaskType === "listen_choice" || activeTaskType === "listen_write";
    if (
      (isAudioMode || isListenTask) &&
      gameState === "playing" &&
      set?.cards?.[currentCardIdx]
    ) {
      const card = set.cards[currentCardIdx];
      const timer = setTimeout(() => {
        playCardAudio(card);
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [gameState, currentCardIdx, isAudioMode, activeTaskType, set]);

  const [activePatternIdx, setActivePatternIdx] = useState(null);
  const [attemptsLeft, setAttemptsLeft] = useState(0);
  const [userResults, setUserResults] = useState([]);
  const [audioUnlocked, setAudioUnlocked] = useState(false);

  const [sessionPools, setSessionPools] = useState({ viPool: [], enPool: [] });
  const [cardOptions, setCardOptions] = useState([]);
  const [hasVoices, setHasVoices] = useState(() => checkHasVoices());

  useEffect(() => {
    if (!hasSpeechSupport) return;
    const syncVoices = () => setHasVoices(checkHasVoices());
    window.speechSynthesis.addEventListener("voiceschanged", syncVoices);
    syncVoices();
    return () =>
      window.speechSynthesis.removeEventListener("voiceschanged", syncVoices);
  }, []);

  // Xây dựng pool từ tất cả cards khi bắt đầu session
  useEffect(() => {
    if (!set?.cards?.length) return;
    const viMap = new Map();
    const enMap = new Map();

    set.cards.forEach((c) => {
      const m = (c.meaning || "").trim();
      if (m && !viMap.has(m.toLowerCase())) viMap.set(m.toLowerCase(), m);

      const w = (c.word || "").trim();
      if (w && !enMap.has(w.toLowerCase())) enMap.set(w.toLowerCase(), w);
    });

    setSessionPools({
      viPool: Array.from(viMap.values()),
      enPool: Array.from(enMap.values()),
    });
  }, [set]);

  const buildDynamicOptions = (
    card,
    taskType,
    answerLang = "vi",
    cardsList = null,
  ) => {
    const cards = cardsList || set?.cards || [];
    const viPool = sessionPools.viPool?.length
      ? sessionPools.viPool
      : [
          ...new Set(
            cards.map((c) => (c.meaning || "").trim()).filter(Boolean),
          ),
        ];
    const enPool = sessionPools.enPool?.length
      ? sessionPools.enPool
      : [...new Set(cards.map((c) => (c.word || "").trim()).filter(Boolean))];

    if (answerLang === "en") {
      const correctText = (card.word || "").trim();
      const pool = enPool.filter(
        (w) => w.toLowerCase() !== correctText.toLowerCase(),
      );
      let distractors;
      if (pool.length >= 3) {
        const shuffled = [...pool].sort(() => Math.random() - 0.5);
        distractors = shuffled
          .slice(0, 3)
          .map((d) => ({ text: d, is_correct: false }));
      } else {
        const backendOpts = (
          card.tasks?.def_choice?.options ||
          card.tasks?.choice?.options ||
          []
        ).filter((o) => !o.is_correct);
        if (backendOpts.length > 0) {
          distractors = backendOpts.map((o) => ({
            text: o.text,
            is_correct: false,
          }));
        } else {
          distractors = pool.map((d) => ({ text: d, is_correct: false }));
        }
      }
      const options = [{ text: correctText, is_correct: true }, ...distractors];
      return options.sort(() => Math.random() - 0.5);
    } else {
      const correctText = (card.meaning || "").trim();
      const pool = viPool.filter(
        (m) => m.toLowerCase() !== correctText.toLowerCase(),
      );
      let distractors;
      if (pool.length >= 3) {
        const shuffled = [...pool].sort(() => Math.random() - 0.5);
        distractors = shuffled
          .slice(0, 3)
          .map((d) => ({ text: d, is_correct: false }));
      } else {
        const backendOpts = (
          card.tasks?.choice?.options ||
          card.tasks?.listen_choice?.options ||
          []
        ).filter((o) => !o.is_correct);
        if (backendOpts.length > 0) {
          distractors = backendOpts.map((o) => ({
            text: o.text,
            is_correct: false,
          }));
        } else {
          distractors = pool.map((d) => ({ text: d, is_correct: false }));
        }
      }
      const options = [{ text: correctText, is_correct: true }, ...distractors];
      return options.sort(() => Math.random() - 0.5);
    }
  };

  // Unlock Web Audio API on first user gesture
  useEffect(() => {
    if (audioUnlocked) return;
    const unlock = () => {
      const ctx = getAudioContext();
      if (!ctx) return;
      if (ctx.state === "running") {
        setAudioUnlocked(true);
      } else if (ctx.state === "suspended") {
        ctx
          .resume()
          .then(() => {
            if (ctx.state === "running") setAudioUnlocked(true);
          })
          .catch(() => {});
      }
    };
    window.addEventListener("touchstart", unlock, { passive: true });
    window.addEventListener("mousedown", unlock, { passive: true });
    return () => {
      window.removeEventListener("touchstart", unlock);
      window.removeEventListener("mousedown", unlock);
    };
  }, [audioUnlocked]);

  const [showReview, setShowReview] = useState(false);
  const [correctSelected, setCorrectSelected] = useState([]);
  const [wrongSelected, setWrongSelected] = useState([]);
  const [usage, setUsage] = useState(null);
  const [countdown, setCountdown] = useState("");
  const [streak, setStreak] = useState(0);
  const [soundStreak, setSoundStreak] = useState(0);
  const [showMasteredModal, setShowMasteredModal] = useState(false);
  const [fastCards, setFastCards] = useState([]);
  const [currentFastCardIdx, setCurrentFastCardIdx] = useState(0);
  const [fastCardTimeLeft, setFastCardTimeLeft] = useState(5);
  const [achievementToasts, setAchievementToasts] = useState([]);
  const [skipCountdown, setSkipCountdown] = useState(3);
  const [canSkipFastCard, setCanSkipFastCard] = useState(false);

  const addAchievementToast = (toastData) => {
    const toastId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`;
    setAchievementToasts((prev) => [...prev, { ...toastData, id: toastId }]);
    setTimeout(() => {
      setAchievementToasts((prev) => prev.filter((t) => t.id !== toastId));
    }, toastData.duration || 4500);
  };

  const handleMarkInvalid = async () => {
    const targetCard = invalidatingCard || set?.cards?.[currentCardIdx];
    if (!targetCard || !targetCard.word) {
      setShowInvalidModal(false);
      return;
    }

    setIsMarkingInvalid(true);
    try {
      await axiosInstance.post("/flashcards/mark-invalid", {
        word: targetCard.word,
        sense_id: targetCard.sense_id,
      });

      addAchievementToast({
        type: "info",
        title: "Đã loại bỏ từ không hợp lệ",
        message: `Từ "${targetCard.word}" đã được xóa khỏi danh sách ôn tập.`,
      });

      setShowInvalidModal(false);
      setInvalidatingCard(null);

      // Loại bỏ thẻ khỏi userResults nếu đã có
      setUserResults((prev) =>
        prev.filter((r) => r.word?.toLowerCase() !== targetCard.word?.toLowerCase()),
      );

      // Loại bỏ thẻ khỏi danh sách thẻ của phiên học
      const updatedCards = (set?.cards || []).filter(
        (c) => c.word?.toLowerCase() !== targetCard.word?.toLowerCase(),
      );

      if (updatedCards.length === 0) {
        setGameState("finished");
      } else {
        const nextIdx = currentCardIdx >= updatedCards.length ? 0 : currentCardIdx;
        setSet((prev) => ({ ...prev, cards: updatedCards }));
        setCurrentCardIdx(nextIdx);
        setGameState("playing");
        setUserAnswer(null);
        setIsCorrect(null);
        setShowHint(false);
        setDynamicHint("");
        setAttemptsLeft(3);
        setCorrectSelected([]);
        setWrongSelected([]);
        initCard(nextIdx, updatedCards);
      }
    } catch (err) {
      console.error("Failed to mark word invalid:", err);
      alert(err?.response?.data?.detail || "Không thể đánh dấu từ không hợp lệ.");
    } finally {
      setIsMarkingInvalid(false);
    }
  };

  const handleMarkInvalidReview = async (word, sense_id) => {
    if (!word) return;
    try {
      await axiosInstance.post("/flashcards/mark-invalid", {
        word: word,
        sense_id: sense_id,
      });
      addAchievementToast({
        type: "info",
        title: "Đã loại bỏ từ không hợp lệ",
        message: `Từ "${word}" đã được xóa khỏi hệ thống.`,
      });
      setUserResults((prev) =>
        prev.map((r) =>
          r.word?.toLowerCase() === word.toLowerCase()
            ? { ...r, is_invalidated: true }
            : r,
        ),
      );
    } catch (err) {
      console.error("Failed to mark word invalid in review:", err);
    }
  };

  const initCard = (idx, cardsOverride = null) => {
    const cards = cardsOverride || set?.cards || [];
    const card = cards[idx];
    if (!card) return;
    timeoutHandledRef.current = false;
    setTimeLeft(card.timer || 15);
    setCurrentCardIdx(idx);
    setIsCorrect(null);
    setShowHint(false);
    setDynamicHint("");
    setAttemptsLeft(3);

    const backendTask = card.selected_task_type;
    const canListen =
      !!card.audio_url || (hasSpeechSupport && (hasVoices || checkHasVoices()));
    const LISTEN_TASKS = ["listen_choice", "listen_write"];

    const enabledTasks = [];
    if (card.tasks?.choice?.enabled) enabledTasks.push("choice");
    if (card.tasks?.fill?.enabled) enabledTasks.push("fill");
    if (card.tasks?.complete?.enabled) enabledTasks.push("complete");
    if (card.tasks?.listen_choice?.enabled && canListen)
      enabledTasks.push("listen_choice");
    if (card.tasks?.listen_write?.enabled && canListen)
      enabledTasks.push("listen_write");
    if (card.tasks?.def_choice?.enabled) enabledTasks.push("def_choice");
    if (card.tasks?.def_write?.enabled) enabledTasks.push("def_write");

    let pickedTask;
    if (backendTask && card.tasks?.[backendTask]?.enabled !== false) {
      if (LISTEN_TASKS.includes(backendTask) && !canListen) {
        pickedTask =
          backendTask === "listen_choice"
            ? "choice"
            : backendTask === "listen_write"
              ? "fill"
              : "choice";
        if (!enabledTasks.includes(pickedTask))
          pickedTask = enabledTasks[0] || "choice";
      } else {
        pickedTask = backendTask;
      }
    } else {
      pickedTask =
        enabledTasks[Math.floor(Math.random() * enabledTasks.length)] ||
        "choice";
    }
    setActiveTaskType(pickedTask);

    let currentOptions = [];
    if (pickedTask === "choice" || pickedTask === "listen_choice") {
      currentOptions = buildDynamicOptions(card, pickedTask, "vi", cards);
      setCardOptions(currentOptions);
    } else if (pickedTask === "def_choice") {
      currentOptions = buildDynamicOptions(card, pickedTask, "en", cards);
      setCardOptions(currentOptions);
    } else {
      setCardOptions([]);
    }

    const randomAudio = Math.random() < 0.4;
    const isAudio =
      audioModeEnabled &&
      canListen &&
      (pickedTask === "choice" || pickedTask === "fill") &&
      !card.is_dynamic;
    setIsAudioMode(isAudio ? randomAudio : false);
    setWordRevealed(false);

    if (
      pickedTask === "choice" ||
      pickedTask === "listen_choice" ||
      pickedTask === "def_choice"
    ) {
      const taskKey =
        pickedTask === "listen_choice"
          ? "listen_choice"
          : pickedTask === "def_choice"
            ? "def_choice"
            : "choice";
      const taskData = card.tasks?.[taskKey] || card.tasks?.choice;
      const optsList =
        currentOptions.length > 0 ? currentOptions : taskData?.options || [];
      const wrongCount = optsList.filter((o) => !o.is_correct).length;
      setAttemptsLeft(wrongCount || 1);
      setCorrectSelected([]);
      setWrongSelected([]);
      setUserAnswer(
        card.tasks?.choice?.multiple && pickedTask === "choice" ? [] : null,
      );
    } else if (TYPING_TASK_TYPES.includes(pickedTask)) {
      setUserAnswer("");
      setAttemptsLeft(3);
    } else if (pickedTask === "complete") {
      const patterns = card.tasks?.complete?.patterns || [];
      const pIdx =
        patterns.length > 0 ? Math.floor(Math.random() * patterns.length) : 0;
      setActivePatternIdx(pIdx);
      const pattern = patterns[pIdx];
      const totalBlankChars = pattern
        ? (pattern.blanks || []).reduce((acc, b) => acc + (b?.length || 0), 0)
        : 0;
      setUserAnswer(new Array(totalBlankChars).fill(""));
      setAttemptsLeft(3);
    }
  };

  const startChallenge = async (forceContinue = false) => {
    if (loading) return;

    if (!isAuthenticated) {
      const draftCount = Object.keys(localProficiency).length;
      if (draftCount >= 100) {
        setShowLimitModal(true);
        return;
      }
    }

    const isUpcoming =
      usage?.event_status === "upcoming" ||
      usage?.event_status === "not_started";
    if (
      !forceContinue &&
      (!usage?.can_play || isUpcoming || usage?.event_status === "ended")
    )
      return;

    getAudioContext();

    try {
      setLoading(true);
      let data;
      if (extSessionId || (id && id.startsWith("ext_session_"))) {
        data = set;
      } else {
        const searchParams = new URLSearchParams(window.location.search);
        const boxParam = searchParams.get("box");
        let endpoint = isAuthenticated
          ? `/flashcards/${id}/start`
          : `/flashcards/${id}/start-guest`;

        if (boxParam && isAuthenticated) {
          endpoint = `/flashcards/${id}/start-box/${boxParam}`;
        }
        const response = await axiosInstance.post(endpoint);
        data = response.data;
        setSet(data);
        setSessionId(data.session_id);
        if (data.usage) {
          setUsage(data.usage);
        }
      }

      if (!data?.cards || data.cards.length === 0) {
        setErrorModal({
          show: true,
          message: "Bộ thẻ này hiện chưa có dữ liệu thẻ nào để luyện tập.",
          navigateBack: true,
        });
        return;
      }

      setStreak(0);
      setSoundStreak(0);
      setScore(0);
      setUserResults([]);
      setShowReview(false);
      setSessionXpGained(null);
      setNewXpTotal(null);
      setUpdatedStreak(null);

      if (data.all_mastered && !forceContinue) {
        setShowMasteredModal(true);
        return;
      }

      if (data.is_dynamic) {
        setFastCards([]);
        setGameState("playing");
        initCard(0, data.cards);
        return;
      }

      const eligibleFast = (data.cards || []).filter((c) => {
        const attempts = c.user_attempts !== undefined ? c.user_attempts : 0;
        const proficiency =
          c.user_proficiency !== undefined ? c.user_proficiency : 0;
        return attempts === 0 || proficiency <= -50;
      });

      if (eligibleFast.length > 0) {
        setFastCards(eligibleFast);
        setCurrentFastCardIdx(0);
        setFastCardTimeLeft(5);
        setCanSkipFastCard(false);
        setSkipCountdown(3);
        setGameState("fastcard");
      } else {
        setGameState("playing");
        initCard(0, data.cards);
      }
    } catch (err) {
      const status = err.response?.status;
      const detail = err.response?.data?.detail;

      if (status === 401) {
        navigate(`/login?redirect=/flashcards/play/${id}`);
        return;
      }

      setErrorModal({
        show: true,
        message:
          detail ||
          "Không thể bắt đầu thử thách. Vui lòng tải lại hoặc thử lại sau.",
        navigateBack: status === 403 && !isAuthenticated,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleNextFastCard = useCallback(() => {
    if (currentFastCardIdx < fastCards.length - 1) {
      setCurrentFastCardIdx((prev) => prev + 1);
      setFastCardTimeLeft(5);
      setCanSkipFastCard(false);
      setSkipCountdown(3);
    } else {
      setGameState("playing");
      initCard(0, set?.cards);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentFastCardIdx, fastCards.length, set]);

  const handleSkipAllFastCards = () => {
    setGameState("playing");
    initCard(0, set?.cards);
  };

  // Evaluate correctness for any task type
  const evaluateAnswer = (card, taskType, answer) => {
    if (!card) return false;
    if (taskType === "choice" || taskType === "listen_choice") {
      const taskKey = taskType === "listen_choice" ? "listen_choice" : "choice";
      const taskData = card.tasks?.[taskKey] || card.tasks?.choice;
      const optsList =
        cardOptions.length > 0 ? cardOptions : taskData?.options || [];
      const correctOpts = optsList
        .filter((o) => o.is_correct)
        .map((o) => o.text);
      if (correctOpts.length === 0 && card.meaning) {
        correctOpts.push(card.meaning.trim());
      }
      if (taskData?.multiple && taskType === "choice") {
        return (
          (answer || []).length === correctOpts.length &&
          (answer || []).every((u) => correctOpts.includes(u))
        );
      }
      const singleAns = Array.isArray(answer) ? answer[0] : answer;
      return correctOpts.includes(singleAns);
    }

    if (
      taskType === "fill" ||
      taskType === "listen_write" ||
      taskType === "def_write"
    ) {
      const taskKey =
        taskType === "listen_write"
          ? "listen_write"
          : taskType === "def_write"
            ? "def_write"
            : "fill";
      const taskData = card.tasks?.[taskKey] || card.tasks?.fill;
      const answerStr = Array.isArray(answer) ? answer.join("") : answer || "";
      const validAnswers =
        taskData?.answers?.length > 0 ? taskData.answers : [card.word || ""];
      return validAnswers.some(
        (a) => a.toLowerCase().trim() === answerStr.toLowerCase().trim(),
      );
    }

    if (taskType === "def_choice") {
      const taskData = card.tasks?.def_choice;
      const optsList =
        cardOptions.length > 0 ? cardOptions : taskData?.options || [];
      const correctOpts = optsList
        .filter((o) => o.is_correct)
        .map((o) => o.text);
      if (correctOpts.length === 0 && card.word) {
        correctOpts.push(card.word.trim());
      }
      const singleAns = Array.isArray(answer) ? answer[0] : answer;
      return correctOpts.includes(singleAns);
    }

    if (taskType === "context_def_vi" || taskType === "context_def_en") {
      const answerStr = (Array.isArray(answer) ? answer.join("") : answer || "")
        .toLowerCase()
        .trim();
      const expectedList =
        taskType === "context_def_en"
          ? [card.definition_en]
          : [
              card.meaning,
              card.definition_vi,
              ...(card.tasks?.context_def_vi?.answers || []),
            ];
      const validExpected = expectedList
        .map((v) => String(v || "").toLowerCase().trim())
        .filter(Boolean);
      if (validExpected.length === 0) return false;
      return validExpected.some((expected) => {
        const minLen = Math.min(2, expected.length);
        return (
          answerStr.length >= minLen &&
          (answerStr === expected ||
            expected.includes(answerStr) ||
            answerStr.includes(expected))
        );
      });
    }

    if (taskType === "complete") {
      const pattern = card.tasks?.complete?.patterns?.[activePatternIdx];
      if (!pattern) return false;
      const correctStr = (pattern.blanks || []).join("");
      const answerStr = Array.isArray(answer) ? answer.join("") : answer || "";
      return correctStr.toLowerCase().trim() === answerStr.toLowerCase().trim();
    }

    return false;
  };

  const performCheck = (answer, isTimeout = false) => {
    if (gameState !== "playing") return;
    const card = set?.cards?.[currentCardIdx];
    if (!card) return;

    let correct = evaluateAnswer(card, activeTaskType, answer);
    const isTypingTask = TYPING_TASK_TYPES.includes(activeTaskType);
    if (isTimeout && !isTypingTask) correct = false;

    const getTargetAnswer = () => {
      if (activeTaskType === "choice" || activeTaskType === "listen_choice") {
        const optsList =
          cardOptions.length > 0
            ? cardOptions
            : card.tasks?.[activeTaskType]?.options ||
              card.tasks?.choice?.options ||
              [];
        const correctTxt = optsList
          .filter((o) => o.is_correct)
          .map((o) => o.text)
          .join(", ");
        return correctTxt || card.meaning || "";
      }
      if (
        activeTaskType === "fill" ||
        activeTaskType === "listen_write" ||
        activeTaskType === "def_write"
      ) {
        const taskKey =
          activeTaskType === "listen_write"
            ? "listen_write"
            : activeTaskType === "def_write"
              ? "def_write"
              : "fill";
        const taskData = card.tasks?.[taskKey] || card.tasks?.fill;
        const answers =
          taskData?.answers?.length > 0 ? taskData.answers : [card.word];
        return answers.filter(Boolean).join(" | ");
      }
      if (activeTaskType === "def_choice") {
        const optsList =
          cardOptions.length > 0
            ? cardOptions
            : card.tasks?.def_choice?.options || [];
        const correctTxt = optsList
          .filter((o) => o.is_correct)
          .map((o) => o.text)
          .join(", ");
        return correctTxt || card.word || "";
      }
      if (activeTaskType === "context_def_vi") return card.meaning || "";
      if (activeTaskType === "context_def_en")
        return card.definition_en || card.meaning || "";
      if (activeTaskType === "complete") {
        return (
          card.tasks?.complete?.patterns?.[activePatternIdx]?.blanks?.join(
            "",
          ) || card.word
        );
      }
      return card.meaning || card.word || "";
    };

    const resultObj = {
      card,
      isCorrect: correct,
      userAnswer: Array.isArray(answer)
        ? activeTaskType === "choice" ||
          activeTaskType === "listen_choice" ||
          activeTaskType === "def_choice"
          ? answer.join(", ")
          : answer.join("")
        : answer || "",
      targetAnswer: getTargetAnswer(),
      taskType: activeTaskType,
      displayPattern:
        activeTaskType === "complete"
          ? card.tasks?.complete?.patterns?.[activePatternIdx]?.display_text
          : null,
      word: card.word,
      meaning: card.meaning,
    };
    setUserResults((prev) => [...prev, resultObj]);

    const resolvedMeaning =
      (card.meaning || "").trim() ||
      card.tasks?.choice?.options?.find((o) => o.is_correct)?.text?.trim() ||
      (card.definition_vi || "").trim() ||
      "";

    if (!isAuthenticated) {
      setTimeout(() => {
        addLocalResult(card.word, resolvedMeaning, activeTaskType, correct);
      }, 0);
    }

    const payload = {
      card_id: card.id,
      set_id: set?.id || id,
      word: card.word,
      sense_id: card.sense_id || null,
      meaning: resolvedMeaning || null,
      ipa: card.ipa || null,
      definition_en: card.definition_en || null,
      definition_vi: card.definition_vi || null,
      example_en: card.context || card.example_en || null,
      user_answer: resultObj.userAnswer,
      task_type: activeTaskType,
      is_correct: correct,
      session_id: sessionId,
      time_spent: Math.max(0, (card.timer || 15) - timeLeft),
      time_limit: card.timer || 15,
    };
    axiosInstance
      .post("/flashcards/submit-answer", payload)
      .then(({ data }) => {
        setUserResults((prev) => {
          const lastIdx = prev.length - 1;
          if (lastIdx < 0) return prev;
          const newResults = [...prev];
          newResults[lastIdx] = {
            ...newResults[lastIdx],
            current_proficiency: data.new_proficiency,
            leitner_box: data.leitner_box,
          };
          return newResults;
        });

        if (data.bonus_toast) {
          addAchievementToast(data.bonus_toast);
        }
      })
      .catch((error) => {
        if (error.response && error.response.status < 500) {
          console.error(
            "Flashcard answer submission was rejected:",
            error.response.data,
          );
          return;
        }
        try {
          const queue = JSON.parse(
            localStorage.getItem("flashcard_sync_queue") || "[]",
          );
          queue.push(payload);
          localStorage.setItem("flashcard_sync_queue", JSON.stringify(queue));
        } catch (e) {
          console.error("Failed to save to local storage queue", e);
        }
      });

    setIsCorrect(correct);
    if (correct) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setMaxStreak((prev) => Math.max(prev, nextStreak));
      const nextSoundStreak = soundStreak + 1;
      setSoundStreak(nextSoundStreak);
      playCorrectSound(nextSoundStreak, set.settings?.sound_config);
      playCardAudio(card);
      setScore((prev) => prev + (card.points || 0));
      confetti({
        particleCount: 40,
        spread: 70,
        origin: { y: 0.6 },
        colors: ["#4f46e5", "#10b981", "#fbbf24"],
      });
    } else {
      setStreak(0);
      const nextSoundStreak = Math.max(0, soundStreak - 2);
      setSoundStreak(nextSoundStreak);
      playWrongSound(set.settings?.sound_config);
    }

    setGameState("feedback");
  };

  const handleTextCheck = (answerStr) => {
    if (gameState !== "playing") return;
    const card = set?.cards?.[currentCardIdx];
    if (!card) return;

    const correct = evaluateAnswer(card, activeTaskType, answerStr);

    if (correct) {
      performCheck(answerStr);
    } else {
      if (attemptsLeft <= 1) {
        setAttemptsLeft(0);
        performCheck(answerStr, false);
        return;
      }

      setAttemptsLeft((prev) => Math.max(0, prev - 1));
      setIsCorrect(false);
      playWrongSound(set.settings?.sound_config);

      setTimeout(() => {
        setIsCorrect(null);
        if (TYPING_TASK_TYPES.includes(activeTaskType)) {
          setUserAnswer("");
          document.getElementById("fill-input")?.focus();
        } else if (activeTaskType === "complete") {
          const pattern = card.tasks?.complete?.patterns?.[activePatternIdx];
          const totalChars = (pattern?.blanks || []).reduce(
            (acc, b) => acc + (b?.length || 0),
            0,
          );
          setUserAnswer(new Array(totalChars).fill(""));
          document.getElementById("complete-input-0")?.focus();
        }
      }, 650);
    }
  };

  // Fast Card Timer Countdown (pure effect, no side effects inside state updater)
  useEffect(() => {
    if (gameState !== "fastcard") return;
    if (fastCardTimeLeft <= 0) {
      handleNextFastCard();
      return;
    }
    const timer = setTimeout(() => {
      setFastCardTimeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [gameState, fastCardTimeLeft, handleNextFastCard]);

  // Fast Card Keyboard skip (Any Key)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (gameState === "fastcard" && canSkipFastCard) {
        if (["Space", " ", "Enter"].includes(e.key)) {
          e.preventDefault();
        }
        handleNextFastCard();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [gameState, canSkipFastCard, handleNextFastCard]);

  // Fast Card Skip Countdown
  useEffect(() => {
    if (gameState !== "fastcard" || skipCountdown <= 0) return;
    const timer = setTimeout(() => {
      setSkipCountdown((prev) => {
        const next = Math.max(0, prev - 1);
        if (next === 0) setCanSkipFastCard(true);
        return next;
      });
    }, 1000);
    return () => clearTimeout(timer);
  }, [gameState, skipCountdown, currentFastCardIdx]);

  // Speak fast card word when it appears
  useEffect(() => {
    if (gameState === "fastcard" && fastCards[currentFastCardIdx]) {
      playCardAudio(fastCards[currentFastCardIdx]);
    }
  }, [gameState, currentFastCardIdx, fastCards]);

  const fetchSet = async () => {
    try {
      if (extSessionId) {
        const { data } = await axiosInstance.get(
          `/flashcards/extension-session/${extSessionId}`,
        );
        setSet(data);
        setSessionId(extSessionId);
        setUsage({
          can_play: true,
          remaining_attempts: 99,
          daily_limit: 0,
          reset_at: null,
          event_status: "active",
        });
        return;
      }

      if (id && id.startsWith("ext_session_")) {
        return;
      }

      const [setRes, usageRes] = await Promise.all([
        axiosInstance.get(`/flashcards/${id}`),
        axiosInstance.get(`/flashcards/${id}/usage`),
      ]);
      setSet(setRes.data);
      setUsage(usageRes.data);
      if (setRes.data.all_mastered) {
        setShowMasteredModal(true);
      }
    } catch (err) {
      console.error(err);
      setErrorModal({
        show: true,
        message:
          "Không thể tải thông tin thử thách hoặc dữ liệu lượt chơi của bộ flashcard này.",
        navigateBack: true,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!extSessionId && id && id.startsWith("ext_session_")) {
      const urlSessionId = id;
      const fetchSessionDirect = async () => {
        try {
          const { data } = await axiosInstance.get(
            `/flashcards/extension-session/${urlSessionId}`,
          );
          setSet(data);
          setSessionId(urlSessionId);
          setUsage({
            can_play: true,
            remaining_attempts: 99,
            daily_limit: 0,
            reset_at: null,
            event_status: "active",
          });
        } catch (err) {
          console.error(err);
          setErrorModal({
            show: true,
            message: "Phiên học của extension không tồn tại hoặc đã hết hạn.",
            navigateBack: true,
          });
        } finally {
          setLoading(false);
        }
      };
      fetchSessionDirect();
      return;
    }

    const timer = setTimeout(() => {
      fetchSet();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, extSessionId]);

  // Prefetch TTS Voices on mount
  useEffect(() => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.getVoices();
      const handleVoicesChanged = () => {
        window.speechSynthesis.getVoices();
      };
      window.speechSynthesis.addEventListener(
        "voiceschanged",
        handleVoicesChanged,
      );
      return () => {
        window.speechSynthesis.removeEventListener(
          "voiceschanged",
          handleVoicesChanged,
        );
      };
    }
  }, []);

  useEffect(() => {
    if (!usage?.reset_at) return;

    const timer = setInterval(() => {
      const now = new Date();
      const reset = new Date(usage.reset_at);
      const diff = reset - now;

      if (diff <= 0) {
        setCountdown("Resetting...");
        fetchSet();
        return;
      }

      const hours = Math.floor(diff / (1000 * 60 * 60));
      const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const secs = Math.floor((diff % (1000 * 60)) / 1000);
      setCountdown(`${hours}h ${mins}m ${secs}s`);
    }, 1000);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usage?.reset_at]);

  // Auto-check for complete task (guarded against empty array & retry animation)
  useEffect(() => {
    if (gameState !== "playing" || isCorrect !== null) return;

    if (
      activeTaskType === "complete" &&
      Array.isArray(userAnswer) &&
      userAnswer.length > 0 &&
      userAnswer.every((val) => typeof val === "string" && val.length > 0)
    ) {
      const timer = setTimeout(() => {
        handleTextCheck(userAnswer.join(""));
      }, 60);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userAnswer, activeTaskType, gameState, isCorrect]);

  const handleCheckAnswer = (isTimeout = false) => {
    if (gameState !== "playing") return;
    const currentAnswer = isTimeout ? userAnswerRef.current : userAnswer;

    if (
      !isTimeout &&
      (TYPING_TASK_TYPES.includes(activeTaskType) ||
        activeTaskType === "complete")
    ) {
      const answerStr =
        activeTaskType === "complete"
          ? (currentAnswer || []).join("")
          : currentAnswer || "";
      handleTextCheck(answerStr);
    } else {
      performCheck(currentAnswer, isTimeout);
    }
  };

  // Main Playing Countdown Timer (pure effect, avoids StrictMode double side-effects)
  useEffect(() => {
    if (gameState !== "playing" || showExitModal || errorModal.show || showInvalidModal) return;

    if (timeLeft <= 0) {
      if (!timeoutHandledRef.current) {
        timeoutHandledRef.current = true;
        handleCheckAnswer(true);
      }
      return;
    }

    const timer = setTimeout(() => {
      const next = timeLeft - 1;
      setTimeLeft(next);

      const card = set?.cards?.[currentCardIdx];
      if (!card) return;
      const maxTime = card.timer || 15;

      if (
        next <= maxTime / 2 &&
        (TYPING_TASK_TYPES.includes(activeTaskType) ||
          activeTaskType === "complete")
      ) {
        const word = card.word || "";
        const halfTime = maxTime / 2;
        const progress = halfTime - next;

        if (word) {
          if (progress < 2) {
            setDynamicHint(`Bắt đầu bằng: ${word[0]?.toUpperCase()}`);
          } else if (progress < 4) {
            setDynamicHint(`Gồm ${word.length} chữ cái`);
          } else {
            const charsToReveal = Math.min(
              word.length,
              Math.floor((progress - 4) / 1.5) + 1,
            );
            setDynamicHint(`Gợi ý: ${word.substring(0, charsToReveal)}...`);
          }
        }
      }

      if (streak >= 5 && next > 0) {
        playTickSound(next, maxTime, set.settings?.sound_config);
      }
    }, 1000);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    gameState,
    timeLeft,
    streak,
    currentCardIdx,
    activeTaskType,
    set,
    showExitModal,
    showInvalidModal,
    errorModal.show,
  ]);

  const handleNext = () => {
    if (gameState !== "feedback") return;

    if (currentCardIdx < (set?.cards?.length || 0) - 1) {
      setGameState("playing");
      initCard(currentCardIdx + 1);
    } else {
      setGameState("finished");

      axiosInstance
        .post("/flashcards/session-completed", {
          set_id: set?.id || id,
          session_id: sessionId,
          total_score: score || 0,
          streak: maxStreak || streak || 0,
          results: userResults.map((r) => ({
            word: r.word,
            is_correct: r.isCorrect,
            task_type: r.taskType,
          })),
        })
        .then(({ data }) => {
          setUpdatedStreak(data.streak_days || 0);

          if (data.bonuses?.is_first_complete) {
            setTimeout(() => {
              addAchievementToast({
                type: "milestone",
                title: "Thử thách đầu tiên",
                message: "Bạn đã hoàn thành phiên flashcard đầu tiên!",
              });
            }, 1000);
          }
          if (data.bonuses?.is_mastery_complete) {
            setTimeout(() => {
              addAchievementToast({
                type: "mastered",
                title: "Tuyệt đỉnh thông thạo",
                message: "Bạn đã làm chủ toàn bộ từ vựng trong phiên!",
              });
            }, 2500);
          }
        })
        .catch((err) => {
          console.error("Failed to post session completion:", err);
        });

      // Refresh daily usage state for non-extension sets so "Chơi lại" is accurate
      if (!extSessionId && !(id && id.startsWith("ext_session_"))) {
        axiosInstance
          .get(`/flashcards/${id}/usage`)
          .then(({ data }) => setUsage(data))
          .catch(() => {});
      }

      const isPerfect =
        userResults.length > 0 && userResults.every((res) => res.isCorrect);
      if (streak >= 5 || soundStreak >= 5) {
        playFinisherSound(set?.settings?.sound_config);
      }

      try {
        const syncQueue = JSON.parse(
          localStorage.getItem("flashcard_sync_queue") || "[]",
        );
        if (syncQueue.length > 0) {
          Promise.allSettled(
            syncQueue.map((payload) =>
              axiosInstance.post("/flashcards/submit-answer", payload),
            ),
          ).then((promiseResults) => {
            const failedQueue = syncQueue.filter(
              (_, idx) => promiseResults[idx].status === "rejected",
            );
            if (failedQueue.length === 0) {
              localStorage.removeItem("flashcard_sync_queue");
            } else {
              localStorage.setItem(
                "flashcard_sync_queue",
                JSON.stringify(failedQueue),
              );
            }
          });
        }
      } catch (e) {
        console.error("Sync queue error", e);
      }

      if (isPerfect) {
        const duration = 3.5 * 1000;
        const animationEnd = Date.now() + duration;
        const defaults = {
          startVelocity: 30,
          spread: 360,
          ticks: 60,
          zIndex: 100,
        };
        const randomInRange = (min, max) => Math.random() * (max - min) + min;
        const interval = setInterval(function () {
          const remaining = animationEnd - Date.now();
          if (remaining <= 0) return clearInterval(interval);
          const particleCount = 50 * (remaining / duration);
          confetti({
            ...defaults,
            particleCount,
            origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 },
          });
          confetti({
            ...defaults,
            particleCount,
            origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 },
          });
        }, 250);
      } else {
        confetti({
          particleCount: 150,
          spread: 100,
          origin: { y: 0.6 },
        });
      }
    }
  };

  // Auto-advance feedback
  useEffect(() => {
    if (gameState !== "feedback") return;
    const delay = isCorrect ? 800 : 2800;
    const timer = setTimeout(() => {
      handleNext();
    }, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState, isCorrect]);

  const handleChoiceToggle = (optText) => {
    if (gameState !== "playing") return;
    const card = set?.cards?.[currentCardIdx];
    if (!card) return;
    const taskKey =
      activeTaskType === "listen_choice"
        ? "listen_choice"
        : activeTaskType === "def_choice"
          ? "def_choice"
          : "choice";
    const taskData = card.tasks?.[taskKey] || card.tasks?.choice;
    const optionsList =
      cardOptions.length > 0 ? cardOptions : taskData?.options || [];
    const option = optionsList.find((o) => o.text === optText);
    if (!option) return;

    if (option.is_correct) {
      if (!correctSelected.includes(optText)) {
        const newCorrect = [...correctSelected, optText];
        setCorrectSelected(newCorrect);

        const totalCorrect = optionsList.filter((o) => o.is_correct).length;
        if (newCorrect.length === totalCorrect) {
          performCheck(newCorrect);
        }
      }
    } else {
      if (!wrongSelected.includes(optText)) {
        const newWrong = [...wrongSelected, optText];
        setWrongSelected(newWrong);

        if (attemptsLeft <= 1) {
          setAttemptsLeft(0);
          performCheck(newWrong, false);
        } else {
          playWrongSound(set.settings?.sound_config);
          setAttemptsLeft((prev) => prev - 1);
        }
      }
    }
  };

  // Achievement Toasts Stack (rendered globally across states)
  const renderToasts = () => (
    <div
      className="fixed z-[80] pointer-events-none 
      top-16 left-0 right-0 px-3 
      grid grid-cols-1 justify-items-center
      md:flex md:flex-col md:gap-2 md:items-end md:top-24 md:right-6 md:left-auto md:w-auto md:max-w-sm
    "
    >
      {achievementToasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto col-start-1 row-start-1 bg-white/95 backdrop-blur-xl border-2 shadow-2xl flex items-center gap-3 md:gap-4 animate-in slide-in-from-top-4 md:slide-in-from-right-10 duration-500 overflow-hidden
            ${
              toast.type === "mastered"
                ? "border-emerald-100"
                : toast.type === "first_encounter"
                  ? "border-indigo-100"
                  : toast.type === "first_fill"
                    ? "border-purple-100"
                    : toast.type === "unlocked"
                      ? "border-emerald-100"
                      : "border-amber-100"
            }
            rounded-2xl md:rounded-3xl p-3 md:p-5 w-full max-w-[340px] md:max-w-sm
          `}
        >
          <div
            className={`shrink-0 flex items-center justify-center shadow-lg
            ${
              toast.type === "mastered"
                ? "w-10 h-10 md:w-12 md:h-12 bg-emerald-50 text-emerald-500 rounded-xl md:rounded-2xl animate-bounce"
                : toast.type === "first_encounter"
                  ? "w-10 h-10 md:w-12 md:h-12 bg-indigo-50 text-indigo-500 rounded-xl md:rounded-2xl"
                  : toast.type === "first_fill"
                    ? "w-10 h-10 md:w-12 md:h-12 bg-purple-50 text-purple-500 rounded-xl md:rounded-2xl"
                    : toast.type === "unlocked"
                      ? "w-10 h-10 md:w-12 md:h-12 bg-emerald-50 text-emerald-500 rounded-xl md:rounded-2xl animate-pulse"
                      : `w-10 h-10 md:w-12 md:h-12 rounded-xl md:rounded-2xl ${toast.bonusType === "mastery" ? "bg-amber-100 text-amber-600" : "bg-indigo-100 text-indigo-600"}`
            }
          `}
          >
            {toast.type === "bonus" ? (
              toast.bonusType === "mastery" ? (
                <Crown className="w-5 h-5 md:w-6 md:h-6 fill-current" />
              ) : (
                <Trophy className="w-5 h-5 md:w-6 md:h-6 fill-current" />
              )
            ) : toast.type === "mastered" || toast.type === "first_fill" ? (
              <Award className="w-5 h-5 md:w-6 md:h-6 fill-current" />
            ) : (
              <Sparkles className="w-5 h-5 md:w-6 md:h-6 fill-current" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <span
              className={`text-[8px] md:text-[9px] font-black uppercase tracking-widest block mb-0.5
              ${
                toast.type === "mastered"
                  ? "text-emerald-600"
                  : toast.type === "first_encounter"
                    ? "text-indigo-600"
                    : toast.type === "first_fill"
                      ? "text-purple-600"
                      : toast.type === "unlocked"
                        ? "text-emerald-600 animate-pulse"
                        : "text-amber-600"
              }
            `}
            >
              {toast.type === "mastered"
                ? "ĐÃ THÔNG THẠO!"
                : toast.type === "unlocked"
                  ? "MỞ KHÓA TỪ MỚI!"
                  : toast.type === "info"
                    ? "THÔNG BÁO"
                    : toast.type === "milestone"
                      ? "CỘT MỐC MỚI!"
                      : "THÀNH TỰU!"}
            </span>

            <h4 className="text-sm md:text-base font-black text-slate-800 truncate leading-none mb-1">
              {toast.title || toast.word || "Thành tựu đạt được"}
            </h4>

            <p
              className="font-bold truncate leading-tight text-[10px] md:text-xs text-slate-500"
            >
              {toast.message
                ? toast.message
                : toast.type === "unlocked" || toast.type === "mastered"
                  ? toast.meaning
                  : toast.type === "first_encounter"
                    ? `Từ vựng: ${toast.word}`
                    : `Đã viết đúng: ${toast.word}`}
            </p>
          </div>

          <button
            onClick={() =>
              setAchievementToasts((prev) =>
                prev.filter((t) => t.id !== toast.id),
              )
            }
            className="p-1.5 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600 transition-colors bg-transparent border-none shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );

  // Error modal rendered globally so fetch failures also display properly
  const renderErrorModal = () =>
    errorModal.show && (
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 z-[90] animate-in fade-in duration-300">
        <div className="max-w-md w-full bg-white rounded-[2rem] md:rounded-[2.5rem] p-6 sm:p-10 shadow-2xl border border-slate-100 text-center animate-in zoom-in-95 duration-300">
          <div className="w-16 h-16 md:w-20 md:h-20 bg-amber-50 rounded-2xl md:rounded-3xl flex items-center justify-center text-amber-500 mx-auto mb-5 shadow-lg shadow-amber-100/50 -rotate-3">
            <Zap className="w-8 h-8 md:w-10 md:h-10 fill-current animate-pulse" />
          </div>
          <h3 className="text-xl md:text-2xl font-black text-slate-800 mb-3">
            Thông báo hệ thống
          </h3>
          <p className="text-slate-500 font-medium text-sm mb-7 leading-relaxed">
            {errorModal.message}
          </p>
          <button
            onClick={() => {
              const back = errorModal.navigateBack;
              setErrorModal({
                show: false,
                message: "",
                navigateBack: false,
              });
              if (back) navigate("/flashcards");
            }}
            className="w-full py-3.5 md:py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-2xl transition-all shadow-lg shadow-indigo-100 active:scale-95 text-xs uppercase tracking-wider"
          >
            {errorModal.navigateBack ? "Quay lại danh sách" : "Đã hiểu"}
          </button>
        </div>
      </div>
    );

  if (loading)
    return (
      <div className="min-h-[100dvh] bg-white flex flex-col items-center justify-center p-6">
        <div className="w-14 h-14 md:w-16 md:h-16 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin mb-4" />
        <p className="text-slate-400 font-bold animate-pulse">
          Đang chuẩn bị...
        </p>
        {renderErrorModal()}
      </div>
    );

  if (!isAuthenticated && usage?.require_login) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-xl w-full bg-white rounded-[2rem] md:rounded-[3rem] p-6 sm:p-10 md:p-12 shadow-2xl shadow-indigo-500/10 text-center border border-slate-200 overflow-hidden">
          <div className="w-20 h-20 md:w-24 md:h-24 bg-amber-50 rounded-3xl flex items-center justify-center text-amber-500 mx-auto mb-6 md:mb-8 shadow-xl shadow-amber-100 rotate-3">
            <Zap className="w-10 h-10 md:w-12 md:h-12 fill-current animate-pulse" />
          </div>
          <h2 className="text-2xl md:text-4xl font-black text-slate-800 mb-3 md:mb-4">
            Yêu cầu đăng nhập
          </h2>
          <p className="text-sm md:text-base text-slate-500 font-medium mb-8 md:mb-10 leading-relaxed">
            Bộ Flashcard này có giới hạn lượt chơi hàng ngày. Vui lòng đăng nhập
            để tham gia thử thách này!
          </p>
          <div className="flex flex-col sm:flex-row gap-3 md:gap-4">
            <button
              onClick={() => navigate("/flashcards")}
              className="flex-1 py-4 md:py-5 border-2 border-slate-200 hover:border-slate-300 text-slate-600 font-black rounded-2xl md:rounded-[1.5rem] transition-all active:scale-95"
            >
              Thoát
            </button>
            <button
              onClick={() => navigate(`/login?redirect=/flashcards/play/${id}`)}
              className="flex-1 py-4 md:py-5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-2xl md:rounded-[1.5rem] transition-all shadow-lg shadow-indigo-100 active:scale-95"
            >
              Đăng nhập
            </button>
          </div>
        </div>
        {renderErrorModal()}
      </div>
    );
  }

  if (gameState === "fastcard") {
    const currentFastCard = fastCards[currentFastCardIdx];
    return (
      <div
        onClick={() => canSkipFastCard && handleNextFastCard()}
        className="min-h-[100dvh] bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden select-none cursor-pointer"
      >
        <div className="absolute top-1/4 left-1/4 w-72 md:w-96 h-72 md:h-96 bg-indigo-500/5 rounded-full blur-3xl animate-pulse" />
        <div className="absolute bottom-1/4 right-1/4 w-72 md:w-96 h-72 md:h-96 bg-purple-500/5 rounded-full blur-3xl animate-pulse" />

        <div
          onClick={(e) => e.stopPropagation()}
          className="max-w-2xl w-full space-y-5 md:space-y-8 z-10 animate-in fade-in zoom-in-95 duration-500"
        >
          <div className="text-center space-y-2 md:space-y-3">
            <div className="inline-flex items-center gap-2 px-3 md:px-4 py-1 md:py-1.5 bg-indigo-50 border border-indigo-100 rounded-full text-indigo-600 text-[10px] md:text-xs font-black uppercase tracking-widest animate-pulse">
              <Sparkles className="w-3 h-3 md:w-3.5 md:h-3.5 text-indigo-500" />
              Fast Card: Khởi Động
            </div>
            <h2 className="text-2xl md:text-4xl font-black text-slate-800 leading-tight">
              Ôn Tập Nhanh Từ Vựng
            </h2>
            <p className="text-xs md:text-base text-slate-500 font-bold max-w-xs md:max-w-md mx-auto">
              Ghi nhớ nhanh từ vựng mới hoặc các từ bạn từng trả lời sai để làm
              bàn đạp bứt phá điểm số!
            </p>
          </div>

          <div
            onClick={() => canSkipFastCard && handleNextFastCard()}
            className="bg-white rounded-[2rem] md:rounded-[3rem] p-6 sm:p-10 md:p-16 border border-slate-200 shadow-2xl shadow-indigo-500/5 transition-all duration-300 relative group flex flex-col items-center justify-center text-center space-y-6 md:space-y-8 min-h-[270px] sm:min-h-[340px] hover:border-indigo-300 hover:shadow-indigo-500/10"
          >
            <div className="w-full flex items-center justify-between md:block">
              <div className="md:absolute top-8 left-8 text-xs font-black text-slate-400 uppercase tracking-widest">
                Từ {currentFastCardIdx + 1} / {fastCards.length}
              </div>

              <div className="md:absolute top-8 right-8 flex items-center gap-1.5 px-3 py-1 bg-indigo-50 border border-indigo-100 rounded-full text-[11px] font-black text-indigo-600 uppercase tracking-widest">
                <Clock className="w-3.5 h-3.5 text-indigo-500 animate-pulse" />
                {fastCardTimeLeft}s
              </div>
            </div>

            <div className="space-y-3 md:space-y-4 w-full">
              <div className="flex items-center justify-center gap-3">
                <h1 className="text-3xl sm:text-5xl md:text-7xl font-black text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 tracking-tight leading-tight break-words group-hover:scale-105 transition-transform duration-500">
                  {currentFastCard?.word}
                </h1>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  playCardAudio(currentFastCard);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 rounded-xl text-indigo-600 text-xs font-bold transition-all active:scale-95"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Nghe phát âm
              </button>

              <div className="h-px bg-slate-100 max-w-[100px] md:max-w-[150px] mx-auto my-3 md:my-6" />

              <p className="text-lg sm:text-2xl md:text-3xl font-bold text-slate-600">
                {currentFastCard?.meaning}
              </p>
            </div>

            <div className="text-[10px] font-black text-indigo-500/80 uppercase tracking-widest animate-pulse pt-2">
              {canSkipFastCard
                ? "Chạm hoặc nhấn phím bất kì để tiếp tục"
                : `Vui lòng đợi ${skipCountdown} giây...`}
            </div>
          </div>

          <div className="space-y-4">
            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-indigo-600 transition-all duration-1000 ease-linear"
                style={{ width: `${(fastCardTimeLeft / 5) * 100}%` }}
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-center justify-between text-slate-400 text-xs font-bold px-1">
              <span className="order-2 sm:order-1">
                Tự động chuyển sau {fastCardTimeLeft}s
              </span>
              <div className="order-1 sm:order-2 flex items-center justify-between sm:justify-end gap-6 w-full sm:w-auto">
                <button
                  onClick={handleSkipAllFastCards}
                  className="flex items-center gap-1.5 py-2 text-slate-500 hover:text-indigo-600 transition-colors bg-transparent border-none font-black uppercase tracking-wider cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" /> Bỏ qua tất cả
                </button>
                <button
                  onClick={() => canSkipFastCard && handleNextFastCard()}
                  disabled={!canSkipFastCard}
                  className={`flex items-center gap-1 py-2 transition-colors bg-transparent border-none font-black uppercase tracking-wider ${
                    canSkipFastCard
                      ? "text-indigo-600 hover:text-indigo-700 cursor-pointer"
                      : "text-slate-300 cursor-not-allowed"
                  }`}
                >
                  {canSkipFastCard ? (
                    <>
                      Bỏ qua <ArrowRight className="w-4 h-4" />
                    </>
                  ) : (
                    <>Bỏ qua ({skipCountdown}s)</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
        {renderErrorModal()}
      </div>
    );
  }

  if (gameState === "start") {
    const remainingAttempts = usage?.remaining_attempts ?? usage?.remaining;
    const isUpcomingEvent =
      usage?.event_status === "upcoming" ||
      usage?.event_status === "not_started";
    const isEndedEvent = usage?.event_status === "ended";
    const isUnlimitedAttempts =
      usage?.daily_limit === 0 || (remainingAttempts ?? 0) > 10000;
    const isDynamicSet =
      set?.is_dynamic ||
      set?.set_type === "user_dynamic" ||
      set?.set_type === "system_dynamic";
    const configuredPerPlay = set?.settings?.total_cards || 20;
    const totalInSet = set?.card_count ?? set?.cards?.length ?? 0;
    const sessionCardsDisplay = isDynamicSet
      ? configuredPerPlay
      : totalInSet > 0
        ? Math.min(configuredPerPlay, totalInSet)
        : configuredPerPlay;

    return (
      <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-xl w-full bg-white rounded-[2rem] md:rounded-[3rem] p-6 sm:p-10 md:p-12 shadow-2xl shadow-indigo-500/10 text-center border border-slate-200 overflow-hidden relative">
          <div className="flex items-center justify-start mb-4 sm:mb-0 sm:absolute sm:top-6 sm:left-6">
            <button
              onClick={() => navigate("/flashcards")}
              className="flex items-center gap-2 text-slate-400 hover:text-slate-700 transition-colors font-bold text-sm py-1"
            >
              <ArrowRight className="w-4 h-4 rotate-180" />
              Quay lại
            </button>
          </div>

          <div className="w-20 h-20 md:w-24 md:h-24 bg-indigo-600 rounded-3xl flex items-center justify-center text-white mx-auto mb-6 md:mb-8 shadow-xl shadow-indigo-200 rotate-3">
            <Brain className="w-10 h-10 md:w-12 md:h-12" />
          </div>
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-black text-slate-800 mb-3 md:mb-4 leading-tight">
            {set?.title}
          </h2>
          <p className="text-sm md:text-base text-slate-500 font-medium mb-8 md:mb-10 leading-relaxed">
            {set?.description || "Sẵn sàng kiểm tra kiến thức của bạn!"}
          </p>

          <div className="grid grid-cols-2 gap-3 md:gap-4 mb-8 md:mb-10">
            <div className="bg-slate-50 p-3.5 md:p-4 rounded-2xl border border-slate-100">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">
                Thẻ mỗi phiên
              </div>
              <div className="text-xl md:text-2xl font-black text-slate-800">
                {sessionCardsDisplay}
              </div>
            </div>
            <div className="bg-slate-50 p-3.5 md:p-4 rounded-2xl border border-slate-100">
              <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">
                Lượt còn lại
              </div>
              <div
                className={`text-xl md:text-2xl font-black ${usage?.can_play ? "text-slate-800" : "text-rose-500"} flex items-center justify-center gap-1`}
              >
                {usage ? (
                  isUnlimitedAttempts ? (
                    <span className="text-2xl md:text-3xl leading-none">∞</span>
                  ) : (
                    `${remainingAttempts ?? 0}/${usage.daily_limit}`
                  )
                ) : (
                  "--"
                )}
              </div>
            </div>
          </div>

          {isUpcomingEvent && (
            <div className="bg-amber-50 p-5 md:p-6 rounded-3xl border border-amber-200 mb-6 text-center animate-pulse">
              <span className="text-[10px] font-black uppercase tracking-widest bg-amber-200/50 text-amber-800 px-3 py-1 rounded-full border border-amber-300">
                SỰ KIỆN SẮP DIỄN RA
              </span>
              {usage?.event_start_at && (
                <p className="text-sm font-bold text-slate-600 mt-3 mb-0">
                  Sự kiện này mở cửa bắt đầu từ:
                  <span className="block text-indigo-600 font-black mt-1">
                    {new Date(usage.event_start_at).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </span>
                </p>
              )}
            </div>
          )}

          {isEndedEvent && (
            <div className="bg-rose-50 p-5 md:p-6 rounded-3xl border border-rose-200 mb-6 text-center">
              <span className="text-[10px] font-black uppercase tracking-widest bg-rose-200/50 text-rose-800 px-3 py-1 rounded-full border border-rose-300">
                SỰ KIỆN ĐÃ KẾT THÚC
              </span>
              {usage?.event_end_at && (
                <p className="text-sm font-bold text-slate-600 mt-3 mb-0">
                  Sự kiện đặc biệt này đã khép lại vào lúc:
                  <span className="block text-rose-700 font-black mt-1">
                    {new Date(usage.event_end_at).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </span>
                </p>
              )}
            </div>
          )}

          {usage?.event_status === "active" && usage?.event_end_at && (
            <div className="bg-gradient-to-r from-purple-500 via-indigo-500 to-blue-600 text-white p-5 md:p-6 rounded-3xl mb-6 shadow-lg relative overflow-hidden text-center group">
              <div className="absolute top-0 right-0 w-24 h-24 bg-white/10 rounded-full blur-xl -mr-6 -mt-6" />
              <span className="text-[9px] font-black uppercase tracking-widest bg-white/20 text-white px-3 py-1 rounded-full border border-white/10">
                SỰ KIỆN ĐANG DIỄN RA
              </span>
              <p className="text-xs font-black mt-3 mb-0 opacity-90">
                Hoàn thành phiên để tích luỹ XP giá trị! Kết thúc vào:{" "}
                {new Date(usage.event_end_at).toLocaleDateString("vi-VN")}
              </p>
            </div>
          )}

          <div className="space-y-5">
            <button
              onClick={() => startChallenge(false)}
              disabled={!usage?.can_play || isUpcomingEvent || isEndedEvent}
              className={`w-full py-4 md:py-5 font-black rounded-2xl md:rounded-[1.5rem] transition-all flex items-center justify-center gap-3 ${
                usage?.can_play && !isUpcomingEvent && !isEndedEvent
                  ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-100 active:scale-95"
                  : "bg-slate-200 text-slate-400 cursor-not-allowed"
              }`}
            >
              {isUpcomingEvent ? (
                <>
                  <Clock className="w-5 h-5 md:w-6 md:h-6 animate-pulse" />
                  CHƯA MỞ
                </>
              ) : isEndedEvent ? (
                <>
                  <X className="w-5 h-5 md:w-6 md:h-6" />
                  ĐÃ KẾT THÚC
                </>
              ) : usage?.can_play ? (
                <>
                  <Zap className="w-5 h-5 md:w-6 md:h-6 fill-current" />
                  BẮT ĐẦU
                </>
              ) : (
                <>
                  <Clock className="w-5 h-5 md:w-6 md:h-6" />
                  ĐÃ HẾT LƯỢT
                </>
              )}
            </button>

            {!usage?.can_play &&
              usage &&
              !isUpcomingEvent &&
              !isEndedEvent &&
              usage?.reset_at && (
                <div className="bg-rose-50 p-5 rounded-2xl border border-rose-100 animate-pulse">
                  <p className="text-rose-600 font-black text-xs md:text-sm mb-1 uppercase tracking-widest">
                    Làm mới sau
                  </p>
                  <p className="text-2xl md:text-3xl font-black text-rose-700 tabular-nums">
                    {countdown}
                  </p>
                </div>
              )}

            {usage?.can_play &&
              usage?.daily_limit > 0 &&
              !isUnlimitedAttempts && (
                <p className="text-[11px] md:text-xs font-bold text-slate-400 uppercase tracking-widest">
                  Làm mới lúc {usage.reset_time || "7:00"} sáng mỗi ngày (Giờ
                  VN)
                </p>
              )}
          </div>
        </div>

        {/* All-Mastered Celebration Modal */}
        {showMasteredModal && (
          <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 z-50 animate-in fade-in duration-300">
            <div className="max-w-md w-full bg-white rounded-[2rem] md:rounded-[2.5rem] p-6 sm:p-10 shadow-2xl border border-amber-100 text-center animate-in zoom-in-95 duration-300">
              <div
                className="w-20 h-20 md:w-24 md:h-24 rounded-3xl flex items-center justify-center mx-auto mb-5 md:mb-6 shadow-xl shadow-amber-200/50 rotate-3"
                style={{
                  background: "linear-gradient(135deg, #fbbf24, #f59e0b)",
                }}
              >
                <Crown className="w-10 h-10 md:w-12 md:h-12 text-white drop-shadow" />
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 border border-amber-200 rounded-full text-amber-700 text-[0.65rem] font-black uppercase tracking-widest mb-4">
                <Sparkles className="w-3 h-3" />
                Tinh thông hoàn toàn
              </div>
              <h3 className="text-xl md:text-2xl font-black text-slate-800 mb-3">
                Bạn đã thông thạo bộ thẻ này!
              </h3>
              <p className="text-slate-500 font-medium text-sm mb-7 leading-relaxed">
                Bạn đã học thuộc tất cả các từ trong bộ flashcard này. Bạn có
                muốn ôn lại lần nữa để củng cố thêm không?
              </p>
              <div className="flex gap-3 md:gap-4">
                <button
                  onClick={() => {
                    setShowMasteredModal(false);
                    navigate("/flashcards");
                  }}
                  className="flex-1 py-3.5 md:py-4 border-2 border-slate-200 hover:border-slate-300 text-slate-600 font-black rounded-2xl transition-all active:scale-95 text-xs uppercase tracking-wider"
                >
                  Quay lại
                </button>
                <button
                  onClick={() => {
                    setShowMasteredModal(false);
                    startChallenge(true);
                  }}
                  className="flex-1 py-3.5 md:py-4 text-white font-black rounded-2xl transition-all shadow-lg active:scale-95 text-xs uppercase tracking-wider"
                  style={{
                    background: "linear-gradient(135deg, #f59e0b, #d97706)",
                  }}
                >
                  Ôn lại
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Anonymous Play Word Limit Reached Modal */}
        {showLimitModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 z-50 animate-in fade-in duration-300">
            <div className="max-w-md w-full bg-white rounded-[2rem] md:rounded-[2.5rem] p-6 sm:p-10 shadow-2xl border border-slate-100 text-center animate-in zoom-in-95 duration-300">
              <div className="w-16 h-16 md:w-20 md:h-20 bg-indigo-50 rounded-3xl flex items-center justify-center text-indigo-600 mx-auto mb-5 shadow-lg shadow-indigo-100/50 rotate-3">
                <Brain className="w-8 h-8 md:w-10 md:h-10 animate-pulse" />
              </div>
              <h3 className="text-xl md:text-2xl font-black text-slate-800 mb-3">
                Đạt giới hạn nháp
              </h3>
              <p className="text-slate-500 font-medium text-sm mb-7 leading-relaxed">
                Bạn đã ôn tập nháp 100 từ ở chế độ khách. Vui lòng đăng nhập để
                lưu trữ thông tin học tập lâu dài và mở khóa không giới hạn từ
                vựng, hoặc xóa nháp để tiếp tục!
              </p>
              <div className="flex flex-col gap-3">
                <button
                  onClick={() => {
                    setShowLimitModal(false);
                    navigate(`/login?redirect=/flashcards/play/${id}`);
                  }}
                  className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-2xl transition-all shadow-lg shadow-indigo-100 active:scale-95 text-xs uppercase tracking-widest cursor-pointer"
                >
                  Đăng nhập ngay
                </button>
                <button
                  onClick={() => {
                    try {
                      localStorage.removeItem("anonymous_played_words");
                    } catch (e) {
                      console.error(e);
                    }
                    setShowLimitModal(false);
                  }}
                  className="w-full py-4 border-2 border-slate-200 hover:border-rose-100 hover:text-rose-600 text-slate-600 font-black rounded-2xl transition-all active:scale-95 text-xs uppercase tracking-widest bg-white cursor-pointer"
                >
                  Xóa lịch sử nháp
                </button>
              </div>
            </div>
          </div>
        )}

        {renderErrorModal()}
      </div>
    );
  }

  if (gameState === "finished") {
    const isPerfectScore =
      userResults.length > 0 && userResults.every((res) => res.isCorrect);
    const totalCards = userResults.length || set?.cards?.length || 0;
    const correctCount = userResults.filter((r) => r.isCorrect).length;
    const accuracyRate =
      totalCards > 0 ? Math.round((correctCount / totalCards) * 100) : 0;
    const canReplay =
      usage === null ||
      (usage.can_play &&
        usage.event_status !== "upcoming" &&
        usage.event_status !== "not_started" &&
        usage.event_status !== "ended");

    return (
      <div className="min-h-[100dvh] bg-slate-50 flex flex-col items-center p-4 sm:p-6 py-8 md:py-12">
        {renderToasts()}
        {renderErrorModal()}

        {/* Summary Card */}
        <div className="max-w-2xl w-full bg-white rounded-[2rem] md:rounded-[3rem] p-6 sm:p-8 md:p-12 shadow-2xl shadow-indigo-500/10 text-center border border-slate-200 mb-6 md:mb-10 overflow-hidden">
          {isPerfectScore ? (
            <div className="w-20 h-20 md:w-24 md:h-24 bg-gradient-to-tr from-amber-400 via-yellow-400 to-amber-500 rounded-full flex items-center justify-center text-white mx-auto mb-4 md:mb-6 shadow-xl shadow-amber-200">
              <Crown className="w-10 h-10 md:w-12 md:h-12 fill-current text-amber-950" />
            </div>
          ) : (
            <div className="w-16 h-16 md:w-24 md:h-24 bg-indigo-500 rounded-full flex items-center justify-center text-white mx-auto mb-4 md:mb-6 shadow-xl shadow-indigo-200">
              <Trophy className="w-8 h-8 md:w-12 md:h-12" />
            </div>
          )}

          <h2 className="text-2xl sm:text-3xl md:text-5xl font-black text-slate-800 mb-2">
            {isPerfectScore ? "Tuyệt đối 100%!" : "Hoàn thành!"}
          </h2>
          <p className="text-[10px] md:text-xs text-slate-400 font-bold uppercase tracking-widest mb-5 md:mb-8">
            {isPerfectScore
              ? "Không một lỗi sai nào!"
              : "Bạn đã vượt qua thử thách này"}
          </p>

          <div className="bg-gradient-to-br from-indigo-600 to-indigo-700 rounded-[1.5rem] md:rounded-[2.5rem] p-6 md:p-10 mb-5 md:mb-8 text-white relative overflow-hidden shadow-xl shadow-indigo-600/20">
            <div className="relative z-10">
              <div className="text-[10px] md:text-sm font-black uppercase tracking-[0.2em] mb-1 md:mb-2 text-indigo-200">
                Số câu trả lời đúng
              </div>
              <div className="text-5xl md:text-7xl font-black mb-1 md:mb-2 tabular-nums">
                {correctCount}
                <span className="text-2xl md:text-4xl font-bold text-indigo-300">
                  /{totalCards}
                </span>
              </div>
              <div className="flex items-center justify-center gap-1.5 md:gap-2 text-indigo-200 font-bold text-xs md:text-base">
                <CheckCircle2 className="w-4 h-4 md:w-5 md:h-5 text-emerald-300" />
                <span>
                  {accuracyRate}% chính xác • {isPerfectScore ? "Thành tựu Hoàn Hảo! 👑" : "Rất nỗ lực!"}
                </span>
              </div>
            </div>
            <Sparkles className="absolute top-4 right-4 w-8 h-8 md:w-12 md:h-12 text-white/10" />
            <div className="absolute -bottom-10 -left-10 w-32 h-32 md:w-40 md:h-40 bg-white/10 rounded-full blur-3xl" />
          </div>

          {/* Thành tựu đạt được trong phiên */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 mb-6 md:mb-8 animate-in slide-in-from-bottom-4 duration-500">
            {/* Chuỗi cao nhất */}
            <div className="bg-slate-50 border border-slate-100 rounded-2xl p-3 sm:p-4 flex flex-col items-center text-center">
              <Zap className="w-5 h-5 text-amber-500 fill-amber-500 mb-1" />
              <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-slate-400">
                Chuỗi cao nhất
              </span>
              <span className="text-base sm:text-lg font-black text-slate-800 mt-0.5">
                {maxStreak > 0 ? `${maxStreak}x liên tiếp` : "1x"}
              </span>
            </div>

            {/* Thành tựu hoàn hảo */}
            <div className="bg-slate-50 border border-slate-100 rounded-2xl p-3 sm:p-4 flex flex-col items-center text-center">
              {isPerfectScore ? (
                <Crown className="w-5 h-5 text-amber-500 fill-amber-500 mb-1 animate-bounce" />
              ) : (
                <Star className="w-5 h-5 text-indigo-500 fill-indigo-500 mb-1" />
              )}
              <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-slate-400">
                Thành tựu
              </span>
              <span className="text-base sm:text-lg font-black text-slate-800 mt-0.5 truncate max-w-full">
                {isPerfectScore ? "Hoàn hảo 100%" : `${accuracyRate}% đúng`}
              </span>
            </div>

            {/* Từ vựng đã ôn */}
            <div className="bg-slate-50 border border-slate-100 rounded-2xl p-3 sm:p-4 flex flex-col items-center text-center">
              <Brain className="w-5 h-5 text-indigo-500 mb-1" />
              <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-slate-400">
                Từ đã ôn tập
              </span>
              <span className="text-base sm:text-lg font-black text-slate-800 mt-0.5">
                {totalCards} từ
              </span>
            </div>

            {/* Chuỗi ngày học liên tục */}
            <div className="bg-slate-50 border border-slate-100 rounded-2xl p-3 sm:p-4 flex flex-col items-center text-center">
              <Flame className="w-5 h-5 text-orange-500 fill-orange-500 mb-1" />
              <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-slate-400">
                Ngày liên tiếp
              </span>
              <span className="text-base sm:text-lg font-black text-slate-800 mt-0.5">
                {updatedStreak || 1} ngày
              </span>
            </div>
          </div>

          <div className="flex gap-3 md:gap-4">
            <button
              onClick={() => navigate("/flashcards")}
              className="flex-1 py-3.5 md:py-4 border-2 border-slate-200 hover:border-slate-300 text-slate-600 font-black rounded-xl md:rounded-2xl transition-all text-xs sm:text-sm md:text-base active:scale-95"
            >
              DANH SÁCH
            </button>
            <button
              disabled={!canReplay}
              onClick={() => {
                setScore(0);
                setUserResults([]);
                setSessionXpGained(null);
                setNewXpTotal(null);
                setUpdatedStreak(null);
                startChallenge(false);
              }}
              className={`flex-1 py-3.5 md:py-4 font-black rounded-xl md:rounded-2xl transition-all flex items-center justify-center gap-2 text-xs sm:text-sm md:text-base ${
                canReplay
                  ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-100 active:scale-95"
                  : "bg-slate-200 text-slate-400 cursor-not-allowed"
              }`}
            >
              <RotateCcw className="w-4 h-4 md:w-5 md:h-5" />
              {canReplay ? "CHƠI LẠI" : "HẾT LƯỢT"}
            </button>
          </div>
        </div>

        {/* Automatic Session Review Section */}
        <div className="max-w-2xl w-full space-y-4 md:space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2.5">
              <History className="w-5 h-5 md:w-6 md:h-6 text-indigo-600" />
              <h3 className="text-lg md:text-2xl font-black text-slate-800">
                Xem lại kết quả
              </h3>
            </div>

            {userResults.length > 0 && (
              <div className="flex bg-white border border-slate-200 rounded-xl p-1 shadow-sm">
                <button
                  onClick={() => setShowReview(false)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                    !showReview
                      ? "bg-indigo-600 text-white"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  Theo từ vựng
                </button>
                <button
                  onClick={() => setShowReview(true)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                    showReview
                      ? "bg-indigo-600 text-white"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  Chi tiết câu
                </button>
              </div>
            )}
          </div>

          {!showReview ? (
            <div className="space-y-3 md:space-y-4">
              {(() => {
                const wordStats = userResults.reduce((acc, res) => {
                  const w = res.word;
                  if (!acc[w]) {
                    acc[w] = {
                      word: w,
                      meaning: res.meaning,
                      card: res.card,
                      correct: 0,
                      wrong: 0,
                      proficiency: res.current_proficiency,
                      results: [],
                    };
                  }
                  if (res.isCorrect) acc[w].correct++;
                  else acc[w].wrong++;
                  if (res.current_proficiency !== undefined) {
                    acc[w].proficiency = res.current_proficiency;
                  }
                  acc[w].results.push(res);
                  return acc;
                }, {});

                const statsArray = Object.values(wordStats);

                if (statsArray.length === 0) {
                  return (
                    <div className="text-center py-10 text-slate-400 font-bold italic">
                      Không có kết quả nào được ghi lại trong phiên này.
                    </div>
                  );
                }

                return statsArray.map((stat, idx) => (
                  <div
                    key={idx}
                    className={`p-4 sm:p-6 rounded-2xl md:rounded-3xl border-2 bg-white shadow-sm transition-all ${stat.wrong === 0 ? "border-emerald-100" : stat.correct === 0 ? "border-rose-100" : "border-amber-100"}`}
                  >
                    <div className="flex items-start justify-between gap-3 mb-3 md:mb-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-[10px] font-black text-slate-300 uppercase tracking-widest">
                            Từ vựng
                          </span>
                          <button
                            type="button"
                            onClick={() => playCardAudio(stat.card)}
                            className="p-1 rounded-lg hover:bg-indigo-50 text-indigo-600 active:scale-95 transition-all"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <h4 className="text-lg md:text-xl font-black text-slate-800 leading-tight break-words flex items-center gap-1.5 flex-wrap">
                          <span>{stat.word}</span>
                          {(stat.card?.is_validated || stat.card?.validation_status === "verified") && (
                            <CheckCircle2
                              className="w-4 h-4 text-emerald-500 shrink-0 inline-block"
                              title="Từ đã xác thực"
                            />
                          )}
                        </h4>
                        <p className="text-xs md:text-sm font-bold text-slate-500 mt-0.5">
                          {stat.meaning}
                        </p>
                        <div className="mt-2">
                          <button
                            type="button"
                            disabled={stat.is_invalidated}
                            onClick={() => handleMarkInvalidReview(stat.word, stat.card?.sense_id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-lg text-[10px] font-bold border border-amber-200 transition-all active:scale-95 disabled:opacity-40"
                            title="Báo lỗi từ không hợp lệ"
                          >
                            <AlertTriangle className="w-3 h-3 text-amber-600" />
                            <span>{stat.is_invalidated ? "Đã loại bỏ" : "Báo lỗi"}</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex gap-1.5 md:gap-2 shrink-0">
                        <div className="flex flex-col items-center px-2.5 md:px-3 py-1 bg-emerald-50 rounded-xl border border-emerald-100">
                          <span className="text-[8px] font-black text-emerald-600 uppercase">
                            Đúng
                          </span>
                          <span className="text-xs md:text-sm font-black text-emerald-700">
                            {stat.correct}
                          </span>
                        </div>
                        <div className="flex flex-col items-center px-2.5 md:px-3 py-1 bg-rose-50 rounded-xl border border-rose-100">
                          <span className="text-[8px] font-black text-rose-600 uppercase">
                            Sai
                          </span>
                          <span className="text-xs md:text-sm font-black text-rose-700">
                            {stat.wrong}
                          </span>
                        </div>
                      </div>
                    </div>

                    {stat.proficiency !== undefined &&
                      stat.proficiency !== null && (
                        <div className="pt-3 border-t border-slate-50">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                              Độ thông thạo
                            </span>
                            <span className="text-xs font-black text-indigo-600">
                              {stat.proficiency}
                            </span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-indigo-400 to-indigo-600 transition-all duration-1000"
                              style={{
                                width: `${Math.max(0, Math.min(100, ((stat.proficiency + 10) / 30) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                      )}
                  </div>
                ));
              })()}
            </div>
          ) : (
            <div className="space-y-3 md:space-y-4">
              {userResults.map((res, idx) => (
                <div
                  key={idx}
                  className={`p-4 sm:p-6 rounded-2xl md:rounded-3xl border-2 bg-white shadow-sm ${
                    res.isCorrect ? "border-emerald-100" : "border-rose-100"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-500 rounded text-[9px] font-black uppercase">
                          #{idx + 1} • {res.taskType}
                        </span>
                        <button
                          type="button"
                          onClick={() => playCardAudio(res.card)}
                          className="p-1 rounded-lg hover:bg-indigo-50 text-indigo-500 active:scale-95 transition-all"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <h4 className="text-base md:text-lg font-black text-slate-800 leading-tight break-words">
                        {res.card.word}{" "}
                        <span className="text-slate-400 font-semibold text-sm">
                          — {res.card.meaning}
                        </span>
                      </h4>
                    </div>
                    <div
                      className={`shrink-0 w-7 h-7 md:w-8 md:h-8 rounded-full flex items-center justify-center ${
                        res.isCorrect
                          ? "bg-emerald-500 text-white"
                          : "bg-rose-500 text-white"
                      }`}
                    >
                      {res.isCorrect ? (
                        <Check className="w-4 h-4 md:w-5 md:h-5" />
                      ) : (
                        <X className="w-4 h-4 md:w-5 md:h-5" />
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                    <div>
                      <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                        Câu trả lời của bạn
                      </span>
                      <p
                        className={`text-sm md:text-base font-black mt-0.5 break-words ${
                          res.isCorrect ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        {res.userAnswer || (
                          <span className="italic opacity-50">Hết giờ</span>
                        )}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                        Đáp án đúng
                      </span>
                      <p className="text-sm md:text-base font-black text-slate-800 mt-0.5 break-words">
                        {res.targetAnswer}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const card = set?.cards?.[currentCardIdx];

  if (!card && (gameState === "playing" || gameState === "feedback")) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center">
          <div className="w-20 h-20 bg-rose-100 rounded-3xl flex items-center justify-center text-rose-500 mx-auto mb-6">
            <AlertCircle className="w-10 h-10" />
          </div>
          <h2 className="text-2xl font-black text-slate-800 mb-2">
            Không tìm thấy thẻ
          </h2>
          <p className="text-slate-500 font-medium mb-8">
            Dữ liệu thẻ vựng không hợp lệ hoặc bộ thẻ đang trống.
          </p>
          <button
            onClick={() => navigate("/flashcards")}
            className="px-8 py-4 bg-indigo-600 text-white font-black rounded-2xl shadow-lg hover:bg-indigo-700 transition-all font-sans"
          >
            QUAY LẠI
          </button>
        </div>
      </div>
    );
  }

  const wordLower = (card?.word || "").toLowerCase().trim();
  const meaningLower = (card?.meaning || "").toLowerCase().trim();

  const getBackendFallbackQuestion = () => {
    const customQuestion = card?.question?.trim();
    const customQuestionLower = (customQuestion || "").toLowerCase();
    const hasCustomQuestion =
      customQuestion &&
      customQuestionLower !== wordLower &&
      customQuestionLower !== meaningLower;
    const hasChoiceSafeQuestion =
      hasCustomQuestion &&
      !customQuestionLower.includes(`'${wordLower}'`) &&
      !customQuestionLower.includes(`"${wordLower}"`);
    const hasFillSafeQuestion =
      hasCustomQuestion && !customQuestionLower.includes(wordLower);

    if (activeTaskType === "choice" && card?.context?.trim())
      return `Trong câu ví dụ, từ "${card.word}" có nghĩa nào phù hợp nhất?`;
    if (activeTaskType === "choice" && hasChoiceSafeQuestion)
      return customQuestion;
    if (activeTaskType === "choice")
      return `Nghĩa của từ "${card?.word || "..."}" là gì?`;
    if (activeTaskType === "fill" && hasFillSafeQuestion) return customQuestion;
    if (activeTaskType === "fill")
      return `Viết từ tiếng Anh có nghĩa là: "${card?.meaning || "..."}"`;
    if (activeTaskType === "complete")
      return `Hoàn thành từ có nghĩa là: "${card?.meaning || "..."}"`;
    if (activeTaskType === "listen_choice")
      return "Nghe từ tiếng Anh và chọn nghĩa tiếng Việt đúng";
    if (activeTaskType === "listen_write")
      return `Nghe và viết lại từ tiếng Anh${card?.meaning ? ` (Nghĩa: "${card.meaning}")` : ""}`;
    if (activeTaskType === "def_choice")
      return `Cho định nghĩa, chọn từ tiếng Anh phù hợp`;
    if (activeTaskType === "def_write")
      return `Cho định nghĩa, viết từ tiếng Anh tương ứng${card?.meaning ? ` (Nghĩa: "${card.meaning}")` : ""}`;
    if (activeTaskType === "context_def_vi")
      return `Viết định nghĩa tiếng Việt của từ "${card?.word}"`;
    if (activeTaskType === "context_def_en")
      return `Viết định nghĩa tiếng Anh của từ "${card?.word}"`;
    return `Hoàn thành từ có nghĩa là: "${card?.meaning || "..."}"`;
  };

  const isWriteOrComplete =
    activeTaskType === "complete" ||
    activeTaskType === "fill" ||
    activeTaskType === "listen_write" ||
    activeTaskType === "def_write";
  const hasMeaningInQuestion =
    card?.meaning &&
    card?.question_text &&
    card.question_text.includes(card.meaning);
  const taskQuestion =
    activeTaskType === card?.selected_task_type &&
    card?.question_text?.trim() &&
    (!isWriteOrComplete || hasMeaningInQuestion)
      ? card.question_text.trim()
      : getBackendFallbackQuestion();

  const feedbackTargetAnswer =
    userResults[userResults.length - 1]?.targetAnswer ||
    (() => {
      if (activeTaskType === "choice" || activeTaskType === "listen_choice")
        return (
          (cardOptions.length > 0
            ? cardOptions
            : card.tasks?.[activeTaskType]?.options ||
              card.tasks?.choice?.options
          )?.find((o) => o.is_correct)?.text || card.meaning
        );
      if (activeTaskType === "def_choice")
        return (
          (cardOptions.length > 0
            ? cardOptions
            : card.tasks?.def_choice?.options
          )?.find((o) => o.is_correct)?.text || card.word
        );
      if (
        activeTaskType === "fill" ||
        activeTaskType === "listen_write" ||
        activeTaskType === "def_write"
      )
        return card.tasks?.[activeTaskType]?.answers?.[0] || card.word;
      if (activeTaskType === "complete")
        return (
          card.tasks?.complete?.patterns?.[activePatternIdx]?.blanks?.join(
            "",
          ) || card.word
        );
      if (activeTaskType === "context_def_en")
        return card.definition_en || card.meaning;
      return card.meaning || card.word;
    })();

  return (
    <div className="min-h-[100dvh] md:h-[100dvh] md:overflow-hidden bg-slate-50 flex flex-col font-sans selection:bg-indigo-100">
      {/* Screen Border Flashing Overlay for high streaks (x5+) */}
      {gameState === "playing" &&
        streak >= 5 &&
        (() => {
          const initialTimer = card?.timer || 15;
          const ratio = timeLeft / initialTimer;
          const pulseDuration = Math.max(0.18, ratio * 1.4);
          const blurDepth = Math.round(90 + (1 - ratio) * 110);
          const spreadDepth = Math.round(25 + (1 - ratio) * 35);
          const redVal = Math.round(99 + (1 - ratio) * 140);
          const greenVal = Math.round(102 - (1 - ratio) * 50);
          const blueVal = Math.round(241 - (1 - ratio) * 190);

          return (
            <>
              <style>{`
              @keyframes dynamicBorderPulse {
                0% { opacity: 0.15; }
                100% { opacity: 0.95; }
              }
              @keyframes heartbeat {
                0% { transform: scale(1); }
                50% { transform: scale(1.15); }
                100% { transform: scale(1); }
              }
            `}</style>
              <div
                className="fixed inset-0 pointer-events-none z-50 transition-all duration-300"
                style={{
                  boxShadow: `inset 0 0 ${blurDepth}px ${spreadDepth}px rgba(${redVal}, ${greenVal}, ${blueVal}, 0.45)`,
                  animation: `dynamicBorderPulse ${pulseDuration}s infinite alternate ease-in-out`,
                }}
              />
            </>
          );
        })()}

      {/* HUD Header */}
      <div className="sticky top-0 bg-white/95 backdrop-blur-md px-3 sm:px-5 md:px-8 py-2.5 md:py-4 border-b border-slate-200 flex items-center justify-between gap-2 z-20 transition-all">
        <div className="flex items-center gap-2.5 sm:gap-4 md:gap-8 min-w-0">
          <button
            onClick={() => setShowExitModal(true)}
            aria-label="Thoát"
            className="p-1 -ml-1 text-slate-400 hover:text-slate-700 transition-colors shrink-0"
          >
            <X className="w-6 h-6 md:w-7 md:h-7" />
          </button>
          <div className="flex flex-col shrink-0">
            <span className="text-[8px] md:text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mb-0.5">
              Tiến trình
            </span>
            <div className="flex items-baseline gap-1">
              <span className="text-sm md:text-lg font-black text-slate-800 tabular-nums">
                {currentCardIdx + 1}
              </span>
              <span className="text-slate-300 font-bold text-xs">/</span>
              <span className="text-slate-400 font-bold text-xs md:text-base tabular-nums">
                {set?.cards?.length || 0}
              </span>
            </div>
          </div>
          <div className="w-16 sm:w-28 md:w-48 h-1.5 md:h-2 bg-slate-100 rounded-full overflow-hidden hidden xs:block sm:block">
            <div
              className="h-full bg-indigo-600 transition-all duration-500"
              style={{
                width: `${((currentCardIdx + 1) / Math.max(1, set?.cards?.length || 0)) * 100}%`,
              }}
            />
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-4 md:gap-6 shrink-0">
          {hasSpeechSupport && (
            <button
              onClick={toggleAudioMode}
              className={`p-2 rounded-xl border transition-all flex items-center justify-center gap-1.5 ${
                audioModeEnabled
                  ? "bg-indigo-50 border-indigo-200 text-indigo-600 hover:bg-indigo-100"
                  : "bg-slate-50 border-slate-200 text-slate-400 hover:bg-slate-100"
              }`}
              title={
                audioModeEnabled
                  ? "Tắt chế độ Audio (Listening)"
                  : "Bật chế độ Audio (Listening)"
              }
            >
              {audioModeEnabled ? (
                <Volume2 className="w-4 h-4 animate-pulse" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
              <span className="text-[10px] font-black uppercase tracking-widest hidden md:inline">
                {audioModeEnabled ? "Audio: ON" : "Audio: OFF"}
              </span>
            </button>
          )}

          {streak > 0 && (
            <div
              className={`flex items-center gap-1 md:gap-2 px-2 sm:px-3 py-1 md:py-1.5 rounded-xl md:rounded-2xl shadow-md transition-all duration-300 animate-in zoom-in-95 ${
                streak >= 5
                  ? "bg-gradient-to-r from-indigo-500 via-purple-500 to-rose-500 text-white shadow-purple-500/30 animate-pulse border border-white/20"
                  : "bg-gradient-to-r from-amber-500 to-rose-500 text-white shadow-rose-500/20"
              }`}
            >
              <Zap
                className={`${streak >= 5 ? "w-3 h-3 md:w-4 md:h-4 animate-spin" : "w-3 h-3 md:w-4 md:h-4 animate-pulse"} fill-current text-white`}
              />
              <div className="flex flex-col">
                <span className="text-[6px] md:text-[8px] font-black uppercase tracking-[0.12em] leading-none hidden sm:block">
                  {streak >= 5 ? "GODLIKE" : "STREAK"}
                </span>
                <span className="text-[11px] md:text-sm font-black leading-none tabular-nums">
                  {streak}x
                </span>
              </div>
            </div>
          )}

          <div className="flex flex-col items-end">
            <span className="text-[8px] md:text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mb-0.5">
              Đúng
            </span>
            <div className="flex items-center gap-1 text-emerald-600">
              <CheckCircle2 className="w-3.5 h-3.5 md:w-5 md:h-5" />
              <span className="text-sm md:text-xl font-black tabular-nums leading-none">
                {userResults.filter((r) => r.isCorrect).length}
              </span>
            </div>
          </div>

          <div
            className={`flex flex-col items-center w-12 sm:w-14 md:w-20 py-1 rounded-xl md:rounded-2xl border-2 transition-colors ${timeLeft < 5 ? "bg-rose-50 border-rose-200 text-rose-500" : "bg-slate-50 border-slate-100 text-slate-700"}`}
          >
            <Clock
              className={`w-3 h-3 md:w-4 md:h-4 ${timeLeft < 5 ? "animate-[heartbeat_0.6s_infinite] text-rose-600" : ""}`}
            />
            <span className="text-xs md:text-base font-black tabular-nums leading-tight">
              {timeLeft}s
            </span>
          </div>
        </div>
      </div>

      {/* Mobile Slim Progress Bar */}
      <div className="w-full h-1 bg-slate-200 sm:hidden">
        <div
          className="h-full bg-indigo-600 transition-all duration-500"
          style={{
            width: `${((currentCardIdx + 1) / Math.max(1, set?.cards?.length || 0)) * 100}%`,
          }}
        />
      </div>

      {/* Main Arena */}
      <div className="flex-1 overflow-y-auto flex flex-col items-center py-4 sm:py-6 md:py-10 px-3 sm:px-5 md:px-6 relative">
        <div className="max-w-3xl w-full flex flex-col my-auto">
          {/* Card Frame */}
          <div className="bg-white rounded-[1.75rem] md:rounded-[3rem] p-4 sm:p-6 md:p-10 shadow-xl shadow-indigo-500/5 border border-slate-200 relative animate-in fade-in zoom-in-95 duration-500 overflow-hidden flex flex-col">
            {/* Top-right: Difficulty + Audio Mode (gọn, không lẫn trạng thái) */}
            <div className="md:absolute top-6 right-7 flex items-center justify-center md:justify-end gap-2 mb-3 md:mb-0">
              {isAudioMode && (
                <div className="flex items-center gap-1 px-2.5 py-1 bg-purple-50 text-purple-600 rounded-full text-[10px] font-black uppercase tracking-widest border border-purple-100 animate-in zoom-in-95">
                  <Volume2 className="w-3 h-3 animate-pulse" />
                  AUDIO
                </div>
              )}
              <div className="flex items-center gap-1.5 px-3 py-1 bg-slate-50 rounded-full text-[10px] font-black text-slate-400 uppercase tracking-widest border border-slate-100">
                <AlertCircle className="w-3 h-3 md:w-3.5 md:h-3.5" />
                {card?.difficulty || "Medium"}
              </div>
            </div>

            {/* Content */}
            <div className="space-y-5 md:space-y-9">
              <div className="text-center space-y-2 md:space-y-3">
                <p className="text-indigo-600 font-black text-[10px] md:text-xs uppercase tracking-[0.25em] opacity-60">
                  Challenge #{currentCardIdx + 1}
                </p>
                <h3 className="text-xl sm:text-2xl md:text-3xl font-black text-slate-800 leading-snug break-words px-1">
                  {isAudioMode && !wordRevealed && gameState !== "feedback" ? (
                    <span className="inline-flex items-center justify-center gap-2 text-indigo-600">
                      <Volume2 className="w-5 h-5 md:w-6 md:h-6 animate-pulse shrink-0" />
                      <span>
                        {activeTaskType === "choice"
                          ? "Nghe từ và chọn nghĩa đúng"
                          : "Nghe từ và điền từ tiếng Anh"}
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center justify-center gap-2 flex-wrap">
                      <span>{taskQuestion}</span>
                      {(card?.is_validated || card?.validation_status === "verified") && (
                        <CheckCircle2
                          className="w-4 h-4 md:w-5 md:h-5 text-emerald-500 shrink-0 inline-block align-middle"
                          title="Từ đã xác thực"
                        />
                      )}
                    </span>
                  )}
                </h3>

                {activeTaskType === "choice" && card?.context?.trim() && (
                  <blockquote className="mx-auto max-w-2xl rounded-2xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 md:px-5 md:py-4 text-left text-sm md:text-base font-semibold leading-relaxed text-slate-700">
                    {isAudioMode && !wordRevealed && gameState !== "feedback"
                      ? maskWordInContext(card.context, card.word)
                      : card.context}
                  </blockquote>
                )}

                {isAudioMode && (
                  <p className="text-[11px] md:text-xs font-semibold text-slate-500 bg-slate-50 border border-slate-100 rounded-xl px-3.5 py-1.5 w-fit mx-auto animate-in fade-in">
                    Nghe phát âm và trả lời theo yêu cầu ở trên.
                  </p>
                )}

                {/* Hint của câu nếu có */}
                {card?.hint && (
                  <div className="flex justify-center pt-1">
                    {showHint ? (
                      <div className="px-4 py-2 bg-indigo-50 border border-indigo-100 rounded-xl flex items-center gap-2.5 animate-in fade-in slide-in-from-bottom-2 duration-300 max-w-md text-left">
                        <HelpCircle className="w-4 h-4 text-indigo-400 shrink-0" />
                        <span className="text-xs md:text-sm font-bold text-slate-700 leading-snug">
                          {card.hint}
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowHint(true);
                        }}
                        className="group flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-white border border-slate-200 hover:border-indigo-200 rounded-xl transition-all duration-300"
                      >
                        <HelpCircle className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-500 transition-colors" />
                        <span className="text-[10px] font-black text-slate-500 group-hover:text-indigo-600 uppercase tracking-widest">
                          Cần gợi ý
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {isAudioMode && gameState === "playing" && (
                  <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        getAudioContext();
                        playCardAudio(card);
                      }}
                      className="flex items-center gap-2 px-4 py-2 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl text-indigo-600 font-bold transition-all shadow-sm active:scale-95 text-xs md:text-sm"
                    >
                      <Volume2 className="w-4 h-4 animate-pulse" />
                      Nghe lại
                    </button>

                    {!wordRevealed && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setWordRevealed(true);
                        }}
                        className="flex items-center gap-2 px-4 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-slate-600 font-bold transition-all shadow-sm active:scale-95 text-xs md:text-sm"
                      >
                        👁 Xem từ ẩn
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Interaction Layer */}
              <div className="space-y-5 relative">
                {/* Choice Interaction */}
                {activeTaskType === "choice" && (
                  <div className="space-y-3 md:space-y-4">
                    <div className="flex items-center justify-between px-1 sm:px-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                          Tiến độ
                        </span>
                        <span className="text-xs md:text-sm font-black text-indigo-600">
                          {correctSelected.length} /{" "}
                          {(cardOptions || []).filter((o) => o.is_correct)
                            .length || 1}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                          Còn lại
                        </span>
                        <span
                          className={`text-xs md:text-sm font-black ${attemptsLeft === 1 ? "text-rose-500 animate-pulse" : "text-slate-600"}`}
                        >
                          {attemptsLeft} lượt
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                      {(cardOptions.length > 0
                        ? cardOptions
                        : card.tasks?.choice?.options || []
                      ).map((opt, i) => {
                        const isWrong = wrongSelected.includes(opt.text);
                        const isCorrectFound = correctSelected.includes(
                          opt.text,
                        );

                        return (
                          <button
                            key={i}
                            disabled={
                              gameState === "feedback" ||
                              isWrong ||
                              isCorrectFound
                            }
                            onClick={() => handleChoiceToggle(opt.text)}
                            className={`group p-4 sm:p-5 md:p-6 min-h-[56px] rounded-2xl md:rounded-[1.5rem] border-2 transition-all text-left relative active:scale-[0.98] pr-11 ${
                              isCorrectFound
                                ? "bg-emerald-50 border-emerald-500 text-emerald-700"
                                : isWrong
                                  ? "bg-rose-50 border-rose-200 text-rose-300 cursor-not-allowed"
                                  : "bg-white border-slate-200 hover:border-indigo-300 text-slate-700"
                            }`}
                          >
                            <span className="text-base md:text-lg font-bold leading-snug block">
                              {opt.text}
                            </span>
                            {isCorrectFound && (
                              <CheckCircle2 className="absolute top-1/2 -translate-y-1/2 right-4 w-5 h-5 text-emerald-500" />
                            )}
                            {isWrong && (
                              <X className="absolute top-1/2 -translate-y-1/2 right-4 w-5 h-5 text-rose-300" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Fill-in Interaction */}
                {activeTaskType === "fill" && (
                  <div
                    key={`${currentCardIdx}-fill`}
                    className="relative flex flex-col items-center gap-3 md:gap-5"
                  >
                    <div className="w-full flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {card?.meaning && (
                          <div className="flex items-center gap-1.5 px-3 py-1 bg-indigo-50 rounded-full border border-indigo-100">
                            <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                              Nghĩa:
                            </span>
                            <span className="text-xs font-bold text-slate-800">
                              {card.meaning}
                            </span>
                          </div>
                        )}
                        {dynamicHint && (
                          <div className="flex items-center gap-1.5 px-3 py-1 bg-purple-50 rounded-full border border-purple-100 animate-in fade-in slide-in-from-left-2 transition-all">
                            <Sparkles className="w-3 h-3 text-purple-400" />
                            <span className="text-[9px] font-black text-purple-600 uppercase tracking-widest">
                              {dynamicHint}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 px-3 py-1 bg-slate-50 rounded-full border border-slate-100 ml-auto">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                          LẦN THỬ
                        </span>
                        <span className="text-xs md:text-sm font-black text-slate-600">
                          {attemptsLeft}
                        </span>
                      </div>
                    </div>

                    <input
                      id="fill-input"
                      autoFocus
                      disabled={gameState === "feedback"}
                      type="text"
                      enterKeyHint="done"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck="false"
                      placeholder={
                        isAudioMode
                          ? "Nhập từ bạn vừa nghe..."
                          : "Nhập đáp án tại đây..."
                      }
                      className={`w-full p-4 sm:p-5 md:p-7 bg-slate-50 rounded-2xl md:rounded-[2rem] text-xl sm:text-2xl md:text-4xl font-black text-center outline-none border-2 transition-all ${
                        gameState === "feedback"
                          ? isCorrect
                            ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                            : "border-rose-500 bg-rose-50 text-rose-700"
                          : isCorrect === false
                            ? "border-rose-500 bg-rose-50 animate-pulse"
                            : "border-slate-200 focus:border-indigo-600 focus:bg-white text-slate-800"
                      }`}
                      value={userAnswer || ""}
                      onChange={(e) => setUserAnswer(e.target.value)}
                      onKeyDown={(e) =>
                        e.key === "Enter" && handleCheckAnswer()
                      }
                    />
                  </div>
                )}

                {/* Completion Interaction - Responsive OTP Style */}
                {activeTaskType === "complete" && (
                  <div
                    key={`${currentCardIdx}-complete`}
                    className="relative flex flex-col items-center gap-3 md:gap-5"
                  >
                    <div className="w-full flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {card?.meaning && (
                          <div className="flex items-center gap-1.5 px-3 py-1 bg-indigo-50 rounded-full border border-indigo-100">
                            <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">
                              Nghĩa:
                            </span>
                            <span className="text-xs font-bold text-slate-800">
                              {card.meaning}
                            </span>
                          </div>
                        )}
                        {dynamicHint && (
                          <div className="flex items-center gap-1.5 px-3 py-1 bg-purple-50 rounded-full border border-purple-100 animate-in fade-in slide-in-from-left-2 transition-all">
                            <Sparkles className="w-3 h-3 text-purple-400" />
                            <span className="text-[9px] font-black text-purple-600 uppercase tracking-widest">
                              {dynamicHint}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 px-3 py-1 bg-slate-50 rounded-full border border-slate-100 ml-auto">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                          LẦN THỬ
                        </span>
                        <span className="text-xs md:text-sm font-black text-slate-600">
                          {attemptsLeft}
                        </span>
                      </div>
                    </div>

                    <div className="w-full overflow-x-auto py-1">
                      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-3 md:gap-x-4 text-xl md:text-3xl font-black text-slate-300 mx-auto">
                        {(() => {
                          const pattern =
                            card.tasks?.complete?.patterns?.[activePatternIdx];
                          if (!pattern?.display_text) return null;

                          const wordSegments = pattern.display_text.split(" ");
                          const globalTotalBlanks = (
                            pattern.display_text.match(/_/g) || []
                          ).length;
                          let globalBlankIdx = 0;
                          let charBoxIdx = 0;

                          return wordSegments.map((segment, segIdx) => {
                            const segParts = segment.split("_");
                            const segBlanksCount = segParts.length - 1;
                            const segStartBlankIdx = globalBlankIdx;
                            globalBlankIdx += segBlanksCount;

                            return (
                              <div
                                key={segIdx}
                                className="flex items-center flex-nowrap shrink-0"
                              >
                                {segParts.map((part, i) => (
                                  <div
                                    key={i}
                                    className="flex items-center flex-nowrap"
                                  >
                                    {Array.from(part).map((char, charIdx) => (
                                      <div
                                        key={charIdx}
                                        className="w-7 h-10 sm:w-9 sm:h-12 md:w-12 md:h-14 flex items-center justify-center bg-white border-2 md:border-4 border-slate-100 rounded-xl md:rounded-2xl shadow-sm text-lg sm:text-xl md:text-2xl font-black text-slate-800 mx-[1.5px] md:mx-0.5 shrink-0"
                                      >
                                        {char}
                                      </div>
                                    ))}

                                    {i < segParts.length - 1 &&
                                      (() => {
                                        const blankDataIdx =
                                          segStartBlankIdx + i;
                                        const blanksToRender =
                                          globalTotalBlanks === 1 &&
                                          pattern.blanks.length > 1
                                            ? pattern.blanks
                                            : [
                                                pattern.blanks[blankDataIdx] ||
                                                  "",
                                              ];

                                        return (
                                          <div
                                            key={`blanks-${segIdx}-${i}`}
                                            className="flex gap-1 shrink-0 mx-0.5"
                                          >
                                            {blanksToRender.flatMap(
                                              (blk, bIdxInGroup) =>
                                                Array.from({
                                                  length: blk.length || 1,
                                                }).map((_, subIdx) => {
                                                  const currentIdx = charBoxIdx;
                                                  charBoxIdx++;
                                                  const ansArr = Array.isArray(
                                                    userAnswer,
                                                  )
                                                    ? userAnswer
                                                    : [];
                                                  return (
                                                    <input
                                                      key={`${bIdxInGroup}-${subIdx}`}
                                                      id={`complete-input-${currentIdx}`}
                                                      autoFocus={
                                                        currentIdx === 0
                                                      }
                                                      disabled={
                                                        gameState === "feedback"
                                                      }
                                                      type="text"
                                                      enterKeyHint="next"
                                                      maxLength={1}
                                                      spellCheck={false}
                                                      autoComplete="off"
                                                      autoCorrect="off"
                                                      autoCapitalize="off"
                                                      value={
                                                        ansArr[currentIdx] || ""
                                                      }
                                                      onChange={(e) => {
                                                        const raw =
                                                          e.target.value;
                                                        const val = raw
                                                          ? raw.slice(-1)
                                                          : "";
                                                        const newAns = [
                                                          ...ansArr,
                                                        ];
                                                        newAns[currentIdx] =
                                                          val;
                                                        setUserAnswer(newAns);
                                                        if (
                                                          val &&
                                                          currentIdx <
                                                            ansArr.length - 1
                                                        ) {
                                                          document
                                                            .getElementById(
                                                              `complete-input-${currentIdx + 1}`,
                                                            )
                                                            ?.focus();
                                                        }
                                                      }}
                                                      onKeyDown={(e) => {
                                                        if (
                                                          e.key ===
                                                            "Backspace" &&
                                                          !ansArr[currentIdx] &&
                                                          currentIdx > 0
                                                        ) {
                                                          document
                                                            .getElementById(
                                                              `complete-input-${currentIdx - 1}`,
                                                            )
                                                            ?.focus();
                                                        } else if (
                                                          e.key === "Enter"
                                                        ) {
                                                          handleCheckAnswer();
                                                        }
                                                      }}
                                                      className={`w-8 h-10 sm:w-9 sm:h-12 md:w-12 md:h-14 bg-slate-50 border-2 md:border-4 rounded-xl md:rounded-2xl text-lg sm:text-xl md:text-2xl font-black text-center outline-none transition-all shrink-0 ${
                                                        gameState === "feedback"
                                                          ? isCorrect
                                                            ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                                                            : "border-rose-500 bg-rose-50 text-rose-700"
                                                          : isCorrect === false
                                                            ? "border-rose-500 bg-rose-50 animate-pulse"
                                                            : "border-slate-200 focus:border-indigo-600 focus:bg-white text-slate-800"
                                                      }`}
                                                      placeholder=""
                                                    />
                                                  );
                                                }),
                                            )}
                                          </div>
                                        );
                                      })()}
                                  </div>
                                ))}
                              </div>
                            );
                          });
                        })()}
                      </div>
                    </div>
                  </div>
                )}

                {/* Listen Choice / Def Choice */}
                {(activeTaskType === "listen_choice" ||
                  activeTaskType === "def_choice") &&
                  (() => {
                    const taskKey =
                      activeTaskType === "listen_choice"
                        ? "listen_choice"
                        : "def_choice";
                    const taskData =
                      card.tasks?.[taskKey] || card.tasks?.choice;
                    if (!taskData && cardOptions.length === 0) return null;
                    const renderOptions =
                      cardOptions.length > 0
                        ? cardOptions
                        : taskData?.options || [];
                    return (
                      <div className="space-y-3 md:space-y-4">
                        {activeTaskType === "listen_choice" && (
                          <div className="flex justify-center gap-3 mb-1">
                            <button
                              type="button"
                              onClick={() => {
                                getAudioContext();
                                playCardAudio(card);
                              }}
                              className="flex items-center gap-2 px-5 py-2.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl text-indigo-600 font-bold transition-all shadow-sm active:scale-95 text-sm"
                            >
                              <Volume2 className="w-4 h-4 animate-pulse" />
                              Nghe từ
                            </button>
                          </div>
                        )}
                        {activeTaskType === "def_choice" &&
                          (card.definition_en || card.definition_vi) && (
                            <blockquote className="mx-auto max-w-2xl rounded-2xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 md:px-5 md:py-4 text-left text-sm md:text-base font-semibold leading-relaxed text-slate-700">
                              <span className="text-[10px] font-black text-indigo-400 uppercase tracking-widest block mb-1">
                                Định nghĩa
                              </span>
                              <span>{card.definition_en || card.definition_vi}</span>
                              {card.definition_en &&
                                card.definition_vi &&
                                card.definition_vi !== card.definition_en && (
                                  <span className="block mt-1.5 pt-1.5 border-t border-indigo-100/80 text-xs md:text-sm font-medium text-indigo-700">
                                    {card.definition_vi}
                                  </span>
                                )}
                            </blockquote>
                          )}

                        <div className="flex items-center justify-between px-1 sm:px-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                              Tiến độ
                            </span>
                            <span className="text-xs md:text-sm font-black text-indigo-600">
                              {correctSelected.length} /{" "}
                              {(renderOptions || []).filter((o) => o.is_correct)
                                .length || 1}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                              Còn lại
                            </span>
                            <span
                              className={`text-xs md:text-sm font-black ${attemptsLeft === 1 ? "text-rose-500 animate-pulse" : "text-slate-600"}`}
                            >
                              {attemptsLeft} lượt
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-4">
                          {renderOptions.map((opt, i) => {
                            const isWrong = wrongSelected.includes(opt.text);
                            const isCorrectFound = correctSelected.includes(
                              opt.text,
                            );
                            return (
                              <button
                                key={i}
                                disabled={
                                  gameState === "feedback" ||
                                  isWrong ||
                                  isCorrectFound
                                }
                                onClick={() => handleChoiceToggle(opt.text)}
                                className={`group p-4 sm:p-5 md:p-6 min-h-[56px] rounded-2xl md:rounded-[1.5rem] border-2 transition-all text-left relative active:scale-[0.98] pr-11 ${
                                  isCorrectFound
                                    ? "bg-emerald-50 border-emerald-500 text-emerald-700"
                                    : isWrong
                                      ? "bg-rose-50 border-rose-200 text-rose-300 cursor-not-allowed"
                                      : "bg-white border-slate-200 hover:border-indigo-300 text-slate-700"
                                }`}
                              >
                                <span className="text-base md:text-lg font-bold leading-snug block">
                                  {opt.text}
                                </span>
                                {isCorrectFound && (
                                  <CheckCircle2 className="absolute top-1/2 -translate-y-1/2 right-4 w-5 h-5 text-emerald-500" />
                                )}
                                {isWrong && (
                                  <X className="absolute top-1/2 -translate-y-1/2 right-4 w-5 h-5 text-rose-300" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                {/* Listen Write / Def Write / Context Def */}
                {(activeTaskType === "listen_write" ||
                  activeTaskType === "def_write" ||
                  activeTaskType === "context_def_vi" ||
                  activeTaskType === "context_def_en") && (
                  <div
                    key={`${currentCardIdx}-${activeTaskType}`}
                    className="relative flex flex-col items-center gap-3 md:gap-5"
                  >
                    {activeTaskType === "listen_write" && (
                      <div className="flex justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            getAudioContext();
                            playCardAudio(card);
                          }}
                          className="flex items-center gap-2 px-5 py-2.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl text-indigo-600 font-bold transition-all shadow-sm active:scale-95 text-sm"
                        >
                          <Volume2 className="w-4 h-4 animate-pulse" />
                          Nghe từ
                        </button>
                      </div>
                    )}
                    {activeTaskType === "def_write" &&
                      (card.definition_en || card.definition_vi) && (
                        <blockquote className="w-full mx-auto max-w-2xl rounded-2xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 md:px-5 md:py-4 text-left text-sm md:text-base font-semibold leading-relaxed text-slate-700">
                          <span className="text-[10px] font-black text-indigo-400 uppercase tracking-widest block mb-1">
                            Định nghĩa
                          </span>
                          <span>{card.definition_en || card.definition_vi}</span>
                          {card.definition_en &&
                            card.definition_vi &&
                            card.definition_vi !== card.definition_en && (
                              <span className="block mt-1.5 pt-1.5 border-t border-indigo-100/80 text-xs md:text-sm font-medium text-indigo-700">
                                {card.definition_vi}
                              </span>
                            )}
                        </blockquote>
                      )}
                    {(activeTaskType === "context_def_vi" ||
                      activeTaskType === "context_def_en") &&
                      card.context?.trim() && (
                        <blockquote className="w-full mx-auto max-w-2xl rounded-2xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 md:px-5 md:py-4 text-left text-sm md:text-base font-semibold leading-relaxed text-slate-700">
                          <span className="text-[10px] font-black text-indigo-400 uppercase tracking-widest block mb-1">
                            Câu ngữ cảnh
                          </span>
                          {card.context}
                        </blockquote>
                      )}
                    <div className="w-full flex flex-wrap items-center justify-between gap-2">
                      {dynamicHint && (
                        <div className="flex items-center gap-1.5 px-3 py-1 bg-purple-50 rounded-full border border-purple-100 animate-in fade-in slide-in-from-left-2">
                          <Sparkles className="w-3 h-3 text-purple-400" />
                          <span className="text-[9px] font-black text-purple-600 uppercase tracking-widest">
                            {dynamicHint}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 px-3 py-1 bg-slate-50 rounded-full border border-slate-100 ml-auto">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                          LẦN THỬ
                        </span>
                        <span className="text-xs md:text-sm font-black text-slate-600">
                          {attemptsLeft}
                        </span>
                      </div>
                    </div>
                    <input
                      id="fill-input"
                      autoFocus
                      disabled={gameState === "feedback"}
                      type="text"
                      enterKeyHint="done"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck="false"
                      placeholder={
                        activeTaskType === "listen_write"
                          ? "Viết từ bạn vừa nghe..."
                          : activeTaskType === "def_write"
                            ? "Viết từ tiếng Anh..."
                            : activeTaskType === "context_def_en"
                              ? "Viết định nghĩa tiếng Anh..."
                              : "Viết định nghĩa tiếng Việt..."
                      }
                      className={`w-full p-4 sm:p-5 md:p-7 bg-slate-50 rounded-2xl md:rounded-[2rem] text-xl sm:text-2xl md:text-4xl font-black text-center outline-none border-2 transition-all ${
                        gameState === "feedback"
                          ? isCorrect
                            ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                            : "border-rose-500 bg-rose-50 text-rose-700"
                          : isCorrect === false
                            ? "border-rose-500 bg-rose-50 animate-pulse"
                            : "border-slate-200 focus:border-indigo-600 focus:bg-white text-slate-800"
                      }`}
                      value={userAnswer || ""}
                      onChange={(e) => setUserAnswer(e.target.value)}
                      onKeyDown={(e) =>
                        e.key === "Enter" && handleCheckAnswer()
                      }
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Nút báo lỗi ở góc dưới của mỗi thẻ (hình tam giác có chấm than) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setInvalidatingCard(card);
                setShowInvalidModal(true);
              }}
              className="absolute bottom-3 right-4 sm:bottom-4 sm:right-6 p-2 rounded-xl text-slate-400 hover:text-amber-600 hover:bg-amber-50 active:scale-95 transition-all flex items-center gap-1 group z-20 cursor-pointer"
              title="Báo lỗi từ / nghĩa không hợp lệ"
            >
              <AlertTriangle className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-slate-400 group-hover:text-amber-500 transition-colors" />
              <span className="text-[10px] font-bold text-slate-400 group-hover:text-amber-600 transition-colors hidden sm:inline">
                Báo lỗi
              </span>
            </button>

            <div className="absolute -bottom-2 -left-2 w-24 h-24 bg-indigo-50 rounded-full blur-3xl opacity-50 pointer-events-none" />
            <div className="absolute -top-2 -right-2 w-32 h-32 bg-amber-50 rounded-full blur-3xl opacity-50 pointer-events-none" />
          </div>

          {/* Action Footer */}
          <div className="mt-4 md:mt-7 flex items-center justify-between gap-3 relative z-10 pb-2">
            {card?.hint ? (
              <button
                type="button"
                onClick={() => setShowHint(true)}
                disabled={gameState === "feedback"}
                className={`flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-5 py-3 text-xs sm:text-sm font-bold rounded-xl md:rounded-2xl transition-all max-w-[50%] truncate ${
                  showHint || gameState === "feedback"
                    ? "text-indigo-600 bg-indigo-50"
                    : "text-slate-500 hover:text-indigo-600 hover:bg-white bg-transparent"
                }`}
              >
                <HelpCircle className="w-4 h-4 md:w-5 md:h-5 shrink-0" />
                <span className="truncate">
                  {showHint ? card.hint : "Cần gợi ý?"}
                </span>
              </button>
            ) : (
              <div />
            )}

            {gameState === "playing" ? (
              <button
                type="button"
                onClick={() => handleCheckAnswer()}
                className="px-6 sm:px-8 md:px-10 py-3.5 md:py-4 bg-slate-900 hover:bg-black text-white font-black text-xs sm:text-sm md:text-base rounded-xl md:rounded-2xl shadow-xl shadow-slate-900/10 flex items-center gap-2 md:gap-3 transition-all active:scale-95 shrink-0"
              >
                KIỂM TRA
                <ChevronRight className="w-4 h-4 md:w-5 md:h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNext}
                className="px-6 sm:px-8 md:px-10 py-3.5 md:py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs sm:text-sm md:text-base rounded-xl md:rounded-2xl shadow-xl shadow-indigo-200 flex items-center gap-2 md:gap-3 transition-all active:scale-95 shrink-0"
              >
                {currentCardIdx < (set?.cards?.length || 0) - 1
                  ? "TIẾP THEO"
                  : "KẾT THÚC"}
                <ArrowRight className="w-4 h-4 md:w-5 md:h-5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Floating Feedback Card */}
      {gameState === "feedback" && (
        <div className="fixed bottom-3 md:bottom-auto md:top-20 right-3 md:right-6 left-3 md:left-auto md:w-[360px] z-[70] animate-in slide-in-from-bottom-8 md:slide-in-from-right-8 fade-in zoom-in-95 duration-300">
          <div
            className={`bg-white/96 backdrop-blur-xl rounded-2xl shadow-2xl border-2 transition-all flex flex-col relative overflow-hidden max-h-[78dvh] overflow-y-auto ${isCorrect ? "border-emerald-200" : "border-rose-200"}`}
          >
            <div
              className={`flex items-center gap-3 px-4 sm:px-5 py-3.5 sm:py-4 ${isCorrect ? "bg-emerald-50/80" : "bg-rose-50/80"}`}
            >
              <div
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 text-white shadow-md ${isCorrect ? "bg-emerald-500" : "bg-rose-500"}`}
              >
                {isCorrect ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <AlertCircle className="w-5 h-5" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h4
                  className={`text-sm sm:text-base font-black leading-none ${isCorrect ? "text-emerald-700" : "text-rose-700"}`}
                >
                  {isCorrect ? "Tuyệt vời! 🎉" : "Chưa chính xác"}
                </h4>
                <p
                  className={`text-[9px] font-black uppercase tracking-widest mt-1 opacity-70 ${isCorrect ? "text-emerald-700" : "text-rose-700"}`}
                >
                  {isCorrect
                    ? streak > 1
                      ? `Chuỗi ${streak} liên tiếp! 🔥`
                      : "Chính xác!"
                    : "HÃY GHI NHỚ TỪ NÀY"}
                </p>
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3.5 sm:py-4 space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-0.5">
                    TỪ VỰNG
                  </span>
                  <h2 className="text-xl sm:text-2xl font-black text-slate-800 leading-tight truncate">
                    {card.word}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => playCardAudio(card)}
                  className="shrink-0 p-2 bg-indigo-50 hover:bg-indigo-100 rounded-xl text-indigo-500 transition-colors active:scale-95"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>

              <div>
                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">
                  Ý NGHĨA
                </span>
                <p className="text-xs sm:text-sm font-semibold text-slate-700 bg-slate-50 px-3 py-2 rounded-xl border border-slate-100 leading-snug">
                  {card.meaning}
                </p>
              </div>

              {(card.definition_en || card.definition_vi) && (
                <div>
                  <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">
                    ĐỊNH NGHĨA
                  </span>
                  {card.definition_en && (
                    <p className="text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-xl border border-slate-100 leading-snug">
                      {card.definition_en}
                    </p>
                  )}
                  {card.definition_vi && (
                    <p className="text-xs font-medium text-indigo-700 bg-indigo-50/70 px-3 py-2 rounded-xl border border-indigo-100 leading-snug mt-1.5">
                      {card.definition_vi}
                    </p>
                  )}
                </div>
              )}

              {!isCorrect && (
                <div className="px-3 py-2 bg-rose-50 rounded-xl border border-rose-100">
                  <span className="text-[9px] font-black uppercase tracking-widest text-rose-500 block mb-0.5">
                    ĐÁP ÁN ĐÚNG
                  </span>
                  <p className="text-sm sm:text-base font-black text-rose-700 break-words leading-snug">
                    {feedbackTargetAnswer}
                  </p>
                </div>
              )}

              <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-100">
                <Brain className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <p className="text-xs text-slate-500 font-medium leading-snug">
                  {isCorrect
                    ? card.feedback_correct ||
                      "Bạn đang làm rất tốt! Tiếp tục nhé."
                    : card.feedback_incorrect || "Sai lầm là mẹ thành công!"}
                </p>
              </div>
            </div>

            <div className="px-4 sm:px-5 pb-4">
              <button
                type="button"
                onClick={handleNext}
                className={`w-full py-3 sm:py-3.5 rounded-xl font-black uppercase tracking-wide text-xs sm:text-sm transition-all active:scale-95 flex items-center justify-center gap-2 shadow-md ${
                  isCorrect
                    ? "bg-emerald-500 hover:bg-emerald-600 text-white shadow-emerald-200"
                    : "bg-rose-500 hover:bg-rose-600 text-white shadow-rose-200"
                }`}
              >
                {currentCardIdx < (set?.cards?.length || 0) - 1
                  ? "Từ Tiếp Theo"
                  : "Hoàn thành"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div
              className={`absolute -bottom-16 -right-16 w-40 h-40 rounded-full blur-[80px] opacity-20 pointer-events-none ${isCorrect ? "bg-emerald-400" : "bg-rose-400"}`}
            />
          </div>
        </div>
      )}

      {/* HUD Backdrop */}
      <div className="fixed inset-0 bg-slate-50 -z-10" />

      {/* Exit Confirmation Modal */}
      {showExitModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 z-[90] animate-in fade-in duration-300">
          <div className="max-w-md w-full bg-white rounded-[2rem] md:rounded-[2.5rem] p-6 sm:p-10 shadow-2xl border border-slate-100 text-center animate-in zoom-in-95 duration-300">
            <div className="w-16 h-16 md:w-20 md:h-20 bg-rose-50 rounded-2xl md:rounded-3xl flex items-center justify-center text-rose-500 mx-auto mb-5 shadow-lg shadow-rose-100/50 rotate-3">
              <AlertCircle className="w-8 h-8 md:w-10 md:h-10 animate-pulse" />
            </div>
            <h3 className="text-xl md:text-2xl font-black text-slate-800 mb-3">
              Thoát khỏi thử thách?
            </h3>
            <p className="text-slate-500 font-medium text-sm mb-7 leading-relaxed">
              Tiến trình làm bài hiện tại sẽ bị mất và không được ghi nhận. Bạn
              có chắc chắn muốn thoát không?
            </p>
            <div className="flex gap-3 md:gap-4">
              <button
                onClick={() => setShowExitModal(false)}
                className="flex-1 py-3.5 md:py-4 border-2 border-slate-200 hover:border-slate-300 text-slate-600 font-black rounded-2xl transition-all active:scale-95 text-xs uppercase tracking-wider"
              >
                Tiếp tục học
              </button>
              <button
                onClick={() => {
                  setShowExitModal(false);
                  navigate("/flashcards");
                }}
                className="flex-1 py-3.5 md:py-4 bg-rose-500 hover:bg-rose-600 text-white font-black rounded-2xl transition-all shadow-lg shadow-rose-100 active:scale-95 text-xs uppercase tracking-wider"
              >
                Thoát
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Mark Word Invalid */}
      {showInvalidModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 z-[95] animate-in fade-in duration-300">
          <div className="max-w-md w-full bg-white rounded-[2rem] md:rounded-[2.5rem] p-6 sm:p-8 shadow-2xl border border-slate-100 text-center animate-in zoom-in-95 duration-300">
            <div className="w-16 h-16 bg-amber-50 rounded-2xl md:rounded-3xl flex items-center justify-center text-amber-500 mx-auto mb-4 shadow-lg shadow-amber-100/50">
              <AlertTriangle className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-black text-slate-800 mb-2">
              Báo từ không hợp lệ?
            </h3>
            <p className="text-slate-600 font-medium text-sm mb-2">
              Bạn có chắc chắn muốn đánh dấu từ{" "}
              <span className="text-rose-600 font-black">
                "{invalidatingCard?.word || card?.word}"
              </span>{" "}
              là không hợp lệ (sai nghĩa, lỗi ngữ pháp, vô nghĩa)?
            </p>
            <p className="text-slate-400 text-xs mb-6">
              Từ này sẽ bị loại bỏ khỏi danh sách ôn tập cá nhân và sẽ không xuất hiện trong các bài flashcard nữa.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={isMarkingInvalid}
                onClick={() => {
                  setShowInvalidModal(false);
                  setInvalidatingCard(null);
                }}
                className="flex-1 py-3.5 border-2 border-slate-200 hover:border-slate-300 text-slate-600 font-black rounded-2xl transition-all active:scale-95 text-xs uppercase tracking-wider"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={isMarkingInvalid}
                onClick={handleMarkInvalid}
                className="flex-1 py-3.5 bg-rose-600 hover:bg-rose-700 text-white font-black rounded-2xl transition-all shadow-lg shadow-rose-200 active:scale-95 text-xs uppercase tracking-wider disabled:opacity-50"
              >
                {isMarkingInvalid ? "Đang xử lý..." : "Xác nhận loại bỏ"}
              </button>
            </div>
          </div>
        </div>
      )}

      {renderErrorModal()}
      {renderToasts()}
    </div>
  );
}
