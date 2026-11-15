import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { useAuth } from "@/hooks/useAuth";
import {
  Calendar,
  Mail,
  Edit3,
  Plus,
  Trash2,
  Search,
  BookOpen,
  Check,
  X,
  Camera,
  MessageSquare,
  Sparkles,
  RefreshCw,
  SlidersHorizontal,
  Layers,
  Clock,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Brain,
  Award,
  Zap,
  Target,
  Compass,
  Filter,
  ChevronDown,
  ChevronUp,
  Volume2,
} from "lucide-react";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import axiosInstance from "@/services/axiosInstance";

export default function MyProfilePage() {
  const navigate = useNavigate();
  const { isAuthenticated, loading: authLoading, user: authUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  // Profile Edit State
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editUsername, setEditUsername] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const fileInputRef = useRef(null);

  // Personal Words State
  const [words, setWords] = useState([]);
  const [wordsLoading, setWordsLoading] = useState(false);
  const [wordsSearch, setWordsSearch] = useState("");
  const [wordsSort, setWordsSort] = useState("last_seen");
  const [wordsStatusFilter, setWordsStatusFilter] = useState("all");
  const [wordsPage, setWordsPage] = useState(1);
  const [wordsTotal, setWordsTotal] = useState(0);
  const WORDS_PAGE_SIZE = 25;
  const [wordModalOpen, setWordModalOpen] = useState(false);
  const [editingWord, setEditingWord] = useState(null); // null = add new, object = edit
  const [savingWord, setSavingWord] = useState(false);
  const [wordForm, setWordForm] = useState({
    word: "",
    personal_translation: "",
    personal_context: "",
    encountered_count: 1,
    translated_count: 1,
  });

  // AI Verification State
  const [aiVerifying, setAiVerifying] = useState(false);
  const [addingIpa, setAddingIpa] = useState(false);

  // Delete By Option Modal State
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [selectedDeleteOption, setSelectedDeleteOption] = useState("unverified");
  const [deleteCounts, setDeleteCounts] = useState({ unverified: 0, no_meaning: 0, all: 0 });
  const [loadingDeleteCounts, setLoadingDeleteCounts] = useState(false);
  const [deletingWords, setDeletingWords] = useState(false);

  // Personalized AI Analysis State
  const [aiAnalysis, setAiAnalysis] = useState(null);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [loadingAnalysis, setLoadingAnalysis] = useState(true);

  // Leitner Box Stats & Collapse State (mặc định thu nhỏ)
  const [leitnerStats, setLeitnerStats] = useState(null);
  const [leitnerExpanded, setLeitnerExpanded] = useState(false);

  // Personalized AI Analysis Collapse State (mặc định thu nhỏ)
  const [aiExpanded, setAiExpanded] = useState(false);

  // Word Detail Modal
  const [wordDetailOpen, setWordDetailOpen] = useState(false);
  const [wordDetailData, setWordDetailData] = useState(null);
  const [loadingWordDetail, setLoadingWordDetail] = useState(false);
  const [enrichingWord, setEnrichingWord] = useState(null);

  // Dynamic Flashcard Set for box sessions
  const [dynamicSetId, setDynamicSetId] = useState(null);
  const [startingBox, setStartingBox] = useState(null);

  // Helper lấy thống kê nhanh cho 1 box
  const getBoxStats = (boxNumber) => {
    const bDetail = (
      leitnerStats?.box_details ||
      profile?.leitner_box_details ||
      []
    ).find((d) => d.box === boxNumber);
    const readyCount =
      bDetail?.ready_count ??
      (leitnerStats?.ready_boxes || profile?.leitner_ready_boxes)?.[
        String(boxNumber)
      ] ??
      0;
    const totalCount =
      bDetail?.count ??
      (leitnerStats?.boxes || profile?.leitner_box_stats)?.[
        String(boxNumber)
      ] ??
      0;
    const inQueueCount =
      bDetail?.in_queue_count ?? Math.max(0, totalCount - readyCount);
    return { readyCount, totalCount, inQueueCount, bDetail };
  };

  // Toast feedback
  const [toast, setToast] = useState(null);
  const showToast = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate("/login");
    }
  }, [isAuthenticated, authLoading, navigate]);

  const fetchProfile = async () => {
    try {
      const { data } = await axiosInstance.get("/user/profile");
      setProfile(data);
      setEditDisplayName(data.full_name || "");
      setEditUsername(data.username || "");
      // Đồng bộ sẵn leitnerStats từ profile nếu có để giao diện sẵn sàng ngay lập tức
      if (data.leitner_box_stats || data.leitner_box_details) {
        setLeitnerStats((prev) => prev || {
          boxes: data.leitner_box_stats,
          ready_boxes: data.leitner_ready_boxes,
          box_details: data.leitner_box_details,
          queues: data.leitner_queues,
          total_words: data.total_leitner_words || 0,
        });
      }
    } catch (err) {
      console.error("Error fetching user profile:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchWords = async (page = wordsPage, statusFilter = wordsStatusFilter) => {
    setWordsLoading(true);
    try {
      const params = new URLSearchParams();
      if (wordsSearch) params.append("search", wordsSearch);
      if (wordsSort) params.append("sort_by", wordsSort);
      if (statusFilter && statusFilter !== "all") params.append("status_filter", statusFilter);
      params.append("limit", String(WORDS_PAGE_SIZE));
      params.append("offset", String((page - 1) * WORDS_PAGE_SIZE));

      const { data } = await axiosInstance.get(
        `/user/words?${params.toString()}`,
      );
      setWords(data.items || []);
      setWordsTotal(data.total || 0);
    } catch (err) {
      console.error("Error fetching words:", err);
      showToast("Không thể tải danh sách từ cá nhân.", "error");
    } finally {
      setWordsLoading(false);
    }
  };

  const fetchDeleteCounts = async () => {
    setLoadingDeleteCounts(true);
    try {
      const { data } = await axiosInstance.get("/user/words/delete-options-count");
      if (data) {
        setDeleteCounts(data);
      }
    } catch (err) {
      console.debug("Fetch delete counts notice:", err);
    } finally {
      setLoadingDeleteCounts(false);
    }
  };

  const openDeleteModal = () => {
    fetchDeleteCounts();
    setDeleteModalOpen(true);
  };

  const handleDeleteByOption = async () => {
    const count = deleteCounts[selectedDeleteOption] || 0;
    if (count === 0) {
      showToast("Không có từ nào để xóa theo tùy chọn này.", "error");
      return;
    }
    const optionLabels = {
      unverified: "chưa xác thực",
      no_meaning: "không có nghĩa",
      all: "toàn bộ",
    };
    const confirmMsg = `Bạn có chắc chắn muốn xóa ${count} từ (${optionLabels[selectedDeleteOption]}) không? Thao tác này không thể hoàn tác.`;
    if (!window.confirm(confirmMsg)) return;

    setDeletingWords(true);
    try {
      const { data } = await axiosInstance.post("/user/words/delete-by-option", {
        option: selectedDeleteOption,
      });
      showToast(data.message || "Đã xóa các từ thành công!", "success");
      setDeleteModalOpen(false);
      setWordsPage(1);
      fetchWords(1, wordsStatusFilter);
      fetchProfile();
      fetchDeleteCounts();
    } catch (err) {
      console.error("Delete by option error:", err);
      showToast(
        err.response?.data?.detail || "Lỗi khi xóa từ theo tùy chọn.",
        "error"
      );
    } finally {
      setDeletingWords(false);
    }
  };

  const handleAiVerify = async () => {
    setAiVerifying(true);
    try {
      const { data } = await axiosInstance.post("/user/words/ai-verify", {
        batch_limit: 30,
      });
      const correct = data.correct_count ?? data.verified_count ?? 0;
      const incorrect = data.incorrect_count ?? data.meaningless_count ?? 0;
      const msg =
        data.message ||
        `Đã xác thực xong ${data.total_checked || 0} từ: ${correct} từ ĐÚNG (hợp lệ), ${incorrect} từ SAI (không hợp lệ/vô nghĩa).`;
      showToast(msg, "success");
      fetchWords(wordsPage, wordsStatusFilter);
      fetchProfile();
      fetchDeleteCounts();
      fetchLeitnerStats();
    } catch (err) {
      console.error("AI verify error:", err);
      showToast(
        err.response?.data?.detail || "Lỗi khi chạy AI xác thực từ vựng.",
        "error"
      );
    } finally {
      setAiVerifying(false);
    }
  };

  const handleBatchAddIpa = async () => {
    setAddingIpa(true);
    try {
      const { data } = await axiosInstance.post("/user/words/add-ipa");
      showToast(data.message || `Đã cập nhật IPA cho ${data.updated_count || 0} từ.`, "success");
      fetchWords(wordsPage, wordsStatusFilter);
    } catch (err) {
      console.error("Batch add IPA error:", err);
      showToast(
        err.response?.data?.detail || "Lỗi khi bổ sung phiên âm IPA cho từ vựng.",
        "error"
      );
    } finally {
      setAddingIpa(false);
    }
  };

  const fetchAiAnalysis = async () => {
    setLoadingAnalysis(true);
    try {
      const { data } = await axiosInstance.get("/user/profile/ai-analysis");
      if (data && data.analyzed && data.data) {
        setAiAnalysis(data.data);
      }
    } catch (err) {
      console.debug("Fetch AI analysis notice:", err);
    } finally {
      setLoadingAnalysis(false);
    }
  };

  const handleTriggerAiAnalysis = async () => {
    setAnalyzingAi(true);
    try {
      const { data } = await axiosInstance.post("/user/profile/ai-analysis");
      if (data && data.data) {
        setAiAnalysis(data.data);
        showToast("Phân tích trình độ từ vựng bằng AI hoàn tất!", "success");
      }
    } catch (err) {
      console.error("Trigger AI analysis error:", err);
      showToast(
        err.response?.data?.detail || "Lỗi khi phân tích AI cá nhân hóa.",
        "error"
      );
    } finally {
      setAnalyzingAi(false);
    }
  };

  const fetchLeitnerStats = async () => {
    try {
      const { data } = await axiosInstance.get(
        "/flashcards/user-leitner-stats",
      );
      setLeitnerStats(data);
    } catch (err) {
      console.debug("Leitner stats notice:", err);
    }
  };

  const fetchDynamicSet = async () => {
    try {
      const { data } = await axiosInstance.get("/flashcards");
      const dynSet = (data || []).find((s) => s.set_type === "user_dynamic");
      if (dynSet) {
        setDynamicSetId(dynSet.id);
      }
    } catch (err) {
      console.debug("Fetch dynamic set notice:", err);
    }
  };

  const handleStartBoxSession = async (boxNumber) => {
    // 1. Kiểm tra số từ sẵn sàng ôn tập tương tự flashcard bên ngoài
    const bDetail = (
      leitnerStats?.box_details ||
      profile?.leitner_box_details ||
      []
    ).find((d) => d.box === boxNumber);
    const readyCount =
      bDetail?.ready_count ??
      (leitnerStats?.ready_boxes || profile?.leitner_ready_boxes)?.[
        String(boxNumber)
      ] ??
      0;

    if (readyCount <= 0) {
      showToast(
        `Box ${boxNumber} hiện chưa có từ vựng nào đến hạn ôn tập (next_review <= ngày hiện tại). Hãy luyện tập box khác hoặc quay lại khi tới hạn nhé!`,
        "warning",
      );
      return;
    }

    setStartingBox(boxNumber);
    try {
      let targetSetId = dynamicSetId;
      if (!targetSetId) {
        const { data } = await axiosInstance.post("/flashcards/init", {
          mode: "user_dynamic",
          title: "Bộ Thẻ Cá Nhân Hóa (User Data Leitner SRS)",
          description:
            "Bộ thẻ tạo câu hỏi động từ kho từ vựng và lịch sử dịch của bạn, tự động ưu tiên ôn tập theo Leitner Box.",
          is_public: false,
          total_cards: 20,
          daily_limit: 0,
        });
        targetSetId = data.id;
        setDynamicSetId(targetSetId);
      }
      navigate(`/flashcards/play/${targetSetId}?box=${boxNumber}`);
    } catch (err) {
      console.error("Start box session error:", err);
      showToast(
        err.response?.data?.detail ||
          "Không thể bắt đầu phiên học cho box này. Vui lòng thử lại sau.",
        "error",
      );
    } finally {
      setStartingBox(null);
    }
  };

  // Progressive / Phased Loading: Tách thứ tự tải từ trên xuống dưới
  useEffect(() => {
    if (!isAuthenticated) return;

    let isMounted = true;

    const runProgressiveLoad = async () => {
      // Tầng 1 (Đầu tiên): Tải profile cơ bản để hiển thị Header & Quick Stats ngay lập tức
      try {
        await fetchProfile();
      } catch (err) {
        console.error("Progressive load - Phase 1 profile error:", err);
      }

      if (!isMounted) return;

      // Tầng 2: Tải Flashcard Dynamic Set & đồng bộ Leitner Stats (chạy ngầm sau Tầng 1)
      Promise.allSettled([fetchLeitnerStats(), fetchDynamicSet()]).catch((e) =>
        console.debug("Progressive load - Phase 2 leitner notice:", e)
      );

      // Tầng 3: Tải AI Analysis (chạy ngầm, không block giao diện chính)
      fetchAiAnalysis().catch((e) =>
        console.debug("Progressive load - Phase 3 AI notice:", e)
      );

      // Tầng 4: Tải danh sách từ cá nhân
      fetchWords(1).catch((e) =>
        console.debug("Progressive load - Phase 4 words notice:", e)
      );
    };

    runProgressiveLoad();

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      setWordsPage(1);
      fetchWords(1, wordsStatusFilter);
    }
  }, [wordsSort, wordsStatusFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setWordsPage(1);
    fetchWords(1, wordsStatusFilter);
  };

  // Avatar upload
  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    setAvatarUploading(true);
    try {
      const { data } = await axiosInstance.post("/user/avatar", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setProfile((prev) => ({ ...prev, avatar_url: data.avatar_url }));
      showToast("Cập nhật ảnh đại diện thành công!");
    } catch (err) {
      console.error("Upload avatar error:", err);
      showToast(err.response?.data?.detail || "Lỗi khi tải ảnh lên.", "error");
    } finally {
      setAvatarUploading(false);
    }
  };

  // Save profile changes
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await axiosInstance.put("/user/profile", {
        display_name: editDisplayName,
        user_name: editUsername,
      });
      setProfile((prev) => ({
        ...prev,
        full_name: editDisplayName,
        username: editUsername,
      }));
      setEditProfileOpen(false);
      showToast("Cập nhật thông tin cá nhân thành công!");
    } catch (err) {
      console.error("Update profile error:", err);
      showToast(
        err.response?.data?.detail || "Không thể cập nhật hồ sơ.",
        "error",
      );
    } finally {
      setSavingProfile(false);
    }
  };

  // Open Word Modal for Add
  const openAddWordModal = () => {
    setEditingWord(null);
    setWordForm({
      word: "",
      personal_translation: "",
      personal_context: "",
      encountered_count: 1,
      translated_count: 1,
    });
    setWordModalOpen(true);
  };

  // Open Word Modal for Edit
  const openEditWordModal = (item) => {
    setEditingWord(item);
    setWordForm({
      word: item.word,
      personal_translation:
        item.personal_translation || item.default_meaning || "",
      personal_context: item.personal_context || "",
      encountered_count: item.encountered_count || 1,
      translated_count: item.translated_count || 1,
    });
    setWordModalOpen(true);
  };

  // Save Word (Add or Edit)
  const handleSaveWord = async (e) => {
    e.preventDefault();
    if (!wordForm.word.trim()) {
      showToast("Vui lòng nhập từ tiếng Anh.", "error");
      return;
    }

    setSavingWord(true);
    try {
      if (editingWord) {
        await axiosInstance.put(
          `/user/words/${encodeURIComponent(editingWord.word)}`,
          {
            personal_translation: wordForm.personal_translation,
            personal_context: wordForm.personal_context,
            encountered_count: Number(wordForm.encountered_count),
            translated_count: Number(wordForm.translated_count),
          },
        );
        showToast(`Đã lưu bản dịch cá nhân cho '${editingWord.word}'!`);
      } else {
        await axiosInstance.post("/user/words", {
          word: wordForm.word.trim(),
          personal_translation: wordForm.personal_translation,
          personal_context: wordForm.personal_context,
          encountered_count: Number(wordForm.encountered_count),
          translated_count: Number(wordForm.translated_count),
        });
        showToast(`Đã thêm từ '${wordForm.word.trim()}' vào kho cá nhân!`);
      }
      setWordModalOpen(false);
      fetchWords();
      fetchProfile();
    } catch (err) {
      console.error("Save word error:", err);
      showToast(err.response?.data?.detail || "Lỗi lưu từ vựng.", "error");
    } finally {
      setSavingWord(false);
    }
  };

  // Delete word
  const handleDeleteWord = async (wordText) => {
    if (
      !window.confirm(
        `Bạn có chắc chắn muốn xóa từ '${wordText}' khỏi kho cá nhân không?`,
      )
    ) {
      return;
    }
    try {
      await axiosInstance.delete(`/user/words/${encodeURIComponent(wordText)}`);
      showToast(`Đã xóa '${wordText}' khỏi kho cá nhân.`);
      setWords((prev) => prev.filter((w) => w.word !== wordText));
      fetchProfile();
      fetchDeleteCounts();
    } catch (err) {
      console.error("Delete word error:", err);
      showToast("Lỗi khi xóa từ.", "error");
    }
  };

  // Open word detail modal
  const handleOpenWordDetail = async (wordText) => {
    setLoadingWordDetail(true);
    setWordDetailOpen(true);
    setWordDetailData(null);
    try {
      const { data } = await axiosInstance.get(`/user/words/${encodeURIComponent(wordText)}/details`);
      setWordDetailData(data);
    } catch (err) {
      console.error("Word detail error:", err);
      showToast("Không thể tải thông tin chi tiết từ.", "error");
      setWordDetailOpen(false);
    } finally {
      setLoadingWordDetail(false);
    }
  };

  // Enrich / update word data from WordNet
  const handleEnrichWord = async (wordText) => {
    setEnrichingWord(wordText);
    try {
      const { data } = await axiosInstance.post(`/user/words/${encodeURIComponent(wordText)}/enrich`);
      showToast(data.message || `Đã cập nhật dữ liệu cho '${wordText}'!`, "success");
      // If detail modal is open for this word, refresh its data
      if (wordDetailOpen && wordDetailData?.word === wordText) {
        setWordDetailData(data);
      }
      fetchWords(wordsPage, wordsStatusFilter);
    } catch (err) {
      showToast(err.response?.data?.detail || "Lỗi khi cập nhật từ.", "error");
    } finally {
      setEnrichingWord(null);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50/50">
        <div className="w-10 h-10 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
      </div>
    );
  }

  if (!profile) return null;

  const joinDate = profile.created_at
    ? new Date(profile.created_at).toLocaleDateString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "Chưa rõ";

  return (
    <div className="max-w-7xl mx-auto p-5 md:p-8 font-sans min-h-screen flex flex-col">
      <Helmet>
        <title>Trang cá nhân & Kho từ — DeepTranslate</title>
        <meta
          name="description"
          content="Quản lý thông tin tài khoản và kho từ vựng, bản dịch cá nhân của bạn trên DeepTranslate."
        />
      </Helmet>

      <Header />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 text-sm font-bold text-white transition-all transform animate-bounce ${
            toast.type === "error" ? "bg-rose-600" : "bg-emerald-600"
          }`}
        >
          {toast.type === "error" ? (
            <X className="w-5 h-5" />
          ) : (
            <Check className="w-5 h-5" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      <main className="flex-1 mt-6 flex flex-col gap-8">
        {/* Profile Card Header */}
        <div className="bg-white rounded-[2rem] border border-slate-100 shadow-xl shadow-slate-100/50 p-6 md:p-8 flex flex-col md:flex-row items-center md:items-start justify-between gap-6 relative overflow-hidden">
          <div className="flex flex-col md:flex-row items-center md:items-start gap-6 text-center md:text-left">
            {/* Avatar with Camera upload overlay */}
            <div className="relative group/avatar shrink-0">
              <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 p-1 shadow-lg shadow-indigo-100 flex items-center justify-center relative overflow-hidden">
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.username || "Avatar"}
                    className="w-full h-full object-cover rounded-full bg-white"
                  />
                ) : (
                  <div className="w-full h-full rounded-full bg-slate-900 flex items-center justify-center text-white text-2xl font-black font-mono">
                    {(profile.full_name || profile.username || "U")
                      .substring(0, 2)
                      .toUpperCase()}
                  </div>
                )}
                {/* Upload overlay */}
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={avatarUploading}
                  className="absolute inset-0 rounded-full bg-slate-900/50 opacity-0 group-hover/avatar:opacity-100 transition-opacity flex items-center justify-center text-white cursor-pointer"
                  title="Thay đổi ảnh đại diện"
                >
                  {avatarUploading ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Camera className="w-5 h-5" />
                  )}
                </button>
              </div>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleAvatarChange}
                accept="image/*"
                className="hidden"
              />
            </div>

            {/* User Meta */}
            <div>
              <div className="flex items-center justify-center md:justify-start gap-3">
                <h1 className="text-2xl md:text-3xl font-black text-slate-800 m-0">
                  {profile.full_name || "Thành viên DeepTranslate"}
                </h1>
                <button
                  onClick={() => setEditProfileOpen(true)}
                  className="p-1.5 rounded-xl bg-slate-50 hover:bg-indigo-50 text-slate-400 hover:text-indigo-600 transition-colors border border-slate-100 cursor-pointer"
                  title="Chỉnh sửa hồ sơ"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              </div>

              <p className="text-sm text-slate-400 font-semibold mt-1 mb-3">
                @{profile.username || "username"}
              </p>

              <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 text-xs font-bold text-slate-500">
                <span className="flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span>
                    {profile.email || authUser?.email || "Chưa có email"}
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>Gia nhập: {joinDate}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Quick Statistics Counters */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 text-center min-w-[100px]">
              <span className="text-[0.65rem] font-bold text-slate-400 uppercase tracking-wider block">
                Từ đã gặp
              </span>
              <span className="text-2xl font-black text-slate-800 mt-1 block">
                {profile.total_words_encountered || 0}
              </span>
            </div>

            <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 text-center min-w-[100px]">
              <span className="text-[0.65rem] font-bold text-slate-400 uppercase tracking-wider block">
                Đã dịch
              </span>
              <span className="text-2xl font-black text-emerald-600 mt-1 block">
                {profile.total_words_translated || 0}
              </span>
            </div>

            <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 text-center min-w-[100px]">
              <span className="text-[0.65rem] font-bold text-slate-400 uppercase tracking-wider block">
                Từ trong kho
              </span>
              <span className="text-2xl font-black text-indigo-600 mt-1 block">
                {profile.unique_words_count || words.length}
              </span>
            </div>
          </div>
        </div>

        {/* Section: Chọn Leitner Box để làm Flashcard */}
        <div className="bg-gradient-to-br from-indigo-900/5 via-purple-900/5 to-slate-50 rounded-[2rem] border border-indigo-100 p-6 md:p-8">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                  <Layers className="w-4 h-4" />
                </div>
                <h2 className="text-xl font-black text-slate-800 m-0">
                  Luyện tập Flashcard theo từng Leitner Box
                </h2>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-1.5 m-0">
                Hệ thống 5 hộp ghi nhớ Spaced Repetition (SRS) giúp chuyển từ vựng vào trí nhớ dài hạn.
              </p>
            </div>

            {/* Nút dropdown thu nhỏ / mở rộng Leitner Boxes */}
            <button
              type="button"
              onClick={() => setLeitnerExpanded(!leitnerExpanded)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white border border-indigo-200/80 hover:bg-indigo-50/50 hover:border-indigo-300 text-indigo-900 text-xs font-black transition-all shadow-xs cursor-pointer shrink-0"
            >
              <span>{leitnerExpanded ? "Thu nhỏ các Box" : "Mở rộng 5 Box"}</span>
              {leitnerExpanded ? (
                <ChevronUp className="w-4 h-4 text-indigo-600" />
              ) : (
                <ChevronDown className="w-4 h-4 text-indigo-600" />
              )}
            </button>
          </div>

          {!leitnerExpanded ? (
            /* View thu nhỏ (Mặc định): Chỉ hiển thị thông tin cơ bản & dải chọn nhanh */
            <div className="bg-white/95 rounded-2xl p-4 md:p-5 border border-indigo-100 shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-base font-black text-slate-800">
                      {[1, 2, 3, 4, 5].reduce((sum, b) => sum + getBoxStats(b).readyCount, 0)} từ sẵn sàng ôn tập hôm nay
                    </span>
                    <span className="text-xs font-bold text-slate-400">
                      (Tổng {[1, 2, 3, 4, 5].reduce((sum, b) => sum + getBoxStats(b).totalCount, 0)} từ trong kho Leitner)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 font-medium m-0 mt-0.5">
                    Nhấp vào Box có từ sẵn sàng bên phải để bắt đầu ôn tập nhanh, hoặc nhấn "Mở rộng 5 Box" để xem chi tiết.
                  </p>
                </div>
              </div>

              {/* Dải 5 nút nhanh Box 1 -> 5 */}
              <div className="flex items-center gap-2 flex-wrap">
                {[1, 2, 3, 4, 5].map((b) => {
                  const { readyCount } = getBoxStats(b);
                  const hasReady = readyCount > 0;
                  return (
                    <button
                      key={b}
                      onClick={() => handleStartBoxSession(b)}
                      disabled={startingBox === b || !hasReady}
                      title={
                        hasReady
                          ? `Bắt đầu ôn tập Box ${b} (${readyCount} từ sẵn sàng)`
                          : `Box ${b} chưa có từ đến hạn ôn tập`
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                        hasReady
                          ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs cursor-pointer active:scale-95"
                          : "bg-slate-100 text-slate-400 border border-slate-200/60 opacity-60 cursor-not-allowed"
                      }`}
                    >
                      <span>Box {b}:</span>
                      <span className={`font-black ${hasReady ? "text-amber-200" : ""}`}>
                        {readyCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* View mở rộng: Toàn bộ sơ đồ hàng đợi chuyển giao và lưới 5 Box chi tiết */
            <div className="flex flex-col gap-6">
              {/* Sơ đồ Hàng Đợi Chuyển Giao Giữa Các Box */}
              <div className="p-4 bg-white/90 border border-slate-200/80 rounded-2xl shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3 text-xs font-black text-slate-700">
                  <span className="flex items-center gap-1.5 text-indigo-950 uppercase tracking-wider">
                    <Clock className="w-4 h-4 text-indigo-600" />
                    Hàng đợi chuyển giao giữa các Box:
                  </span>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto pb-2">
                  {[1, 2, 3, 4, 5].map((b) => {
                    const isLast = b === 5;
                    const nextB = b + 1;
                    const { readyCount, totalCount } = getBoxStats(b);
                    const queueItem = (
                      leitnerStats?.queues ||
                      profile?.leitner_queues ||
                      []
                    ).find((q) => q.from_box === b && q.to_box === nextB);
                    const qCount = queueItem?.count || 0;

                    return (
                      <div key={b} className="flex items-center gap-2 shrink-0">
                        <div
                          className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-center min-w-[80px]"
                          title={`Box ${b}: ${readyCount} từ sẵn sàng ôn tập / Tổng ${totalCount} từ`}
                        >
                          <span className="block text-[10px] font-black uppercase text-indigo-600">
                            Box {b}
                          </span>
                          <span className="text-xs font-black text-slate-800">
                            {readyCount} sẵn sàng
                          </span>
                          {totalCount > readyCount && (
                            <span className="block text-[9px] font-medium text-slate-400">
                              (tổng {totalCount})
                            </span>
                          )}
                        </div>

                        {!isLast && (
                          <div className="flex items-center gap-1">
                            <div
                              className={`px-2 py-1 rounded-lg border text-[10px] flex items-center gap-1 select-none shadow-2xs ${
                                qCount > 0
                                  ? "bg-amber-50 border-amber-300 text-amber-800 font-black"
                                  : "bg-slate-100 border-slate-200 text-slate-400 font-bold"
                              }`}
                              title={`Hàng đợi chuyển giao Box ${b} ➔ Box ${nextB}: ${qCount} từ đang chờ đến hạn`}
                            >
                              <Clock className="w-3 h-3 text-amber-600" />
                              <span>{qCount} chờ</span>
                            </div>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Grid 5 Box chi tiết */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                {[
                  {
                    box: 1,
                    days: 1,
                    label: "Hằng ngày",
                    desc: "Từ mới & hay quên",
                  },
                  { box: 2, days: 2, label: "Mỗi 2 ngày", desc: "Bắt đầu ghi nhớ" },
                  { box: 3, days: 5, label: "Mỗi 5 ngày", desc: "Khá thành thạo" },
                  { box: 4, days: 8, label: "Mỗi 8 ngày", desc: "Gần làm chủ" },
                  {
                    box: 5,
                    days: 14,
                    label: "Mỗi 14 ngày",
                    desc: "Làm chủ hoàn toàn",
                  },
                ].map(({ box, days, label, desc }) => {
                  const { readyCount, totalCount, inQueueCount } = getBoxStats(box);
                  const canStudy = readyCount > 0;

                  const gradients = [
                    "from-rose-500 to-red-600",
                    "from-orange-500 to-amber-600",
                    "from-amber-500 to-yellow-600",
                    "from-emerald-500 to-teal-600",
                    "from-indigo-500 to-purple-600",
                  ];
                  const grad = gradients[box - 1];

                  return (
                    <div
                      key={box}
                      className={`bg-white rounded-3xl p-5 border shadow-sm transition-all flex flex-col justify-between group relative overflow-hidden ${
                        canStudy
                          ? "border-slate-200/80 hover:shadow-md"
                          : "border-slate-200/50 bg-slate-50/40 opacity-90"
                      }`}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div
                          className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${grad} text-white font-black text-lg flex items-center justify-center shadow-md shadow-slate-200`}
                        >
                          {box}
                        </div>
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 bg-slate-50 px-2 py-1 rounded-lg border border-slate-100">
                          {label}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-base font-black text-slate-800 m-0">
                          Box {box}
                        </h3>
                        <p className="text-[11px] text-slate-400 font-medium m-0 mt-0.5">
                          {desc}
                        </p>
                        <div className="mt-3">
                          <div className="flex items-baseline gap-1.5">
                            <span className={`text-2xl font-black ${canStudy ? "text-slate-900" : "text-slate-400"}`}>
                              {readyCount}
                            </span>
                            <span className="text-xs font-bold text-slate-400">
                              sẵn sàng
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-slate-400 font-semibold mt-1">
                            <span>Tổng: {totalCount} từ</span>
                            {inQueueCount > 0 && (
                              <span
                                className="text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 flex items-center gap-1 select-none font-bold"
                                title={`${inQueueCount} từ đang trong hàng đợi chờ ngày ôn tập tiếp theo`}
                              >
                                <Clock className="w-2.5 h-2.5 text-amber-600" />
                                <span>+{inQueueCount} chờ</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() => handleStartBoxSession(box)}
                        disabled={startingBox === box || !canStudy}
                        title={
                          !canStudy
                            ? `Box ${box} hiện chưa có từ vựng nào đến hạn ôn tập.`
                            : `Bắt đầu ôn tập ${readyCount} từ trong Box ${box}`
                        }
                        className={`mt-4 w-full py-2.5 px-3 rounded-2xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                          canStudy
                            ? "bg-slate-900 hover:bg-indigo-600 text-white shadow-sm active:scale-95 cursor-pointer"
                            : "bg-slate-100 text-slate-400 border border-slate-200/60 opacity-60 cursor-not-allowed"
                        }`}
                      >
                        {startingBox === box ? (
                          <span>Đang tải...</span>
                        ) : canStudy ? (
                          <>
                            <span>Ôn tập ({readyCount} từ)</span>
                            <span className="text-[10px] opacity-75">→</span>
                          </>
                        ) : (
                          <span>Chưa có từ đến hạn</span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Section: AI Phân tích trình độ & Cá nhân hóa */}
        <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-purple-950 rounded-[2.5rem] p-6 md:p-8 text-white shadow-2xl relative overflow-hidden">
          {/* Background decorative glow */}
          <div className="absolute -right-20 -top-20 w-80 h-80 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
          <div className="absolute -left-20 -bottom-20 w-80 h-80 rounded-full bg-purple-500/10 blur-3xl pointer-events-none" />

          {/* Header */}
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-500 text-white flex items-center justify-center shadow-lg shadow-indigo-500/30">
                <Brain className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl md:text-2xl font-black text-white m-0 tracking-tight">
                    AI Phân tích trình độ & Cá nhân hóa
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/30 border border-indigo-400/40 text-[10px] font-black uppercase tracking-wider text-indigo-200">
                    Gemini AI
                  </span>
                </div>
                <p className="text-xs text-slate-300 font-medium mt-1 m-0">
                  Thu thập vốn từ, tần suất dịch và phân tích đúng/sai từ Spaced Repetition để dự đoán trình độ tương đối & đưa ra đề xuất tối ưu
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                onClick={handleTriggerAiAnalysis}
                disabled={analyzingAi}
                className="inline-flex items-center gap-2 bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 text-white px-4 py-2.5 rounded-2xl text-xs font-black shadow-lg shadow-indigo-900/50 transition-all cursor-pointer disabled:opacity-50"
              >
                <Sparkles className={`w-4 h-4 ${analyzingAi ? "animate-spin" : ""}`} />
                <span>{analyzingAi ? "AI đang phân tích..." : aiAnalysis ? "Cập nhật phân tích AI" : "Phân tích ngay với AI"}</span>
              </button>

              {/* Nút dropdown thu nhỏ / mở rộng AI */}
              <button
                type="button"
                onClick={() => setAiExpanded(!aiExpanded)}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-black transition-all cursor-pointer"
              >
                <span>{aiExpanded ? "Thu nhỏ phân tích" : "Xem chi tiết phân tích"}</span>
                {aiExpanded ? (
                  <ChevronUp className="w-4 h-4 text-indigo-200" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-indigo-200" />
                )}
              </button>
            </div>
          </div>

          {/* Content */}
          {loadingAnalysis ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3">
              <div className="w-7 h-7 border-3 border-indigo-400/30 border-t-indigo-400 rounded-full animate-spin" />
              <span className="text-xs text-slate-400 font-bold">Đang tải phân tích AI...</span>
            </div>
          ) : !aiAnalysis ? (
            <div className="mt-6 p-6 rounded-3xl bg-white/5 border border-white/10 text-center flex flex-col items-center justify-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center">
                <Compass className="w-6 h-6" />
              </div>
              <h3 className="text-base font-black text-white m-0">Chưa có dữ liệu phân tích trình độ</h3>
              <p className="text-xs text-slate-300 max-w-md m-0">
                Nhấn nút "Phân tích ngay với AI" bên trên để hệ thống trích xuất kho từ vựng và lịch sử làm bài đúng/sai của bạn, từ đó dự đoán chuẩn CEFR và lộ trình học tập riêng biệt!
              </p>
            </div>
          ) : !aiExpanded ? (
            /* View thu nhỏ (Mặc định): Chỉ hiển thị thông tin cơ bản & tóm tắt ngắn */
            <div className="mt-6 p-5 rounded-3xl bg-white/10 border border-white/15 backdrop-blur-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                {/* Badge Cấp độ CEFR */}
                <div className="flex items-center gap-3 bg-white/10 px-4 py-2 rounded-2xl border border-white/15 shrink-0">
                  <Award className="w-6 h-6 text-amber-400 shrink-0" />
                  <div>
                    <span className="text-[10px] uppercase font-black text-indigo-300 tracking-wider block">
                      Trình độ dự đoán
                    </span>
                    <span className="text-lg font-black text-white block">
                      {aiAnalysis.cefr_level || "B1 - Intermediate"}
                    </span>
                  </div>
                </div>

                {/* Các chỉ số tóm tắt */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
                  <span>
                    Vốn từ ước tính: <strong className="text-white font-black">{aiAnalysis.estimated_vocab_size?.toLocaleString() || "2,000"} từ</strong>
                  </span>
                  <span className="text-slate-500">•</span>
                  <span>
                    Độ chính xác: <strong className="text-emerald-400 font-black">{aiAnalysis.accuracy_rate || 75}%</strong>
                  </span>
                  <span className="text-slate-500">•</span>
                  <span>
                    Trí nhớ SRS: <strong className="text-amber-400 font-black">{aiAnalysis.retention_score || 70}/100</strong>
                  </span>
                </div>
              </div>

              {/* Nút hành động mở rộng */}
              <button
                type="button"
                onClick={() => setAiExpanded(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-500/30 hover:bg-indigo-500/40 border border-indigo-400/30 text-indigo-200 text-xs font-bold transition-all cursor-pointer shrink-0"
              >
                <span>Xem biểu đồ & Lộ trình</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            /* View mở rộng: Toàn bộ chi tiết phân tích CEFR, biểu đồ, điểm mạnh, điểm yếu, lộ trình */
            <div className="mt-8 flex flex-col gap-6 relative z-10">
              {/* Hero Banner: CEFR & Summary */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                {/* CEFR Badge Box */}
                <div className="lg:col-span-4 bg-white/10 backdrop-blur-md rounded-3xl p-6 border border-white/15 flex flex-col justify-between">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-indigo-300 block mb-1">
                      Trình độ dự đoán tương đối
                    </span>
                    <div className="flex items-center gap-3 mt-2">
                      <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-400 to-amber-600 text-white flex items-center justify-center shadow-lg shadow-amber-500/30">
                        <Award className="w-8 h-8" />
                      </div>
                      <div>
                        <h3 className="text-2xl md:text-3xl font-black text-white m-0 tracking-tight">
                          {aiAnalysis.cefr_level || "B1 - Intermediate"}
                        </h3>
                        <span className="text-xs text-indigo-200 font-semibold block mt-0.5">
                          Khung tham chiếu CEFR
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
                    <span>Độ chính xác: <strong className="text-emerald-400 font-black">{aiAnalysis.accuracy_rate || 75}%</strong></span>
                    <span>Trí nhớ SRS: <strong className="text-amber-400 font-black">{aiAnalysis.retention_score || 70}/100</strong></span>
                  </div>
                </div>

                {/* AI Summary Box */}
                <div className="lg:col-span-8 bg-white/10 backdrop-blur-md rounded-3xl p-6 border border-white/15 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[10px] font-black uppercase tracking-widest text-purple-300 flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-purple-400" />
                        Đánh giá tổng quan từ AI
                      </span>
                      {aiAnalysis.analyzed_at && (
                        <span className="text-[10px] text-slate-400 font-medium">
                          {new Date(aiAnalysis.analyzed_at).toLocaleDateString("vi-VN", {
                            hour: "2-digit",
                            minute: "2-digit",
                            day: "2-digit",
                            month: "2-digit",
                            year: "numeric"
                          })}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-slate-200 leading-relaxed m-0 italic">
                      "{aiAnalysis.raw_summary}"
                    </p>
                  </div>

                  {/* Quick Metrics Chips */}
                  <div className="grid grid-cols-3 gap-3 mt-4 pt-4 border-t border-white/10 text-center">
                    <div className="bg-white/5 rounded-2xl p-2.5">
                      <span className="text-[10px] font-bold text-slate-400 block uppercase">Vốn từ ước tính</span>
                      <span className="text-lg font-black text-white mt-0.5 block">
                        {aiAnalysis.estimated_vocab_size?.toLocaleString() || "2,000"} từ
                      </span>
                    </div>
                    <div className="bg-white/5 rounded-2xl p-2.5">
                      <span className="text-[10px] font-bold text-slate-400 block uppercase">Từ chủ động</span>
                      <span className="text-lg font-black text-emerald-400 mt-0.5 block">
                        {aiAnalysis.active_vocab_size?.toLocaleString() || "1,000"} từ
                      </span>
                    </div>
                    <div className="bg-white/5 rounded-2xl p-2.5">
                      <span className="text-[10px] font-bold text-slate-400 block uppercase">Từ thụ động</span>
                      <span className="text-lg font-black text-indigo-300 mt-0.5 block">
                        {aiAnalysis.passive_vocab_size?.toLocaleString() || "2,200"} từ
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* CEFR Level Breakdown Progress */}
              {aiAnalysis.level_breakdown && (
                <div className="bg-white/5 rounded-3xl p-5 border border-white/10">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-300 block mb-3">
                    Phân bố độ khó từ vựng theo CEFR:
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                    {["A1", "A2", "B1", "B2", "C1", "C2"].map((lvl) => {
                      const pct = aiAnalysis.level_breakdown[lvl] || 0;
                      return (
                        <div key={lvl} className="bg-white/10 rounded-2xl p-3 text-center border border-white/5">
                          <span className="text-xs font-black text-indigo-300 block">{lvl}</span>
                          <span className="text-base font-black text-white block mt-1">{pct}%</span>
                          <div className="w-full bg-white/10 h-1.5 rounded-full mt-2 overflow-hidden">
                            <div
                              className="bg-gradient-to-r from-indigo-400 to-purple-400 h-full rounded-full transition-all"
                              style={{ width: `${Math.min(100, Math.max(5, pct))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Strengths & Weaknesses Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Strengths */}
                <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-3xl p-6 backdrop-blur-sm">
                  <div className="flex items-center gap-2 mb-4">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    <h4 className="text-sm font-black uppercase tracking-wider text-emerald-300 m-0">
                      Điểm mạnh nổi bật
                    </h4>
                  </div>
                  <ul className="flex flex-col gap-2.5 m-0 p-0 list-none">
                    {(aiAnalysis.strengths || []).map((s, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-xs font-semibold text-emerald-100">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 mt-1.5" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Weaknesses & Error Patterns */}
                <div className="bg-amber-950/30 border border-amber-500/30 rounded-3xl p-6 backdrop-blur-sm">
                  <div className="flex items-center gap-2 mb-4">
                    <AlertTriangle className="w-5 h-5 text-amber-400" />
                    <h4 className="text-sm font-black uppercase tracking-wider text-amber-300 m-0">
                      Lỗ hổng & Dạng bài hay sai
                    </h4>
                  </div>
                  <ul className="flex flex-col gap-2.5 m-0 p-0 list-none">
                    {[...(aiAnalysis.weaknesses || []), ...(aiAnalysis.error_patterns || [])].slice(0, 4).map((w, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-xs font-semibold text-amber-100">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0 mt-1.5" />
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Action Roadmap Recommendations */}
              <div className="w-full bg-white/5 rounded-3xl p-6 border border-white/10">
                <div className="flex items-center gap-2 mb-4">
                  <Target className="w-5 h-5 text-indigo-400" />
                  <h4 className="text-sm font-black uppercase tracking-wider text-indigo-200 m-0">
                    Đề xuất lộ trình hành động phù hợp
                  </h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(aiAnalysis.recommendations || []).map((rec, idx) => (
                    <div key={idx} className="flex items-start gap-3 p-3.5 rounded-2xl bg-white/5 border border-white/5 text-xs font-medium text-slate-200">
                      <span className="w-5 h-5 rounded-lg bg-indigo-500/30 text-indigo-300 font-black text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{rec}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Nút thu nhỏ ở cuối view mở rộng */}
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setAiExpanded(false)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-black transition-all cursor-pointer"
                >
                  <ChevronUp className="w-4 h-4 text-indigo-200" />
                  <span>Thu nhỏ phân tích</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Section: Kho Từ Vựng & Dịch Cá Nhân */}
        <div className="flex flex-col gap-6">
          {/* Header Bar with Action Controls */}
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-black text-slate-800 m-0 flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-indigo-600" />
                <span>Kho từ vựng & Dịch cá nhân</span>
              </h2>
              <p className="text-xs text-slate-400 font-medium mt-1 m-0">
                Quản lý các từ bạn đã gặp, đã dịch và bản dịch cá nhân theo ngữ cảnh riêng
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* AI Verify Button */}
              <button
                onClick={handleAiVerify}
                disabled={aiVerifying}
                className="inline-flex items-center gap-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white px-4 py-2.5 rounded-2xl text-xs font-black shadow-lg shadow-indigo-100 transition-all cursor-pointer disabled:opacity-50"
                title="Dùng AI kiểm tra tính hợp lệ và xác thực nghĩa cho các từ trong kho"
              >
                <Sparkles className={`w-4 h-4 ${aiVerifying ? "animate-spin" : ""}`} />
                <span>{aiVerifying ? "AI đang xác thực..." : "AI Xác thực từ"}</span>
              </button>

              {/* Add IPA Button */}
              <button
                onClick={handleBatchAddIpa}
                disabled={addingIpa}
                className="inline-flex items-center gap-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/90 px-4 py-2.5 rounded-2xl text-xs font-black shadow-sm transition-all cursor-pointer disabled:opacity-50"
                title="Tự động tạo và bổ sung phiên âm IPA chuẩn cho các từ vựng trong kho"
              >
                <Volume2 className={`w-4 h-4 text-amber-600 ${addingIpa ? "animate-spin" : ""}`} />
                <span>{addingIpa ? "Đang thêm IPA..." : "Thêm IPA cho từ"}</span>
              </button>

              {/* Delete by Option Button */}
              <button
                onClick={openDeleteModal}
                className="inline-flex items-center gap-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-4 py-2.5 rounded-2xl text-xs font-black transition-all cursor-pointer"
                title="Dọn dẹp từ chưa xác thực, từ không có nghĩa hoặc xóa hết"
              >
                <Trash2 className="w-4 h-4 text-rose-600" />
                <span>Dọn dẹp kho từ</span>
              </button>

              {/* Add Word Button */}
              <button
                onClick={openAddWordModal}
                className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-2xl text-xs font-black shadow-lg shadow-indigo-100 transition-all cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm từ mới</span>
              </button>
            </div>
          </div>

          {/* Search & Sort Filter */}
          <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-4 flex flex-col md:flex-row gap-4 items-center justify-between">
            <form
              onSubmit={handleSearchSubmit}
              className="relative w-full md:w-80"
            >
              <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Tìm từ vựng trong kho của bạn..."
                value={wordsSearch}
                onChange={(e) => setWordsSearch(e.target.value)}
                className="w-full pl-11 pr-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
              />
            </form>

            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-end">
              {/* Status Filter */}
              <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-2xl border border-slate-200 text-xs font-bold text-slate-600">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <span>Trạng thái:</span>
                <select
                  value={wordsStatusFilter}
                  onChange={(e) => setWordsStatusFilter(e.target.value)}
                  className="bg-transparent font-bold text-slate-700 border-none outline-none cursor-pointer"
                >
                  <option value="all">Tất cả ({wordsTotal})</option>
                  <option value="verified">Đúng (Hợp lệ)</option>
                  <option value="no_meaning">Sai (Không hợp lệ)</option>
                  <option value="unverified">Chưa xác thực</option>
                </select>
              </div>

              {/* Sort Filter */}
              <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-2xl border border-slate-200 text-xs font-bold text-slate-600">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                <span>Sắp xếp:</span>
                <select
                  value={wordsSort}
                  onChange={(e) => setWordsSort(e.target.value)}
                  className="bg-transparent font-bold text-slate-700 border-none outline-none cursor-pointer"
                >
                  <option value="last_seen">Gần đây nhất</option>
                  <option value="encountered">Gặp nhiều nhất</option>
                  <option value="translated">Dịch nhiều nhất</option>
                  <option value="word">Theo bảng chữ cái (A-Z)</option>
                </select>
              </div>

              <button
                onClick={() => fetchWords(wordsPage, wordsStatusFilter)}
                className="p-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer"
                title="Tải lại danh sách"
              >
                <RefreshCw
                  className={`w-4 h-4 ${wordsLoading ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>

          {/* Words Grid */}
          {wordsLoading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3">
              <div className="w-10 h-10 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
              <p className="text-sm font-bold text-slate-400">
                Đang tải kho từ vựng...
              </p>
            </div>
          ) : words.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-12 text-center flex flex-col items-center justify-center gap-4">
              <div className="w-16 h-16 rounded-3xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <BookOpen className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-black text-slate-800 m-0">
                Chưa có từ vựng nào
              </h3>
              <p className="text-sm font-semibold text-slate-500 max-w-md m-0">
                Các từ xuất hiện trong quá trình học sẽ được lưu vào đây, hoặc
                bạn có thể tự thêm từ và bản dịch của riêng mình.
              </p>
              <button
                onClick={openAddWordModal}
                className="mt-2 inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-2xl text-xs font-black shadow-lg shadow-indigo-200 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm từ đầu tiên</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {words.map((item) => (
                <div
                  key={item.id || item.word}
                  className="bg-white rounded-3xl border border-slate-100 shadow-sm hover:shadow-md transition-all p-6 flex flex-col justify-between group relative overflow-hidden"
                >
                  <div>
                    {/* Header: Word & Action Buttons */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3
                            className="text-2xl font-black text-slate-900 m-0 tracking-tight cursor-pointer hover:text-indigo-600 transition-colors"
                            onClick={() => handleOpenWordDetail(item.word)}
                            title="Nhấn để xem chi tiết từ"
                          >
                            {item.word}
                          </h3>
                          {item.ipa && (
                            <span className="px-2.5 py-0.5 bg-amber-50 text-amber-700 rounded-lg text-xs font-bold font-mono border border-amber-200 shadow-xs">
                              {item.ipa}
                            </span>
                          )}
                          {/* Verification Status Badge */}
                          {item.validation_status === "verified" || item.is_validated ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200/80 rounded-lg text-[10px] font-black uppercase tracking-wider shadow-2xs">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>Đúng (Hợp lệ)</span>
                            </span>
                          ) : item.validation_status === "no_meaning" || item.has_meaning === false ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-rose-50 text-rose-700 border border-rose-200/80 rounded-lg text-[10px] font-black uppercase tracking-wider shadow-2xs">
                              <AlertCircle className="w-3 h-3 text-rose-600" />
                              <span>Sai (Không hợp lệ)</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200/80 rounded-lg text-[10px] font-black uppercase tracking-wider shadow-2xs">
                              <Clock className="w-3 h-3 text-amber-600" />
                              <span>Chưa xác thực</span>
                            </span>
                          )}
                        </div>
                        {item.default_meaning && (
                          <p className="text-xs text-slate-500 font-semibold mt-1">
                            {item.default_meaning}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                        {/* View Detail */}
                        <button
                          onClick={() => handleOpenWordDetail(item.word)}
                          className="p-1.5 rounded-xl hover:bg-indigo-50 text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
                          title="Xem chi tiết từ"
                        >
                          <BookOpen className="w-4 h-4" />
                        </button>
                        {/* Enrich / Update */}
                        <button
                          onClick={() => handleEnrichWord(item.word)}
                          disabled={enrichingWord === item.word}
                          className="p-1.5 rounded-xl hover:bg-amber-50 text-slate-400 hover:text-amber-600 transition-colors cursor-pointer disabled:opacity-50"
                          title="Cập nhật nghĩa, IPA, từ đồng/trái nghĩa từ WordNet"
                        >
                          <RefreshCw className={`w-4 h-4 ${enrichingWord === item.word ? "animate-spin" : ""}`} />
                        </button>
                        <button
                          onClick={() => openEditWordModal(item)}
                          className="p-1.5 rounded-xl hover:bg-indigo-50 text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
                          title="Sửa bản dịch cá nhân"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteWord(item.word)}
                          className="p-1.5 rounded-xl hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                          title="Xóa từ khỏi kho cá nhân"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Personal Translation / Custom Note */}
                    <div className="mt-4 bg-slate-50/70 rounded-2xl p-3.5 border border-slate-100">
                      <div className="flex items-center gap-1.5 text-[0.65rem] font-black uppercase tracking-wider text-indigo-600">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Bản dịch cá nhân</span>
                      </div>
                      <p className="text-sm font-bold text-slate-800 mt-1 m-0">
                        {item.personal_translation || (
                          <span className="text-slate-400 italic font-normal text-xs">
                            Chưa có bản dịch cá nhân (Nhấn biểu tượng bút để
                            thêm)
                          </span>
                        )}
                      </p>
                      {item.personal_context && (
                        <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex items-start gap-1.5 text-xs text-slate-600 font-medium italic">
                          <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span>"{item.personal_context}"</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Stats Badges Footer */}
                  <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="bg-amber-50 text-amber-700 border border-amber-200/60 px-2.5 py-1 rounded-xl font-bold">
                        Gặp: {item.encountered_count || 0}
                      </span>
                      <span className="bg-emerald-50 text-emerald-700 border border-emerald-200/60 px-2.5 py-1 rounded-xl font-bold">
                        Dịch: {item.translated_count || 0}
                      </span>
                    </div>
                    <span className="text-[0.65rem] font-bold text-slate-400">
                      {item.last_seen
                        ? new Date(item.last_seen).toLocaleDateString("vi-VN")
                        : ""}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination */}
          {!wordsLoading && wordsTotal > WORDS_PAGE_SIZE && (
            <div className="flex items-center justify-center gap-4 mt-8">
              <button
                disabled={wordsPage === 1}
                onClick={() => {
                  const p = wordsPage - 1;
                  setWordsPage(p);
                  fetchWords(p);
                }}
                className="px-4 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                ← Trước
              </button>
              <span className="text-sm font-bold text-slate-500">
                Trang {wordsPage} / {Math.ceil(wordsTotal / WORDS_PAGE_SIZE)}{" "}
                · <span className="text-indigo-600">{wordsTotal}</span> từ
              </span>
              <button
                disabled={wordsPage >= Math.ceil(wordsTotal / WORDS_PAGE_SIZE)}
                onClick={() => {
                  const p = wordsPage + 1;
                  setWordsPage(p);
                  fetchWords(p);
                }}
                className="px-4 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                Sau →
              </button>
            </div>
          )}
        </div>
      </main>

      {/* EDIT PROFILE MODAL */}
      {editProfileOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[2rem] max-w-md w-full p-8 shadow-2xl border border-slate-100 relative animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setEditProfileOpen(false)}
              className="absolute top-6 right-6 p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-xl font-black text-slate-800 m-0 mb-6">
              Chỉnh sửa thông tin hồ sơ
            </h3>

            <form onSubmit={handleSaveProfile} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Tên hiển thị
                </label>
                <input
                  type="text"
                  required
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Username
                </label>
                <input
                  type="text"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </div>

              <div className="mt-4 flex gap-3 justify-end">
                <button
                  type="button"
                  onClick={() => setEditProfileOpen(false)}
                  className="px-5 py-2.5 rounded-2xl font-bold text-sm text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-6 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm shadow-lg shadow-indigo-200 transition-all cursor-pointer disabled:opacity-50"
                >
                  {savingProfile ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT PERSONAL WORD MODAL */}
      {wordModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[2rem] max-w-lg w-full p-8 shadow-2xl border border-slate-100 relative animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setWordModalOpen(false)}
              className="absolute top-6 right-6 p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-xl font-black text-slate-800 m-0 mb-6">
              {editingWord
                ? `Sửa dịch cá nhân: '${editingWord.word}'`
                : "Thêm từ & Bản dịch mới"}
            </h3>

            <form onSubmit={handleSaveWord} className="flex flex-col gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Từ tiếng Anh <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  disabled={!!editingWord}
                  placeholder="Ví dụ: flexible, implement, resilient..."
                  value={wordForm.word}
                  onChange={(e) =>
                    setWordForm({ ...wordForm, word: e.target.value })
                  }
                  className={`w-full px-4 py-3 rounded-2xl border text-sm font-bold text-slate-800 transition-all ${
                    editingWord
                      ? "bg-slate-100 border-slate-200 cursor-not-allowed"
                      : "bg-slate-50 border-slate-200 focus:outline-none focus:border-indigo-500 focus:bg-white"
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Bản dịch / Ghi chú của riêng bạn
                </label>
                <input
                  type="text"
                  placeholder="Nhập nghĩa bạn muốn nhớ cho từ này..."
                  value={wordForm.personal_translation}
                  onChange={(e) =>
                    setWordForm({
                      ...wordForm,
                      personal_translation: e.target.value,
                    })
                  }
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  Ngữ cảnh / Câu ví dụ thực tế
                </label>
                <textarea
                  rows={2}
                  placeholder="Câu ngữ cảnh giúp bạn nhớ từ sâu hơn..."
                  value={wordForm.personal_context}
                  onChange={(e) =>
                    setWordForm({
                      ...wordForm,
                      personal_context: e.target.value,
                    })
                  }
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                    Số lần gặp
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={wordForm.encountered_count}
                    onChange={(e) =>
                      setWordForm({
                        ...wordForm,
                        encountered_count: e.target.value,
                      })
                    }
                    className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                    Số lần đã dịch
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={wordForm.translated_count}
                    onChange={(e) =>
                      setWordForm({
                        ...wordForm,
                        translated_count: e.target.value,
                      })
                    }
                    className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
                  />
                </div>
              </div>

              <div className="mt-4 flex gap-3 justify-end">
                <button
                  type="button"
                  onClick={() => setWordModalOpen(false)}
                  className="px-5 py-2.5 rounded-2xl font-bold text-sm text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingWord}
                  className="px-6 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-sm shadow-lg shadow-indigo-200 transition-all cursor-pointer disabled:opacity-50"
                >
                  {savingWord
                    ? "Đang lưu..."
                    : editingWord
                      ? "Lưu thay đổi"
                      : "Thêm vào kho"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WORD DETAIL MODAL */}
      {wordDetailOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[2rem] max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-100 relative animate-in fade-in zoom-in-95 duration-200">
            {/* Close button */}
            <button
              onClick={() => setWordDetailOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer z-10"
            >
              <X className="w-5 h-5" />
            </button>

            {loadingWordDetail ? (
              <div className="flex flex-col items-center justify-center py-20 gap-4">
                <div className="w-10 h-10 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
                <p className="text-sm font-bold text-slate-400">Đang tải thông tin từ...</p>
              </div>
            ) : wordDetailData ? (
              <>
                {/* Modal Header */}
                <div className="p-7 pb-5 border-b border-slate-100">
                  <div className="flex items-start justify-between gap-4 pr-8">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-3xl font-black text-slate-900 m-0 tracking-tight">
                          {wordDetailData.word}
                        </h2>
                        {wordDetailData.ipa && (
                          <span className="px-2.5 py-0.5 bg-amber-50 text-amber-700 rounded-lg text-sm font-bold font-mono border border-amber-200">
                            {wordDetailData.ipa}
                          </span>
                        )}
                        {/* Validation badge */}
                        {wordDetailData.validation_status === "verified" || wordDetailData.is_validated ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200/80 rounded-lg text-[10px] font-black uppercase tracking-wider">
                            <CheckCircle2 className="w-3 h-3" />Đúng (Hợp lệ)
                          </span>
                        ) : wordDetailData.validation_status === "no_meaning" || wordDetailData.has_meaning === false ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-rose-50 text-rose-700 border border-rose-200/80 rounded-lg text-[10px] font-black uppercase tracking-wider">
                            <AlertCircle className="w-3 h-3" />Sai (Không hợp lệ)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200/80 rounded-lg text-[10px] font-black uppercase tracking-wider">
                            <Clock className="w-3 h-3" />Chưa xác thực
                          </span>
                        )}
                      </div>
                      {/* Stats row */}
                      <div className="flex items-center gap-3 mt-2 text-xs font-bold text-slate-500">
                        <span className="bg-amber-50 text-amber-700 border border-amber-200/60 px-2 py-0.5 rounded-lg">Gặp: {wordDetailData.encountered_count || 0}</span>
                        <span className="bg-emerald-50 text-emerald-700 border border-emerald-200/60 px-2 py-0.5 rounded-lg">Dịch: {wordDetailData.translated_count || 0}</span>
                        {wordDetailData.last_seen && (
                          <span className="text-slate-400">Lần cuối: {new Date(wordDetailData.last_seen).toLocaleDateString("vi-VN")}</span>
                        )}
                      </div>
                    </div>
                    {/* Enrich button in header */}
                    <button
                      onClick={() => handleEnrichWord(wordDetailData.word)}
                      disabled={enrichingWord === wordDetailData.word}
                      className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-amber-50 hover:bg-amber-100 text-amber-700 font-black text-xs border border-amber-200 transition-all cursor-pointer disabled:opacity-50"
                      title="Cập nhật nghĩa, IPA, từ đồng/trái nghĩa từ WordNet"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${enrichingWord === wordDetailData.word ? "animate-spin" : ""}`} />
                      Cập nhật từ
                    </button>
                  </div>
                </div>

                {/* Modal Body – scrollable */}
                <div className="overflow-y-auto flex-1 p-7 pt-5 flex flex-col gap-5">
                  {/* Personal translation */}
                  {(wordDetailData.personal_translation || wordDetailData.personal_context) && (
                    <div className="bg-indigo-50/60 rounded-2xl p-4 border border-indigo-100">
                      <div className="flex items-center gap-1.5 text-[0.65rem] font-black uppercase tracking-wider text-indigo-600 mb-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Bản dịch cá nhân</span>
                        <button
                          onClick={() => {
                            setWordDetailOpen(false);
                            openEditWordModal(words.find(w => w.word === wordDetailData.word) || { word: wordDetailData.word, personal_translation: wordDetailData.personal_translation, personal_context: wordDetailData.personal_context });
                          }}
                          className="ml-auto p-1 rounded-lg hover:bg-indigo-100 text-indigo-400 hover:text-indigo-600 transition-colors cursor-pointer"
                          title="Sửa bản dịch cá nhân"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                      </div>
                      {wordDetailData.personal_translation && (
                        <p className="text-sm font-bold text-slate-800 m-0">{wordDetailData.personal_translation}</p>
                      )}
                      {wordDetailData.personal_context && (
                        <div className="mt-2 flex items-start gap-1.5 text-xs text-slate-600 font-medium italic">
                          <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span>"{wordDetailData.personal_context}"</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Senses from WordNet */}
                  {wordDetailData.senses && wordDetailData.senses.length > 0 ? (
                    <div>
                      <div className="flex items-center gap-2 mb-3">
                        <BookOpen className="w-4 h-4 text-indigo-500" />
                        <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                          Các nghĩa ({wordDetailData.senses_count || wordDetailData.senses.length})
                        </span>
                      </div>
                      <div className="flex flex-col gap-4">
                        {wordDetailData.senses.map((sense, idx) => (
                          <div key={sense.id || idx} className="bg-slate-50 rounded-2xl p-4 border border-slate-100">
                            {/* POS + VI meaning */}
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              {sense.part_of_speech && (
                                <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded-lg text-[10px] font-black uppercase tracking-wider">
                                  {sense.part_of_speech}
                                </span>
                              )}
                              {sense.meaning_vi && (
                                <span className="text-base font-black text-slate-800">{sense.meaning_vi}</span>
                              )}
                            </div>

                            {/* EN definition */}
                            {sense.definition_en && (
                              <p className="text-xs text-slate-600 font-medium m-0 mt-1 leading-relaxed">
                                {sense.definition_en}
                              </p>
                            )}

                            {/* Example */}
                            {sense.example_en && (
                              <div className="mt-2 flex items-start gap-1.5 text-xs text-slate-500 italic">
                                <span className="text-indigo-400 font-black shrink-0">e.g.</span>
                                <span>{sense.example_en}</span>
                              </div>
                            )}

                            {/* Synonyms */}
                            {sense.synonyms && sense.synonyms.length > 0 && (
                              <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600">Đồng nghĩa:</span>
                                {sense.synonyms.slice(0, 6).map((s, i) => (
                                  <span key={i} className="px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-bold border border-emerald-200/60">
                                    {s}
                                  </span>
                                ))}
                              </div>
                            )}

                            {/* Antonyms */}
                            {sense.antonyms && sense.antonyms.length > 0 && (
                              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-black uppercase tracking-wider text-rose-600">Trái nghĩa:</span>
                                {sense.antonyms.slice(0, 6).map((a, i) => (
                                  <span key={i} className="px-2 py-0.5 bg-rose-50 text-rose-700 rounded-lg text-xs font-bold border border-rose-200/60">
                                    {a}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-8 text-slate-400">
                      <BookOpen className="w-10 h-10 mx-auto mb-3 opacity-30" />
                      <p className="text-sm font-bold">Chưa có dữ liệu nghĩa từ WordNet</p>
                      <p className="text-xs mt-1">Nhấn "Cập nhật từ" để lấy thông tin từ WordNet</p>
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* DELETE BY OPTION MODAL */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-[2rem] max-w-lg w-full p-6 md:p-8 shadow-2xl border border-slate-100 relative animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setDeleteModalOpen(false)}
              className="absolute top-6 right-6 p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xl font-black text-slate-800 m-0">
                  Dọn dẹp & Xóa từ vựng
                </h3>
                <p className="text-xs text-slate-400 font-medium m-0">
                  Lựa chọn tiêu chí để lọc và dọn dẹp kho từ cá nhân của bạn
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3">
              {/* Option 1: Chưa xác thực */}
              <label
                onClick={() => setSelectedDeleteOption("unverified")}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  selectedDeleteOption === "unverified"
                    ? "border-amber-500 bg-amber-50/40"
                    : "border-slate-100 hover:border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="delete_opt"
                    checked={selectedDeleteOption === "unverified"}
                    onChange={() => setSelectedDeleteOption("unverified")}
                    className="mt-1 text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                  <div>
                    <span className="block text-sm font-black text-slate-800">
                      1. Từ chưa xác thực
                    </span>
                    <span className="block text-xs text-slate-500 font-medium mt-0.5">
                      Xóa các từ chưa được AI xác thực hoặc chưa được kiểm duyệt nghĩa.
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-amber-100 text-amber-800 text-xs font-black shrink-0">
                  {loadingDeleteCounts ? "..." : `${deleteCounts.unverified || 0} từ`}
                </span>
              </label>

              {/* Option 2: Không có nghĩa */}
              <label
                onClick={() => setSelectedDeleteOption("no_meaning")}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  selectedDeleteOption === "no_meaning"
                    ? "border-rose-500 bg-rose-50/40"
                    : "border-slate-100 hover:border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="delete_opt"
                    checked={selectedDeleteOption === "no_meaning"}
                    onChange={() => setSelectedDeleteOption("no_meaning")}
                    className="mt-1 text-rose-600 focus:ring-rose-500 cursor-pointer"
                  />
                  <div>
                    <span className="block text-sm font-black text-slate-800">
                      2. Từ không có nghĩa / Lỗi
                    </span>
                    <span className="block text-xs text-slate-500 font-medium mt-0.5">
                      Xóa các từ không tìm thấy nghĩa tiếng Việt, từ rác hoặc lỗi ký tự.
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-rose-100 text-rose-800 text-xs font-black shrink-0">
                  {loadingDeleteCounts ? "..." : `${deleteCounts.no_meaning || 0} từ`}
                </span>
              </label>

              {/* Option 3: Xóa hết */}
              <label
                onClick={() => setSelectedDeleteOption("all")}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  selectedDeleteOption === "all"
                    ? "border-red-600 bg-red-50/50"
                    : "border-slate-100 hover:border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="delete_opt"
                    checked={selectedDeleteOption === "all"}
                    onChange={() => setSelectedDeleteOption("all")}
                    className="mt-1 text-red-600 focus:ring-red-500 cursor-pointer"
                  />
                  <div>
                    <span className="block text-sm font-black text-rose-900">
                      3. Xóa toàn bộ kho từ
                    </span>
                    <span className="block text-xs text-slate-500 font-medium mt-0.5">
                      Làm sạch và xóa tất cả từ vựng để bắt đầu lại từ đầu.
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-red-200 text-red-900 text-xs font-black shrink-0">
                  {loadingDeleteCounts ? "..." : `${deleteCounts.all || 0} từ`}
                </span>
              </label>
            </div>

            <div className="mt-5 p-3.5 bg-amber-50/80 border border-amber-200 rounded-2xl flex items-start gap-2.5 text-xs text-amber-800">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Lưu ý: Hành động xóa sẽ loại bỏ các từ được chọn khỏi kho từ cá nhân và tiến độ học tập liên quan. Thao tác này không thể khôi phục.
              </span>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="px-5 py-2.5 rounded-2xl font-bold text-xs text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={deletingWords || deleteCounts[selectedDeleteOption] === 0}
                onClick={handleDeleteByOption}
                className="px-5 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs shadow-lg shadow-rose-200 transition-all cursor-pointer disabled:opacity-50"
              >
                {deletingWords
                  ? "Đang xóa..."
                  : `Xác nhận xóa (${deleteCounts[selectedDeleteOption] || 0} từ)`}
              </button>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
