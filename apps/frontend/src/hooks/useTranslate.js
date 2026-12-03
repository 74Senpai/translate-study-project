import { useState, useEffect, useCallback, useRef } from "react";
import { translate } from "@/services/translateApi";
import { POS_REFERENCE } from "@/constants/pos";
import { useAuth } from "@/hooks/useAuth";
import { replaceWordInText } from "@/utils/text";

const DEBOUNCE_MS = 600;

/**
 * Custom hook that encapsulates all translate state and logic.
 *
 * Returns:
 *  - inputText / setInputText  — controlled textarea value
 *  - mode / setMode            — { source_lang, target_lang } as JSON string
 *  - apiData                   — accumulated stream data { data, pos_tags, vocabularies }
 *  - analysisData              — list of sentence grammar analysis items
 *  - typoData                  — list of typo suggestions { origin_text, correction, candidates }
 *  - isLoading                 — true while request in flight
 *  - isVocabLoading            — true while waiting for VOCAB event
 *  - error                     — error message string | null
 *  - activeFilters / toggleFilter / resetFilters — POS filter state
 */
const mergeVocabList = (existingList = [], incomingList = []) => {
  const merged = [...existingList];
  const seen = new Map();
  merged.forEach((v, idx) => {
    const key = `${(v.word || "").toLowerCase()}::${(v.context_sentence || "").trim().toLowerCase()}`;
    seen.set(key, idx);
  });

  for (const v of incomingList) {
    const key = `${(v.word || "").toLowerCase()}::${(v.context_sentence || "").trim().toLowerCase()}`;
    if (seen.has(key)) {
      const idx = seen.get(key);
      merged[idx] = { ...merged[idx], ...v };
    } else {
      seen.set(key, merged.length);
      merged.push(v);
    }
  }
  return merged;
};

const mergeVocabIntoPosTags = (posTags = [], vocabularies = []) => {
  if (!Array.isArray(posTags) || posTags.length === 0) return posTags;
  if (!Array.isArray(vocabularies) || vocabularies.length === 0) return posTags;

  const bySentenceWord = new Map();
  const byWord = new Map();

  for (const v of vocabularies) {
    if (!v?.word) continue;
    const wKey = v.word.toLowerCase();
    const sKey = (v.context_sentence || "").trim().toLowerCase();
    if (sKey) {
      bySentenceWord.set(`${wKey}::${sKey}`, v);
    }
    if (!byWord.has(wKey)) {
      byWord.set(wKey, v);
    }
  }

  return posTags.map((t) => {
    const tWord = (t.text || "").toLowerCase();
    const tLemma = (t.lemma || "").toLowerCase();
    const tSentence = (t.sentence || "").trim().toLowerCase();

    const vItem =
      (tSentence && bySentenceWord.get(`${tWord}::${tSentence}`)) ||
      (tSentence && bySentenceWord.get(`${tLemma}::${tSentence}`)) ||
      byWord.get(tWord) ||
      byWord.get(tLemma);

    if (!vItem) return t;

    return {
      ...t,
      meaning: vItem.contextual_meaning || t.meaning || "",
      definition: vItem.concept_definition || t.definition || "",
      definition_vi: vItem.definition_vi || t.definition_vi || "",
      example: vItem.simple_example || t.example || "",
      synonyms: vItem.synonyms?.length ? vItem.synonyms : (t.synonyms || []),
      antonyms: vItem.antonyms?.length ? vItem.antonyms : (t.antonyms || []),
      ipa: vItem.ipa || t.ipa || "",
    };
  });
};

export function useTranslate() {
  useAuth();
  const [inputText, setInputText] = useState("");
  const [mode, setMode] = useState(() => {
    const stored = localStorage.getItem("setting_translate_mode");
    return stored
      ? stored
      : JSON.stringify({
          source_lang: "vi",
          target_lang: "en",
        });
  });

  const [apiData, setApiData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isVocabLoading, setIsVocabLoading] = useState(false);
  const [error, setError] = useState(null);
  const [analysisData, setAnalysisData] = useState(null);
  const [typoData, setTypoData] = useState([]);
  const [backendTypoWords, setBackendTypoWords] = useState([]);

  // Persistence for UI settings
  const [showResultDetails, setShowResultDetails] = useState(() => {
    const saved = localStorage.getItem("setting_show_result_details");
    return saved !== null ? JSON.parse(saved) : true;
  });

  const [showAnalysis, setShowAnalysis] = useState(() => {
    const saved = localStorage.getItem("setting_show_analysis");
    return saved !== null ? JSON.parse(saved) : true;
  });

  const [showTypoSuggestions, setShowTypoSuggestions] = useState(() => {
    const saved = localStorage.getItem("setting_show_typo_suggestions");
    return saved !== null ? JSON.parse(saved) : true;
  });

  const [activeFilters, setActiveFilters] = useState(
    Object.keys(POS_REFERENCE),
  );

  // Refs to mirror current state & track what options have been fetched for the active input+mode
  const apiDataRef = useRef(null);
  const analysisDataRef = useRef(null);
  const typoDataRef = useRef([]);
  const controllerRef = useRef(null);
  const fetchedRef = useRef({
    key: "",
    translate: false,
    analysis: false,
    vocab: false,
    typo: false,
    stats: false,
  });
  const inFlightRef = useRef({
    key: "",
    translate: false,
    analysis: false,
    vocab: false,
    typo: false,
    stats: false,
  });

  useEffect(() => {
    apiDataRef.current = apiData;
  }, [apiData]);

  useEffect(() => {
    analysisDataRef.current = analysisData;
  }, [analysisData]);

  useEffect(() => {
    typoDataRef.current = typoData;
  }, [typoData]);

  useEffect(() => {
    localStorage.setItem(
      "setting_show_result_details",
      JSON.stringify(showResultDetails),
    );
  }, [showResultDetails]);

  useEffect(() => {
    localStorage.setItem("setting_show_analysis", JSON.stringify(showAnalysis));
  }, [showAnalysis]);

  useEffect(() => {
    localStorage.setItem(
      "setting_show_typo_suggestions",
      JSON.stringify(showTypoSuggestions),
    );
  }, [showTypoSuggestions]);

  useEffect(() => {
    localStorage.setItem("setting_translate_mode", mode);
  }, [mode]);

  const toggleFilter = useCallback((pos) => {
    setActiveFilters((prev) =>
      prev.includes(pos) ? prev.filter((p) => p !== pos) : [...prev, pos],
    );
  }, []);

  const resetFilters = useCallback(() => {
    setActiveFilters(Object.keys(POS_REFERENCE));
  }, []);

  const handleTranslate = useCallback(
    async (
      text,
      currentMode,
      activeOptions,
      { incremental = false, key = "" } = {},
    ) => {
      if (!text.trim()) {
        setApiData(null);
        setAnalysisData(null);
        setTypoData([]);
        setBackendTypoWords([]);
        setError(null);
        setIsLoading(false);
        setIsVocabLoading(false);
        return;
      }

      setIsLoading(true);
      if (activeOptions.vocab) {
        setIsVocabLoading(true);
      }
      setError(null);

      // Cancel any previous request
      if (controllerRef.current) {
        controllerRef.current.abort();
      }
      const controller = new AbortController();
      controllerRef.current = controller;

      if (!incremental) {
        fetchedRef.current = {
          key,
          translate: false,
          analysis: false,
          vocab: false,
          typo: false,
          stats: false,
        };
      }
      inFlightRef.current = {
        key,
        translate: Boolean(activeOptions.translate),
        analysis: Boolean(activeOptions.analysis),
        vocab: Boolean(activeOptions.vocab),
        typo: Boolean(activeOptions.typo),
        stats: Boolean(activeOptions.stats),
      };

      const existingApi = incremental ? apiDataRef.current : null;
      let accumApiData = {
        translated_text: existingApi?.translated_text || "",
        structure: existingApi?.structure || undefined,
        data: {
          ...(existingApi?.data || {}),
          original_text: text,
          translated_text: existingApi?.data?.translated_text || "",
          source_lang: currentMode?.source_lang || "vi",
        },
        pos_tags:
          incremental && !activeOptions.analysis && existingApi?.pos_tags
            ? [...existingApi.pos_tags]
            : [],
        vocabularies:
          incremental && !activeOptions.vocab && existingApi?.vocabularies
            ? [...existingApi.vocabularies]
            : [],
      };

      let accumAnalysis =
        incremental && !activeOptions.analysis && Array.isArray(analysisDataRef.current)
          ? [...analysisDataRef.current]
          : [];
      let accumTypos =
        incremental && !activeOptions.typo && Array.isArray(typoDataRef.current)
          ? [...typoDataRef.current]
          : [];

      if (!incremental || activeOptions.typo) {
        setTypoData([]);
        setBackendTypoWords([]);
      }

      try {
        for await (const message of translate(
          text,
          currentMode,
          controller.signal,
          activeOptions,
        )) {
          if (!message) continue;

          const { type_response, data } = message;

          if (type_response === "TYPO" && data) {
            fetchedRef.current.typo = true;
            if (data.words && Array.isArray(data.words)) {
              accumTypos = [...accumTypos, ...data.words];
              const seen = new Set();
              const uniqueTypos = [];
              for (const w of accumTypos) {
                const typoKey = (w.origin_text || "").toLowerCase();
                if (!seen.has(typoKey)) {
                  seen.add(typoKey);
                  uniqueTypos.push(w);
                }
              }
              setTypoData(uniqueTypos);
              setBackendTypoWords(uniqueTypos);
            }
          } else if (type_response === "TRANSLATE" && data) {
            fetchedRef.current.translate = true;
            const newTranslatedText =
              data.translated_text ||
              accumApiData.data?.translated_text ||
              accumApiData.translated_text ||
              "";
            accumApiData = {
              ...accumApiData,
              translated_text: newTranslatedText,
              data: {
                ...accumApiData.data,
                ...data,
                original_text: text,
                translated_text: newTranslatedText,
              },
            };
            setApiData({ ...accumApiData });
          } else if (type_response === "ANALYSIS" && data) {
            fetchedRef.current.analysis = true;
            if (data.tokens && Array.isArray(data.tokens)) {
              const mappedPosTags = data.tokens.map((t) => ({
                text: t.text,
                pos: t.pos || "IGNORE",
                meaning: "",
                lemma: t.lemma || t.dictionary_form || t.text,
                sentence: data.original_text || text,
                tense: data.sentence_info?.tense,
                sentence_type: data.sentence_info?.form_type,
              }));
              const combinedPos = mergeVocabIntoPosTags(
                [...accumApiData.pos_tags, ...mappedPosTags],
                accumApiData.vocabularies,
              );
              accumApiData = {
                ...accumApiData,
                structure: data.structure || accumApiData.structure,
                pos_tags: combinedPos,
              };
              setApiData({ ...accumApiData });
            }

            if (data.sentence_info) {
              const rawTense = data.sentence_info.tense;
              const tenseVal =
                !rawTense || rawTense === "Unknown"
                  ? "Không xác định"
                  : rawTense;

              const rawComplexity = data.sentence_info.complexity;
              const complexityVal =
                !rawComplexity || rawComplexity === "Unknown"
                  ? "Không xác định"
                  : rawComplexity;

              const rawVoice = data.sentence_info.voice;
              const voiceVal =
                !rawVoice || rawVoice === "Unknown"
                  ? "unknown"
                  : rawVoice.toLowerCase();

              const analysisItem = {
                sentence: data.original_text || text,
                tense: {
                  tense: tenseVal,
                  signal_words: [],
                },
                sentence_types: [{ type: complexityVal, signal_words: [] }],
                voice: voiceVal,
                is_negative:
                  data.sentence_info.rule_explanation
                    ?.toLowerCase()
                    .includes("phủ định") || false,
                is_question: data.sentence_info.form_type === "Interrogative",
                rule_explanation: data.sentence_info.rule_explanation,
                structure: data.structure,
              };
              accumAnalysis = [...accumAnalysis, analysisItem];
              setAnalysisData([...accumAnalysis]);
            }
          } else if (type_response === "VOCAB" && data) {
            fetchedRef.current.vocab = true;
            const vocabs = data.vocabularies || [];
            if (Array.isArray(vocabs) && vocabs.length > 0) {
              const mergedVocabs = mergeVocabList(
                accumApiData.vocabularies,
                vocabs,
              );
              const updatedPos = mergeVocabIntoPosTags(
                accumApiData.pos_tags,
                mergedVocabs,
              );
              accumApiData = {
                ...accumApiData,
                pos_tags: updatedPos,
                vocabularies: mergedVocabs,
              };
              setApiData({ ...accumApiData });
            }
          }
        }

        // Stream completed cleanly: mark all requested options as fetched
        if (fetchedRef.current.key === key) {
          fetchedRef.current = {
            key,
            translate:
              fetchedRef.current.translate || Boolean(activeOptions.translate),
            analysis:
              fetchedRef.current.analysis || Boolean(activeOptions.analysis),
            vocab: fetchedRef.current.vocab || Boolean(activeOptions.vocab),
            typo: fetchedRef.current.typo || Boolean(activeOptions.typo),
            stats: fetchedRef.current.stats || Boolean(activeOptions.stats),
          };
        }
      } catch (err) {
        if (err.name === "AbortError") return;
        setError(err.message || "Đã xảy ra lỗi khi dịch");
      } finally {
        if (controllerRef.current === controller) {
          inFlightRef.current = {
            key: "",
            translate: false,
            analysis: false,
            vocab: false,
            typo: false,
            stats: false,
          };
          setIsLoading(false);
          setIsVocabLoading(false);
        }
      }
    },
    [],
  );

  // Smart translate trigger: debounces text/mode changes, and skips/incrementally fetches option changes
  useEffect(() => {
    const parsedMode = JSON.parse(mode);
    const trimmedText = inputText.trim();
    const requestKey = `${trimmedText}::${mode}`;

    if (!trimmedText) {
      if (controllerRef.current) {
        controllerRef.current.abort();
      }
      fetchedRef.current = {
        key: "",
        translate: false,
        analysis: false,
        vocab: false,
        typo: false,
        stats: false,
      };
      inFlightRef.current = {
        key: "",
        translate: false,
        analysis: false,
        vocab: false,
        typo: false,
        stats: false,
      };
      const resetTimer = setTimeout(() => {
        setApiData(null);
        setAnalysisData(null);
        setTypoData([]);
        setBackendTypoWords([]);
        setError(null);
        setIsLoading(false);
        setIsVocabLoading(false);
      }, 0);
      return () => clearTimeout(resetTimer);
    }

    const needAnalysis = Boolean(showResultDetails || showAnalysis);
    const needVocab = Boolean(showResultDetails || showAnalysis);
    const needTypo =
      Boolean(showTypoSuggestions) && parsedMode.source_lang === "en";

    const isSameInput = fetchedRef.current.key === requestKey;

    if (isSameInput) {
      const hasOrFetching = (opt) =>
        Boolean(fetchedRef.current[opt]) ||
        (inFlightRef.current.key === requestKey &&
          Boolean(inFlightRef.current[opt]));

      const missingAnalysis = needAnalysis && !hasOrFetching("analysis");
      const missingVocab = needVocab && !hasOrFetching("vocab");
      const missingTypo = needTypo && !hasOrFetching("typo");

      if (!missingAnalysis && !missingVocab && !missingTypo) {
        return;
      }

      const needTranslateForViEn =
        parsedMode.source_lang === "vi" && (missingAnalysis || missingVocab);
      const keepInFlight = inFlightRef.current.key === requestKey;

      handleTranslate(
        inputText,
        parsedMode,
        {
          translate: !fetchedRef.current.translate || needTranslateForViEn,
          analysis:
            missingAnalysis ||
            (keepInFlight && inFlightRef.current.analysis && !fetchedRef.current.analysis),
          vocab:
            missingVocab ||
            (keepInFlight && inFlightRef.current.vocab && !fetchedRef.current.vocab),
          typo:
            missingTypo ||
            (keepInFlight && inFlightRef.current.typo && !fetchedRef.current.typo),
          stats: !fetchedRef.current.stats,
        },
        { incremental: true, key: requestKey },
      );
      return;
    }

    const timer = setTimeout(() => {
      handleTranslate(
        inputText,
        parsedMode,
        {
          translate: true,
          analysis: needAnalysis,
          vocab: needVocab,
          typo: needTypo,
          stats: true,
        },
        { incremental: false, key: requestKey },
      );
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [
    inputText,
    mode,
    showAnalysis,
    showResultDetails,
    showTypoSuggestions,
    handleTranslate,
  ]);

  const clearInput = useCallback(() => {
    if (controllerRef.current) {
      controllerRef.current.abort();
    }
    fetchedRef.current = {
      key: "",
      translate: false,
      analysis: false,
      vocab: false,
      typo: false,
      stats: false,
    };
    setInputText("");
    setApiData(null);
    setAnalysisData(null);
    setTypoData([]);
    setBackendTypoWords([]);
    setError(null);
    setIsLoading(false);
    setIsVocabLoading(false);
  }, []);

  const changeMode = useCallback((newMode) => {
    if (controllerRef.current) {
      controllerRef.current.abort();
    }
    fetchedRef.current = {
      key: "",
      translate: false,
      analysis: false,
      vocab: false,
      typo: false,
      stats: false,
    };
    setMode(JSON.stringify(newMode));
    setInputText("");
    setApiData(null);
    setAnalysisData(null);
    setTypoData([]);
    setBackendTypoWords([]);
    setError(null);
    setIsLoading(false);
    setIsVocabLoading(false);
  }, []);

  const applyTypoSuggestion = useCallback((originText, replacementWord) => {
    setInputText((prev) => replaceWordInText(prev, originText, replacementWord));
    setTypoData((prev) =>
      prev.filter(
        (item) => item.origin_text.toLowerCase() !== originText.toLowerCase(),
      ),
    );
  }, []);

  const applyAllTypoSuggestions = useCallback(() => {
    setInputText((prev) => {
      let updated = prev;
      typoData.forEach((item) => {
        updated = replaceWordInText(updated, item.origin_text, item.correction);
      });
      return updated;
    });
    setTypoData([]);
    setBackendTypoWords([]);
  }, [typoData]);

  const dismissTypoSuggestion = useCallback((originText) => {
    setTypoData((prev) =>
      prev.filter(
        (item) => item.origin_text.toLowerCase() !== originText.toLowerCase(),
      ),
    );
  }, []);

  const confirmBackendTypo = useCallback((correctedText) => {
    setInputText(correctedText);
    setBackendTypoWords([]);
    setTypoData([]);
  }, []);

  const cancelBackendTypo = useCallback(() => {
    setBackendTypoWords([]);
    setTypoData([]);
  }, []);

  return {
    inputText,
    setInputText,
    mode,
    changeMode,
    apiData,
    analysisData,
    typoData,
    backendTypoWords,
    confirmBackendTypo,
    cancelBackendTypo,
    showResultDetails,
    setShowResultDetails,
    showAnalysis,
    setShowAnalysis,
    showTypoSuggestions,
    setShowTypoSuggestions,
    applyTypoSuggestion,
    applyAllTypoSuggestions,
    dismissTypoSuggestion,
    isLoading,
    isVocabLoading,
    error,
    activeFilters,
    toggleFilter,
    resetFilters,
    clearInput,
  };
}
