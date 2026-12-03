import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Layers,
  ChevronLeft,
  Plus,
  Trash2,
  Settings2,
  Clock,
  Trophy,
  HelpCircle,
  Type,
  CheckCircle2,
  LayoutGrid,
  AlertCircle,
  Save,
  Check,
  X,
  Globe,
  Lock,
  Search,
  Library,
  Sparkles,
  BookOpen,
  ChevronDown,
} from "lucide-react";
import axiosInstance from "@/services/axiosInstance";

const DIFFICULTY_LEVELS = [
  {
    value: "easy",
    label: "Easy",
    color: "bg-emerald-50 text-emerald-600 border-emerald-100",
  },
  {
    value: "medium",
    label: "Medium",
    color: "bg-amber-50 text-amber-600 border-amber-100",
  },
  {
    value: "hard",
    label: "Hard",
    color: "bg-rose-50 text-rose-600 border-rose-100",
  },
];

const resolveVocabMeaning = (item) =>
  (
    item?.meaning_vi ||
    item?.personal_translation ||
    item?.default_meaning ||
    item?.meaning ||
    ""
  ).trim();

const normalizeVocabList = (rawData) => {
  const list = Array.isArray(rawData)
    ? rawData
    : rawData?.items || rawData?.words || [];
  if (!Array.isArray(list)) return [];

  const seen = new Set();
  const normalized = [];
  for (const item of list) {
    const word = (item?.word || "").trim();
    const meaning_vi = resolveVocabMeaning(item);
    if (!word || !meaning_vi) continue;
    if (
      item?.validation_status === "no_meaning" ||
      item?.validation_status === "invalid" ||
      item?.has_meaning === false
    ) {
      continue;
    }
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push({
      ...item,
      id: item?.id || item?.sense_id || `vocab_${key}`,
      word,
      meaning_vi,
    });
  }
  return normalized;
};

const generateCardFromVocab = (vocabItem, allVocabs, defaultTimer = 15) => {
  const word = (vocabItem.word || "").trim();
  const meaning = resolveVocabMeaning(vocabItem) || "Undefined";
  const len = word.length;

  let difficulty = "medium";
  let timer = defaultTimer || 15;
  let points = 10;

  if (len < 5) {
    difficulty = "easy";
    points = 5;
  } else if (len > 8) {
    difficulty = "hard";
    points = 15;
  }

  // 1. Choices Distractors
  const otherMeanings = Array.from(
    new Set(
      (allVocabs || [])
        .filter((v) => (v.word || "").trim().toLowerCase() !== word.toLowerCase())
        .map((v) => resolveVocabMeaning(v))
        .filter((m) => m && m.toLowerCase() !== meaning.toLowerCase()),
    ),
  );

  // Fallback if not enough vocabs
  while (otherMeanings.length < 3) {
    otherMeanings.push("Nghĩa khác " + (otherMeanings.length + 1));
  }

  const shuffledMeanings = [...otherMeanings]
    .sort(() => 0.5 - Math.random())
    .slice(0, 3);
  const options = [
    { text: meaning, is_correct: true },
    ...shuffledMeanings.map((m) => ({ text: m, is_correct: false })),
  ].sort(() => 0.5 - Math.random());

  // 2. Complete Patterns
  const patterns = [];
  if (len >= 2) {
    for (let i = 0; i < 4; i++) {
      const targetBlankCount = Math.max(
        1,
        Math.floor(len * (Math.random() * (0.5 - 0.3) + 0.3)),
      );
      const indices = Array.from({ length: len }, (_, k) => k)
        .sort(() => 0.5 - Math.random())
        .slice(0, targetBlankCount);

      let displayText = "";
      const blanks = [];
      for (let j = 0; j < len; j++) {
        if (indices.includes(j)) {
          displayText += "_";
          blanks.push(word[j]);
        } else {
          displayText += word[j];
        }
      }
      patterns.push({ display_text: displayText, blanks });
    }
  }

  return {
    id: Math.random().toString(36).substr(2, 9),
    word,
    meaning,
    ipa: vocabItem.ipa || "",
    context: vocabItem.example_en || vocabItem.context || "",
    definition_en: vocabItem.definition_en || "",
    definition_vi: vocabItem.definition_vi || "",
    hint: vocabItem.definition_vi || vocabItem.definition_en || "",
    sense_id: vocabItem.sense_id || (vocabItem.id && !String(vocabItem.id).startsWith("sample_") ? String(vocabItem.id) : undefined),
    question: "",
    difficulty,
    timer,
    points,
    tasks: {
      choice: { enabled: true, multiple: false, options },
      fill: { enabled: true, answers: [word] },
      complete: { enabled: patterns.length > 0, patterns },
    },
  };
};

// Helper to convert UTC ISO string from DB to local datetime-local value (YYYY-MM-DDTHH:MM)
const convertUTCToLocalInput = (utcStr) => {
  if (!utcStr) return "";
  try {
    const d = new Date(utcStr);
    if (isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    const year = d.getFullYear();
    const month = pad(d.getMonth() + 1);
    const day = pad(d.getDate());
    const hours = pad(d.getHours());
    const minutes = pad(d.getMinutes());
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  } catch {
    return "";
  }
};

// Helper to convert datetime-local value (YYYY-MM-DDTHH:MM) to UTC ISO string
const convertLocalInputToUTC = (localStr) => {
  if (!localStr) return null;
  try {
    const d = new Date(localStr);
    if (isNaN(d.getTime())) return null;
    return d.toISOString();
  } catch {
    return null;
  }
};

const buildVocabEndpoint = (source, limit, offset = 0, search = "") => {
  const base =
    source === "vocab" ? "/user/words" : "/flashcards/dictionary-cache";
  const params = new URLSearchParams();
  params.set("limit", String(limit));
  params.set("offset", String(offset));
  if (search && search.trim()) {
    params.set("search", search.trim());
  }
  return `${base}?${params.toString()}`;
};

import { useNotify } from "@/hooks/useNotify";

export default function FlashcardEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const notify = useNotify();
  const [loading, setLoading] = useState(id && id !== "new");
  const [saving, setSaving] = useState(false);

  const showToast = (message, type = "info") => {
    if (type === "error") notify.error(message);
    else if (type === "success") notify.success(message);
    else notify.info(message);
  };

  const showToastRef = useRef(showToast);
  useEffect(() => {
    showToastRef.current = showToast;
  });

  const [setInfo, setSetInfo] = useState({
    title: "",
    description: "",
    is_public: false,
    set_type: "manual",
    is_dynamic: false,
    settings: {
      total_cards: 20,
      allowed_task_types: ["choice", "fill", "complete"],
      time_limit_mode: "per_card",
      per_card_timer: 15,
      total_time_limit: null,
      daily_limit: 5,
      reset_time: "07:00",
      event_start_at: null,
      event_end_at: null,
    },
    cards: [],
  });

  const [showImportModal, setShowImportModal] = useState(false);
  const [showAIModal, setShowAIModal] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiDifficulty, setAiDifficulty] = useState(["medium"]);
  const [aiCount, setAiCount] = useState(10);
  const [aiTaskTypes] = useState([
    "choice",
    "fill",
    "complete",
  ]);
  const [aiHint, setAiHint] = useState(false);

  const [customImportCount, setCustomImportCount] = useState(100);
  const [currentPage, setCurrentPage] = useState(1);
  const [expandedCardIds, setExpandedCardIds] = useState([]);
  const cardsPerPage = 20;

  const toggleCardExpand = (cardId) => {
    setExpandedCardIds((prev) =>
      prev.includes(cardId)
        ? prev.filter((id) => id !== cardId)
        : [...prev, cardId],
    );
  };
  const [vocabList, setVocabList] = useState([]);
  const [vocabLoading, setVocabLoading] = useState(false);
  const [selectedVocabIds, setSelectedVocabIds] = useState([]);
  const [importSearch, setImportSearch] = useState("");
  const [importSource, setImportSource] = useState("dict"); // 'dict' (system) or 'vocab' (personal)

  useEffect(() => {
    if (!id || id === "new") return;
    let cancelled = false;
    const loadSet = async () => {
      try {
        const { data } = await axiosInstance.get(`/flashcards/${id}`);
        if (cancelled) return;
        // Ensure data settings exists and has all required properties
        const isDyn =
          data.is_dynamic ??
          (data.set_type === "user_dynamic" || data.set_type === "system_dynamic");
        data.is_dynamic = isDyn;
        if (data.settings) {
          if (!data.settings.reset_time) {
            data.settings.reset_time = "07:00";
          }
          if (data.settings.per_card_timer == null) {
            data.settings.per_card_timer = 15;
          }
          if (!data.settings.time_limit_mode) {
            data.settings.time_limit_mode = "per_card";
          }
          if (data.settings.total_cards == null) {
            data.settings.total_cards = 20;
          }
        } else {
          data.settings = {
            total_cards: 20,
            allowed_task_types: ["choice", "fill", "complete"],
            time_limit_mode: "per_card",
            per_card_timer: 15,
            total_time_limit: null,
            daily_limit: 5,
            reset_time: "07:00",
            event_start_at: null,
            event_end_at: null,
          };
        }
        if (data.cards && Array.isArray(data.cards)) {
          data.cards = data.cards.map((c) => ({
            ...c,
            id: c.id || `card_${Math.random().toString(36).substr(2, 9)}`,
          }));
        }
        setSetInfo(data);
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          showToastRef.current("Failed to load flashcard set", "error");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    loadSet();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const handleAddCard = () => {
    const cardId = Math.random().toString(36).substr(2, 9);
    const newCard = {
      id: cardId,
      word: "",
      meaning: "",
      question: "",
      tasks: {
        choice: {
          enabled: true,
          multiple: false,
          options: [{ text: "", is_correct: true }],
        },
        fill: { enabled: false, answers: [""] },
        complete: {
          enabled: false,
          patterns: [{ display_text: "", blanks: [""] }],
        },
      },
      hint: "",
      feedback_correct: "Great job!",
      feedback_incorrect: "Try again!",
      difficulty: "medium",
      timer: 15,
      points: 10,
    };
    setSetInfo({ ...setInfo, cards: [...setInfo.cards, newCard] });
    setExpandedCardIds((prev) => [...prev, cardId]);
    const nextTotalCards = setInfo.cards.length + 1;
    const lastPage = Math.ceil(nextTotalCards / cardsPerPage);
    setCurrentPage(lastPage);
  };

  const handleRemoveCard = (cardId) => {
    const updatedCards = setInfo.cards.filter((c) => c.id !== cardId);
    setSetInfo({
      ...setInfo,
      cards: updatedCards,
    });
    setExpandedCardIds((prev) => prev.filter((id) => id !== cardId));
    const lastPage = Math.ceil(updatedCards.length / cardsPerPage);
    if (currentPage > lastPage && lastPage > 0) {
      setCurrentPage(lastPage);
    }
  };

  useEffect(() => {
    if (!showImportModal) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      setVocabLoading(true);
      try {
        const endpoint = buildVocabEndpoint(importSource, 200, 0, importSearch);
        const { data } = await axiosInstance.get(endpoint);
        if (!cancelled) {
          setVocabList(normalizeVocabList(data));
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setVocabList([]);
          showToastRef.current("Không thể tải danh sách từ vựng.", "error");
        }
      } finally {
        if (!cancelled) {
          setVocabLoading(false);
        }
      }
    }, importSearch ? 300 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showImportModal, importSource, importSearch]);

  const handleImportSelected = () => {
    const existingSet = new Set(
      (setInfo.cards || []).map((c) => (c.word || "").trim().toLowerCase()),
    );
    const selected = vocabList.filter(
      (v) =>
        selectedVocabIds.includes(v.id) &&
        !existingSet.has((v.word || "").trim().toLowerCase()),
    );
    if (selected.length === 0) {
      showToast("Các từ đã chọn đều đã có trong bộ thẻ.", "info");
      return;
    }
    const defaultTimer = setInfo.settings?.per_card_timer ?? 15;
    const newCards = selected.map((v) =>
      generateCardFromVocab(v, vocabList, defaultTimer),
    );
    setSetInfo({ ...setInfo, cards: [...setInfo.cards, ...newCards] });
    showToast(`Đã nhập ${newCards.length} thẻ từ vựng!`, "success");
    setShowImportModal(false);
    setSelectedVocabIds([]);
  };

  const handleAIGenerate = async () => {
    if (!aiPrompt.trim())
      return showToast("Vui lòng nhập chủ đề (Prompt)!", "error");
    setAiLoading(true);
    try {
      const { data } = await axiosInstance.post(
        "/flashcards/generate-ai",
        {
          prompt: aiPrompt,
          difficulty: aiDifficulty,
          task_types: aiTaskTypes,
          count: aiCount,
          include_hint: aiHint,
          hint: aiHint,
        },
        { timeout: 180000 },
      );
      if (Array.isArray(data) && data.length > 0) {
        const updatedCards = [...(setInfo.cards || []), ...data];
        setSetInfo({
          ...setInfo,
          cards: updatedCards,
        });
        setCurrentPage(Math.ceil(updatedCards.length / cardsPerPage));
        setShowAIModal(false);
        setAiPrompt("");
        showToast(
          `Đã tạo thành công ${data.length} thẻ flashcard bằng AI!`,
          "success",
        );
      } else {
        showToast(
          "AI không trả về thẻ nào hoặc yêu cầu bị từ chối.",
          "error",
        );
      }
    } catch (err) {
      console.error(err);
      showToast(
        "Lỗi khi tạo thẻ bằng AI. Có thể do quá tải hoặc kết nối mạng.",
        "error",
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleAutoImport = async (count) => {
    const targetCount = Math.max(1, parseInt(count, 10) || 1);
    setVocabLoading(true);
    try {
      const existingWords = new Set(
        (setInfo.cards || []).map((c) => (c.word || "").trim().toLowerCase()),
      );
      const collected = [];
      const seenNew = new Set();

      if (importSource === "dict") {
        const requestLimit = Math.min(
          5000,
          Math.max(200, targetCount + existingWords.size + 100),
        );
        const endpoint = buildVocabEndpoint(
          "dict",
          requestLimit,
          0,
          importSearch,
        );
        const { data } = await axiosInstance.get(endpoint);
        const normalized = normalizeVocabList(data);
        for (const item of normalized) {
          const key = item.word.toLowerCase();
          if (!existingWords.has(key) && !seenNew.has(key)) {
            seenNew.add(key);
            collected.push(item);
          }
        }
      } else {
        const pageSize = 200;
        let offset = 0;
        for (let page = 0; page < 15 && collected.length < targetCount; page++) {
          const endpoint = buildVocabEndpoint(
            "vocab",
            pageSize,
            offset,
            importSearch,
          );
          const { data } = await axiosInstance.get(endpoint);
          const rawList = Array.isArray(data)
            ? data
            : data?.items || data?.words || [];
          const normalized = normalizeVocabList(rawList);

          for (const item of normalized) {
            const key = item.word.toLowerCase();
            if (!existingWords.has(key) && !seenNew.has(key)) {
              seenNew.add(key);
              collected.push(item);
            }
          }

          if (!Array.isArray(rawList) || rawList.length < pageSize) {
            break;
          }
          offset += rawList.length;
        }
      }

      if (collected.length === 0) {
        showToast(
          importSource === "dict"
            ? "Không tìm thấy thêm từ mới nào trong kho hệ thống."
            : "Không tìm thấy thêm từ mới nào trong thư viện cá nhân.",
          "info",
        );
        return;
      }

      const toImport = collected
        .sort(() => 0.5 - Math.random())
        .slice(0, targetCount);
      const distractorPool = collected.length >= 4 ? collected : [...collected, ...vocabList];
      const defaultTimer = setInfo.settings?.per_card_timer ?? 15;
      const newCards = toImport.map((v) =>
        generateCardFromVocab(v, distractorPool, defaultTimer),
      );
      const updatedCards = [...(setInfo.cards || []), ...newCards];
      setSetInfo({ ...setInfo, cards: updatedCards });
      setCurrentPage(Math.ceil(updatedCards.length / cardsPerPage));
      showToast(
        `Đã nhập ${newCards.length} thẻ từ ${importSource === "dict" ? "kho hệ thống" : "thư viện cá nhân"}!`,
        "success",
      );
      setShowImportModal(false);
    } catch (err) {
      console.error(err);
      showToast("Không thể tự động nhập từ vựng. Vui lòng thử lại.", "error");
    } finally {
      setVocabLoading(false);
    }
  };

  const handleCardChange = (cardId, field, value) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) =>
        c.id === cardId ? { ...c, [field]: value } : c,
      ),
    });
  };

  const handleTaskToggle = (cardId, taskType) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          return {
            ...c,
            tasks: {
              ...c.tasks,
              [taskType]: {
                ...c.tasks[taskType],
                enabled: !c.tasks[taskType].enabled,
              },
            },
          };
        }
        return c;
      }),
    });
  };

  const handleChoiceOptionChange = (cardId, optIdx, field, value) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const newOptions = [...c.tasks.choice.options];
          newOptions[optIdx] = { ...newOptions[optIdx], [field]: value };
          return {
            ...c,
            tasks: {
              ...c.tasks,
              choice: { ...c.tasks.choice, options: newOptions },
            },
          };
        }
        return c;
      }),
    });
  };

  const addChoiceOption = (cardId) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const newOptions = [
            ...c.tasks.choice.options,
            { text: "", is_correct: false },
          ];
          return {
            ...c,
            tasks: {
              ...c.tasks,
              choice: { ...c.tasks.choice, options: newOptions },
            },
          };
        }
        return c;
      }),
    });
  };

  const removeChoiceOption = (cardId, optIdx) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const newOptions = c.tasks.choice.options.filter(
            (_, idx) => idx !== optIdx,
          );
          return {
            ...c,
            tasks: {
              ...c.tasks,
              choice: { ...c.tasks.choice, options: newOptions },
            },
          };
        }
        return c;
      }),
    });
  };

  const handleListTaskChange = (cardId, taskType, listField, idx, value) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const newList = [...c.tasks[taskType][listField]];
          newList[idx] = value;
          return {
            ...c,
            tasks: {
              ...c.tasks,
              [taskType]: { ...c.tasks[taskType], [listField]: newList },
            },
          };
        }
        return c;
      }),
    });
  };

  const addListItem = (cardId, taskType, listField) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const newList = [...c.tasks[taskType][listField], ""];
          return {
            ...c,
            tasks: {
              ...c.tasks,
              [taskType]: { ...c.tasks[taskType], [listField]: newList },
            },
          };
        }
        return c;
      }),
    });
  };

  const removeListItem = (cardId, taskType, listField, idx) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const newList = c.tasks[taskType][listField].filter(
            (_, i) => i !== idx,
          );
          return {
            ...c,
            tasks: {
              ...c.tasks,
              [taskType]: { ...c.tasks[taskType], [listField]: newList },
            },
          };
        }
        return c;
      }),
    });
  };

  // Complete Pattern Helpers
  const addPattern = (cardId) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const newPatterns = [
            ...c.tasks.complete.patterns,
            { display_text: "", blanks: [""] },
          ];
          return {
            ...c,
            tasks: {
              ...c.tasks,
              complete: { ...c.tasks.complete, patterns: newPatterns },
            },
          };
        }
        return c;
      }),
    });
  };

  const autoGenerateFill = (cardId, word) => {
    if (!word || !word.trim()) return showToast("Vui lòng nhập từ vựng trước khi tự tạo từ khuyết!", "error");
    const words = word.split(/[,;]+/).map(w => w.trim()).filter(w => w);
    if (!words.length) return;

    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const existingAnswers = c.tasks.fill.answers || [];
          const newAnswers = [...existingAnswers];
          words.forEach(w => {
            if (!newAnswers.includes(w)) newAnswers.push(w);
          });
          return {
            ...c,
            tasks: {
              ...c.tasks,
              fill: { ...c.tasks.fill, answers: newAnswers },
            },
          };
        }
        return c;
      }),
    });
    showToast(`Đã tự động điền ${words.length} đáp án fill!`, "success");
  };

  const autoGeneratePattern = (cardId, word) => {
    if (!word || !word.trim()) return showToast("Vui lòng nhập từ vựng trước khi tự động tạo mẫu!", "error");
    const words = word.split(/[,;]+/).map(w => w.trim()).filter(w => w);
    
    let totalGenerated = 0;
    
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const existingPatterns = c.tasks.complete.patterns || [];
          let newPatterns = [...existingPatterns];
          const existingTexts = newPatterns.map((p) => p.display_text);

          words.forEach(cleanWord => {
            const len = cleanWord.length;
            if (len < 2) return;
            
            let numVariants = 1;
            if (len >= 6) numVariants = 3;
            else if (len >= 4) numVariants = 2;
            
            for (let v = 0; v < numVariants; v++) {
              let newPattern = null;
              for (let attempt = 0; attempt < 20; attempt++) {
                const targetBlankCount = Math.max(
                  1,
                  Math.floor(len * (Math.random() * (0.6 - 0.3) + 0.3))
                );

                const indices = Array.from({ length: len }, (_, k) => k)
                  .sort(() => 0.5 - Math.random())
                  .slice(0, targetBlankCount);

                let displayText = "";
                const blanks = [];
                for (let j = 0; j < len; j++) {
                  if (indices.includes(j)) {
                    displayText += "_";
                    blanks.push(cleanWord[j]);
                  } else {
                    displayText += cleanWord[j];
                  }
                }

                if (!existingTexts.includes(displayText)) {
                  newPattern = { display_text: displayText, blanks };
                  existingTexts.push(displayText);
                  break;
                }
              }

              if (!newPattern) {
                const indices = Array.from({ length: len }, (_, k) => k)
                  .sort(() => 0.5 - Math.random())
                  .slice(0, Math.max(1, Math.floor(len * 0.4)));

                let displayText = "";
                const blanks = [];
                for (let j = 0; j < len; j++) {
                  if (indices.includes(j)) {
                    displayText += "_";
                    blanks.push(cleanWord[j]);
                  } else {
                    displayText += cleanWord[j];
                  }
                }
                if (!existingTexts.includes(displayText)) {
                  newPattern = { display_text: displayText, blanks };
                  existingTexts.push(displayText);
                }
              }

              if (newPattern) {
                newPatterns.push(newPattern);
                totalGenerated++;
              }
            }
          });

          return {
            ...c,
            tasks: {
              ...c.tasks,
              complete: { ...c.tasks.complete, patterns: newPatterns },
            },
          };
        }
        return c;
      }),
    });
    
    if (totalGenerated > 0) {
      showToast(`Đã tạo ${totalGenerated} mẫu hoàn thành từ!`, "success");
    } else {
      showToast("Không thể tạo thêm mẫu mới cho từ này.", "error");
    }
  };

  const bulkAutoGenerateFill = () => {
    const cards = setInfo.cards || [];
    if (!cards.length) return showToast("Chưa có card nào!", "error");
    let count = 0;
    const updatedCards = cards.map((c) => {
      const word = c.word;
      if (!word || !word.trim()) return c;
      const words = word.split(/[,;]+/).map(w => w.trim()).filter(w => w);
      if (!words.length) return c;
      const existingAnswers = c.tasks?.fill?.answers || [];
      const newAnswers = [...existingAnswers];
      words.forEach(w => {
        if (!newAnswers.includes(w)) { newAnswers.push(w); count++; }
      });
      return { ...c, tasks: { ...(c.tasks || {}), fill: { ...(c.tasks?.fill || {}), enabled: true, answers: newAnswers } } };
    });
    setSetInfo({ ...setInfo, cards: updatedCards });
    showToast(`Đã tự động tạo Fill cho ${count} đáp án trên tất cả cards!`, "success");
  };

  const bulkAutoGenerateComplete = () => {
    const cards = setInfo.cards || [];
    if (!cards.length) return showToast("Chưa có card nào!", "error");
    let totalGenerated = 0;
    const updatedCards = cards.map((c) => {
      const word = c.word;
      if (!word || !word.trim()) return c;
      const words = word.split(/[,;]+/).map(w => w.trim()).filter(w => w);
      const existingPatterns = c.tasks?.complete?.patterns || [];
      let newPatterns = [...existingPatterns];
      const existingTexts = newPatterns.map(p => p.display_text);
      words.forEach(cleanWord => {
        const len = cleanWord.length;
        if (len < 2) return;
        let numVariants = 1;
        if (len >= 6) numVariants = 3;
        else if (len >= 4) numVariants = 2;
        for (let v = 0; v < numVariants; v++) {
          let newPattern = null;
          for (let attempt = 0; attempt < 20; attempt++) {
            const targetBlankCount = Math.max(1, Math.floor(len * (Math.random() * 0.3 + 0.3)));
            const indices = Array.from({ length: len }, (_, k) => k).sort(() => 0.5 - Math.random()).slice(0, targetBlankCount);
            let displayText = "";
            const blanks = [];
            for (let j = 0; j < len; j++) {
              if (indices.includes(j)) { displayText += "_"; blanks.push(cleanWord[j]); } else { displayText += cleanWord[j]; }
            }
            if (!existingTexts.includes(displayText)) {
              newPattern = { display_text: displayText, blanks };
              existingTexts.push(displayText);
              break;
            }
          }
          if (newPattern) { newPatterns.push(newPattern); totalGenerated++; }
        }
      });
      return { ...c, tasks: { ...(c.tasks || {}), complete: { ...(c.tasks?.complete || {}), enabled: true, patterns: newPatterns } } };
    });
    setSetInfo({ ...setInfo, cards: updatedCards });
    showToast(`Đã tạo ${totalGenerated} mẫu Complete cho tất cả cards!`, "success");
  };

  const removePattern = (cardId, pIdx) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const newPatterns = c.tasks.complete.patterns.filter(
            (_, idx) => idx !== pIdx,
          );
          return {
            ...c,
            tasks: {
              ...c.tasks,
              complete: { ...c.tasks.complete, patterns: newPatterns },
            },
          };
        }
        return c;
      }),
    });
  };

  const handlePatternChange = (cardId, pIdx, field, value) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const newPatterns = [...c.tasks.complete.patterns];
          newPatterns[pIdx] = { ...newPatterns[pIdx], [field]: value };
          return {
            ...c,
            tasks: {
              ...c.tasks,
              complete: { ...c.tasks.complete, patterns: newPatterns },
            },
          };
        }
        return c;
      }),
    });
  };

  const handlePatternBlankChange = (cardId, pIdx, bIdx, value) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const newPatterns = [...c.tasks.complete.patterns];
          const newBlanks = [...newPatterns[pIdx].blanks];
          newBlanks[bIdx] = value;
          newPatterns[pIdx] = { ...newPatterns[pIdx], blanks: newBlanks };
          return {
            ...c,
            tasks: {
              ...c.tasks,
              complete: { ...c.tasks.complete, patterns: newPatterns },
            },
          };
        }
        return c;
      }),
    });
  };

  const addPatternBlank = (cardId, pIdx) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const newPatterns = [...c.tasks.complete.patterns];
          const newBlanks = [...newPatterns[pIdx].blanks, ""];
          newPatterns[pIdx] = { ...newPatterns[pIdx], blanks: newBlanks };
          return {
            ...c,
            tasks: {
              ...c.tasks,
              complete: { ...c.tasks.complete, patterns: newPatterns },
            },
          };
        }
        return c;
      }),
    });
  };

  const removePatternBlank = (cardId, pIdx, bIdx) => {
    setSetInfo({
      ...setInfo,
      cards: setInfo.cards.map((c) => {
        if (c.id === cardId) {
          const newPatterns = [...c.tasks.complete.patterns];
          const newBlanks = newPatterns[pIdx].blanks.filter(
            (_, idx) => idx !== bIdx,
          );
          newPatterns[pIdx] = { ...newPatterns[pIdx], blanks: newBlanks };
          return {
            ...c,
            tasks: {
              ...c.tasks,
              complete: { ...c.tasks.complete, patterns: newPatterns },
            },
          };
        }
        return c;
      }),
    });
  };

  const handleSave = async () => {
    if (!setInfo.title) return showToast("Title is required", "error");
    if (!setInfo.is_dynamic && setInfo.cards.length === 0) return showToast("Add at least one card", "error");

    try {
      setSaving(true);
      // Ensure per_card_timer and time_limit_mode are always set
      const parsedTotalCards = Math.max(
        1,
        parseInt(setInfo.settings?.total_cards, 10) || 20,
      );
      const payload = {
        ...setInfo,
        settings: {
          ...setInfo.settings,
          total_cards: parsedTotalCards,
          per_card_timer: setInfo.settings?.per_card_timer ?? 15,
          time_limit_mode: setInfo.settings?.time_limit_mode ?? "per_card",
        },
      };
      if (id && id !== "new") {
        await axiosInstance.put(`/flashcards/${id}`, payload);
      } else {
        await axiosInstance.post("/flashcards", payload);
      }
      showToast("Lưu thành công!", "success");
      navigate("/admin/flashcards");
    } catch (err) {
      const detail = err?.response?.data?.detail || err?.message || "Failed to save flashcard set";
      showToast(typeof detail === "string" ? detail : JSON.stringify(detail), "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading)
    return (
      <div className="p-10 text-center text-slate-500 font-medium">
        Loading...
      </div>
    );

  return (
    <div className="max-w-4xl mx-auto pb-20 px-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-8 sticky top-0 z-20 bg-slate-50/95 backdrop-blur-md py-6 -mx-4 px-4 border-b border-slate-200/50">
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate("/admin/flashcards")}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-400 hover:text-indigo-600 transition-all shadow-sm cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-xl font-black text-slate-900 tracking-tight">
              Flashcard Editor
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              Multi-task challenges configuration
            </p>
          </div>
        </div>

        {!setInfo.is_dynamic && (
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowAIModal(true)}
              className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-purple-500 to-indigo-600 text-white hover:from-purple-600 hover:to-indigo-700 font-bold rounded-xl transition-all shadow-md shadow-indigo-200 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-purple-100" />
              <span>Tạo bằng AI</span>
            </button>

            <button
              onClick={() => {
                setSelectedVocabIds([]);
                setShowImportModal(true);
              }}
              className="flex items-center gap-2 px-4 py-2.5 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 font-bold rounded-xl transition-all border border-indigo-100 cursor-pointer"
            >
              <Library className="w-4 h-4" />
              <span>Lấy từ kho từ</span>
            </button>
          </div>
        )}

        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold rounded-xl transition-all shadow-lg shadow-indigo-100 active:scale-95"
        >
          {saving ? (
            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          <span>{id === "new" ? "Publish" : "Update"}</span>
        </button>
      </div>

      {/* Set Info */}
      <div className="bg-white rounded-[2rem] p-6 border border-slate-200 shadow-sm mb-10 space-y-4">
        <div className="space-y-1.5">
          <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">
            Set Title
          </label>
          <input
            type="text"
            value={setInfo.title || ""}
            onChange={(e) => setSetInfo({ ...setInfo, title: e.target.value })}
            className="w-full bg-slate-50 border-2 border-transparent focus:border-indigo-500/20 focus:bg-white px-4 py-3 rounded-xl outline-none transition-all text-lg font-black text-slate-800"
            placeholder="e.g. Master IELTS Vocabulary"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">
            Description
          </label>
          <input
            type="text"
            value={setInfo.description || ""}
            onChange={(e) =>
              setSetInfo({ ...setInfo, description: e.target.value })
            }
            className="w-full bg-slate-50 border-2 border-transparent focus:border-indigo-500/20 focus:bg-white px-4 py-3 rounded-xl outline-none transition-all text-slate-600 font-medium text-sm"
            placeholder="Brief overview of this set"
          />
        </div>

        {/* Set Content Type */}
        <div className="pt-4 border-t border-slate-50 space-y-3">
          <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">
            Loại nội dung Flashcard
          </label>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              { id: "manual", label: "Bộ thẻ cố định", desc: "Tự nhập, tạo bằng AI hoặc lấy từ kho" },
              { id: "user_dynamic", label: "User Dynamic", desc: "Kho từ của bạn (SRS)" },
              { id: "system_dynamic", label: "System Dynamic", desc: "Kho từ hệ thống tự động" },
            ].map((t) => {
              const currentType = setInfo.set_type || "manual";
              const active =
                t.id === "manual"
                  ? currentType === "manual" || currentType === "ai_gen"
                  : currentType === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    const isDyn = t.id === "user_dynamic" || t.id === "system_dynamic";
                    setSetInfo({
                      ...setInfo,
                      set_type: t.id,
                      is_dynamic: isDyn,
                    });
                  }}
                  className={`p-3 rounded-2xl text-left border-2 transition-all cursor-pointer ${
                    active
                      ? "border-indigo-600 bg-indigo-50/50 text-indigo-900"
                      : "border-slate-100 bg-slate-50 hover:border-slate-200 text-slate-600"
                  }`}
                >
                  <p className="text-xs font-black m-0">{t.label}</p>
                  <p className="text-[10px] text-slate-400 font-bold m-0 mt-0.5">{t.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* System Dynamic Info */}
        {setInfo.set_type === "system_dynamic" && (
          <div className="p-5 bg-emerald-50/50 rounded-2xl border border-emerald-100 space-y-1.5">
            <h4 className="text-xs font-black text-emerald-900 uppercase tracking-wider m-0">
              Chế độ Kho từ Hệ thống (System Dynamic)
            </h4>
            <p className="text-[11px] text-emerald-700 font-semibold m-0">
              Mỗi lượt học sẽ tự động lấy ngẫu nhiên {setInfo.settings?.total_cards || 20} từ vựng đã kiểm duyệt từ kho từ điển hệ thống (ưu tiên từ đã xác thực). Không cần thêm thẻ thủ công.
            </p>
          </div>
        )}

        {/* Leitner SRS Settings */}
        {setInfo.set_type === "user_dynamic" && (
          <div className="p-6 bg-indigo-50/40 rounded-2xl border border-indigo-100 space-y-4">
            <h4 className="text-xs font-black text-indigo-900 uppercase tracking-wider m-0">
              Cấu hình Thuật toán Leitner Spaced Repetition (SRS)
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                  Ưu tiên ôn tập
                </label>
                <select
                  value={setInfo.settings?.leitner_config?.priority || "total_desc"}
                  onChange={(e) =>
                    setSetInfo({
                      ...setInfo,
                      settings: {
                        ...setInfo.settings,
                        leitner_config: {
                          ...(setInfo.settings?.leitner_config || {}),
                          priority: e.target.value,
                        },
                      },
                    })
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none"
                >
                  <option value="total_desc">Dịch + Gặp nhiều nhất</option>
                  <option value="total_asc">Dịch + Gặp ít nhất</option>
                  <option value="translate_desc">Dịch nhiều nhất</option>
                  <option value="translate_asc">Dịch ít nhất</option>
                  <option value="encounter_desc">Gặp nhiều nhất</option>
                  <option value="encounter_asc">Gặp ít nhất</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider block mb-1">
                  Ngưỡng thông thạo bắt đầu ôn tập (Min)
                </label>
                <input
                  type="number"
                  value={setInfo.settings?.leitner_config?.min_threshold ?? -100}
                  onChange={(e) =>
                    setSetInfo({
                      ...setInfo,
                      settings: {
                        ...setInfo.settings,
                        leitner_config: {
                          ...(setInfo.settings?.leitner_config || {}),
                          min_threshold: parseFloat(e.target.value) || 0,
                        },
                      },
                    })
                  }
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none"
                />
              </div>
            </div>
            <p className="text-[11px] text-indigo-700 font-semibold m-0">
              * Khoảng cách ôn tập Leitner: Box 1 (1 ngày), Box 2 (2 ngày), Box 3 (5 ngày), Box 4 (8 ngày), Box 5 (14 ngày).
            </p>
          </div>
        )}

        {/* Public/Private Toggle */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-50">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${setInfo.is_public ? "bg-indigo-50 text-indigo-600" : "bg-slate-100 text-slate-400"}`}
            >
              {setInfo.is_public ? (
                <Globe className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </div>
            <div>
              <p className="text-sm font-black text-slate-800 tracking-tight">
                Public Visibility
              </p>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                {setInfo.is_public
                  ? "Visible to everyone"
                  : "Only invited users or with invite code can see this"}
              </p>
            </div>
          </div>
          <button
            onClick={() =>
              setSetInfo({ ...setInfo, is_public: !setInfo.is_public })
            }
            className={`relative w-14 h-7 rounded-full transition-all duration-300 outline-none border-none cursor-pointer ${setInfo.is_public ? "bg-indigo-600" : "bg-slate-200"}`}
          >
            <div
              className={`absolute top-1 left-1 w-5 h-5 bg-white rounded-full transition-all duration-300 shadow-sm ${setInfo.is_public ? "translate-x-7" : "translate-x-0"}`}
            />
          </button>
        </div>

        {/* Invite Code for Private Sets */}
        {!setInfo.is_public && setInfo.invite_code && (
          <div className="flex items-center justify-between p-4 bg-amber-50/50 rounded-2xl border border-amber-200/60">
            <div>
              <p className="text-xs font-black text-amber-900 m-0">Mã mời tham gia bộ thẻ (Invite Code)</p>
              <p className="text-[11px] font-bold text-amber-700 m-0">Người có mã này có thể tham gia bộ thẻ riêng tư.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono font-black text-base px-3 py-1 bg-white border border-amber-200 rounded-xl text-amber-900">
                {setInfo.invite_code}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(setInfo.invite_code);
                  showToast("Đã sao chép mã mời!", "success");
                }}
                className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all border-none cursor-pointer"
              >
                Copy
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Session Settings */}
      <div className="bg-white rounded-[2rem] p-8 border border-slate-200 shadow-sm mb-10 space-y-8">
        <div className="flex items-center gap-3 border-b border-slate-50 pb-4">
          <Settings2 className="w-6 h-6 text-indigo-600" />
          <div>
            <h3 className="text-lg font-black text-slate-800 tracking-tight">
              Session Settings
            </h3>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest text-wrap">
              How challenges are generated for users
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
          <div className="space-y-6">
            <div className="space-y-3">
              <label className="text-[11px] font-black text-slate-500 uppercase tracking-[0.2em] ml-1">
                Daily Limit & Length
              </label>
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 group hover:border-indigo-200 transition-all">
                  <span className="text-[9px] font-black text-slate-400 uppercase block mb-1">
                    Daily Attempts
                  </span>
                  <input
                    type="number"
                    value={setInfo.settings?.daily_limit ?? ""}
                    onChange={(e) =>
                      setSetInfo({
                        ...setInfo,
                        settings: {
                          ...setInfo.settings,
                          daily_limit:
                            e.target.value === ""
                              ? ""
                              : parseInt(e.target.value),
                        },
                      })
                    }
                    className="w-full bg-transparent border-none outline-none font-black text-xl text-slate-800"
                  />
                </div>
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 group hover:border-indigo-200 transition-all">
                  <span className="text-[9px] font-black text-slate-400 uppercase block mb-1">
                    Cards per Play
                  </span>
                  <input
                    type="number"
                    min="1"
                    value={setInfo.settings?.total_cards ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setSetInfo({
                        ...setInfo,
                        settings: {
                          ...setInfo.settings,
                          total_cards:
                            raw === "" ? "" : Math.max(1, parseInt(raw, 10) || 1),
                        },
                      });
                    }}
                    onBlur={() => {
                      if (!setInfo.settings?.total_cards) {
                        setSetInfo({
                          ...setInfo,
                          settings: {
                            ...setInfo.settings,
                            total_cards: 20,
                          },
                        });
                      }
                    }}
                    className="w-full bg-transparent border-none outline-none font-black text-xl text-slate-800"
                  />
                </div>
              </div>
            </div>

            {/* Per-card Timer Settings */}
            <div className="space-y-3 pt-2">
              <label className="text-[11px] font-black text-slate-500 uppercase tracking-[0.2em] ml-1">
                Cấu hình Thời gian (Timer)
              </label>
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 group hover:border-indigo-200 transition-all">
                  <span className="text-[9px] font-black text-slate-400 uppercase block mb-1">
                    Giây / thẻ
                  </span>
                  <input
                    type="number"
                    min="5"
                    max="120"
                    value={setInfo.settings?.per_card_timer ?? 15}
                    onChange={(e) =>
                      setSetInfo({
                        ...setInfo,
                        settings: {
                          ...setInfo.settings,
                          per_card_timer: parseInt(e.target.value) || 15,
                        },
                      })
                    }
                    className="w-full bg-transparent border-none outline-none font-black text-xl text-slate-800"
                  />
                </div>
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 group hover:border-indigo-200 transition-all">
                  <span className="text-[9px] font-black text-slate-400 uppercase block mb-2">
                    Chế độ timer
                  </span>
                  <select
                    value={setInfo.settings?.time_limit_mode || "per_card"}
                    onChange={(e) =>
                      setSetInfo({
                        ...setInfo,
                        settings: {
                          ...setInfo.settings,
                          time_limit_mode: e.target.value,
                        },
                      })
                    }
                    className="w-full bg-transparent border-none outline-none font-black text-sm text-slate-800 cursor-pointer"
                  >
                    <option value="per_card">Mỗi thẻ</option>
                    <option value="total">Tổng cả bộ</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <label className="text-[11px] font-black text-slate-500 uppercase tracking-[0.2em] ml-1">
                Allowed Task Types
              </label>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: "choice", label: "Choices", color: "indigo" },
                  { id: "fill", label: "Fill-in", color: "emerald" },
                  { id: "complete", label: "Completion", color: "amber" },
                ].map((type) => {
                  const isActive =
                    setInfo.settings?.allowed_task_types?.includes(type.id);
                  return (
                    <button
                      key={type.id}
                      onClick={() => {
                        const current =
                          setInfo.settings?.allowed_task_types || [];
                        const next = isActive
                          ? current.filter((t) => t !== type.id)
                          : [...current, type.id];
                        setSetInfo({
                          ...setInfo,
                          settings: {
                            ...setInfo.settings,
                            allowed_task_types: next,
                          },
                        });
                      }}
                      className={`px-4 py-2 rounded-xl border-2 font-black text-[10px] uppercase tracking-widest transition-all ${isActive ? `bg-${type.color}-600 border-${type.color}-600 text-white shadow-lg shadow-${type.color}-200` : "bg-white border-slate-100 text-slate-400"}`}
                    >
                      {type.label}
                    </button>
                  );
                })}
              </div>
            </div>

              {/* Special Event Timing Config */}
            <div className="space-y-3 pt-6 border-t border-slate-100">
              <label className="text-[11px] font-black text-slate-500 uppercase tracking-[0.2em] ml-1">
                Lịch trình Sự kiện Đặc biệt
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 group hover:border-indigo-200 transition-all">
                  <span className="text-[9px] font-black text-slate-400 uppercase block mb-1">
                    Bắt đầu (Giờ VN)
                  </span>
                  <input
                    type="datetime-local"
                    value={
                      setInfo.settings?.event_start_at
                        ? convertUTCToLocalInput(
                            setInfo.settings.event_start_at,
                          )
                        : ""
                    }
                    onChange={(e) => {
                      const utcStr = e.target.value
                        ? convertLocalInputToUTC(e.target.value)
                        : null;
                      setSetInfo({
                        ...setInfo,
                        settings: {
                          ...setInfo.settings,
                          event_start_at: utcStr,
                        },
                      });
                    }}
                    className="w-full bg-transparent border-none outline-none font-black text-[11px] text-slate-800"
                  />
                </div>
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 group hover:border-indigo-200 transition-all">
                  <span className="text-[9px] font-black text-slate-400 uppercase block mb-1">
                    Kết thúc (Giờ VN)
                  </span>
                  <input
                    type="datetime-local"
                    value={
                      setInfo.settings?.event_end_at
                        ? convertUTCToLocalInput(setInfo.settings.event_end_at)
                        : ""
                    }
                    onChange={(e) => {
                      const utcStr = e.target.value
                        ? convertLocalInputToUTC(e.target.value)
                        : null;
                      setSetInfo({
                        ...setInfo,
                        settings: {
                          ...setInfo.settings,
                          event_end_at: utcStr,
                        },
                      });
                    }}
                    className="w-full bg-transparent border-none outline-none font-black text-[11px] text-slate-800"
                  />
                </div>
              </div>
              <p className="text-[10px] font-bold text-slate-400 leading-normal mt-1">
                * Bỏ trống nếu là bộ flashcard bình thường. Điền thông tin nếu
                muốn biến thành sự kiện giới hạn thời gian.
              </p>
            </div>

          </div>
        </div>
      </div>

      {/* Cards List - Hidden in Dynamic Mode */}
      {!setInfo.is_dynamic && (
        <>
      {/* Cards List */}
      <div className="space-y-8">
        <div className="flex items-center justify-between px-2">
          <h3 className="text-lg font-black text-slate-800 flex items-center gap-2">
            <Layers className="w-5 h-5 text-indigo-500" />
            Cards ({setInfo.cards.length})
          </h3>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleAddCard}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-600 text-xs font-bold rounded-lg border border-indigo-100 transition-all hover:bg-indigo-100 active:scale-95"
            >
              <Plus className="w-4 h-4" /> Add Card
            </button>
            <button
              onClick={bulkAutoGenerateFill}
              className="flex items-center gap-2 px-3 py-2 bg-emerald-50 text-emerald-600 text-xs font-bold rounded-lg border border-emerald-100 transition-all hover:bg-emerald-100 active:scale-95"
              title="Tự động tạo Fill cho tất cả cards từ trường word"
            >
              <Sparkles className="w-3.5 h-3.5" /> Auto Fill All
            </button>
            <button
              onClick={bulkAutoGenerateComplete}
              className="flex items-center gap-2 px-3 py-2 bg-amber-50 text-amber-600 text-xs font-bold rounded-lg border border-amber-100 transition-all hover:bg-amber-100 active:scale-95"
              title="Tự động tạo Complete patterns cho tất cả cards từ trường word"
            >
              <Sparkles className="w-3.5 h-3.5" /> Auto Complete All
            </button>
          </div>
        </div>

        {(() => {
          const totalCards = (setInfo.cards || []).length;
          const indexOfLastCard = currentPage * cardsPerPage;
          const indexOfFirstCard = indexOfLastCard - cardsPerPage;
          const currentCards = (setInfo.cards || []).slice(
            indexOfFirstCard,
            indexOfLastCard,
          );
          const totalPages = Math.ceil(totalCards / cardsPerPage);

          const renderPagination = () => {
            if (totalPages <= 1) return null;
            return (
              <div className="flex items-center justify-between bg-white border border-slate-200 px-6 py-4 rounded-3xl shadow-sm flex-wrap gap-4">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  Page {currentPage} of {totalPages} ({totalCards} cards)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:hover:bg-transparent transition-all"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="flex items-center gap-1.5">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                      (p) => {
                        if (
                          totalPages > 6 &&
                          Math.abs(p - currentPage) > 1 &&
                          p !== 1 &&
                          p !== totalPages
                        ) {
                          if (p === 2 || p === totalPages - 1) {
                            return (
                              <span
                                key={p}
                                className="text-slate-300 text-xs px-1 font-bold"
                              >
                                ...
                              </span>
                            );
                          }
                          return null;
                        }
                        return (
                          <button
                            key={p}
                            onClick={() => setCurrentPage(p)}
                            className={`w-8 h-8 rounded-xl font-black text-[11px] transition-all ${currentPage === p ? "bg-indigo-600 text-white shadow-md shadow-indigo-100" : "border border-slate-200 text-slate-600 hover:bg-slate-50"}`}
                          >
                            {p}
                          </button>
                        );
                      },
                    )}
                  </div>

                  <button
                    disabled={currentPage === totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:hover:bg-transparent transition-all"
                  >
                    <ChevronLeft className="w-4 h-4 rotate-180" />
                  </button>
                </div>
              </div>
            );
          };

          return (
            <div className="space-y-6">
              {renderPagination()}

              <div className="space-y-6">
                {currentCards.map((card, index) => {
                  const globalIndex = indexOfFirstCard + index;
                  const isExpanded = expandedCardIds.includes(card.id);

                  return (
                    <div
                      key={card.id}
                      className="bg-white rounded-[2.5rem] border border-slate-200 shadow-sm overflow-hidden flex flex-col group transition-all duration-300"
                    >
                      {/* Top Bar: Word & Meaning */}
                      <div className="bg-slate-50/50 px-8 py-4 border-b border-slate-100 flex items-center justify-between gap-4 flex-wrap sm:flex-nowrap">
                        <div className="flex items-center gap-4 flex-1 min-w-0">
                          <span className="w-8 h-8 bg-white border border-slate-200 text-slate-400 rounded-full flex items-center justify-center font-black text-[10px] shrink-0">
                            {globalIndex + 1}
                          </span>

                          <div className="flex items-center gap-4 flex-1 min-w-0">
                            <div className="flex flex-col flex-1 min-w-[120px] gap-1">
                              <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-1">
                                Word
                              </label>
                              <input
                                type="text"
                                value={card.word || ""}
                                onChange={(e) =>
                                  handleCardChange(
                                    card.id,
                                    "word",
                                    e.target.value,
                                  )
                                }
                                className="bg-transparent border-none outline-none font-black text-slate-800 placeholder:text-slate-300 w-full text-sm"
                                placeholder="e.g. Hello"
                              />
                            </div>
                            <div className="w-px h-6 bg-slate-200 shrink-0 self-end mb-1" />
                            <div className="flex flex-col flex-1 min-w-[120px] gap-1">
                              <label className="text-[8px] font-black text-slate-400 uppercase tracking-widest ml-1">
                                Meaning
                              </label>
                              <input
                                type="text"
                                value={card.meaning || ""}
                                onChange={(e) =>
                                  handleCardChange(
                                    card.id,
                                    "meaning",
                                    e.target.value,
                                  )
                                }
                                className="bg-transparent border-none outline-none font-bold text-indigo-600 placeholder:text-slate-300 w-full text-sm"
                                placeholder="e.g. Xin chào"
                              />
                            </div>
                          </div>

                          {/* Quick Preview Badges */}
                          {!isExpanded && (
                            <div className="hidden lg:flex items-center gap-2 px-2 shrink-0">
                              <span
                                className={`px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-widest ${card.difficulty === "easy" ? "bg-emerald-50 text-emerald-600 border border-emerald-100" : card.difficulty === "hard" ? "bg-rose-50 text-rose-600 border border-rose-100" : "bg-amber-50 text-amber-600 border border-amber-100"}`}
                              >
                                {card.difficulty}
                              </span>
                              <div className="flex gap-1">
                                {card.tasks?.choice?.enabled && (
                                  <span
                                    className="w-4 h-4 rounded bg-indigo-50 text-indigo-500 border border-indigo-100 flex items-center justify-center font-bold text-[8px] uppercase"
                                    title="Choice Option"
                                  >
                                    C
                                  </span>
                                )}
                                {card.tasks?.fill?.enabled && (
                                  <span
                                    className="w-4 h-4 rounded bg-emerald-50 text-emerald-500 border border-emerald-100 flex items-center justify-center font-bold text-[8px] uppercase"
                                    title="Fill Option"
                                  >
                                    F
                                  </span>
                                )}
                                {card.tasks?.complete?.enabled && (
                                  <span
                                    className="w-4 h-4 rounded bg-amber-50 text-amber-500 border border-amber-100 flex items-center justify-center font-bold text-[8px] uppercase"
                                    title="Complete Option"
                                  >
                                    P
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => toggleCardExpand(card.id)}
                            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-all border-none bg-transparent"
                            title={
                              isExpanded
                                ? "Collapse Card Details"
                                : "Expand Card Details"
                            }
                          >
                            <ChevronDown
                              className={`w-4 h-4 transition-transform duration-300 ${isExpanded ? "rotate-180" : ""}`}
                            />
                          </button>
                          <button
                            onClick={() => handleRemoveCard(card.id)}
                            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-rose-50 text-slate-300 hover:text-rose-500 transition-all border-none bg-transparent"
                            title="Delete Card"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Expandable Details Container */}
                      {isExpanded && (
                        <div className="p-8 space-y-8 animate-in slide-in-from-top-4 duration-300">
                          {/* Question / Instruction */}
                          <div className="space-y-1.5">
                            <label className="text-[10px] font-black text-indigo-500 uppercase tracking-widest ml-1 flex items-center gap-1.5">
                              Primary Question / Instruction (Choice prompt; Fill and Complete use task-specific instructions)
                            </label>
                            <input
                              type="text"
                              value={card.question || ""}
                              onChange={(e) =>
                                handleCardChange(
                                  card.id,
                                  "question",
                                  e.target.value,
                                )
                              }
                              className="w-full bg-indigo-50/30 border-2 border-indigo-100/10 focus:border-indigo-500/30 p-3.5 rounded-xl outline-none transition-all font-bold text-slate-800 text-sm"
                              placeholder='e.g. What does "Hello" mean?'
                            />
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">
                              Example sentence / context
                            </label>
                            <textarea
                              value={card.context || ""}
                              onChange={(e) =>
                                handleCardChange(
                                  card.id,
                                  "context",
                                  e.target.value,
                                )
                              }
                              rows={2}
                              className="w-full bg-slate-50 border border-slate-200 focus:border-indigo-300 p-3.5 rounded-xl outline-none transition-all font-medium text-slate-700 text-sm resize-y"
                              placeholder='e.g. "Hello, how are you?"'
                            />
                          </div>

                          {/* Task Toggle Row */}
                          <div className="flex gap-2 p-1 bg-slate-50 rounded-xl border border-slate-100">
                            {[
                              {
                                id: "choice",
                                label: "Choices",
                                icon: LayoutGrid,
                                color: "indigo",
                              },
                              {
                                id: "fill",
                                label: "Fill-in",
                                icon: Type,
                                color: "emerald",
                              },
                              {
                                id: "complete",
                                label: "Complete",
                                icon: CheckCircle2,
                                color: "amber",
                              },
                            ].map((t) => (
                              <button
                                key={t.id}
                                onClick={() => handleTaskToggle(card.id, t.id)}
                                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg border transition-all font-bold text-[11px] ${card.tasks?.[t.id]?.enabled ? `border-${t.color}-200 bg-white text-${t.color}-600 shadow-sm` : "border-transparent text-slate-400 hover:text-slate-600"}`}
                              >
                                <t.icon className="w-3.5 h-3.5" />
                                {t.label}
                              </button>
                            ))}
                          </div>

                          {/* Dynamic Task Content */}
                          <div className="space-y-4">
                            {card.tasks?.choice?.enabled && (
                              <div className="p-6 rounded-2xl border-2 border-indigo-50 bg-indigo-50/10 space-y-4 animate-in fade-in duration-300">
                                <div className="flex items-center justify-between">
                                  <h4 className="font-black text-indigo-900 text-[10px] uppercase tracking-wider">
                                    Multiple Choice
                                  </h4>
                                  <label className="flex items-center gap-2 cursor-pointer group">
                                    <input
                                      type="checkbox"
                                      checked={card.tasks.choice.multiple}
                                      onChange={(e) =>
                                        handleCardChange(card.id, "tasks", {
                                          ...card.tasks,
                                          choice: {
                                            ...card.tasks.choice,
                                            multiple: e.target.checked,
                                          },
                                        })
                                      }
                                      className="w-3.5 h-3.5 accent-indigo-600"
                                    />
                                    <span className="text-[10px] font-bold text-slate-500 group-hover:text-indigo-600">
                                      Multi-select
                                    </span>
                                  </label>
                                </div>
                                <div className="space-y-2">
                                  {card.tasks.choice.options.map(
                                    (opt, oIdx) => (
                                      <div
                                        key={oIdx}
                                        className="flex items-center gap-2"
                                      >
                                        <button
                                          onClick={() =>
                                            handleChoiceOptionChange(
                                              card.id,
                                              oIdx,
                                              "is_correct",
                                              !opt.is_correct,
                                            )
                                          }
                                          className={`w-8 h-8 rounded-lg flex items-center justify-center border-2 transition-all shrink-0 ${opt.is_correct ? "bg-emerald-500 border-emerald-500 text-white" : "bg-white border-slate-100 text-slate-100"}`}
                                        >
                                          <Check className="w-4 h-4" />
                                        </button>
                                        <input
                                          type="text"
                                          value={opt.text}
                                          onChange={(e) =>
                                            handleChoiceOptionChange(
                                              card.id,
                                              oIdx,
                                              "text",
                                              e.target.value,
                                            )
                                          }
                                          className="flex-1 bg-white border border-slate-100 focus:border-indigo-500/20 px-3 py-2 rounded-lg outline-none font-bold text-slate-700 text-xs"
                                          placeholder="Option text..."
                                        />
                                        <button
                                          onClick={() =>
                                            removeChoiceOption(card.id, oIdx)
                                          }
                                          className="text-slate-200 hover:text-rose-500 p-1 bg-transparent border-none"
                                        >
                                          <X className="w-4 h-4" />
                                        </button>
                                      </div>
                                    ),
                                  )}
                                  <button
                                    onClick={() => addChoiceOption(card.id)}
                                    className="flex items-center gap-1.5 text-[10px] font-black text-indigo-600 bg-transparent border-none mt-1 hover:underline"
                                  >
                                    <Plus className="w-3 h-3" /> ADD OPTION
                                  </button>
                                </div>
                              </div>
                            )}

                            {card.tasks?.fill?.enabled && (
                              <div className="p-6 rounded-2xl border-2 border-emerald-50 bg-emerald-50/10 space-y-4 animate-in fade-in duration-300">
                                <h4 className="font-black text-emerald-900 text-[10px] uppercase tracking-wider">
                                  Fill-in Answers
                                </h4>
                                <div className="space-y-2">
                                  {card.tasks.fill.answers.map((ans, aIdx) => (
                                    <div
                                      key={aIdx}
                                      className="flex items-center gap-2"
                                    >
                                      <div className="w-8 h-8 bg-emerald-500 text-white rounded-lg flex items-center justify-center shrink-0">
                                        <Check className="w-4 h-4" />
                                      </div>
                                      <input
                                        type="text"
                                        value={ans}
                                        onChange={(e) =>
                                          handleListTaskChange(
                                            card.id,
                                            "fill",
                                            "answers",
                                            aIdx,
                                            e.target.value,
                                          )
                                        }
                                        className="flex-1 bg-white border border-slate-100 focus:border-emerald-500/20 px-3 py-2 rounded-lg outline-none font-bold text-slate-700 text-xs"
                                        placeholder="Correct answer..."
                                      />
                                      <button
                                        onClick={() =>
                                          removeListItem(
                                            card.id,
                                            "fill",
                                            "answers",
                                            aIdx,
                                          )
                                        }
                                        className="text-slate-200 hover:text-rose-500 p-1 bg-transparent border-none"
                                      >
                                        <X className="w-4 h-4" />
                                      </button>
                                    </div>
                                  ))}
                                  <div className="flex items-center gap-4 mt-2">
                                    <button
                                      onClick={() =>
                                        addListItem(card.id, "fill", "answers")
                                      }
                                      className="flex items-center gap-1.5 text-[10px] font-black text-emerald-600 bg-transparent border-none hover:underline"
                                    >
                                      <Plus className="w-3 h-3" /> ADD ALTERNATIVE
                                    </button>
                                    <button
                                      onClick={() => autoGenerateFill(card.id, card.word)}
                                      className="flex items-center gap-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black rounded-lg transition-all"
                                      title="Tự động bóc tách từ gốc thành đáp án điền"
                                    >
                                      <Sparkles className="w-3 h-3" /> AUTO GENERATE
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )}

                            {card.tasks?.complete?.enabled && (
                              <div className="p-6 rounded-2xl border-2 border-amber-50 bg-amber-50/10 space-y-6 animate-in fade-in duration-300">
                                <div className="flex items-center justify-between">
                                  <h4 className="font-black text-amber-900 text-[10px] uppercase tracking-wider">
                                    Completion Patterns
                                  </h4>
                                  <div className="flex items-center gap-2">
                                    <button
                                      onClick={() => autoGeneratePattern(card.id, card.word)}
                                      className="flex items-center gap-1.5 px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black rounded-lg transition-all"
                                      title="Tự động tạo biến thể điền từ không trùng lặp"
                                    >
                                      <Sparkles className="w-3 h-3" /> AUTO GENERATE
                                    </button>
                                    <button
                                      onClick={() => addPattern(card.id)}
                                      className="flex items-center gap-1.5 px-3 py-1 bg-amber-500 text-white text-[10px] font-black rounded-lg hover:bg-amber-600 transition-all"
                                    >
                                      <Plus className="w-3 h-3" /> ADD PATTERN
                                    </button>
                                  </div>
                                </div>

                                <div className="space-y-6">
                                  {(card.tasks.complete.patterns || []).map(
                                    (p, pIdx) => (
                                      <div
                                        key={pIdx}
                                        className="bg-white rounded-2xl border border-amber-100 p-5 space-y-4 relative group"
                                      >
                                        <button
                                          onClick={() =>
                                            removePattern(card.id, pIdx)
                                          }
                                          className="absolute top-4 right-4 text-slate-200 hover:text-rose-500 transition-colors"
                                        >
                                          <Trash2 className="w-4 h-4" />
                                        </button>

                                        <div className="space-y-1.5">
                                          <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1">
                                            Pattern Display (e.g. Z__o)
                                          </label>
                                          <input
                                            type="text"
                                            value={p.display_text}
                                            onChange={(e) =>
                                              handlePatternChange(
                                                card.id,
                                                pIdx,
                                                "display_text",
                                                e.target.value,
                                              )
                                            }
                                            className="w-full bg-slate-50 border-none px-4 py-2.5 rounded-xl outline-none font-black text-slate-800 text-base"
                                            placeholder="Mẫu: Z__o"
                                          />
                                        </div>

                                        <div className="space-y-1.5">
                                          <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1">
                                            Missing Letters (Answers)
                                          </label>
                                          <div className="flex flex-wrap gap-2">
                                            {p.blanks.map((blk, bIdx) => (
                                              <div
                                                key={bIdx}
                                                className="flex items-center gap-1"
                                              >
                                                <input
                                                  type="text"
                                                  value={blk}
                                                  onChange={(e) =>
                                                    handlePatternBlankChange(
                                                      card.id,
                                                      pIdx,
                                                      bIdx,
                                                      e.target.value,
                                                    )
                                                  }
                                                  className="w-10 h-10 bg-amber-50 border border-amber-100 text-center rounded-lg font-black text-amber-600 outline-none"
                                                  maxLength={2}
                                                />
                                                <button
                                                  onClick={() =>
                                                    removePatternBlank(
                                                      card.id,
                                                      pIdx,
                                                      bIdx,
                                                    )
                                                  }
                                                  className="text-slate-200 hover:text-rose-500"
                                                >
                                                  <X className="w-3 h-3" />
                                                </button>
                                              </div>
                                            ))}
                                            <button
                                              onClick={() =>
                                                addPatternBlank(card.id, pIdx)
                                              }
                                              className="w-10 h-10 border-2 border-dashed border-amber-200 text-amber-300 rounded-lg flex items-center justify-center hover:bg-amber-50 transition-all"
                                            >
                                              <Plus className="w-4 h-4" />
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    ),
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Feedback Section */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100">
                            <div className="space-y-1.5">
                              <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1 flex items-center gap-1.5">
                                <HelpCircle className="w-3 h-3 text-indigo-400" />{" "}
                                Study Hint
                              </label>
                              <textarea
                                rows={2}
                                value={card.hint || ""}
                                onChange={(e) =>
                                  handleCardChange(
                                    card.id,
                                    "hint",
                                    e.target.value,
                                  )
                                }
                                className="w-full bg-slate-50 border-2 border-transparent focus:border-indigo-500/20 p-3 rounded-xl outline-none font-medium text-slate-600 text-xs resize-none"
                                placeholder="Enter tip..."
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1 flex items-center gap-1.5">
                                <Check className="w-3 h-3 text-emerald-400" />{" "}
                                Correct Text
                              </label>
                              <textarea
                                rows={2}
                                value={card.feedback_correct || ""}
                                onChange={(e) =>
                                  handleCardChange(
                                    card.id,
                                    "feedback_correct",
                                    e.target.value,
                                  )
                                }
                                className="w-full bg-slate-50 border-2 border-transparent focus:border-emerald-500/20 p-3 rounded-xl outline-none font-medium text-slate-600 text-xs resize-none"
                                placeholder="Success message..."
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1 flex items-center gap-1.5">
                                <X className="w-3 h-3 text-rose-400" />{" "}
                                Incorrect Text
                              </label>
                              <textarea
                                rows={2}
                                value={card.feedback_incorrect || ""}
                                onChange={(e) =>
                                  handleCardChange(
                                    card.id,
                                    "feedback_incorrect",
                                    e.target.value,
                                  )
                                }
                                className="w-full bg-slate-50 border-2 border-transparent focus:border-rose-500/20 p-3 rounded-xl outline-none font-medium text-slate-600 text-xs resize-none"
                                placeholder="Fail message..."
                              />
                            </div>
                          </div>

                          {/* Card Footer: Settings */}
                          <div className="pt-6 border-t border-slate-100 flex items-center justify-between flex-wrap gap-4">
                            <div className="flex items-center gap-4">
                              <div className="flex bg-slate-100 p-1 rounded-lg gap-1">
                                {DIFFICULTY_LEVELS.map((lvl) => (
                                  <button
                                    key={lvl.value}
                                    onClick={() =>
                                      handleCardChange(
                                        card.id,
                                        "difficulty",
                                        lvl.value,
                                      )
                                    }
                                    className={`px-3 py-1.5 rounded-md text-[9px] font-black uppercase transition-all ${card.difficulty === lvl.value ? `${lvl.color} shadow-sm` : "text-slate-400 hover:bg-white"}`}
                                  >
                                    {lvl.label}
                                  </button>
                                ))}
                              </div>

                              <div className="flex items-center gap-3">
                                <div className="flex items-center gap-1.5">
                                  <Clock className="w-3 h-3 text-slate-400" />
                                  <input
                                    type="number"
                                    value={card.timer ?? ""}
                                    onChange={(e) =>
                                      handleCardChange(
                                        card.id,
                                        "timer",
                                        e.target.value === ""
                                          ? ""
                                          : parseInt(e.target.value),
                                      )
                                    }
                                    className="w-12 bg-white border border-slate-200 p-1 rounded-md font-black text-slate-700 text-[10px] text-center"
                                  />
                                  <span className="text-[8px] font-bold text-slate-400 uppercase tracking-tighter">
                                    sec
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <Trophy className="w-3 h-3 text-indigo-400" />
                                  <input
                                    type="number"
                                    value={card.points ?? ""}
                                    onChange={(e) =>
                                      handleCardChange(
                                        card.id,
                                        "points",
                                        e.target.value === ""
                                          ? ""
                                          : parseInt(e.target.value),
                                      )
                                    }
                                    className="w-12 bg-white border border-slate-200 p-1 rounded-md font-black text-indigo-600 text-[10px] text-center"
                                  />
                                  <span className="text-[8px] font-bold text-slate-400 uppercase tracking-tighter">
                                    pts
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-300 italic">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Auto-saved
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {renderPagination()}
            </div>
          );
        })()}

        <button
          onClick={handleAddCard}
          className="w-full py-8 bg-white rounded-[2rem] border-2 border-dashed border-slate-200 text-slate-400 hover:text-indigo-600 hover:border-indigo-300 hover:bg-indigo-50/10 transition-all flex flex-col items-center justify-center gap-2 group shadow-sm active:scale-[0.99]"
        >
          <div className="w-10 h-10 rounded-xl bg-slate-50 flex items-center justify-center group-hover:bg-indigo-100/50 transition-colors">
            <Plus className="w-6 h-6" />
          </div>
          <span className="font-black text-sm tracking-tight">
            Add New Task Card
          </span>
        </button>
        </div>
      </>
      )}
      {/* Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 backdrop-blur-md bg-slate-900/40 animate-in fade-in duration-300">
          <div className="bg-white w-full max-w-4xl max-h-[85vh] rounded-[3rem] shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-300">
            <div className="p-8 border-b border-slate-100 flex items-center justify-between bg-indigo-600 text-white">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-white/20 rounded-2xl flex items-center justify-center backdrop-blur-sm">
                  <Library className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-2xl font-black tracking-tight">
                    {importSource === "vocab"
                      ? "Thư viện cá nhân"
                      : "Kho từ vựng hệ thống"}
                  </h3>
                  <div className="flex items-center gap-2 mt-1">
                    <button
                      onClick={() => {
                        setSelectedVocabIds([]);
                        setImportSource("dict");
                      }}
                      className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all ${importSource === "dict" ? "bg-white text-indigo-600" : "bg-white/10 text-white hover:bg-white/20"}`}
                    >
                      Kho hệ thống
                    </button>
                    <button
                      onClick={() => {
                        setSelectedVocabIds([]);
                        setImportSource("vocab");
                      }}
                      className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest transition-all ${importSource === "vocab" ? "bg-white text-indigo-600" : "bg-white/10 text-white hover:bg-white/20"}`}
                    >
                      Thư viện cá nhân
                    </button>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setShowImportModal(false)}
                className="w-10 h-10 rounded-full hover:bg-white/20 flex items-center justify-center transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center gap-4">
              <div className="flex-1 min-w-[300px] relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder={
                    importSource === "dict"
                      ? "Tìm kiếm từ vựng trong kho hệ thống..."
                      : "Tìm kiếm trong thư viện cá nhân..."
                  }
                  value={importSearch}
                  onChange={(e) => {
                    setSelectedVocabIds([]);
                    setImportSearch(e.target.value);
                  }}
                  className="w-full bg-white border border-slate-200 pl-11 pr-4 py-3 rounded-2xl outline-none focus:border-indigo-500/30 transition-all font-bold text-slate-700"
                />
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  {[10, 50].map((n) => (
                    <button
                      key={n}
                      disabled={vocabLoading}
                      onClick={() => handleAutoImport(n)}
                      className="px-4 py-2.5 bg-white border border-slate-200 text-indigo-600 font-black text-[10px] uppercase tracking-widest rounded-xl hover:bg-indigo-50 hover:border-indigo-200 transition-all active:scale-95"
                    >
                      +{n}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 bg-white border border-slate-200 pl-3 pr-1.5 py-1.5 rounded-2xl shadow-sm">
                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">
                    Count:
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    disabled={vocabLoading}
                    value={customImportCount}
                    onChange={(e) =>
                      setCustomImportCount(
                        Math.max(1, parseInt(e.target.value) || 1),
                      )
                    }
                    className="w-16 py-0.5 outline-none font-black text-slate-700 text-xs bg-transparent"
                  />
                  <button
                    disabled={vocabLoading}
                    onClick={() => handleAutoImport(customImportCount)}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 text-white font-black text-[10px] uppercase tracking-widest rounded-xl transition-all shadow-md shadow-indigo-100 flex items-center gap-1.5 active:scale-95"
                  >
                    <Sparkles className="w-3.5 h-3.5 fill-current" />
                    Auto Import
                  </button>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {vocabLoading ? (
                <div className="col-span-full py-20 flex flex-col items-center justify-center gap-4">
                  <div className="w-10 h-10 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin" />
                  <p className="font-black text-slate-400 uppercase tracking-widest text-[10px]">
                    {importSource === "dict"
                      ? "Đang tải từ vựng hệ thống..."
                      : "Đang tải thư viện cá nhân..."}
                  </p>
                </div>
              ) : vocabList.length === 0 ? (
                <div className="col-span-full py-20 text-center">
                  <div className="w-20 h-20 bg-slate-100 rounded-[2rem] flex items-center justify-center mx-auto mb-4">
                    <BookOpen className="w-8 h-8 text-slate-300" />
                  </div>
                  <p className="font-black text-slate-400">
                    {importSource === "dict"
                      ? "Không tìm thấy từ vựng phù hợp trong kho hệ thống."
                      : "Thư viện cá nhân của bạn chưa có từ vựng nào."}
                  </p>
                </div>
              ) : (
                vocabList
                  .filter(
                    (v) =>
                      !importSearch.trim() ||
                      v.word
                        .toLowerCase()
                        .includes(importSearch.trim().toLowerCase()) ||
                      v.meaning_vi
                        ?.toLowerCase()
                        .includes(importSearch.trim().toLowerCase()),
                  )
                  .map((vocab) => (
                    <div
                      key={vocab.id}
                      onClick={() => {
                        setSelectedVocabIds((prev) =>
                          prev.includes(vocab.id)
                            ? prev.filter((id) => id !== vocab.id)
                            : [...prev, vocab.id],
                        );
                      }}
                      className={`p-5 rounded-3xl border-2 cursor-pointer transition-all flex items-start gap-4 ${selectedVocabIds.includes(vocab.id) ? "bg-indigo-50 border-indigo-500 shadow-lg shadow-indigo-100" : "bg-white border-slate-100 hover:border-indigo-200"}`}
                    >
                      <div
                        className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all ${selectedVocabIds.includes(vocab.id) ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-slate-200 text-transparent"}`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <h4 className="font-black text-slate-800 text-lg leading-tight">
                          {vocab.word}
                        </h4>
                        <p className="text-sm font-bold text-slate-500 mt-1 line-clamp-1">
                          {vocab.meaning_vi || "No meaning"}
                        </p>
                        <div className="flex items-center gap-2 mt-3">
                          <span className="px-2 py-0.5 bg-slate-100 rounded text-[8px] font-black uppercase text-slate-400">
                            {vocab.word.length < 5
                              ? "Easy"
                              : vocab.word.length <= 8
                                ? "Medium"
                                : "Hard"}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))
              )}
            </div>

            <div className="p-8 border-t border-slate-100 bg-white flex items-center justify-between">
              <p className="text-sm font-bold text-slate-400">
                <span className="text-indigo-600 font-black">
                  {selectedVocabIds.length}
                </span>{" "}
                từ đã chọn
              </p>
              <div className="flex gap-4">
                <button
                  onClick={() => setShowImportModal(false)}
                  className="px-8 py-3 font-black text-slate-400 hover:text-slate-600 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleImportSelected}
                  disabled={selectedVocabIds.length === 0}
                  className="px-10 py-3 bg-indigo-600 disabled:bg-slate-200 text-white font-black rounded-2xl shadow-xl shadow-indigo-100 transition-all active:scale-95 flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  Import Selected
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI Generate Modal */}
      {showAIModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-[2rem] shadow-2xl max-w-lg w-full overflow-hidden animate-in zoom-in-95 duration-300 flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-purple-50 to-indigo-50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-500 to-indigo-500 text-white flex items-center justify-center shadow-md">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-black text-slate-800 tracking-tight">
                    Tạo thẻ tự động bằng AI
                  </h2>
                  <p className="text-xs text-indigo-600/80 font-bold">
                    Hệ thống tạo Flashcards bằng AI
                  </p>
                </div>
              </div>
              <button
                onClick={() => !aiLoading && setShowAIModal(false)}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-white/50 text-slate-400 hover:bg-white hover:text-slate-600 transition-all"
                disabled={aiLoading}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              <div className="space-y-2">
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest">
                  Yêu cầu (Prompt)
                </label>
                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Ví dụ: Tạo 10 từ vựng tiếng Anh chủ đề Công Nghệ Thông Tin..."
                  className="w-full bg-slate-50 border-2 border-transparent focus:border-purple-500/20 focus:bg-white px-4 py-3 rounded-xl outline-none transition-all text-sm font-medium text-slate-700 min-h-[100px] resize-none"
                  disabled={aiLoading}
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest">
                  Độ khó (Có thể chọn nhiều)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {DIFFICULTY_LEVELS.map((diff) => {
                    const isSelected = aiDifficulty.includes(diff.value);
                    return (
                      <button
                        key={diff.value}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            if (aiDifficulty.length > 1) {
                              setAiDifficulty(aiDifficulty.filter((d) => d !== diff.value));
                            }
                          } else {
                            setAiDifficulty([...aiDifficulty, diff.value]);
                          }
                        }}
                        disabled={aiLoading}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                          isSelected
                            ? diff.color
                            : "bg-slate-50 text-slate-500 border-transparent hover:bg-slate-100"
                        }`}
                      >
                        {diff.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest">
                  Số lượng thẻ muốn sinh (AI Count)
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {[10, 50, 100, 200, 300].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setAiCount(num)}
                      disabled={aiLoading}
                      className={`py-2 px-1 rounded-xl text-xs font-black transition-all ${
                        aiCount === num
                          ? "bg-indigo-600 text-white shadow-md shadow-indigo-100"
                          : "bg-slate-50 text-slate-500 hover:bg-slate-100"
                      }`}
                    >
                      {num} thẻ
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest">
                  Cấu hình bổ sung
                </label>
                <div className="flex flex-col gap-2">
                  <label className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl cursor-pointer hover:bg-slate-100 transition-colors">
                    <input
                      type="checkbox"
                      checked={aiHint}
                      disabled={aiLoading}
                      onChange={(e) => setAiHint(e.target.checked)}
                      className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
                    />
                    <div>
                      <span className="text-sm font-bold text-slate-700 block">Tạo gợi ý học tập (Hints)</span>
                      <span className="text-[10px] text-slate-400 font-medium block">AI sẽ tự động sinh giải nghĩa hoặc mẹo nhớ nhanh bằng tiếng Việt cho từ</span>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            <div className="p-6 bg-slate-50 border-t border-slate-100 flex justify-end gap-3 rounded-b-[2rem]">
              <button
                onClick={() => setShowAIModal(false)}
                disabled={aiLoading}
                className="px-5 py-2.5 bg-white text-slate-600 font-bold rounded-xl border border-slate-200 hover:bg-slate-50 transition-all disabled:opacity-50"
              >
                Hủy bỏ
              </button>
              <button
                onClick={handleAIGenerate}
                disabled={aiLoading}
                className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-600 hover:to-indigo-700 text-white font-bold rounded-xl transition-all shadow-md shadow-indigo-100 disabled:opacity-70"
              >
                {aiLoading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Đang tạo {aiCount} thẻ...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Tạo thẻ ngay</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
