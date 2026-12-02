import { useEffect, useState, useRef, useMemo } from "react";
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
  ChevronLeft,
  ChevronRight,
  Volume2,
} from "lucide-react";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import axiosInstance from "@/services/axiosInstance";
import useAuthStore from "@/store/authStore";

const WORDS_PAGE_SIZE = 25;

export default function MyProfilePage() {
  const navigate = useNavigate();
  const { isAuthenticated, loading: authLoading, user: authUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState(null);
  const [loading, setLoading] = useState(true);

  // Profile Edit State
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editUsername, setEditUsername] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const fileInputRef = useRef(null);

  // Personal Words State
  const [words, setWords] = useState([]);
  const [wordsLoading, setWordsLoading] = useState(false);
  const [wordsSearch, setWordsSearch] = useState("");
  const [wordsSort, setWordsSort] = useState("last_seen");
  const [wordsStatusFilter, setWordsStatusFilter] = useState("all");
  const [wordsPage, setWordsPage] = useState(1);
  const [wordsTotal, setWordsTotal] = useState(0);
  const [allWordsCount, setAllWordsCount] = useState(null);

  const wordsReqIdRef = useRef(0);
  const wordsSectionRef = useRef(null);

  const [wordModalOpen, setWordModalOpen] = useState(false);
  const [editingWord, setEditingWord] = useState(null);
  const [savingWord, setSavingWord] = useState(false);
  const [wordForm, setWordForm] = useState({
    word: "",
    personal_translation: "",
    personal_context: "",
    encountered_count: 1,
    translated_count: 1,
  });

  // AI Verification & IPA State
  const [aiVerifying, setAiVerifying] = useState(false);
  const [addingIpa, setAddingIpa] = useState(false);

  // Delete By Option Modal State
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [selectedDeleteOption, setSelectedDeleteOption] =
    useState("unverified");
  const [deleteCounts, setDeleteCounts] = useState({
    unverified: 0,
    no_meaning: 0,
    all: 0,
  });
  const [loadingDeleteCounts, setLoadingDeleteCounts] = useState(false);
  const [deletingWords, setDeletingWords] = useState(false);

  // Personalized AI Analysis State
  const [aiAnalysis, setAiAnalysis] = useState(null);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [loadingAnalysis, setLoadingAnalysis] = useState(true);

  // Leitner Box Stats & Collapse State
  const [leitnerStats, setLeitnerStats] = useState(null);
  const [leitnerExpanded, setLeitnerExpanded] = useState(false);
  const [aiExpanded, setAiExpanded] = useState(false);

  // Word Detail Modal
  const [wordDetailOpen, setWordDetailOpen] = useState(false);
  const [wordDetailData, setWordDetailData] = useState(null);
  const [loadingWordDetail, setLoadingWordDetail] = useState(false);
  const [enrichingWord, setEnrichingWord] = useState(null);

  // Dynamic Flashcard Set for box sessions
  const [dynamicSetId, setDynamicSetId] = useState(null);
  const [startingBox, setStartingBox] = useState(null);

  // Toast feedback with timer cleanup
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = (message, type = "success") => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3500);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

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

  // Cấu hình danh sách các Box Leitner hiển thị động theo cấu hình hệ thống từ backend/database
  const activeBoxList = useMemo(() => {
    const rawDetails =
      leitnerStats?.box_details?.length
        ? leitnerStats.box_details
        : profile?.leitner_box_details?.length
        ? profile.leitner_box_details
        : null;

    if (rawDetails && rawDetails.length > 0) {
      return rawDetails.map((item, idx, arr) => {
        const b = item.box || idx + 1;
        const days = item.day_repetition || 1;
        const isFirst = idx === 0;
        const isLast = idx === arr.length - 1;

        let label = days === 1 ? "Hằng ngày" : `Mỗi ${days} ngày`;
        let desc = "Bắt đầu ghi nhớ";
        let badgeBg = "bg-indigo-500 text-white";

        if (isFirst) {
          desc = "Từ mới & hay quên";
          badgeBg = "bg-indigo-100 text-indigo-700";
        } else if (isLast) {
          desc = "Làm chủ hoàn toàn";
          badgeBg = "bg-emerald-600 text-white";
        } else if (idx === 1) {
          desc = "Bắt đầu ghi nhớ";
          badgeBg = "bg-indigo-200/80 text-indigo-800";
        } else if (idx === 2) {
          desc = "Khá thành thạo";
          badgeBg = "bg-indigo-400 text-white";
        } else {
          desc = "Gần làm chủ";
          badgeBg = "bg-indigo-600 text-white";
        }

        return {
          box: b,
          day_repetition: days,
          label,
          desc,
          badgeBg,
        };
      });
    }

    return [
      { box: 1, day_repetition: 1, label: "Hằng ngày", desc: "Từ mới & hay quên", badgeBg: "bg-indigo-100 text-indigo-700" },
      { box: 2, day_repetition: 2, label: "Mỗi 2 ngày", desc: "Bắt đầu ghi nhớ", badgeBg: "bg-indigo-200/80 text-indigo-800" },
      { box: 3, day_repetition: 5, label: "Mỗi 5 ngày", desc: "Khá thành thạo", badgeBg: "bg-indigo-400 text-white" },
      { box: 4, day_repetition: 8, label: "Mỗi 8 ngày", desc: "Gần làm chủ", badgeBg: "bg-indigo-600 text-white" },
      { box: 5, day_repetition: 14, label: "Mỗi 14 ngày", desc: "Làm chủ hoàn toàn", badgeBg: "bg-emerald-600 text-white" },
    ];
  }, [leitnerStats?.box_details, profile?.leitner_box_details]);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate("/login");
    }
  }, [isAuthenticated, authLoading, navigate]);

  const fetchProfile = async () => {
    setProfileError(null);
    try {
      const { data } = await axiosInstance.get("/user/profile");
      setProfile(data);
      setEditDisplayName(data.full_name || "");
      setEditUsername(data.username || "");
      if (typeof data.unique_words_count === "number") {
        setAllWordsCount(data.unique_words_count);
      }
      if (data.leitner_box_stats || data.leitner_box_details) {
        setLeitnerStats(
          (prev) =>
            prev || {
              boxes: data.leitner_box_stats,
              ready_boxes: data.leitner_ready_boxes,
              box_details: data.leitner_box_details,
              queues: data.leitner_queues,
              total_words: data.total_leitner_words || 0,
            },
        );
      }
    } catch (err) {
      console.error("Error fetching user profile:", err);
      setProfileError(
        err.response?.data?.detail || "Không thể tải thông tin hồ sơ cá nhân.",
      );
    } finally {
      setLoading(false);
    }
  };

  const fetchWords = async ({
    page = wordsPage,
    statusFilter = wordsStatusFilter,
    sort = wordsSort,
    search = wordsSearch,
  } = {}) => {
    const reqId = ++wordsReqIdRef.current;
    setWordsLoading(true);
    try {
      const params = new URLSearchParams();
      const trimmedSearch = (search || "").trim();
      if (trimmedSearch) params.append("search", trimmedSearch);
      if (sort) params.append("sort_by", sort);
      if (statusFilter && statusFilter !== "all") {
        params.append("status_filter", statusFilter);
      }
      params.append("limit", String(WORDS_PAGE_SIZE));
      params.append("offset", String((page - 1) * WORDS_PAGE_SIZE));

      const { data } = await axiosInstance.get(
        `/user/words?${params.toString()}`,
      );

      // Bỏ qua response cũ nếu đã có request mới hơn
      if (reqId !== wordsReqIdRef.current) return;

      const items = data.items || [];
      const total = data.total ?? 0;

      // Nếu đang ở trang > 1 nhưng không còn dữ liệu (vd vừa xóa), tự lùi về trang hợp lệ
      const validMaxPage = Math.max(1, Math.ceil(total / WORDS_PAGE_SIZE));
      if (page > validMaxPage && total > 0) {
        setWordsPage(validMaxPage);
        fetchWords({ page: validMaxPage, statusFilter, sort, search });
        return;
      }

      setWords(items);
      setWordsTotal(total);
      if (statusFilter === "all" && !trimmedSearch) {
        setAllWordsCount(total);
      }
    } catch (err) {
      if (reqId !== wordsReqIdRef.current) return;
      console.error("Error fetching words:", err);
      showToast("Không thể tải danh sách từ cá nhân.", "error");
    } finally {
      if (reqId === wordsReqIdRef.current) {
        setWordsLoading(false);
      }
    }
  };

  const fetchDeleteCounts = async () => {
    setLoadingDeleteCounts(true);
    try {
      const { data } = await axiosInstance.get(
        "/user/words/delete-options-count",
      );
      if (data) {
        setDeleteCounts(data);
        if (typeof data.all === "number") {
          setAllWordsCount(data.all);
        }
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
      const { data } = await axiosInstance.post(
        "/user/words/delete-by-option",
        {
          option: selectedDeleteOption,
        },
      );
      showToast(data.message || "Đã xóa các từ thành công!", "success");
      setDeleteModalOpen(false);
      setWordsPage(1);
      await Promise.allSettled([
        fetchWords({ page: 1 }),
        fetchProfile(),
        fetchDeleteCounts(),
        fetchLeitnerStats(),
      ]);
    } catch (err) {
      console.error("Delete by option error:", err);
      showToast(
        err.response?.data?.detail || "Lỗi khi xóa từ theo tùy chọn.",
        "error",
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
      fetchWords({ page: wordsPage });
      fetchProfile();
      fetchDeleteCounts();
      fetchLeitnerStats();
    } catch (err) {
      console.error("AI verify error:", err);
      showToast(
        err.response?.data?.detail || "Lỗi khi chạy AI xác thực từ vựng.",
        "error",
      );
    } finally {
      setAiVerifying(false);
    }
  };

  const handleBatchAddIpa = async () => {
    setAddingIpa(true);
    try {
      const { data } = await axiosInstance.post("/user/words/add-ipa");
      showToast(
        data.message || `Đã cập nhật IPA cho ${data.updated_count || 0} từ.`,
        "success",
      );
      fetchWords({ page: wordsPage });
    } catch (err) {
      console.error("Batch add IPA error:", err);
      showToast(
        err.response?.data?.detail ||
          "Lỗi khi bổ sung phiên âm IPA cho từ vựng.",
        "error",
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
        "error",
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
      if (data && data.box_details && data.box_details.length > 0) {
        setLeitnerStats(data);
        return;
      }
    } catch (err) {
      console.debug("Leitner stats notice:", err);
    }

    // Fallback: Đồng bộ cấu hình các box thực tế của hệ thống từ database
    try {
      const { data: cfg } = await axiosInstance.get("/flashcards/repetition-config");
      if (cfg && Array.isArray(cfg.boxes)) {
        const fallbackDetails = cfg.boxes.map((days, idx) => ({
          box: idx + 1,
          day_repetition: days,
          count: 0,
          ready_count: 0,
        }));
        setLeitnerStats((prev) => ({
          ...prev,
          box_details: fallbackDetails,
        }));
      }
    } catch {
      // ignore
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
    const { readyCount } = getBoxStats(boxNumber);

    if (readyCount <= 0) {
      showToast(
        `Box ${boxNumber} hiện chưa có từ vựng nào đến hạn ôn tập. Hãy luyện tập box khác hoặc quay lại khi tới hạn nhé!`,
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

  // Progressive Load - chỉ chạy 1 lần khi authenticated
  useEffect(() => {
    if (!isAuthenticated) return;

    let isMounted = true;

    const runProgressiveLoad = async () => {
      await fetchProfile();
      if (!isMounted) return;

      Promise.allSettled([
        fetchLeitnerStats(),
        fetchDynamicSet(),
        fetchAiAnalysis(),
        fetchWords({
          page: 1,
          statusFilter: "all",
          sort: "last_seen",
          search: "",
        }),
      ]);
    };

    runProgressiveLoad();

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setWordsPage(1);
    fetchWords({ page: 1 });
  };

  const handleClearSearch = () => {
    setWordsSearch("");
    setWordsPage(1);
    fetchWords({ page: 1, search: "" });
  };

  const handleStatusFilterChange = (newStatus) => {
    setWordsStatusFilter(newStatus);
    setWordsPage(1);
    fetchWords({ page: 1, statusFilter: newStatus });
  };

  const handleSortChange = (newSort) => {
    setWordsSort(newSort);
    setWordsPage(1);
    fetchWords({ page: 1, sort: newSort });
  };

  const handlePageChange = (newPage) => {
    const totalPages = Math.max(1, Math.ceil(wordsTotal / WORDS_PAGE_SIZE));
    if (newPage < 1 || newPage > totalPages || newPage === wordsPage) return;
    setWordsPage(newPage);
    fetchWords({ page: newPage });
    wordsSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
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

  const handleDeleteAccount = async () => {
    if (
      !window.confirm(
        "Bạn có chắc chắn muốn xóa vĩnh viễn tài khoản? Toàn bộ hồ sơ, từ vựng, thống kê và dữ liệu flashcard liên quan sẽ bị xóa.",
      )
    ) {
      return;
    }

    setDeletingAccount(true);
    try {
      await axiosInstance.delete("/auth/account");
      useAuthStore.getState().clearAuth();
      window.location.href = "/login?account_deleted=true";
    } catch (err) {
      console.error("Delete account error:", err);
      showToast(
        err.response?.data?.detail || "Không thể xóa tài khoản.",
        "error",
      );
      setDeletingAccount(false);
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
      encountered_count: item.encountered_count ?? 1,
      translated_count: item.translated_count ?? 1,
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

    const encounteredCount = Math.max(
      0,
      Number(wordForm.encountered_count) || 0,
    );
    const translatedCount = Math.max(0, Number(wordForm.translated_count) || 0);

    setSavingWord(true);
    try {
      if (editingWord) {
        await axiosInstance.put(
          `/user/words/${encodeURIComponent(editingWord.word)}`,
          {
            personal_translation: wordForm.personal_translation,
            personal_context: wordForm.personal_context,
            encountered_count: encounteredCount,
            translated_count: translatedCount,
          },
        );
        showToast(`Đã lưu bản dịch cá nhân cho '${editingWord.word}'!`);
        setWordModalOpen(false);
        fetchWords({ page: wordsPage });
        fetchProfile();
      } else {
        await axiosInstance.post("/user/words", {
          word: wordForm.word.trim(),
          personal_translation: wordForm.personal_translation,
          personal_context: wordForm.personal_context,
          encountered_count: encounteredCount,
          translated_count: translatedCount,
        });
        showToast(`Đã thêm từ '${wordForm.word.trim()}' vào kho cá nhân!`);
        setWordModalOpen(false);
        setWordsPage(1);
        fetchWords({ page: 1 });
        fetchProfile();
        fetchDeleteCounts();
      }
    } catch (err) {
      console.error("Save word error:", err);
      showToast(err.response?.data?.detail || "Lỗi lưu từ vựng.", "error");
    } finally {
      setSavingWord(false);
    }
  };

  // Delete single word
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

      const nextPage =
        words.length === 1 && wordsPage > 1 ? wordsPage - 1 : wordsPage;
      if (nextPage !== wordsPage) {
        setWordsPage(nextPage);
      }

      fetchWords({ page: nextPage });
      fetchProfile();
      fetchDeleteCounts();
      fetchLeitnerStats();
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
      const { data } = await axiosInstance.get(
        `/user/words/${encodeURIComponent(wordText)}/details`,
      );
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
      const { data } = await axiosInstance.post(
        `/user/words/${encodeURIComponent(wordText)}/enrich`,
      );
      showToast(
        data.message || `Đã cập nhật dữ liệu cho '${wordText}'!`,
        "success",
      );
      if (wordDetailOpen && wordDetailData?.word === wordText) {
        setWordDetailData(data);
      }
      fetchWords({ page: wordsPage });
    } catch (err) {
      showToast(err.response?.data?.detail || "Lỗi khi cập nhật từ.", "error");
    } finally {
      setEnrichingWord(null);
    }
  };

  // Build pagination items (with ellipsis)
  const totalPages = Math.max(1, Math.ceil(wordsTotal / WORDS_PAGE_SIZE));
  const getPageNumbers = () => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages = [1];
    if (wordsPage > 3) pages.push("...");
    const start = Math.max(2, wordsPage - 1);
    const end = Math.min(totalPages - 1, wordsPage + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    if (wordsPage < totalPages - 2) pages.push("...");
    pages.push(totalPages);
    return pages;
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-10 h-10 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
      </div>
    );
  }

  if (profileError || !profile) {
    return (
      <div className="max-w-7xl mx-auto p-5 md:p-8 font-sans min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 flex items-center justify-center">
          <div className="bg-white rounded-3xl border border-slate-200 p-8 max-w-md w-full text-center shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-black text-slate-800 m-0">
              Không thể tải trang cá nhân
            </h2>
            <p className="text-xs text-slate-500 mt-2 mb-5">
              {profileError || "Đã xảy ra lỗi kết nối đến máy chủ."}
            </p>
            <button
              onClick={() => {
                setLoading(true);
                fetchProfile();
              }}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const joinDate = profile.created_at
    ? new Date(profile.created_at).toLocaleDateString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "Chưa rõ";

  const totalReadyLeitner = [1, 2, 3, 4, 5].reduce(
    (sum, b) => sum + getBoxStats(b).readyCount,
    0,
  );
  const totalLeitnerWords = [1, 2, 3, 4, 5].reduce(
    (sum, b) => sum + getBoxStats(b).totalCount,
    0,
  );

  const rangeStart =
    wordsTotal === 0 ? 0 : (wordsPage - 1) * WORDS_PAGE_SIZE + 1;
  const rangeEnd = Math.min(wordsTotal, wordsPage * WORDS_PAGE_SIZE);

  return (
    <div className="max-w-7xl mx-auto p-5 md:p-8 font-sans min-h-screen flex flex-col text-slate-800">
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
          className={`fixed bottom-6 right-6 z-50 px-5 py-3.5 rounded-2xl shadow-xl flex items-center gap-3 text-sm font-bold text-white max-w-md border transition-all ${
            toast.type === "error"
              ? "bg-rose-600 border-rose-500"
              : toast.type === "warning"
                ? "bg-amber-600 border-amber-500"
                : "bg-emerald-600 border-emerald-500"
          }`}
        >
          {toast.type === "error" ? (
            <X className="w-5 h-5 shrink-0" />
          ) : toast.type === "warning" ? (
            <AlertTriangle className="w-5 h-5 shrink-0" />
          ) : (
            <Check className="w-5 h-5 shrink-0" />
          )}
          <span className="leading-snug">{toast.message}</span>
        </div>
      )}

      <main className="flex-1 mt-6 flex flex-col gap-6">
        {/* 1. Profile Card Header */}
        <section className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 md:p-8 flex flex-col md:flex-row items-center md:items-start justify-between gap-6">
          <div className="flex flex-col md:flex-row items-center md:items-start gap-6 text-center md:text-left">
            {/* Avatar with Camera upload overlay */}
            <div className="relative group/avatar shrink-0">
              <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-indigo-600 to-violet-600 p-1 shadow-md shadow-indigo-100 flex items-center justify-center relative overflow-hidden">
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
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={avatarUploading}
                  className="absolute inset-0 rounded-full bg-slate-900/55 opacity-0 group-hover/avatar:opacity-100 transition-opacity flex items-center justify-center text-white cursor-pointer"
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
                <h1 className="text-2xl md:text-3xl font-black text-slate-900 m-0">
                  {profile.full_name || "Thành viên DeepTranslate"}
                </h1>
                <button
                  onClick={() => setEditProfileOpen(true)}
                  className="p-2 rounded-xl bg-slate-50 hover:bg-indigo-50 text-slate-500 hover:text-indigo-600 transition-colors border border-slate-200 cursor-pointer"
                  title="Chỉnh sửa hồ sơ"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              </div>

              <p className="text-sm text-indigo-600 font-bold mt-1 mb-3">
                @{profile.username || "username"}
              </p>

              <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 text-xs font-semibold text-slate-500">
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
          <div className="grid grid-cols-3 gap-3 shrink-0 w-full md:w-auto">
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 text-center md:min-w-[110px]">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                Từ đã gặp
              </span>
              <span className="text-2xl font-black text-slate-900 mt-1 block">
                {profile.total_words_encountered ?? 0}
              </span>
            </div>

            <div className="bg-emerald-50/60 border border-emerald-200/70 rounded-2xl p-4 text-center md:min-w-[110px]">
              <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider block">
                Đã dịch
              </span>
              <span className="text-2xl font-black text-emerald-600 mt-1 block">
                {profile.total_words_translated ?? 0}
              </span>
            </div>

            <div className="bg-indigo-50/70 border border-indigo-200/70 rounded-2xl p-4 text-center md:min-w-[110px]">
              <span className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider block">
                Từ trong kho
              </span>
              <span className="text-2xl font-black text-indigo-600 mt-1 block">
                {profile.unique_words_count ?? allWordsCount ?? 0}
              </span>
            </div>
          </div>
        </section>

        {/* Account deletion */}
        <section className="bg-white rounded-3xl border border-rose-200 shadow-sm p-6 md:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-slate-900 m-0">
              Xóa tài khoản
            </h2>
            <p className="text-xs text-slate-500 font-medium mt-1.5 m-0">
              Xóa vĩnh viễn tài khoản và toàn bộ dữ liệu cá nhân liên quan.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDeleteAccount}
            disabled={deletingAccount}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {deletingAccount ? (
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <Trash2 className="w-4 h-4" />
            )}
            {deletingAccount ? "Đang xóa..." : "Xóa tài khoản"}
          </button>
        </section>

        {/* 2. Section: Chọn Leitner Box để làm Flashcard */}
        <section className="bg-gradient-to-br from-indigo-50/70 via-white to-slate-50 rounded-3xl border border-indigo-200/70 shadow-sm p-6 md:p-8">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-4">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                  <Layers className="w-4 h-4" />
                </div>
                <h2 className="text-lg md:text-xl font-black text-slate-900 m-0">
                  Luyện tập Flashcard theo từng Leitner Box
                </h2>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-1.5 m-0">
                Hệ thống 5 hộp ghi nhớ Spaced Repetition (SRS) giúp chuyển từ
                vựng vào trí nhớ dài hạn.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setLeitnerExpanded(!leitnerExpanded)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 text-slate-700 text-xs font-bold transition-all shadow-sm cursor-pointer shrink-0"
            >
              <span>
                {leitnerExpanded ? "Thu nhỏ các Box" : "Mở rộng 5 Box"}
              </span>
              {leitnerExpanded ? (
                <ChevronUp className="w-4 h-4 text-indigo-600" />
              ) : (
                <ChevronDown className="w-4 h-4 text-indigo-600" />
              )}
            </button>
          </div>

          {!leitnerExpanded ? (
            /* View thu nhỏ */
            <div className="bg-white rounded-2xl p-4 md:p-5 border border-slate-200/80 shadow-sm flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className={`w-3 h-3 rounded-full shrink-0 ${
                    totalReadyLeitner > 0
                      ? "bg-emerald-500 animate-pulse"
                      : "bg-slate-300"
                  }`}
                />
                <div>
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-base font-black text-slate-900">
                      {totalReadyLeitner} từ sẵn sàng ôn tập hôm nay
                    </span>
                    <span className="text-xs font-semibold text-slate-400">
                      (Tổng {totalLeitnerWords} từ trong kho Leitner)
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium m-0 mt-0.5">
                    Chọn Box có từ sẵn sàng bên phải để ôn tập nhanh, hoặc mở
                    rộng để xem tiến trình chuyển Box.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {activeBoxList.map(({ box: b }) => {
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
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                        hasReady
                          ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer active:scale-95"
                          : "bg-slate-100 text-slate-400 border border-slate-200/70 cursor-not-allowed"
                      }`}
                    >
                      <span>Box {b}:</span>
                      <span
                        className={`font-black ${
                          hasReady ? "text-indigo-100" : "text-slate-400"
                        }`}
                      >
                        {startingBox === b ? "..." : readyCount}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* View mở rộng */
            <div className="flex flex-col gap-5">
              {/* Hàng đợi chuyển giao */}
              <div className="p-4 bg-white border border-slate-200/80 rounded-2xl shadow-sm">
                <div className="flex items-center gap-1.5 mb-3 text-xs font-black text-indigo-900 uppercase tracking-wider">
                  <Clock className="w-4 h-4 text-indigo-600" />
                  <span>Hàng đợi chuyển giao giữa các Box</span>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {activeBoxList.map(({ box: b }, idx) => {
                    const isLast = idx === activeBoxList.length - 1;
                    const nextB = activeBoxList[idx + 1]?.box;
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
                          className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-center min-w-[92px]"
                          title={`Box ${b}: ${readyCount} từ sẵn sàng / Tổng ${totalCount} từ`}
                        >
                          <span className="block text-[10px] font-black uppercase text-indigo-600">
                            Box {b}
                          </span>
                          <span className="text-xs font-black text-slate-800">
                            {readyCount} sẵn sàng
                          </span>
                          {totalCount > readyCount && (
                            <span className="block text-[10px] font-medium text-slate-400">
                              (tổng {totalCount})
                            </span>
                          )}
                        </div>

                        {!isLast && (
                          <div className="flex items-center gap-1">
                            <div
                              className={`px-2 py-1 rounded-lg border text-[10px] flex items-center gap-1 select-none ${
                                qCount > 0
                                  ? "bg-amber-50 border-amber-200 text-amber-700 font-bold"
                                  : "bg-slate-50 border-slate-200 text-slate-400 font-semibold"
                              }`}
                              title={`Hàng đợi chuyển giao Box ${b} → Box ${nextB}: ${qCount} từ`}
                            >
                              <Clock className="w-3 h-3" />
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

              {/* Grid Box chi tiết - Hiển thị động theo toàn bộ các box của hệ thống */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                {activeBoxList.map(({ box, label, desc, badgeBg }) => {
                  const { readyCount, totalCount, inQueueCount } =
                    getBoxStats(box);
                  const canStudy = readyCount > 0;

                  return (
                    <div
                      key={box}
                      className={`bg-white rounded-2xl p-5 border shadow-sm transition-all flex flex-col justify-between ${
                        canStudy
                          ? "border-indigo-200/90 hover:border-indigo-300 hover:shadow-md"
                          : "border-slate-200/70 bg-slate-50/50"
                      }`}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div
                          className={`w-10 h-10 rounded-xl font-black text-base flex items-center justify-center shadow-sm ${badgeBg}`}
                        >
                          {box}
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                          {label}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-base font-black text-slate-900 m-0">
                          Box {box}
                        </h3>
                        <p className="text-xs text-slate-500 font-medium m-0 mt-0.5">
                          {desc}
                        </p>
                        <div className="mt-3">
                          <div className="flex items-baseline gap-1.5">
                            <span
                              className={`text-2xl font-black ${
                                canStudy ? "text-indigo-600" : "text-slate-400"
                              }`}
                            >
                              {readyCount}
                            </span>
                            <span className="text-xs font-semibold text-slate-500">
                              sẵn sàng
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500 font-semibold mt-1.5">
                            <span>Tổng: {totalCount} từ</span>
                            {inQueueCount > 0 && (
                              <span
                                className="text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-md border border-amber-200 flex items-center gap-1"
                                title={`${inQueueCount} từ đang chờ ngày ôn tập tiếp theo`}
                              >
                                <Clock className="w-2.5 h-2.5" />
                                <span>+{inQueueCount} chờ</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() => handleStartBoxSession(box)}
                        disabled={startingBox === box || !canStudy}
                        className={`mt-4 w-full py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                          canStudy
                            ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm active:scale-95 cursor-pointer"
                            : "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed"
                        }`}
                      >
                        {startingBox === box ? (
                          <span>Đang tải...</span>
                        ) : canStudy ? (
                          <>
                            <span>Ôn tập ({readyCount} từ)</span>
                            <ArrowRight className="w-3.5 h-3.5" />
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
        </section>

        {/* 3. Section: AI Phân tích trình độ & Cá nhân hóa (Thống nhất Light Indigo-Slate theme) */}
        <section className="bg-gradient-to-br from-white via-indigo-50/40 to-violet-50/50 rounded-3xl border border-indigo-200/80 shadow-sm p-6 md:p-8 relative overflow-hidden">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-200 shrink-0">
                <Brain className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg md:text-xl font-black text-slate-900 m-0">
                    AI Phân tích trình độ & Cá nhân hóa
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 border border-indigo-200 text-[10px] font-black uppercase tracking-wider text-indigo-700">
                    Gemini AI
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium mt-1 m-0">
                  Phân tích vốn từ, tần suất dịch và lịch sử Spaced Repetition
                  để dự đoán trình độ CEFR & đề xuất lộ trình.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                onClick={handleTriggerAiAnalysis}
                disabled={analyzingAi}
                className="inline-flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50"
              >
                <Sparkles
                  className={`w-4 h-4 ${analyzingAi ? "animate-spin" : ""}`}
                />
                <span>
                  {analyzingAi
                    ? "AI đang phân tích..."
                    : aiAnalysis
                      ? "Cập nhật phân tích AI"
                      : "Phân tích ngay với AI"}
                </span>
              </button>

              {aiAnalysis && (
                <button
                  type="button"
                  onClick={() => setAiExpanded(!aiExpanded)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-indigo-50/50 border border-slate-200 hover:border-indigo-300 text-slate-700 text-xs font-bold transition-all shadow-sm cursor-pointer"
                >
                  <span>
                    {aiExpanded
                      ? "Thu nhỏ phân tích"
                      : "Xem chi tiết phân tích"}
                  </span>
                  {aiExpanded ? (
                    <ChevronUp className="w-4 h-4 text-indigo-600" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-indigo-600" />
                  )}
                </button>
              )}
            </div>
          </div>

          {loadingAnalysis ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3">
              <div className="w-7 h-7 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
              <span className="text-xs text-slate-500 font-bold">
                Đang tải phân tích AI...
              </span>
            </div>
          ) : !aiAnalysis ? (
            <div className="mt-5 p-6 rounded-2xl bg-white border border-slate-200/80 text-center flex flex-col items-center justify-center gap-2.5">
              <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Compass className="w-5 h-5" />
              </div>
              <h3 className="text-base font-black text-slate-800 m-0">
                Chưa có dữ liệu phân tích trình độ
              </h3>
              <p className="text-xs text-slate-500 max-w-md m-0">
                Nhấn "Phân tích ngay với AI" để hệ thống đánh giá kho từ vựng và
                lịch sử học tập của bạn theo chuẩn CEFR.
              </p>
            </div>
          ) : !aiExpanded ? (
            /* View thu nhỏ */
            <div className="mt-5 p-4 md:p-5 rounded-2xl bg-white border border-slate-200/80 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="flex items-center gap-3 bg-indigo-50 px-4 py-2.5 rounded-xl border border-indigo-200/70 shrink-0">
                  <Award className="w-6 h-6 text-indigo-600 shrink-0" />
                  <div>
                    <span className="text-[10px] uppercase font-bold text-indigo-600 tracking-wider block">
                      Trình độ dự đoán
                    </span>
                    <span className="text-base font-black text-slate-900 block">
                      {aiAnalysis.cefr_level || "B1 - Intermediate"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 font-medium">
                  <span>
                    Vốn từ ước tính:{" "}
                    <strong className="text-slate-900 font-black">
                      {aiAnalysis.estimated_vocab_size?.toLocaleString() ||
                        "2,000"}{" "}
                      từ
                    </strong>
                  </span>
                  <span className="text-slate-300">•</span>
                  <span>
                    Độ chính xác:{" "}
                    <strong className="text-emerald-600 font-black">
                      {aiAnalysis.accuracy_rate || 75}%
                    </strong>
                  </span>
                  <span className="text-slate-300">•</span>
                  <span>
                    Trí nhớ SRS:{" "}
                    <strong className="text-indigo-600 font-black">
                      {aiAnalysis.retention_score || 70}/100
                    </strong>
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAiExpanded(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-bold transition-all cursor-pointer shrink-0"
              >
                <span>Xem biểu đồ & Lộ trình</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            /* View mở rộng */
            <div className="mt-6 flex flex-col gap-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* CEFR Badge Box */}
                <div className="lg:col-span-4 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm flex flex-col justify-between">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 block mb-2">
                      Trình độ dự đoán tương đối
                    </span>
                    <div className="flex items-center gap-3.5">
                      <div className="w-13 h-13 p-3 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm">
                        <Award className="w-7 h-7" />
                      </div>
                      <div>
                        <h3 className="text-2xl font-black text-slate-900 m-0">
                          {aiAnalysis.cefr_level || "B1 - Intermediate"}
                        </h3>
                        <span className="text-xs text-slate-500 font-semibold block mt-0.5">
                          Khung tham chiếu CEFR
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 font-semibold">
                    <span>
                      Độ chính xác:{" "}
                      <strong className="text-emerald-600 font-black">
                        {aiAnalysis.accuracy_rate || 75}%
                      </strong>
                    </span>
                    <span>
                      Trí nhớ SRS:{" "}
                      <strong className="text-indigo-600 font-black">
                        {aiAnalysis.retention_score || 70}/100
                      </strong>
                    </span>
                  </div>
                </div>

                {/* AI Summary Box */}
                <div className="lg:col-span-8 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5" />
                        Đánh giá tổng quan từ AI
                      </span>
                      {aiAnalysis.analyzed_at && (
                        <span className="text-[11px] text-slate-400 font-medium">
                          {new Date(aiAnalysis.analyzed_at).toLocaleDateString(
                            "vi-VN",
                            {
                              hour: "2-digit",
                              minute: "2-digit",
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                            },
                          )}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-slate-700 leading-relaxed m-0 italic">
                      "{aiAnalysis.raw_summary}"
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-3 mt-4 pt-4 border-t border-slate-100 text-center">
                    <div className="bg-slate-50 border border-slate-200/70 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold text-slate-500 block uppercase">
                        Vốn từ ước tính
                      </span>
                      <span className="text-base md:text-lg font-black text-slate-900 mt-0.5 block">
                        {aiAnalysis.estimated_vocab_size?.toLocaleString() ||
                          "2,000"}{" "}
                        từ
                      </span>
                    </div>
                    <div className="bg-emerald-50/60 border border-emerald-200/70 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold text-emerald-700 block uppercase">
                        Từ chủ động
                      </span>
                      <span className="text-base md:text-lg font-black text-emerald-600 mt-0.5 block">
                        {aiAnalysis.active_vocab_size?.toLocaleString() ||
                          "1,000"}{" "}
                        từ
                      </span>
                    </div>
                    <div className="bg-indigo-50/70 border border-indigo-200/70 rounded-xl p-2.5">
                      <span className="text-[10px] font-bold text-indigo-700 block uppercase">
                        Từ thụ động
                      </span>
                      <span className="text-base md:text-lg font-black text-indigo-600 mt-0.5 block">
                        {aiAnalysis.passive_vocab_size?.toLocaleString() ||
                          "2,200"}{" "}
                        từ
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* CEFR Level Breakdown */}
              {aiAnalysis.level_breakdown && (
                <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-3">
                    Phân bố độ khó từ vựng theo CEFR
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                    {["A1", "A2", "B1", "B2", "C1", "C2"].map((lvl) => {
                      const pct = aiAnalysis.level_breakdown[lvl] || 0;
                      return (
                        <div
                          key={lvl}
                          className="bg-slate-50 rounded-xl p-3 text-center border border-slate-200/70"
                        >
                          <span className="text-xs font-black text-indigo-600 block">
                            {lvl}
                          </span>
                          <span className="text-base font-black text-slate-900 block mt-0.5">
                            {pct}%
                          </span>
                          <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                            <div
                              className="bg-gradient-to-r from-indigo-500 to-violet-500 h-full rounded-full transition-all"
                              style={{
                                width: `${Math.min(100, Math.max(4, pct))}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Strengths & Weaknesses Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="bg-emerald-50/50 border border-emerald-200 rounded-2xl p-5">
                  <div className="flex items-center gap-2 mb-3.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    <h4 className="text-xs font-black uppercase tracking-wider text-emerald-800 m-0">
                      Điểm mạnh nổi bật
                    </h4>
                  </div>
                  <ul className="flex flex-col gap-2 m-0 p-0 list-none">
                    {(aiAnalysis.strengths || []).map((s, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-xs font-semibold text-slate-700"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0 mt-1.5" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="bg-amber-50/50 border border-amber-200 rounded-2xl p-5">
                  <div className="flex items-center gap-2 mb-3.5">
                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                    <h4 className="text-xs font-black uppercase tracking-wider text-amber-800 m-0">
                      Lỗ hổng & Dạng bài hay sai
                    </h4>
                  </div>
                  <ul className="flex flex-col gap-2 m-0 p-0 list-none">
                    {[
                      ...(aiAnalysis.weaknesses || []),
                      ...(aiAnalysis.error_patterns || []),
                    ]
                      .slice(0, 4)
                      .map((w, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-xs font-semibold text-slate-700"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 mt-1.5" />
                          <span>{w}</span>
                        </li>
                      ))}
                  </ul>
                </div>
              </div>

              {/* Action Roadmap */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
                <div className="flex items-center gap-2 mb-3.5">
                  <Target className="w-5 h-5 text-indigo-600" />
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 m-0">
                    Đề xuất lộ trình hành động phù hợp
                  </h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(aiAnalysis.recommendations || []).map((rec, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs font-medium text-slate-700"
                    >
                      <span className="w-5 h-5 rounded-lg bg-indigo-100 text-indigo-700 font-black text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{rec}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* 4. Section: Kho Từ Vựng & Dịch Cá Nhân */}
        <section ref={wordsSectionRef} className="flex flex-col gap-5 pt-2">
          {/* Header Bar */}
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-black text-slate-900 m-0 flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200/70 flex items-center justify-center">
                  <BookOpen className="w-4 h-4" />
                </div>
                <span>Kho từ vựng & Dịch cá nhân</span>
              </h2>
              <p className="text-xs text-slate-500 font-medium mt-1.5 m-0">
                Quản lý các từ bạn đã gặp, đã dịch và bản dịch cá nhân theo ngữ
                cảnh riêng.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={handleAiVerify}
                disabled={aiVerifying}
                className="inline-flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50"
                title="Dùng AI kiểm tra tính hợp lệ cho các từ trong kho"
              >
                <Sparkles
                  className={`w-4 h-4 ${aiVerifying ? "animate-spin" : ""}`}
                />
                <span>
                  {aiVerifying ? "AI đang xác thực..." : "AI Xác thực từ"}
                </span>
              </button>

              <button
                onClick={handleBatchAddIpa}
                disabled={addingIpa}
                className="inline-flex items-center gap-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-4 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50"
                title="Tự động tạo và bổ sung phiên âm IPA chuẩn"
              >
                <Volume2
                  className={`w-4 h-4 text-indigo-600 ${
                    addingIpa ? "animate-spin" : ""
                  }`}
                />
                <span>{addingIpa ? "Đang thêm IPA..." : "Thêm IPA"}</span>
              </button>

              <button
                onClick={openDeleteModal}
                className="inline-flex items-center gap-2 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 px-4 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
                title="Dọn dẹp từ chưa xác thực, từ không có nghĩa hoặc xóa hết"
              >
                <Trash2 className="w-4 h-4" />
                <span>Dọn dẹp kho từ</span>
              </button>

              <button
                onClick={openAddWordModal}
                className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm từ mới</span>
              </button>
            </div>
          </div>

          {/* Search & Sort Filter */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 flex flex-col md:flex-row gap-3 items-center justify-between">
            <form
              onSubmit={handleSearchSubmit}
              className="relative w-full md:w-80 flex items-center"
            >
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm từ vựng trong kho..."
                value={wordsSearch}
                onChange={(e) => setWordsSearch(e.target.value)}
                className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
              />
              {wordsSearch && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute right-2.5 p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 cursor-pointer"
                  title="Xóa tìm kiếm"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-end">
              {/* Status Filter */}
              <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <span>Trạng thái:</span>
                <select
                  value={wordsStatusFilter}
                  onChange={(e) => handleStatusFilterChange(e.target.value)}
                  className="bg-transparent font-bold text-slate-800 border-none outline-none cursor-pointer"
                >
                  <option value="all">
                    Tất cả
                    {allWordsCount !== null ? ` (${allWordsCount})` : ""}
                  </option>
                  <option value="verified">Đúng (Hợp lệ)</option>
                  <option value="no_meaning">Sai (Không hợp lệ)</option>
                  <option value="unverified">Chưa xác thực</option>
                </select>
              </div>

              {/* Sort Filter */}
              <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                <span>Sắp xếp:</span>
                <select
                  value={wordsSort}
                  onChange={(e) => handleSortChange(e.target.value)}
                  className="bg-transparent font-bold text-slate-800 border-none outline-none cursor-pointer"
                >
                  <option value="last_seen">Gần đây nhất</option>
                  <option value="encountered">Gặp nhiều nhất</option>
                  <option value="translated">Dịch nhiều nhất</option>
                  <option value="word">Bảng chữ cái (A-Z)</option>
                </select>
              </div>

              <button
                onClick={() => fetchWords({ page: wordsPage })}
                className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 transition-colors cursor-pointer"
                title="Tải lại danh sách"
              >
                <RefreshCw
                  className={`w-4 h-4 ${wordsLoading ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>

          {/* Summary bar */}
          {!wordsLoading && wordsTotal > 0 && (
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 px-1">
              <span>
                Hiển thị{" "}
                <strong className="text-slate-800">
                  {rangeStart}–{rangeEnd}
                </strong>{" "}
                trong tổng số{" "}
                <strong className="text-indigo-600">{wordsTotal}</strong> từ
              </span>
              <span>
                Trang {wordsPage} / {totalPages}
              </span>
            </div>
          )}

          {/* Words Grid */}
          {wordsLoading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3">
              <div className="w-10 h-10 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
              <p className="text-sm font-bold text-slate-400">
                Đang tải kho từ vựng...
              </p>
            </div>
          ) : words.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-12 text-center flex flex-col items-center justify-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <BookOpen className="w-7 h-7" />
              </div>
              <h3 className="text-lg font-black text-slate-800 m-0">
                {wordsSearch || wordsStatusFilter !== "all"
                  ? "Không tìm thấy từ phù hợp"
                  : "Chưa có từ vựng nào"}
              </h3>
              <p className="text-sm font-medium text-slate-500 max-w-md m-0">
                {wordsSearch || wordsStatusFilter !== "all"
                  ? "Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái để xem các từ khác."
                  : "Các từ xuất hiện trong quá trình học sẽ được lưu vào đây, hoặc bạn có thể tự thêm từ mới."}
              </p>
              {wordsSearch || wordsStatusFilter !== "all" ? (
                <button
                  onClick={() => {
                    setWordsSearch("");
                    setWordsStatusFilter("all");
                    setWordsPage(1);
                    fetchWords({ page: 1, search: "", statusFilter: "all" });
                  }}
                  className="mt-1 inline-flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 px-5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Đặt lại bộ lọc
                </button>
              ) : (
                <button
                  onClick={openAddWordModal}
                  className="mt-1 inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm từ đầu tiên</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {words.map((item) => (
                <div
                  key={item.id || item.word}
                  className="bg-white rounded-2xl border border-slate-200/80 shadow-sm hover:border-indigo-200 hover:shadow-md transition-all p-5 flex flex-col justify-between group"
                >
                  <div>
                    {/* Header: Word & Actions */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3
                            className="text-xl font-black text-slate-900 m-0 tracking-tight cursor-pointer hover:text-indigo-600 transition-colors break-words"
                            onClick={() => handleOpenWordDetail(item.word)}
                            title="Nhấn để xem chi tiết từ"
                          >
                            {item.word}
                          </h3>
                          {item.ipa && (
                            <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-lg text-xs font-bold font-mono border border-indigo-200/70">
                              {item.ipa}
                            </span>
                          )}
                        </div>

                        {/* Status Badge */}
                        <div className="mt-1.5">
                          {item.validation_status === "verified" ||
                          item.is_validated ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200/80 rounded-lg text-[10px] font-bold uppercase tracking-wider">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>Hợp lệ</span>
                            </span>
                          ) : item.validation_status === "no_meaning" ||
                            item.has_meaning === false ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200/80 rounded-lg text-[10px] font-bold uppercase tracking-wider">
                              <AlertCircle className="w-3 h-3 text-rose-600" />
                              <span>Không hợp lệ</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-200/80 rounded-lg text-[10px] font-bold uppercase tracking-wider">
                              <Clock className="w-3 h-3 text-amber-600" />
                              <span>Chưa xác thực</span>
                            </span>
                          )}
                        </div>

                        {item.default_meaning && (
                          <p className="text-xs text-slate-500 font-semibold mt-2 mb-0 line-clamp-2">
                            {item.default_meaning}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0 opacity-75 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => handleOpenWordDetail(item.word)}
                          className="p-1.5 rounded-lg hover:bg-indigo-50 text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
                          title="Xem chi tiết từ"
                        >
                          <BookOpen className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleEnrichWord(item.word)}
                          disabled={enrichingWord === item.word}
                          className="p-1.5 rounded-lg hover:bg-indigo-50 text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer disabled:opacity-50"
                          title="Cập nhật nghĩa, IPA từ WordNet"
                        >
                          <RefreshCw
                            className={`w-4 h-4 ${
                              enrichingWord === item.word ? "animate-spin" : ""
                            }`}
                          />
                        </button>
                        <button
                          onClick={() => openEditWordModal(item)}
                          className="p-1.5 rounded-lg hover:bg-indigo-50 text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
                          title="Sửa bản dịch cá nhân"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteWord(item.word)}
                          className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                          title="Xóa từ khỏi kho cá nhân"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Personal Translation */}
                    <div className="mt-4 bg-slate-50 rounded-xl p-3.5 border border-slate-200/70">
                      <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-indigo-600">
                        <Sparkles className="w-3 h-3" />
                        <span>Bản dịch cá nhân</span>
                      </div>
                      <p className="text-sm font-bold text-slate-800 mt-1 m-0">
                        {item.personal_translation || (
                          <span className="text-slate-400 italic font-normal text-xs">
                            Chưa có bản dịch cá nhân (Nhấn nút bút để thêm)
                          </span>
                        )}
                      </p>
                      {item.personal_context && (
                        <div className="mt-2 pt-2 border-t border-slate-200/70 flex items-start gap-1.5 text-xs text-slate-600 font-medium italic">
                          <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span>"{item.personal_context}"</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Stats Footer */}
                  <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="bg-slate-100 text-slate-700 border border-slate-200/70 px-2.5 py-1 rounded-lg font-bold">
                        Gặp: {item.encountered_count || 0}
                      </span>
                      <span className="bg-indigo-50 text-indigo-700 border border-indigo-200/70 px-2.5 py-1 rounded-lg font-bold">
                        Dịch: {item.translated_count || 0}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-400">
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
            <div className="flex flex-wrap items-center justify-center gap-2 mt-4 pt-2">
              <button
                disabled={wordsPage === 1}
                onClick={() => handlePageChange(wordsPage - 1)}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-sm"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Trước</span>
              </button>

              {getPageNumbers().map((p, idx) =>
                p === "..." ? (
                  <span
                    key={`ellipsis-${idx}`}
                    className="px-2 text-xs font-bold text-slate-400 select-none"
                  >
                    ...
                  </span>
                ) : (
                  <button
                    key={p}
                    onClick={() => handlePageChange(p)}
                    className={`min-w-[36px] h-9 px-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      p === wordsPage
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "bg-white border border-slate-200 text-slate-700 hover:border-indigo-300 hover:text-indigo-600"
                    }`}
                  >
                    {p}
                  </button>
                ),
              )}

              <button
                disabled={wordsPage >= totalPages}
                onClick={() => handlePageChange(wordsPage + 1)}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-sm"
              >
                <span>Sau</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </section>
      </main>

      {/* EDIT PROFILE MODAL */}
      {editProfileOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-7 shadow-2xl border border-slate-200 relative">
            <button
              onClick={() => setEditProfileOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-xl font-black text-slate-900 m-0 mb-6">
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
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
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
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
                />
              </div>

              <div className="mt-4 flex gap-3 justify-end">
                <button
                  type="button"
                  onClick={() => setEditProfileOpen(false)}
                  className="px-4 py-2.5 rounded-xl font-bold text-xs text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer disabled:opacity-50"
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
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-7 shadow-2xl border border-slate-200 relative">
            <button
              onClick={() => setWordModalOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-xl font-black text-slate-900 m-0 mb-6">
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
                  className={`w-full px-4 py-2.5 rounded-xl border text-sm font-bold text-slate-800 transition-all ${
                    editingWord
                      ? "bg-slate-100 border-slate-200 cursor-not-allowed text-slate-500"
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
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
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
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all resize-none"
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
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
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
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
                  />
                </div>
              </div>

              <div className="mt-4 flex gap-3 justify-end">
                <button
                  type="button"
                  onClick={() => setWordModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl font-bold text-xs text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingWord}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer disabled:opacity-50"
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
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 relative">
            <button
              onClick={() => setWordDetailOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer z-10"
            >
              <X className="w-5 h-5" />
            </button>

            {loadingWordDetail ? (
              <div className="flex flex-col items-center justify-center py-20 gap-4">
                <div className="w-10 h-10 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
                <p className="text-sm font-bold text-slate-400">
                  Đang tải thông tin từ...
                </p>
              </div>
            ) : wordDetailData ? (
              <>
                {/* Modal Header */}
                <div className="p-6 md:p-7 pb-5 border-b border-slate-100">
                  <div className="flex items-start justify-between gap-4 pr-8">
                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h2 className="text-2xl md:text-3xl font-black text-slate-900 m-0 tracking-tight">
                          {wordDetailData.word}
                        </h2>
                        {wordDetailData.ipa && (
                          <span className="px-2.5 py-0.5 bg-indigo-50 text-indigo-700 rounded-lg text-sm font-bold font-mono border border-indigo-200/70">
                            {wordDetailData.ipa}
                          </span>
                        )}
                        {wordDetailData.validation_status === "verified" ||
                        wordDetailData.is_validated ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-[10px] font-bold uppercase tracking-wider">
                            <CheckCircle2 className="w-3 h-3" />
                            Hợp lệ
                          </span>
                        ) : wordDetailData.validation_status === "no_meaning" ||
                          wordDetailData.has_meaning === false ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg text-[10px] font-bold uppercase tracking-wider">
                            <AlertCircle className="w-3 h-3" />
                            Không hợp lệ
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-[10px] font-bold uppercase tracking-wider">
                            <Clock className="w-3 h-3" />
                            Chưa xác thực
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 mt-3 text-xs font-bold text-slate-600 flex-wrap">
                        <span className="bg-slate-100 text-slate-700 border border-slate-200/70 px-2.5 py-0.5 rounded-lg">
                          Gặp: {wordDetailData.encountered_count || 0}
                        </span>
                        <span className="bg-indigo-50 text-indigo-700 border border-indigo-200/70 px-2.5 py-0.5 rounded-lg">
                          Dịch: {wordDetailData.translated_count || 0}
                        </span>
                        {wordDetailData.last_seen && (
                          <span className="text-slate-400 font-semibold">
                            Lần cuối:{" "}
                            {new Date(
                              wordDetailData.last_seen,
                            ).toLocaleDateString("vi-VN")}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={() => handleEnrichWord(wordDetailData.word)}
                      disabled={enrichingWord === wordDetailData.word}
                      className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs border border-indigo-200 transition-all cursor-pointer disabled:opacity-50"
                      title="Cập nhật nghĩa, IPA, từ đồng/trái nghĩa từ WordNet"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          enrichingWord === wordDetailData.word
                            ? "animate-spin"
                            : ""
                        }`}
                      />
                      <span>Cập nhật từ</span>
                    </button>
                  </div>
                </div>

                {/* Modal Body */}
                <div className="overflow-y-auto flex-1 p-6 md:p-7 pt-5 flex flex-col gap-5">
                  {(wordDetailData.personal_translation ||
                    wordDetailData.personal_context) && (
                    <div className="bg-indigo-50/60 rounded-2xl p-4 border border-indigo-200/70">
                      <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-indigo-600 mb-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Bản dịch cá nhân</span>
                        <button
                          onClick={() => {
                            const matched = words.find(
                              (w) => w.word === wordDetailData.word,
                            );
                            setWordDetailOpen(false);
                            openEditWordModal(
                              matched || {
                                word: wordDetailData.word,
                                personal_translation:
                                  wordDetailData.personal_translation,
                                personal_context:
                                  wordDetailData.personal_context,
                                encountered_count:
                                  wordDetailData.encountered_count,
                                translated_count:
                                  wordDetailData.translated_count,
                              },
                            );
                          }}
                          className="ml-auto p-1 rounded-lg hover:bg-indigo-100 text-indigo-500 hover:text-indigo-700 transition-colors cursor-pointer"
                          title="Sửa bản dịch cá nhân"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {wordDetailData.personal_translation && (
                        <p className="text-sm font-bold text-slate-800 m-0">
                          {wordDetailData.personal_translation}
                        </p>
                      )}
                      {wordDetailData.personal_context && (
                        <div className="mt-2 flex items-start gap-1.5 text-xs text-slate-600 font-medium italic">
                          <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span>"{wordDetailData.personal_context}"</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Senses */}
                  {wordDetailData.senses && wordDetailData.senses.length > 0 ? (
                    <div>
                      <div className="flex items-center gap-2 mb-3">
                        <BookOpen className="w-4 h-4 text-indigo-600" />
                        <span className="text-xs font-black uppercase tracking-wider text-slate-600">
                          Các nghĩa (
                          {wordDetailData.senses_count ||
                            wordDetailData.senses.length}
                          )
                        </span>
                      </div>
                      <div className="flex flex-col gap-3.5">
                        {wordDetailData.senses.map((sense, idx) => (
                          <div
                            key={sense.id || idx}
                            className="bg-slate-50 rounded-2xl p-4 border border-slate-200/70"
                          >
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              {sense.part_of_speech && (
                                <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded-md text-[10px] font-black uppercase tracking-wider">
                                  {sense.part_of_speech}
                                </span>
                              )}
                              {sense.meaning_vi && (
                                <span className="text-base font-black text-slate-800">
                                  {sense.meaning_vi}
                                </span>
                              )}
                            </div>

                            {sense.definition_en && (
                              <p className="text-xs text-slate-600 font-medium m-0 mt-1 leading-relaxed">
                                {sense.definition_en}
                              </p>
                            )}

                            {sense.definition_vi && (
                              <p className="text-xs text-indigo-700 font-semibold m-0 mt-1 leading-relaxed">
                                {sense.definition_vi}
                              </p>
                            )}

                            {sense.example_en && (
                              <div className="mt-2 flex items-start gap-1.5 text-xs text-slate-500 italic">
                                <span className="text-indigo-500 font-black shrink-0">
                                  e.g.
                                </span>
                                <span>{sense.example_en}</span>
                              </div>
                            )}

                            {sense.synonyms && sense.synonyms.length > 0 && (
                              <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                                  Đồng nghĩa:
                                </span>
                                {sense.synonyms.slice(0, 6).map((s, i) => (
                                  <span
                                    key={i}
                                    className="px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-bold border border-emerald-200/70"
                                  >
                                    {s}
                                  </span>
                                ))}
                              </div>
                            )}

                            {sense.antonyms && sense.antonyms.length > 0 && (
                              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-black uppercase tracking-wider text-rose-700">
                                  Trái nghĩa:
                                </span>
                                {sense.antonyms.slice(0, 6).map((a, i) => (
                                  <span
                                    key={i}
                                    className="px-2 py-0.5 bg-rose-50 text-rose-700 rounded-lg text-xs font-bold border border-rose-200/70"
                                  >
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
                      <p className="text-sm font-bold text-slate-500">
                        Chưa có dữ liệu nghĩa từ WordNet
                      </p>
                      <p className="text-xs mt-1">
                        Nhấn "Cập nhật từ" để lấy thông tin từ WordNet
                      </p>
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
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 md:p-7 shadow-2xl border border-slate-200 relative">
            <button
              onClick={() => setDeleteModalOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900 m-0">
                  Dọn dẹp & Xóa từ vựng
                </h3>
                <p className="text-xs text-slate-500 font-medium m-0">
                  Lựa chọn tiêu chí để lọc và dọn dẹp kho từ cá nhân
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-3">
              {/* Option 1 */}
              <label
                onClick={() => setSelectedDeleteOption("unverified")}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  selectedDeleteOption === "unverified"
                    ? "border-amber-500 bg-amber-50/50"
                    : "border-slate-200/80 hover:border-slate-300 bg-white"
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="delete_opt"
                    checked={selectedDeleteOption === "unverified"}
                    onChange={() => setSelectedDeleteOption("unverified")}
                    className="mt-1 accent-amber-600 cursor-pointer"
                  />
                  <div>
                    <span className="block text-sm font-black text-slate-800">
                      1. Từ chưa xác thực
                    </span>
                    <span className="block text-xs text-slate-500 font-medium mt-0.5">
                      Xóa các từ chưa được AI xác thực hoặc chưa kiểm duyệt
                      nghĩa.
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 text-xs font-bold shrink-0">
                  {loadingDeleteCounts
                    ? "..."
                    : `${deleteCounts.unverified || 0} từ`}
                </span>
              </label>

              {/* Option 2 */}
              <label
                onClick={() => setSelectedDeleteOption("no_meaning")}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  selectedDeleteOption === "no_meaning"
                    ? "border-rose-500 bg-rose-50/50"
                    : "border-slate-200/80 hover:border-slate-300 bg-white"
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="delete_opt"
                    checked={selectedDeleteOption === "no_meaning"}
                    onChange={() => setSelectedDeleteOption("no_meaning")}
                    className="mt-1 accent-rose-600 cursor-pointer"
                  />
                  <div>
                    <span className="block text-sm font-black text-slate-800">
                      2. Từ không có nghĩa / Lỗi
                    </span>
                    <span className="block text-xs text-slate-500 font-medium mt-0.5">
                      Xóa các từ không có nghĩa tiếng Việt, từ rác hoặc lỗi ký
                      tự.
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 text-xs font-bold shrink-0">
                  {loadingDeleteCounts
                    ? "..."
                    : `${deleteCounts.no_meaning || 0} từ`}
                </span>
              </label>

              {/* Option 3 */}
              <label
                onClick={() => setSelectedDeleteOption("all")}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer flex items-start justify-between gap-3 ${
                  selectedDeleteOption === "all"
                    ? "border-rose-600 bg-rose-50/70"
                    : "border-slate-200/80 hover:border-slate-300 bg-white"
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="radio"
                    name="delete_opt"
                    checked={selectedDeleteOption === "all"}
                    onChange={() => setSelectedDeleteOption("all")}
                    className="mt-1 accent-rose-600 cursor-pointer"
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
                <span className="px-2.5 py-1 rounded-lg bg-rose-200 text-rose-900 text-xs font-bold shrink-0">
                  {loadingDeleteCounts ? "..." : `${deleteCounts.all || 0} từ`}
                </span>
              </label>
            </div>

            <div className="mt-5 p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-800 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Lưu ý: Hành động xóa sẽ loại bỏ các từ được chọn và tiến độ học
                tập liên quan. Thao tác này không thể khôi phục.
              </span>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="px-4 py-2.5 rounded-xl font-bold text-xs text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={
                  deletingWords || deleteCounts[selectedDeleteOption] === 0
                }
                onClick={handleDeleteByOption}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer disabled:opacity-50"
              >
                {deletingWords
                  ? "Đang xóa..."
                  : `Xác nhận xóa (${
                      deleteCounts[selectedDeleteOption] || 0
                    } từ)`}
              </button>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
