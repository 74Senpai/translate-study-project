import { useEffect, useState } from "react";
import axiosInstance from "@/services/axiosInstance";
import { Activity, Languages, Users, Layers, Boxes } from "lucide-react";

const StatCard = ({ title, value, icon: Icon, color, bg }) => (
  <div className="bg-white p-8 rounded-3xl border border-slate-100 shadow-sm transition-all hover:shadow-md">
    <div className="flex items-center gap-5">
      <div className={`p-4 rounded-2xl ${bg} ${color}`}>
        <Icon size={28} />
      </div>
      <div>
        <p className="text-sm font-semibold text-slate-400 uppercase tracking-wider m-0">
          {title}
        </p>
        <p className="text-3xl font-bold text-slate-900 tracking-tight m-0 mt-1">
          {value}
        </p>
      </div>
    </div>
  </div>
);

export default function Overview() {
  const [stats, setStats] = useState({
    userCount: 0,
    flashcardCount: 0,
    dictionaryCount: 0,
    totalSRSWords: 0,
    totalBoxes: 5,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        setLoading(true);
        const [usersRes, flashcardsRes, repRes] = await Promise.allSettled([
          axiosInstance.get("/admin/users"),
          axiosInstance.get("/flashcards"),
          axiosInstance.get("/admin/repetition-config"),
        ]);

        const userCount = usersRes.status === "fulfilled" && Array.isArray(usersRes.value?.data)
          ? usersRes.value.data.length
          : 0;

        const flashcardCount = flashcardsRes.status === "fulfilled" && Array.isArray(flashcardsRes.value?.data)
          ? flashcardsRes.value.data.length
          : 0;

        let totalSRSWords = 0;
        let totalBoxes = 5;
        if (repRes.status === "fulfilled" && repRes.value?.data) {
          totalBoxes = repRes.value.data.total_boxes || repRes.value.data.boxes?.length || 5;
          totalSRSWords = repRes.value.data.system_stats?.total_system_words || 0;
        }

        setStats({
          userCount,
          flashcardCount,
          dictionaryCount: totalSRSWords > 0 ? totalSRSWords : 0,
          totalSRSWords,
          totalBoxes,
        });
      } catch (error) {
        console.error("Failed to fetch admin stats", error);
      } finally {
        setLoading(false);
      }
    };
    fetchStats();
  }, []);

  if (loading)
    return (
      <div className="space-y-8 animate-pulse">
        <div className="h-10 bg-slate-200 rounded-lg w-1/4"></div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="h-32 bg-slate-200 rounded-3xl"></div>
          <div className="h-32 bg-slate-200 rounded-3xl"></div>
          <div className="h-32 bg-slate-200 rounded-3xl"></div>
          <div className="h-32 bg-slate-200 rounded-3xl"></div>
        </div>
      </div>
    );

  return (
    <div className="space-y-10 font-sans">
      <div>
        <h1 className="text-4xl font-bold text-slate-900 tracking-tight m-0">
          Platform Overview
        </h1>
        <p className="text-slate-500 mt-2 text-lg">
          Dữ liệu thống kê hệ thống theo thời gian thực.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard
          title="Người Dùng"
          value={stats.userCount}
          icon={Users}
          color="text-purple-600"
          bg="bg-purple-50"
        />
        <StatCard
          title="Bộ Flashcards"
          value={stats.flashcardCount}
          icon={Layers}
          color="text-amber-600"
          bg="bg-amber-50"
        />
        <StatCard
          title="Từ Đang Theo Dõi (SRS)"
          value={stats.totalSRSWords}
          icon={Languages}
          color="text-emerald-600"
          bg="bg-emerald-50"
        />
        <StatCard
          title="Số Cấp Box SRS"
          value={`${stats.totalBoxes} Boxes`}
          icon={Boxes}
          color="text-indigo-600"
          bg="bg-indigo-50"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white p-10 rounded-3xl border border-slate-100 shadow-sm">
          <div className="flex items-center justify-between mb-8">
            <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-3 m-0">
              <Activity className="text-blue-500" />
              Recent Activity
            </h2>
          </div>
          <div className="space-y-6">
            <p className="text-slate-400 italic text-center py-10 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
              Hệ thống Spaced Repetition và Flashcards đang hoạt động ổn định.
            </p>
          </div>
        </div>

        <div className="bg-gradient-to-br from-indigo-600 to-blue-700 p-10 rounded-3xl text-white shadow-xl shadow-blue-100">
          <h2 className="text-2xl font-bold mb-4 m-0">Ghi chú Quản trị viên</h2>
          <p className="text-blue-100 leading-relaxed text-base m-0">
            Bạn có thể phân quyền người dùng, quản trị kho từ điển WSD, cấu hình thuật toán Spaced Repetition (Leitner Boxes) cũng như biên tập các bộ thẻ Flashcard trực tiếp tại bảng điều khiển này.
          </p>
        </div>
      </div>
    </div>
  );
}
