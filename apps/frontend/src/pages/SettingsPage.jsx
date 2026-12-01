import { useState, useEffect } from "react";
import {
  Volume2,
  Play,
  Sliders,
  ChevronLeft,
  Check,
  Rocket,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useSettings } from "@/contexts/SettingsContext";
import { useAuth } from "@/hooks/useAuth";
import axiosInstance from "@/services/axiosInstance";
import { getVoices, speakWord } from "@/utils/speech";
import Header from "@/components/layout/Header";

export default function SettingsPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { settings, updateSettings, localProficiency, syncLocalData } =
    useSettings();
  const [voices, setVoices] = useState([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState(null);

  useEffect(() => {
    const loadVoices = () => {
      const v = getVoices();
      if (v.length > 0) {
        setVoices(v);
      }
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }, []);

  const handleTestVoice = () => {
    speakWord(
      "Hello, this is a test of your configured voice settings.",
      "en",
      settings,
    );
  };

  const handleSync = async () => {
    if (!isAuthenticated) {
      navigate("/login?redirect=/settings");
      return;
    }
    setIsSyncing(true);
    try {
      const count = await syncLocalData(axiosInstance);
      setSyncStatus(`Đã đồng bộ thành công ${count || 0} từ vựng!`);
      setTimeout(() => setSyncStatus(null), 5000);
    } catch {
      setSyncStatus("Lỗi khi đồng bộ. Vui lòng thử lại.");
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-5 md:p-8 font-sans min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 w-full py-12">
        <div className="flex items-center gap-4 mb-8">
          <button
            onClick={() => navigate(-1)}
            className="p-3 bg-white rounded-2xl border border-slate-200 text-slate-400 hover:text-indigo-600 hover:border-indigo-100 transition-all shadow-sm"
          >
            <ChevronLeft className="w-6 h-6 " />
          </button>
          <div>
            <h1 className="text-3xl font-black text-slate-800">
              Cài đặt hệ thống
            </h1>
            <p className="text-slate-500 font-medium">
              Tùy chỉnh trải nghiệm học tập của bạn
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Menu bên trái */}
          <div className="md:col-span-1 space-y-3">
            <div className="w-full flex items-center gap-3 px-6 py-4 border-2 rounded-2xl shadow-sm font-extrabold bg-white border-indigo-500 text-indigo-600">
              <Volume2 className="w-5 h-5" />
              Giọng nói (TTS)
            </div>

            {Object.keys(localProficiency).length > 0 && (
              <div className="p-6 bg-amber-50 border border-amber-200 rounded-[2rem] mt-6">
                <div className="flex items-center gap-3 mb-3 text-amber-700">
                  <Rocket className="w-5 h-5" />
                  <span className="font-black uppercase tracking-wider text-xs">
                    Dữ liệu Local
                  </span>
                </div>
                <p className="text-xs text-amber-600 font-bold mb-4 leading-relaxed">
                  Bạn có <b>{Object.keys(localProficiency).length}</b> từ vựng
                  chưa được đồng bộ lên tài khoản.
                </p>
                <button
                  onClick={handleSync}
                  disabled={isSyncing}
                  className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-white font-black rounded-xl transition-all shadow-lg shadow-amber-500/20 disabled:opacity-50 text-xs"
                >
                  {isSyncing ? "ĐANG ĐỒNG BỘ..." : "ĐỒNG BỘ NGAY"}
                </button>
                {syncStatus && (
                  <p className="text-[10px] text-emerald-600 font-black mt-3 text-center uppercase tracking-tight animate-pulse">
                    {syncStatus}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Nội dung bên phải */}
          <div className="md:col-span-2 space-y-6">
              <div className="bg-white rounded-[2.5rem] p-8 border border-slate-200 shadow-sm animate-in fade-in slide-in-from-bottom-4 duration-500">
                <div className="flex items-center justify-between mb-8">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600">
                      <Sliders className="w-6 h-6" />
                    </div>
                    <h2 className="text-xl font-black text-slate-800">
                      Cấu hình âm thanh
                    </h2>
                  </div>
                  <button
                    onClick={handleTestVoice}
                    className="flex items-center gap-2 px-4 py-2 bg-indigo-50 text-indigo-600 hover:bg-indigo-600 hover:text-white font-black rounded-xl transition-all"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Nghe thử
                  </button>
                </div>

                <div className="space-y-8">
                  {/* Voice Selection */}
                  <div>
                    <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">
                      Chọn giọng đọc (System Voices)
                    </label>
                    <select
                      value={settings.voiceId || ""}
                      onChange={(e) =>
                        updateSettings({ voiceId: e.target.value })
                      }
                      className="w-full bg-slate-50 border border-slate-100 rounded-2xl py-4 px-6 outline-none font-bold text-slate-700 focus:border-indigo-500 transition-all appearance-none"
                    >
                      <option value="">Mặc định hệ thống</option>
                      {voices.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </select>
                    <p className="mt-2 text-[10px] text-slate-400 font-medium px-4">
                      * Lưu ý: Danh sách giọng nói phụ thuộc vào thiết bị và
                      trình duyệt của bạn.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
                    {/* Speed Control */}
                    <div>
                      <label className="flex justify-between text-xs font-black text-slate-400 uppercase tracking-widest mb-3">
                        <span>Tốc độ (Speed)</span>
                        <span className="text-indigo-600">
                          {settings.voiceSpeed}x
                        </span>
                      </label>
                      <input
                        type="range"
                        min="0.5"
                        max="2"
                        step="0.1"
                        value={settings.voiceSpeed}
                        onChange={(e) =>
                          updateSettings({
                            voiceSpeed: parseFloat(e.target.value),
                          })
                        }
                        className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                      />
                    </div>

                    {/* Pitch Control */}
                    <div>
                      <label className="flex justify-between text-xs font-black text-slate-400 uppercase tracking-widest mb-3">
                        <span>Cao độ (Pitch)</span>
                        <span className="text-indigo-600">
                          {settings.voicePitch}x
                        </span>
                      </label>
                      <input
                        type="range"
                        min="0"
                        max="2"
                        step="0.1"
                        value={settings.voicePitch}
                        onChange={(e) =>
                          updateSettings({
                            voicePitch: parseFloat(e.target.value),
                          })
                        }
                        className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-12 pt-8 border-t border-slate-100">
                  <div className="flex items-center gap-3 p-4 bg-emerald-50 border border-emerald-100 rounded-2xl">
                    <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-emerald-500 shadow-sm shrink-0">
                      <Check className="w-5 h-5" />
                    </div>
                    <p className="text-xs font-bold text-emerald-700 leading-relaxed">
                      Mọi thay đổi sẽ được tự động lưu lại trên trình duyệt của
                      bạn và áp dụng ngay lập tức cho các bài học tiếp theo.
                    </p>
                  </div>
                </div>
              </div>
          </div>
        </div>
      </main>
    </div>
  );
}
