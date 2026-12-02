// Auth sync logic removed.
// Dedicated extension login flow is used instead of localStorage syncing.

// Biến lưu trữ tooltip, text đã bôi đen và trạng thái bật/tắt
let tooltipHost = null;
let shadowRoot = null;
let tooltip = null;
let lastSelectedText = "";
let isEnabled = true; // Mặc định là bật
let currentMode = "vi-en"; // Chế độ dịch hiện tại
let isPinnedActive = false; // Trạng thái cửa sổ ghim có đang mở hay không
let selectionRequestId = 0;
let tooltipRequestId = 0;
let isContextInvalidated = false;
let pendingLauncherSelection = null;

// Thêm hàm hiển thị banner thông báo tải lại trang
function showReloadBanner() {
  if (document.getElementById("translate-reload-banner-host")) return;

  const host = document.createElement("div");
  host.id = "translate-reload-banner-host";

  Object.assign(host.style, {
    position: "fixed",
    bottom: "32px",
    right: "32px",
    width: "360px",
    zIndex: "2147483647",
    pointerEvents: "none", // Cho phép click xuyên qua vùng trống của host
  });

  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = `
    .banner {
      background-color: #2563eb;
      color: white;
      padding: 16px;
      border-radius: 16px;
      font-family: 'Inter', system-ui, -apple-system, sans-serif;
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.2);
      transition: all 0.5s cubic-bezier(0.16, 1, 0.3, 1);
      transform: translateX(120%);
      border: 1px solid rgba(255,255,255,0.1);
      box-sizing: border-box;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      pointer-events: auto;
      width: 100%;
    }
    .content {
      flex: 1;
      text-align: left;
      min-width: 0;
    }
    .title {
      font-weight: bold;
      margin-bottom: 2px;
      font-size: 14px;
      line-height: 1.4;
    }
    .desc {
      font-size: 12px;
      opacity: 0.9;
      line-height: 1.4;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    #reload-btn-now {
      background: white;
      color: #2563eb;
      border: none;
      padding: 8px 16px;
      border-radius: 10px;
      cursor: pointer;
      font-weight: bold;
      font-size: 13px;
      white-space: nowrap;
      box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);
      line-height: 1.2;
      transition: all 0.2s;
    }
    #reload-btn-now:hover {
      transform: translateY(-1px);
      box-shadow: 0 6px 8px -1px rgba(0,0,0,0.15);
    }
    #close-reload-banner {
      background: transparent;
      color: white;
      border: none;
      cursor: pointer;
      font-size: 22px;
      line-height: 1;
      padding: 0 4px;
      opacity: 0.7;
      transition: opacity 0.2s;
    }
    #close-reload-banner:hover {
      opacity: 1;
    }
  `;

  const banner = document.createElement("div");
  banner.className = "banner";
  banner.innerHTML = `
    <div class="content">
      <div class="title">DeepTranslate Cập Nhật</div>
      <div class="desc">Vui lòng tải lại trang để tiếp tục dịch.</div>
    </div>
    <div class="actions">
      <button id="reload-btn-now">Tải lại</button>
      <button id="close-reload-banner">&times;</button>
    </div>
  `;

  shadow.appendChild(style);
  shadow.appendChild(banner);
  document.body.appendChild(host);

  // Trigger animation
  setTimeout(() => (banner.style.transform = "translateX(0)"), 100);

  banner.querySelector("#reload-btn-now").onclick = () => {
    if (
      confirm(
        "Bạn có muốn tải lại trang để áp dụng bản cập nhật DeepTranslate không?",
      )
    ) {
      window.location.reload();
    }
  };

  banner.querySelector("#close-reload-banner").onclick = () => {
    banner.style.transform = "translateX(120%)";
    setTimeout(() => host.remove(), 500);
  };
}

function checkContext() {
  try {
    if (!chrome.runtime || !chrome.runtime.id) {
      if (!isContextInvalidated) {
        isContextInvalidated = true;
        showReloadBanner();
      }
      return false;
    }
    return true;
  } catch (err) {
    if (!isContextInvalidated) {
      isContextInvalidated = true;
      showReloadBanner();
    }
    return false;
  }
}

let contentTranslationOptions = {
  analysis: true,
  vocab: true,
  typo: true,
  quick_translate: true,
  save_history: true,
};

// Lấy trạng thái cài đặt từ storage ngay khi load trang
try {
  chrome.storage.local.get(
    [
      "isEnabled",
      "extensionMode",
      "isPinnedActive",
      "translation_options",
    ],
    function (result) {
      try {
        if (!checkContext()) return;
        if (result.translation_options) {
          contentTranslationOptions = {
            ...contentTranslationOptions,
            ...result.translation_options,
          };
        }
        if (result.isEnabled !== undefined) {
          isEnabled = result.isEnabled;
        }
        if (contentTranslationOptions.quick_translate === false) {
          isEnabled = false;
        }
        if (result.extensionMode !== undefined) {
          currentMode = result.extensionMode;
        }
        if (result.isPinnedActive !== undefined) {
          isPinnedActive = result.isPinnedActive;
        }
      } catch (err) {
        console.warn("DeepTranslate: Error loading settings", err);
      }
    },
  );
} catch (e) {}

// Lắng nghe sự thay đổi cài đặt từ popup theo thời gian thực
try {
  chrome.storage.onChanged.addListener(function (changes, namespace) {
    try {
      if (!checkContext()) return;
      if (namespace === "local") {
        if (changes.isEnabled !== undefined) {
          isEnabled = changes.isEnabled.newValue;
          if (!isEnabled) {
            removeTooltip();
            lastSelectedText = "";
          }
        }
        if (changes.extensionMode !== undefined) {
          currentMode = changes.extensionMode.newValue;
          lastSelectedText = "";
          removeTooltip();
        }
        if (changes.isPinnedActive !== undefined) {
          isPinnedActive = changes.isPinnedActive.newValue;
        }
        if (changes.translation_options) {
          contentTranslationOptions = {
            ...contentTranslationOptions,
            ...changes.translation_options.newValue,
          };
          // Nếu quick_translate bị tắt, vô hiệu hóa dịch nhanh
          if (contentTranslationOptions.quick_translate === false && isEnabled) {
            isEnabled = false;
            removeTooltip();
            lastSelectedText = "";
          } else if (contentTranslationOptions.quick_translate === true && !isEnabled) {
            // Lấy lại isEnabled từ storage chính
            chrome.storage.local.get("isEnabled", (r) => {
              isEnabled = r.isEnabled !== false;
            });
          }
        }
      }
    } catch (err) {}
  });
} catch (e) {}

// Hàm tạo và hiển thị tooltip
function showTooltip(text, x, y) {
  if (!checkContext()) return; // Kiểm tra xem extension có còn hoạt động không
  removeTooltip(); // Đảm bảo không có tooltip nào khác đang hiện

  // Tạo host container cho Shadow DOM
  tooltipHost = document.createElement("div");
  tooltipHost.id = "quick-translate-host";

  // Tính toán vị trí để không bị tràn ra ngoài màn hình
  const tooltipWidth = 300; // Chiều rộng tối đa đã thiết lập trong CSS
  const tooltipHeight = 80; // Chiều cao ước lượng
  const padding = 15;

  // Kiểm tra tràn cạnh phải
  if (x + tooltipWidth > window.innerWidth + window.scrollX - padding) {
    x = window.innerWidth + window.scrollX - tooltipWidth - padding;
  }

  // Kiểm tra tràn cạnh dưới
  if (y + tooltipHeight > window.innerHeight + window.scrollY - padding) {
    y = y - tooltipHeight - 40; // Đẩy lên trên con trỏ chuột
  }

  // Đảm bảo không bị âm
  x = Math.max(window.scrollX + padding, x);
  y = Math.max(window.scrollY + padding, y);

  // Thiết lập vị trí cho host
  tooltipHost.style.position = "absolute";
  tooltipHost.style.left = `${x}px`;
  tooltipHost.style.top = `${y}px`;
  tooltipHost.style.zIndex = "2147483647"; // Đảm bảo nổi lên trên cùng

  // Khởi tạo Shadow DOM
  shadowRoot = tooltipHost.attachShadow({ mode: "open" });

  // Lấy URL thực tế của font từ thư mục assets của extension
  const inter400 = chrome.runtime.getURL("assets/fonts/inter-400.ttf");
  const inter600 = chrome.runtime.getURL("assets/fonts/inter-600.ttf");

  // Tạo thẻ style và copy CSS
  const style = document.createElement("style");
  style.textContent = `
    @font-face {
      font-family: 'Inter';
      src: url('${inter400}') format('truetype');
      font-weight: 400;
      font-style: normal;
    }
    @font-face {
      font-family: 'Inter';
      src: url('${inter600}') format('truetype');
      font-weight: 600;
      font-style: normal;
    }
    #quick-translate-tooltip {
      background-color: #ffffff;
      color: #1e293b;
      padding: 12px 16px;
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      font-size: 14px;
      line-height: 1.5;
      max-width: 300px;
      word-wrap: break-word;
      overflow-wrap: break-word;
      white-space: pre-wrap;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
      
      /* Hiệu ứng mượt mà khi xuất hiện */
      animation: translateFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }

    @media (prefers-color-scheme: dark) {
      #quick-translate-tooltip {
        background-color: #1e293b;
        color: #f1f5f9;
        border-color: #334155;
      }
    }

    @keyframes translateFadeIn {
      from {
        opacity: 0;
        transform: translateY(-5px); /* Trượt nhẹ từ trên xuống */
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
  `;

  // Tạo thẻ div cho tooltip
  tooltip = document.createElement("div");
  tooltip.id = "quick-translate-tooltip";
  tooltip.textContent = text;

  // Gắn style và tooltip vào Shadow Root
  shadowRoot.appendChild(style);
  shadowRoot.appendChild(tooltip);

  // Thêm host vào body
  document.body.appendChild(tooltipHost);
}

// Hàm xóa tooltip
function showTranslateLauncher(text, x, y) {
  if (!checkContext()) return;
  removeTooltip();

  tooltipHost = document.createElement("div");
  tooltipHost.id = "quick-translate-host";

  const launcherSize = 44;
  const padding = 15;

  if (x + launcherSize > window.innerWidth + window.scrollX - padding) {
    x = window.innerWidth + window.scrollX - launcherSize - padding;
  }

  if (y + launcherSize > window.innerHeight + window.scrollY - padding) {
    y = y - launcherSize - 40;
  }

  x = Math.max(window.scrollX + padding, x);
  y = Math.max(window.scrollY + padding, y);

  tooltipHost.style.position = "absolute";
  tooltipHost.style.left = `${x}px`;
  tooltipHost.style.top = `${y}px`;
  tooltipHost.style.zIndex = "2147483647";

  shadowRoot = tooltipHost.attachShadow({ mode: "open" });

  const iconUrl = chrome.runtime.getURL("assets/icons/icon16.png");
  const style = document.createElement("style");
  style.textContent = `
    #quick-translate-launcher {
      width: 25px;
      height: 25px;
      border: 1px solid rgba(148, 163, 184, 0.22);
      border-radius: 14px;
      background: linear-gradient(135deg, #ffffff 0%, #eff6ff 100%);
      box-shadow: 0 10px 25px -10px rgba(37, 99, 235, 0.65), 0 6px 10px -6px rgba(15, 23, 42, 0.28);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
      transition: transform 0.16s ease, box-shadow 0.16s ease;
      animation: launcherFadeIn 0.18s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }

    #quick-translate-launcher:hover {
      transform: translateY(-1px) scale(1.03);
      box-shadow: 0 14px 30px -10px rgba(37, 99, 235, 0.72), 0 8px 16px -8px rgba(15, 23, 42, 0.32);
    }

    #quick-translate-launcher:active {
      transform: scale(0.97);
    }

    #quick-translate-launcher img {
      width: 24px;
      height: 24px;
      display: block;
      pointer-events: none;
      user-select: none;
    }

    @media (prefers-color-scheme: dark) {
      #quick-translate-launcher {
        background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%);
        border-color: rgba(96, 165, 250, 0.28);
      }
    }

    @keyframes launcherFadeIn {
      from {
        opacity: 0;
        transform: translateY(-4px) scale(0.94);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }
  `;

  tooltip = document.createElement("button");
  tooltip.id = "quick-translate-launcher";
  tooltip.type = "button";
  tooltip.title = "Dịch nhanh với DeepTranslate";
  tooltip.setAttribute("aria-label", "Dịch");
  tooltip.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();

    const selection = pendingLauncherSelection;
    if (!selection?.text) return;

    translateText(selection.text, selection.x, selection.y);
  });

  pendingLauncherSelection = { text, x, y };

  shadowRoot.appendChild(style);
  shadowRoot.appendChild(tooltip);
  document.body.appendChild(tooltipHost);
}

function removeTooltip() {
  if (tooltipHost && tooltipHost.parentNode) {
    tooltipHost.parentNode.removeChild(tooltipHost);
    tooltipHost = null;
    shadowRoot = null;
    tooltip = null;
  }
  pendingLauncherSelection = null;
}

function getLatinWordTokens(text) {
  const matches = text.toLowerCase().match(/[a-z']+/g);
  return matches || [];
}

function scoreLanguageHints(text) {
  const englishHintWords = new Set([
    "a",
    "an",
    "and",
    "are",
    "as",
    "at",
    "be",
    "but",
    "by",
    "do",
    "does",
    "for",
    "from",
    "had",
    "has",
    "have",
    "he",
    "her",
    "his",
    "i",
    "in",
    "is",
    "it",
    "its",
    "my",
    "not",
    "of",
    "on",
    "or",
    "our",
    "she",
    "that",
    "the",
    "their",
    "there",
    "they",
    "this",
    "to",
    "was",
    "we",
    "were",
    "what",
    "when",
    "where",
    "which",
    "who",
    "why",
    "will",
    "with",
    "would",
    "you",
    "your",
  ]);
  const vietnameseHintWords = new Set([
    "anh",
    "ban",
    "biet",
    "cac",
    "can",
    "cho",
    "co",
    "cua",
    "da",
    "dang",
    "day",
    "de",
    "den",
    "di",
    "duoc",
    "gi",
    "khong",
    "khi",
    "la",
    "lam",
    "mot",
    "neu",
    "ngay",
    "nguoi",
    "nhieu",
    "nhung",
    "noi",
    "nua",
    "roi",
    "se",
    "tai",
    "the",
    "thi",
    "toi",
    "tren",
    "trong",
    "tu",
    "va",
    "vao",
    "ve",
    "voi",
  ]);

  const words = getLatinWordTokens(text);
  let englishScore = 0;
  let vietnameseScore = 0;

  for (const word of words) {
    if (englishHintWords.has(word)) englishScore++;
    if (vietnameseHintWords.has(word)) vietnameseScore++;
  }

  return { englishScore, vietnameseScore, wordCount: words.length };
}

function shouldBlockSelectionByMode(text, mode, detectedLang, isReliable) {
  const hasVietnamese = CONFIG.VIETNAMESE_REGEX.test(text);
  const hasEnglishLetter = /[a-zA-Z]/.test(text);

  if (!hasVietnamese && !hasEnglishLetter) return true;
  if (mode === "en-vi" && hasVietnamese) return true;
  if (mode === "en-vi" && detectedLang === "vi" && isReliable) return true;
  if (mode === "vi-en" && detectedLang === "en" && isReliable) return true;

  if (mode !== "vi-en" || hasVietnamese || !hasEnglishLetter) {
    return false;
  }

  const scores = scoreLanguageHints(text);
  const asciiOnly = text.split("").every((ch) => ch.charCodeAt(0) <= 127);
  const looksLikeEnglishByWords =
    scores.wordCount >= 2 && scores.englishScore > scores.vietnameseScore;
  const looksLikeEnglishSingleWord =
    scores.wordCount === 1 &&
    scores.englishScore > 0 &&
    scores.vietnameseScore === 0;

  return asciiOnly && (looksLikeEnglishByWords || looksLikeEnglishSingleWord);
}
let currentStreamPort = null;

// Hàm gọi API dịch thuật kiểu STREAM thông qua background script
function translateText(text, x, y) {
  showTooltip("Đang dịch...", x, y);
  const requestId = ++tooltipRequestId;

  if (!checkContext()) {
    console.warn(
      "DeepTranslate: Extension context invalidated. Please refresh the page.",
    );
    if (tooltip)
      tooltip.textContent = "Tiện ích đã cập nhật. Vui lòng F5 trang web!";
    return;
  }

  // Hủy kết nối stream cũ nếu có
  if (currentStreamPort) {
    try {
      currentStreamPort.disconnect();
    } catch (_) {}
    currentStreamPort = null;
  }

  function renderStreamChunk(accumulatedText) {
    if (!tooltip || requestId !== tooltipRequestId) return;
    let textSpan = tooltip.querySelector(".tooltip-stream-text");
    if (!textSpan) {
      tooltip.innerHTML = "";
      textSpan = document.createElement("span");
      textSpan.className = "tooltip-stream-text";
      tooltip.appendChild(textSpan);
    }
    textSpan.textContent = accumulatedText;
  }

  function renderFinalResult(data, finalTranslatedText) {
    if (!tooltip || requestId !== tooltipRequestId) return;
    tooltip.innerHTML = "";

    const textSpan = document.createElement("span");
    textSpan.className = "tooltip-stream-text";
    textSpan.textContent = finalTranslatedText;
    tooltip.appendChild(textSpan);

    const aiBtn = document.createElement("button");
    aiBtn.innerHTML = "?";
    aiBtn.title = "Xem phân tích chi tiết & từ vựng";
    aiBtn.style.cssText =
      "margin-left: 8px; background: var(--primary-color, #2563eb); color: white; border: none; border-radius: 50%; width: 18px; height: 18px; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; cursor: pointer; font-weight: 800; box-shadow: 0 2px 4px rgba(37,99,235,0.2); transition: all 0.2s; vertical-align: middle; line-height: 1;";

    aiBtn.onmouseover = () => (aiBtn.style.transform = "translateY(-1px)");
    aiBtn.onmouseout = () => (aiBtn.style.transform = "translateY(0)");

    aiBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (checkContext()) {
        try {
          chrome.storage.local.set(
            { pendingData: data },
            () => {
              try {
                if (checkContext()) {
                  chrome.runtime.sendMessage({
                    action: "open_popup",
                  });
                }
              } catch (err) {}
              lastSelectedText = "";
              removeTooltip();
            },
          );
        } catch (err) {}
      }
    });

    tooltip.appendChild(aiBtn);
  }

  try {
    const port = chrome.runtime.connect({ name: "translate_stream" });
    currentStreamPort = port;

    port.onMessage.addListener((msg) => {
      try {
        if (!checkContext() || msg.requestId !== requestId) return;

        if (msg.type === "chunk") {
          renderStreamChunk(msg.accumulated);
        } else if (msg.type === "done") {
          renderFinalResult(msg.data, msg.translatedText);
          try {
            port.disconnect();
          } catch (_) {}
          if (currentStreamPort === port) currentStreamPort = null;
        } else if (msg.type === "error") {
          console.error("Lỗi stream dịch:", msg.error);
          if (tooltip) tooltip.textContent = "Lỗi: Không thể dịch!";
          try {
            port.disconnect();
          } catch (_) {}
          if (currentStreamPort === port) currentStreamPort = null;
        }
      } catch (err) {
        console.warn("DeepTranslate: Stream message error:", err);
      }
    });

    port.onDisconnect.addListener(() => {
      if (currentStreamPort === port) currentStreamPort = null;
    });

    port.postMessage({
      action: "translate_stream",
      text: text,
      mode: currentMode,
      options: contentTranslationOptions,
      requestId: requestId,
    });
  } catch (error) {
    // Fallback: sendMessage nếu port connect không thành công
    try {
      chrome.runtime.sendMessage(
        { action: "translate", text: text, mode: currentMode, options: contentTranslationOptions },
        (response) => {
          if (!checkContext() || requestId !== tooltipRequestId) return;
          if (response && response.success) {
            renderFinalResult(response.data, response.translatedText);
          } else {
            if (tooltip) tooltip.textContent = "Lỗi: Không thể dịch!";
          }
        },
      );
    } catch (_) {
      console.warn("DeepTranslate: Request blocked by invalid context.");
    }
  }
}

function sendSelectionToPinnedView(text) {
  return new Promise((resolve) => {
    if (!checkContext()) {
      resolve(false);
      return;
    }

    try {
      chrome.runtime.sendMessage({ action: "selection_changed", text }, () => {
        try {
          if (!checkContext()) {
            resolve(false);
            return;
          }
          if (chrome.runtime.lastError) {
            resolve(false);
            return;
          }
          resolve(true);
        } catch (err) {
          resolve(false);
        }
      });
    } catch (error) {
      resolve(false);
    }
  });
}

function getSelectedText() {
  let selectedText = window.getSelection().toString().trim();

  if (!selectedText) {
    const activeEl = document.activeElement;
    if (
      activeEl &&
      (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA")
    ) {
      if (activeEl.type !== "password" && activeEl.type !== "hidden") {
        try {
          selectedText = activeEl.value
            .substring(activeEl.selectionStart, activeEl.selectionEnd)
            .trim();
        } catch (err) {
          // Má»™t sá»‘ loáº¡i input khĂ´ng há»— trá»£ selectionStart/End
        }
      }
    }
  }

  return selectedText;
}

function handleSelectedText(selectedText, x, y) {
  const hasVietnamese = CONFIG.VIETNAMESE_REGEX.test(selectedText);
  const hasEnglishLetter = /[a-zA-Z]/.test(selectedText);

  if (!hasVietnamese && !hasEnglishLetter) return;
  if (currentMode === "en-vi" && hasVietnamese) return;

  if (selectedText !== lastSelectedText) {
    if (checkContext()) {
      lastSelectedText = selectedText;
      try {
        chrome.storage.local.set({ sharedInputText: selectedText });
      } catch (e) {}
    }

    if (selectedText.length > 500) {
      showTooltip("Văn bản dài quá 500 ký tự", x, y);
      return;
    }

    if (checkContext()) {
      const requestId = ++selectionRequestId;
      try {
        chrome.runtime.sendMessage(
          { action: "detect", text: selectedText.substring(0, 100) },
          (response) => {
            try {
              if (!checkContext()) return;
              if (requestId !== selectionRequestId) return;
              let detectedLang = null;
              let isReliable = false;

              if (
                response &&
                response.languages &&
                response.languages.length > 0
              ) {
                detectedLang = response.languages[0].language;
                isReliable = response.isReliable;
              }

              if (
                shouldBlockSelectionByMode(
                  selectedText,
                  currentMode,
                  detectedLang,
                  isReliable,
                )
              ) {
                lastSelectedText = "";
                removeTooltip();
                return;
              }

              if (!isEnabled) {
                showTranslateLauncher(selectedText, x, y);
                return;
              }

              if (isPinnedActive) {
                sendSelectionToPinnedView(selectedText).then((delivered) => {
                  if (delivered) return;

                  isPinnedActive = false;
                  try {
                    chrome.storage.local.set({ isPinnedActive: false });
                  } catch (err) {}
                  translateText(selectedText, x, y);
                });
                return;
              }

              translateText(selectedText, x, y);
            } catch (err) {
              console.warn("DeepTranslate: Detect callback error:", err);
            }
          },
        );
      } catch (e) {}
    }
  }
}

let selectionTimer = null;
// Lắng nghe sự kiện bôi đen xong (mouseup)
document.addEventListener("mouseup", function (e) {
  // Bỏ qua nếu extension đang bị tắt hoặc context bị vô hiệu hóa
  if (!checkContext()) return;

  // Không xử lý nếu click vào bên trong tooltipHost
  if (tooltipHost && e.composedPath().includes(tooltipHost)) return;

  clearTimeout(selectionTimer);
  // Sử dụng setTimeout để đảm bảo trình duyệt đã cập nhật vùng chọn và hỗ trợ double click
  selectionTimer = setTimeout(() => {
    let selectedText = getSelectedText();

    // Hỗ trợ lấy text bôi đen trong input và textarea
    if (!selectedText) {
      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA")
      ) {
        if (activeEl.type !== "password" && activeEl.type !== "hidden") {
          try {
            selectedText = activeEl.value
              .substring(activeEl.selectionStart, activeEl.selectionEnd)
              .trim();
          } catch (err) {
            // Một số loại input không hỗ trợ selectionStart/End
          }
        }
      }
    }

    // Nếu không có text nào được chọn, reset lastSelectedText để có thể bôi đen lại chính từ đó
    if (selectedText.length === 0) {
      lastSelectedText = "";
      return;
    }

    // Kiểm tra logic ngôn ngữ
    handleSelectedText(selectedText, e.pageX + 15, e.pageY + 15);
  }, 150);
});

// Lắng nghe sự kiện click chuột xuống để ẩn tooltip khi click ra ngoài (mousedown)
document.addEventListener("mousedown", function (e) {
  if (!checkContext()) return;

  // Đặt lại lastSelectedText ngay khi click chuột để luôn sẵn sàng cho lần chọn tiếp theo
  // (Đặc biệt quan trọng khi ở chế độ ghim - Pinned Mode)
  lastSelectedText = "";

  // Xóa tooltip khi người dùng click vào vùng bất kỳ ngoài tooltip
  if (tooltipHost && !e.composedPath().includes(tooltipHost)) {
    removeTooltip();
  }
});

