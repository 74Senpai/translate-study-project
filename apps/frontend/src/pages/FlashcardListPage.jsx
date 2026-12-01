import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Layers,
  Play,
  Clock,
  Search,
  BookOpen,
  Star,
  Lock,
  Unlock,
  AlertCircle,
  X,
  Key,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  Boxes,
  RotateCcw,
} from "lucide-react";
import axiosInstance from "@/services/axiosInstance";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { Helmet } from "react-helmet-async";
import { useAuth } from "@/hooks/useAuth";

const DEFAULT_LEITNER_BOXES = [
  { box: 1, day_repetition: 1, count: 0, ready_count: 0 },
  { box: 2, day_repetition: 2, count: 0, ready_count: 0 },
  { box: 3, day_repetition: 5, count: 0, ready_count: 0 },
  { box: 4, day_repetition: 8, count: 0, ready_count: 0 },
  { box: 5, day_repetition: 14, count: 0, ready_count: 0 },
];

export default function FlashcardListPage() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [sets, setSets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSet, setSelectedSet] = useState(null);
  const [fetchingUsage, setFetchingUsage] = useState(false);
  const [usageData, setUsageData] = useState(null);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [leitnerStats, setLeitnerStats] = useState(null);
  const [loadingLeitner, setLoadingLeitner] = useState(false);
  const [selectedBoxMode, setSelectedBoxMode] = useState("default");

  const activeSetIdRef = useRef(null);
  const repConfigCacheRef = useRef(null);

  const fetchSets = useCallback(async () => {
    try {
      setFetchError(false);
      setLoading(true);
      const { data } = await axiosInstance.get("/flashcards");
      setSets(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("Failed to fetch flashcard sets:", err);
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchLeitnerStats = useCallback(async () => {
    try {
      setLoadingLeitner(true);

      if (isAuthenticated) {
        try {
          const { data } = await axiosInstance.get(
            "/flashcards/user-leitner-stats",
          );
          if (data && data.box_details && data.box_details.length > 0) {
            setLeitnerStats(data);
            return;
          }
        } catch {
          // Fallback sang repetition-config bên dưới
        }
      }

      if (repConfigCacheRef.current) {
        setLeitnerStats((prev) => ({
          ...prev,
          box_details: repConfigCacheRef.current,
        }));
        return;
      }

      const { data: cfg } = await axiosInstance.get(
        "/flashcards/repetition-config",
      );
      if (cfg && Array.isArray(cfg.boxes)) {
        const fallbackDetails = cfg.boxes.map((days, idx) => ({
          box: idx + 1,
          day_repetition: days,
          count: 0,
          ready_count: 0,
        }));
        repConfigCacheRef.current = fallbackDetails;
        setLeitnerStats((prev) => ({
          ...prev,
          box_details: fallbackDetails,
        }));
      }
    } catch {
      // Fallback mặc định cuối cùng
    } finally {
      setLoadingLeitner(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    fetchSets();
  }, [fetchSets]);

  useEffect(() => {
    if (
      isAuthenticated &&
      sets.some((s) => s.set_type === "user_dynamic") &&
      !leitnerStats
    ) {
      fetchLeitnerStats();
    }
  }, [isAuthenticated, sets, leitnerStats, fetchLeitnerStats]);

  useEffect(() => {
    const isModalOpen = Boolean(selectedSet || showInviteModal);
    if (!isModalOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setSelectedSet(null);
        setShowInviteModal(false);
        setInviteError("");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedSet, showInviteModal]);

  const handleOpenSetDetails = async (set) => {
    if (!set?.id) return;

    activeSetIdRef.current = set.id;
    setSelectedSet(set);
    setSelectedBoxMode("default");
    setUsageData(null);
    setFetchingUsage(true);

    if (set.set_type === "user_dynamic") {
      fetchLeitnerStats();
    }

    try {
      const { data } = await axiosInstance.get(`/flashcards/${set.id}/usage`);
      if (activeSetIdRef.current === set.id) {
        setUsageData(data);
      }
    } catch (err) {
      console.error("Failed to fetch usage:", err);
    } finally {
      if (activeSetIdRef.current === set.id) {
        setFetchingUsage(false);
      }
    }
  };

  const handleJoinPrivateSet = async (e) => {
    e.preventDefault();
    if (!inviteCode.trim() || joining) return;
    try {
      setJoining(true);
      setInviteError("");
      const { data } = await axiosInstance.post("/flashcards/join-private", {
        invite_code: inviteCode.trim(),
      });
      setShowInviteModal(false);
      setInviteCode("");
      await fetchSets();
      if (data.set_id) {
        navigate(`/flashcards/play/${data.set_id}`);
      }
    } catch (err) {
      setInviteError(
        err.response?.data?.detail ||
          "Mã mời không hợp lệ hoặc bộ thẻ không tồn tại.",
      );
    } finally {
      setJoining(false);
    }
  };

  const filteredSets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sets
      .filter((set) => set.is_public !== false)
      .filter(
        (set) =>
          !q ||
          set.title?.toLowerCase().includes(q) ||
          set.description?.toLowerCase().includes(q),
      )
      .map((set) => {
        const isDynamicSet =
          set.is_dynamic ||
          set.set_type === "user_dynamic" ||
          set.set_type === "system_dynamic";
        const cards = set.cards || [];
        const totalCards = isDynamicSet ? 0 : (set.card_count ?? cards.length);
        const configuredPerPlay = set.settings?.total_cards || 20;
        const sessionCardCount = isDynamicSet
          ? configuredPerPlay
          : totalCards > 0
            ? Math.min(configuredPerPlay, totalCards)
            : configuredPerPlay;
        const averageTimer =
          !isDynamicSet && cards.length > 0 && cards[0]?.timer
            ? cards.reduce(
                (acc, card) =>
                  acc + (card.timer || set.settings?.per_card_timer || 15),
                0,
              ) / cards.length
            : set.settings?.per_card_timer || 15;
        const totalTimer =
          set.settings?.time_limit_mode === "total" &&
          set.settings?.total_time_limit
            ? set.settings.total_time_limit
            : Math.round(averageTimer * sessionCardCount);
        const formattedMaxTime =
          totalTimer >= 60
            ? `${Math.floor(totalTimer / 60)}m ${totalTimer % 60}s`
            : `${totalTimer}s`;

        return {
          ...set,
          _isDynamic: isDynamicSet,
          _totalCards: totalCards,
          _sessionCardCount: sessionCardCount,
          _formattedMaxTime: formattedMaxTime,
        };
      });
  }, [sets, searchQuery]);

  const remainingAttempts =
    usageData?.remaining_attempts ?? usageData?.remaining;
  const isUpcomingEvent =
    usageData?.event_status === "upcoming" ||
    usageData?.event_status === "not_started";
  const isEndedEvent = usageData?.event_status === "ended";
  const isUnlimitedAttempts =
    usageData?.daily_limit === 0 || (remainingAttempts ?? 0) > 10000;

  const isPlayBlocked =
    fetchingUsage ||
    usageData?.require_login ||
    usageData?.can_play === false ||
    remainingAttempts === 0 ||
    isUpcomingEvent ||
    isEndedEvent;

  return (
    <div className="max-w-7xl mx-auto p-5 md:p-8 font-sans min-h-screen flex flex-col">
      <Helmet>
        <title>Flashcard Library - DeepTranslate</title>
        <meta
          name="description"
          content="Master languages with our public interactive flashcard sets."
        />
      </Helmet>
      <Header />

      <main className="flex-1 py-6 md:py-12 px-0 sm:px-4">
        {/* Search & Actions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 md:gap-6 mb-8 md:mb-12">
          <div className="relative w-full md:max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4 md:w-5 md:h-5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm kiếm bộ flashcard..."
              className="w-full bg-white border border-slate-200 rounded-2xl py-3 md:py-4 pl-11 pr-10 outline-none text-sm md:text-base text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 transition-all shadow-sm font-semibold"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Xóa tìm kiếm"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between md:justify-end gap-3 sm:gap-4">
            <button
              onClick={() => setShowInviteModal(true)}
              className="flex items-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-black hover:bg-indigo-600 hover:text-white transition-all shadow-sm active:scale-95"
            >
              <Key className="w-4 h-4" />
              Nhập mã mời
            </button>
            <div className="h-5 w-px bg-slate-200 hidden sm:block" />
            <span className="text-slate-400 text-xs sm:text-sm font-bold uppercase tracking-wider">
              <b>{filteredSets.length}</b> bộ thẻ
            </span>
          </div>
        </div>

        {/* Loading Skeleton */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-8">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className={`bg-slate-100 rounded-[1.75rem] md:rounded-[2.5rem] h-64 md:h-80 animate-pulse ${
                  i > 3 ? "hidden md:block" : ""
                }`}
              />
            ))}
          </div>
        ) : fetchError ? (
          <div className="text-center py-14 sm:py-20 px-4 bg-rose-50/50 rounded-[2rem] md:rounded-[3rem] border border-rose-200/80">
            <div className="w-16 h-16 md:w-20 md:h-20 bg-white rounded-2xl md:rounded-3xl flex items-center justify-center mx-auto mb-5 text-rose-500 shadow-sm">
              <AlertCircle className="w-8 h-8 md:w-10 md:h-10" />
            </div>
            <h3 className="text-lg md:text-xl font-black text-slate-800 mb-2">
              Không thể tải danh sách bộ thẻ
            </h3>
            <p className="text-sm text-slate-500 font-medium mb-6">
              Vui lòng kiểm tra kết nối mạng và thử lại.
            </p>
            <button
              onClick={fetchSets}
              className="inline-flex items-center gap-2 px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm rounded-2xl transition-all active:scale-95 shadow-lg shadow-indigo-200"
            >
              <RotateCcw className="w-4 h-4" />
              Thử lại
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-8">
            {filteredSets.map((set) => {
              const dailyLimit = set.settings?.daily_limit ?? 5;
              const requiresLogin = dailyLimit > 0;

              return (
                <div
                  key={set.id}
                  onClick={() => handleOpenSetDetails(set)}
                  className="group bg-white rounded-[1.75rem] md:rounded-[2.5rem] p-5 sm:p-6 md:p-8 border border-slate-200 hover:border-indigo-500/30 hover:shadow-2xl hover:shadow-indigo-500/5 transition-all duration-300 relative flex flex-col h-full overflow-hidden cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2 mb-4 md:mb-6">
                    <div className="w-12 h-12 md:w-14 md:h-14 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-all duration-300 shrink-0">
                      <Layers className="w-6 h-6 md:w-7 md:h-7" />
                    </div>
                    <div className="flex items-center gap-1.5 md:gap-2 flex-wrap justify-end">
                      {requiresLogin ? (
                        <div className="flex items-center gap-1 px-2.5 py-1 bg-amber-50 border border-amber-200 rounded-full text-[10px] font-black text-amber-700 uppercase tracking-wider">
                          <Lock className="w-3 h-3" />
                          Cần đăng nhập
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 px-2.5 py-1 bg-emerald-50 border border-emerald-200 rounded-full text-[10px] font-black text-emerald-700 uppercase tracking-wider">
                          <Unlock className="w-3 h-3" />
                          Miễn phí
                        </div>
                      )}
                      <div className="flex items-center gap-1 px-2.5 py-1 bg-slate-50 rounded-full text-[10px] font-black text-slate-400 uppercase tracking-wider">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        Featured
                      </div>
                    </div>
                  </div>

                  <div className="flex-1">
                    <h3 className="text-lg md:text-xl font-black text-slate-800 mb-2 md:mb-3 group-hover:text-indigo-600 transition-colors line-clamp-2">
                      {set.title}
                    </h3>
                    <p className="text-slate-500 text-xs sm:text-sm font-medium mb-4 md:mb-6 line-clamp-3 leading-relaxed">
                      {set.description || "Chưa có mô tả cho bộ flashcard này."}
                    </p>
                  </div>

                  <div className="space-y-4 md:space-y-5 mt-auto pt-4 md:pt-5 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-4">
                      <div
                        className="flex items-center gap-1.5 text-slate-500"
                        title="Số thẻ mỗi lượt chơi"
                      >
                        <BookOpen className="w-4 h-4 text-slate-400" />
                        <span className="text-xs font-black">
                          {set._isDynamic
                            ? `${set._sessionCardCount} thẻ/lượt`
                            : set._sessionCardCount < set._totalCards
                              ? `${set._sessionCardCount}/${set._totalCards} thẻ`
                              : `${set._totalCards} thẻ`}
                        </span>
                      </div>
                      <div
                        className="flex items-center gap-1.5 text-slate-500"
                        title="Thời gian ước tính"
                      >
                        <Clock className="w-4 h-4 text-amber-500" />
                        <span className="text-xs font-black">
                          {set._formattedMaxTime}
                        </span>
                      </div>
                    </div>

                    {set.set_type === "user_dynamic" && (
                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-200/80 rounded-xl text-[11px] font-black text-indigo-700">
                          <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Cá nhân hóa</span>
                        </div>
                        <span className="text-[11px] font-bold text-slate-400">
                          Spaced Repetition
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenSetDetails(set);
                      }}
                      className="w-full flex items-center justify-center gap-2.5 py-3.5 md:py-4 bg-slate-900 group-hover:bg-indigo-600 text-white text-xs sm:text-sm font-black rounded-2xl transition-all duration-300 active:scale-95 shadow-lg shadow-slate-900/10 group-hover:shadow-indigo-500/20"
                    >
                      <Play className="w-4 h-4 md:w-5 md:h-5 fill-current" />
                      XEM CHI TIẾT
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!loading && !fetchError && filteredSets.length === 0 && (
          <div className="text-center py-14 sm:py-20 px-4 bg-slate-50 rounded-[2rem] md:rounded-[3rem] border border-dashed border-slate-200">
            <div className="w-16 h-16 md:w-20 md:h-20 bg-white rounded-2xl md:rounded-3xl flex items-center justify-center mx-auto mb-5 text-slate-300 shadow-sm">
              <Search className="w-8 h-8 md:w-10 md:h-10" />
            </div>
            <h3 className="text-lg md:text-xl font-black text-slate-800 mb-2">
              Không tìm thấy bộ thẻ nào
            </h3>
            <p className="text-sm text-slate-400 font-medium">
              Hãy thử tìm với từ khóa khác hoặc nhập mã mời.
            </p>
          </div>
        )}
      </main>

      {/* Set Details Modal / Mobile Bottom Sheet */}
      {selectedSet && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/50 backdrop-blur-md animate-in fade-in duration-200">
          <div
            className="absolute inset-0"
            onClick={() => setSelectedSet(null)}
          />
          <div className="relative w-full max-w-2xl max-h-[92dvh] sm:max-h-[90dvh] flex flex-col bg-white rounded-t-[2rem] sm:rounded-[2.5rem] shadow-2xl overflow-hidden animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200">
            {/* Mobile Drag Handle */}
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mt-3 sm:hidden shrink-0" />

            {/* Modal Header */}
            <div className="px-5 py-4 sm:p-8 sm:pb-4 flex items-start justify-between gap-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                <div className="w-11 h-11 sm:w-14 sm:h-14 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600 shrink-0">
                  <Layers className="w-5 h-5 sm:w-7 sm:h-7" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-2xl font-black text-slate-900 m-0 truncate">
                    {selectedSet.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <span className="text-[11px] sm:text-xs font-bold text-slate-400">
                      {selectedSet.set_type === "user_dynamic"
                        ? "Bộ thẻ cá nhân hóa"
                        : "Bộ thẻ Flashcard"}
                    </span>
                    {selectedSet.set_type === "user_dynamic" && (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-black text-[9px] sm:text-[10px] uppercase tracking-wider border border-indigo-100">
                        Leitner SRS
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSelectedSet(null)}
                aria-label="Đóng"
                className="p-2 hover:bg-slate-100 rounded-xl sm:rounded-2xl text-slate-400 hover:text-slate-600 transition-colors cursor-pointer border-none bg-transparent shrink-0"
              >
                <X className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </div>

            {/* Scrollable Modal Body */}
            <div className="px-5 py-4 sm:p-8 overflow-y-auto flex-1 space-y-5 sm:space-y-6">
              <p className="text-slate-600 text-xs sm:text-sm font-medium leading-relaxed m-0">
                {selectedSet.description ||
                  "Bộ thẻ từ vựng với các câu hỏi tương tác theo cấp độ thông thạo."}
              </p>

              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div className="p-3.5 sm:p-5 bg-slate-50 rounded-2xl border border-slate-100">
                  <div className="flex items-center gap-2 mb-1">
                    <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-500" />
                    <span className="text-[10px] sm:text-xs font-black text-slate-400 uppercase tracking-wider">
                      Thẻ mỗi lượt
                    </span>
                  </div>
                  <div className="text-base sm:text-xl font-black text-slate-800">
                    {selectedSet._isDynamic
                      ? `${selectedSet._sessionCardCount} thẻ/lượt`
                      : selectedSet._totalCards > 0 &&
                          selectedSet._sessionCardCount < selectedSet._totalCards
                        ? `${selectedSet._sessionCardCount}/${selectedSet._totalCards} thẻ`
                        : `${selectedSet._sessionCardCount} thẻ`}
                  </div>
                </div>
                <div className="p-3.5 sm:p-5 bg-slate-50 rounded-2xl border border-slate-100">
                  <div className="flex items-center gap-2 mb-1">
                    <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-500" />
                    <span className="text-[10px] sm:text-xs font-black text-slate-400 uppercase tracking-wider">
                      Lượt còn lại
                    </span>
                  </div>
                  <div className="text-base sm:text-xl font-black text-slate-800">
                    {fetchingUsage ? (
                      <div className="h-6 sm:h-7 w-20 bg-slate-200 animate-pulse rounded-lg" />
                    ) : usageData ? (
                      usageData.require_login ? (
                        <span className="text-sm sm:text-base text-amber-600">
                          Cần đăng nhập
                        </span>
                      ) : isUnlimitedAttempts ? (
                        "Vô hạn"
                      ) : (
                        `${remainingAttempts ?? 0}/${usageData.daily_limit}`
                      )
                    ) : selectedSet.settings?.daily_limit === 0 ? (
                      "Vô hạn"
                    ) : (
                      `${selectedSet.settings?.daily_limit ?? 5} lượt/ngày`
                    )}
                  </div>
                </div>
              </div>

              {/* Leitner Spaced Repetition Section */}
              {selectedSet.set_type === "user_dynamic" && (
                <div className="space-y-3.5 sm:space-y-4 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] sm:text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-indigo-600" />
                      Chế độ ôn tập:
                    </span>
                    <span className="text-[10px] sm:text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-full border border-indigo-100">
                      {loadingLeitner
                        ? "Đang đồng bộ..."
                        : `${leitnerStats?.total_words ?? 0} từ đang theo dõi`}
                    </span>
                  </div>

                  {/* Mode Selectors */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                    <div
                      onClick={() => setSelectedBoxMode("default")}
                      className={`p-3.5 sm:p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                        selectedBoxMode === "default"
                          ? "bg-indigo-50/80 border-indigo-600 shadow-sm"
                          : "bg-slate-50 border-slate-200/80 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-indigo-600" />
                          Ôn tập mặc định
                        </span>
                        {selectedBoxMode === "default" ? (
                          <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600 shrink-0" />
                        ) : (
                          <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 border-slate-300 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] sm:text-xs text-slate-500 font-medium m-0 leading-relaxed">
                        Tự động tổng hợp từ đến hạn ôn tập từ mọi Box dựa trên
                        độ thông thạo.
                      </p>
                      <span className="mt-2 inline-block text-[10px] font-black text-indigo-700 uppercase tracking-wider">
                        ★ Tự động tối ưu (Khuyên dùng)
                      </span>
                    </div>

                    <div
                      onClick={() => {
                        if (selectedBoxMode === "default") {
                          setSelectedBoxMode(1);
                        }
                      }}
                      className={`p-3.5 sm:p-4 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                        selectedBoxMode !== "default"
                          ? "bg-indigo-50/80 border-indigo-600 shadow-sm"
                          : "bg-slate-50 border-slate-200/80 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                          <Boxes className="w-4 h-4 text-indigo-600" />
                          Chọn Box cụ thể
                        </span>
                        {selectedBoxMode !== "default" ? (
                          <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600 shrink-0" />
                        ) : (
                          <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 border-slate-300 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] sm:text-xs text-slate-500 font-medium m-0 leading-relaxed">
                        Luyện tập chuyên sâu một Box duy nhất (Box 1: từ mới,
                        Box 5: lâu dài).
                      </p>
                      <span className="mt-2 inline-block text-[10px] font-black text-slate-600 uppercase tracking-wider">
                        {selectedBoxMode !== "default"
                          ? `Đang chọn: Box ${selectedBoxMode}`
                          : "Nhấn để chọn Box"}
                      </span>
                    </div>
                  </div>

                  {/* Leitner Box Roadmap */}
                  <div className="p-3.5 sm:p-4 bg-slate-50/90 border border-slate-200/80 rounded-2xl">
                    <div className="text-[10px] sm:text-[11px] font-black text-slate-600 uppercase tracking-wider mb-2.5 flex flex-wrap items-center justify-between gap-1">
                      <span>Lộ trình các Box:</span>
                      <span className="text-[10px] font-semibold text-slate-400 normal-case">
                        Vuốt ngang để xem thêm →
                      </span>
                    </div>

                    <div className="flex items-center gap-2 overflow-x-auto pb-1.5 snap-x">
                      {(leitnerStats?.box_details || DEFAULT_LEITNER_BOXES).map(
                        (bItem, idx, allB) => {
                          const bNum = bItem.box;
                          const isSelected = selectedBoxMode === bNum;
                          const isLast = idx === allB.length - 1;
                          const readyCount =
                            bItem.ready_count !== undefined
                              ? bItem.ready_count
                              : leitnerStats?.boxes?.[String(bNum)] || 0;

                          const nextB = allB[idx + 1]?.box;
                          const queueItem = (leitnerStats?.queues || []).find(
                            (q) => q.from_box === bNum && q.to_box === nextB,
                          );
                          const queueCount = queueItem?.count || 0;

                          return (
                            <div
                              key={bNum}
                              className="flex items-center gap-1.5 sm:gap-2 shrink-0 snap-start"
                            >
                              <button
                                type="button"
                                onClick={() => setSelectedBoxMode(bNum)}
                                className={`p-2 sm:p-2.5 rounded-xl border flex flex-col items-center justify-center min-w-[74px] sm:min-w-[80px] transition-all cursor-pointer ${
                                  isSelected
                                    ? "bg-indigo-600 text-white border-indigo-600 shadow-md scale-[1.03]"
                                    : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                                }`}
                              >
                                <span
                                  className={`text-[11px] font-black ${isSelected ? "text-white" : "text-slate-800"}`}
                                >
                                  Box {bNum}
                                </span>
                                <span
                                  className={`text-[10px] font-bold ${isSelected ? "text-indigo-100" : readyCount > 0 ? "text-indigo-600" : "text-slate-400"}`}
                                >
                                  {readyCount} sẵn sàng
                                </span>
                                <span
                                  className={`text-[9px] font-medium ${isSelected ? "text-indigo-200" : "text-slate-400"}`}
                                >
                                  ({bItem.day_repetition}d)
                                </span>
                              </button>

                              {!isLast && (
                                <div className="flex flex-col items-center">
                                  <div
                                    className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold flex items-center gap-1 select-none ${
                                      queueCount > 0
                                        ? "bg-amber-50 border-amber-300 text-amber-800 font-black"
                                        : "bg-slate-100 border-slate-200 text-slate-400"
                                    }`}
                                    title={`Hàng đợi chuyển giao Box ${bNum} ➔ Box ${nextB}: ${queueCount} từ`}
                                  >
                                    <Clock className="w-2.5 h-2.5 text-amber-600" />
                                    <span>{queueCount}</span>
                                  </div>
                                  <ArrowRight className="w-3.5 h-3.5 text-slate-300 mt-0.5" />
                                </div>
                              )}
                            </div>
                          );
                        },
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Usage / Auth / Event Warnings */}
              {usageData?.require_login && (
                <div className="p-3.5 sm:p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3">
                  <Lock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-amber-900 font-black text-xs uppercase tracking-wider m-0">
                      Yêu cầu đăng nhập
                    </h4>
                    <p className="text-amber-700 text-xs font-semibold mt-1 m-0">
                      Bộ thẻ này có giới hạn lượt mỗi ngày. Đăng nhập để lưu
                      tiến trình và bắt đầu chơi.
                    </p>
                  </div>
                </div>
              )}

              {!usageData?.require_login &&
                (remainingAttempts === 0 || usageData?.can_play === false) &&
                !isUpcomingEvent &&
                !isEndedEvent && (
                  <div className="p-3.5 sm:p-4 bg-rose-50 border border-rose-100 rounded-2xl flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-rose-800 font-black text-xs uppercase tracking-wider m-0">
                        Hết lượt chơi hôm nay
                      </h4>
                      <p className="text-rose-600 text-xs font-semibold mt-1 m-0">
                        Vui lòng quay lại vào ngày mai để tiếp tục thử thách.
                      </p>
                    </div>
                  </div>
                )}

              {isUpcomingEvent && (
                <div className="p-3.5 sm:p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3">
                  <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-amber-800 font-black text-xs uppercase tracking-wider m-0">
                      Sự kiện sắp mở
                    </h4>
                    <p className="text-amber-700 text-xs font-semibold mt-1 m-0">
                      {usageData?.event_start_at
                        ? `Mở cửa lúc ${new Date(
                            usageData.event_start_at,
                          ).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })}`
                        : "Bộ thẻ chưa đến thời gian mở."}
                    </p>
                  </div>
                </div>
              )}

              {isEndedEvent && (
                <div className="p-3.5 sm:p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-rose-800 font-black text-xs uppercase tracking-wider m-0">
                      Sự kiện đã kết thúc
                    </h4>
                    <p className="text-rose-600 text-xs font-semibold mt-1 m-0">
                      {usageData?.event_end_at
                        ? `Đã đóng vào ${new Date(
                            usageData.event_end_at,
                          ).toLocaleString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })}`
                        : "Bộ thẻ đã kết thúc thời gian mở."}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-8 sm:pt-4 border-t border-slate-100 bg-white flex gap-3 sm:gap-4 shrink-0">
              <button
                onClick={() => setSelectedSet(null)}
                className="flex-1 py-3.5 sm:py-4 px-4 sm:px-6 bg-slate-100 text-slate-700 text-xs sm:text-sm font-black rounded-2xl hover:bg-slate-200 transition-all active:scale-95 cursor-pointer border-none"
              >
                QUAY LẠI
              </button>

              {usageData?.require_login ? (
                <button
                  onClick={() =>
                    navigate(
                      `/login?redirect=/flashcards/play/${selectedSet.id}`,
                    )
                  }
                  className="flex-[2] py-3.5 sm:py-4 px-4 sm:px-6 flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-black rounded-2xl transition-all active:scale-95 shadow-xl shadow-amber-500/20 border-none cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  ĐĂNG NHẬP ĐỂ CHƠI
                </button>
              ) : (
                <button
                  disabled={isPlayBlocked}
                  onClick={() => {
                    const boxTarget =
                      selectedSet.set_type === "user_dynamic" &&
                      selectedBoxMode !== "default"
                        ? selectedBoxMode
                        : null;
                    if (boxTarget) {
                      navigate(
                        `/flashcards/play/${selectedSet.id}?box=${boxTarget}`,
                      );
                    } else {
                      navigate(`/flashcards/play/${selectedSet.id}`);
                    }
                  }}
                  className={`flex-[2] py-3.5 sm:py-4 px-4 sm:px-6 flex items-center justify-center gap-2 sm:gap-3 text-xs sm:text-sm font-black rounded-2xl transition-all active:scale-95 shadow-xl border-none ${
                    isPlayBlocked
                      ? "bg-slate-200 text-slate-400 cursor-not-allowed shadow-none"
                      : "bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-600/20 cursor-pointer"
                  }`}
                >
                  <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
                  {fetchingUsage
                    ? "ĐANG KIỂM TRA..."
                    : isUpcomingEvent
                      ? "CHƯA MỞ"
                      : isEndedEvent
                        ? "ĐÃ KẾT THÚC"
                        : remainingAttempts === 0 || usageData?.can_play === false
                          ? "HẾT LƯỢT"
                          : selectedSet.set_type === "user_dynamic" &&
                              selectedBoxMode !== "default"
                            ? `ÔN TẬP BOX ${selectedBoxMode}`
                            : "BẮT ĐẦU CHƠI"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Join Private Set Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="absolute inset-0"
            onClick={() => {
              setShowInviteModal(false);
              setInviteError("");
            }}
          />
          <div className="relative bg-white w-full max-w-md rounded-t-[2rem] sm:rounded-[2.5rem] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:p-8 shadow-2xl border border-slate-100 animate-in slide-in-from-bottom-6 sm:zoom-in-95 duration-200">
            <div className="w-10 h-1 bg-slate-200 rounded-full mx-auto mb-4 sm:hidden" />

            <button
              onClick={() => {
                setShowInviteModal(false);
                setInviteError("");
              }}
              aria-label="Đóng"
              className="absolute right-5 top-5 sm:right-6 sm:top-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-all"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-12 h-12 sm:w-14 sm:h-14 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600 mb-4 sm:mb-6">
              <Key className="w-6 h-6 sm:w-7 sm:h-7" />
            </div>

            <h3 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight mb-2">
              Tham gia Bộ Thẻ Riêng Tư
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 mb-5 sm:mb-6 font-medium">
              Nhập mã mời được chia sẻ từ người tạo bộ thẻ để mở khóa và bắt đầu
              luyện tập.
            </p>

            {inviteError && (
              <div className="flex items-center gap-2 p-3.5 bg-rose-50 text-rose-600 rounded-2xl mb-4 text-xs sm:text-sm font-bold border border-rose-100">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{inviteError}</span>
              </div>
            )}

            <form onSubmit={handleJoinPrivateSet} className="space-y-4">
              <div>
                <input
                  type="text"
                  autoFocus
                  enterKeyHint="go"
                  value={inviteCode}
                  onChange={(e) => {
                    setInviteCode(e.target.value.toUpperCase());
                    if (inviteError) setInviteError("");
                  }}
                  placeholder="VD: A1B2C3"
                  maxLength={10}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl py-3.5 sm:py-4 px-5 text-center text-lg sm:text-xl font-mono font-black text-slate-800 placeholder:text-slate-300 focus:bg-white focus:border-indigo-500 outline-none uppercase tracking-widest transition-all"
                />
              </div>

              <div className="flex gap-3 sm:gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowInviteModal(false);
                    setInviteError("");
                  }}
                  className="flex-1 py-3.5 sm:py-4 px-4 bg-slate-100 text-slate-600 text-xs sm:text-sm font-black rounded-2xl hover:bg-slate-200 transition-all active:scale-95"
                >
                  HỦY
                </button>
                <button
                  type="submit"
                  disabled={joining || !inviteCode.trim()}
                  className="flex-[2] py-3.5 sm:py-4 px-4 bg-indigo-600 text-white text-xs sm:text-sm font-black rounded-2xl hover:bg-indigo-700 disabled:opacity-50 transition-all shadow-lg shadow-indigo-200 active:scale-95"
                >
                  {joining ? "ĐANG KIỂM TRA..." : "THAM GIA"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
