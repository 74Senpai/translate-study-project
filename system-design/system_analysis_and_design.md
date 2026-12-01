# Tài Liệu Phân Tích & Thiết Kế Hệ Thống — DeepTranslate (Translate-Study Platform)

> **Phạm vi tài liệu:** Tài liệu này phân tích và đặc tả kiến trúc kỹ thuật thực tế của toàn bộ hệ thống **Translate-Study / DeepTranslate**, được đối chiếu trực tiếp từ mã nguồn `backend/`, `apps/frontend/`, `extension/` và lược đồ cơ sở dữ liệu `backend/database/schema.sql`.

---

## Mục Lục

1. [Tổng Quan Hệ Thống & Công Nghệ Sử Dụng](#1-tổng-quan-hệ-thống--công-nghệ-sử-dụng)
2. [Phân Tích Yêu Cầu & Sơ Đồ Use Case](#2-phân-tích-yêu-cầu--sơ-đồ-use-case)
3. [Kiến Trúc Tổng Thể & Sơ Đồ Thiết Kế](#3-kiến-trúc-tổng-thể--sơ-đồ-thiết-kế)
4. [Thiết Kế Cơ Sở Dữ Liệu & Sơ Đồ ERD](#4-thiết-kế-cơ-sở-dữ-liệu--sơ-đồ-erd)
5. [Sơ Đồ Tuần Tự (Sequence Diagrams)](#5-sơ-đồ-tuần-tự-sequence-diagrams)
6. [Nguyên Lý Hoạt Động Các Chức Năng Cốt Lõi](#6-nguyên-lý-hoạt-động-các-chức-năng-cốt-lõi)
7. [Danh Mục API Chính (Endpoint Summary)](#7-danh-mục-api-chính-endpoint-summary)

---

## 1. Tổng Quan Hệ Thống & Công Nghệ Sử Dụng

**DeepTranslate (Translate Platform)** là nền tảng hỗ trợ **dịch thuật song ngữ Anh – Việt**, **phân tích cấu trúc ngữ pháp câu**, **khử nhập nhằng ngữ nghĩa từ vựng theo ngữ cảnh (WSD)**, **lưu trữ kho từ cá nhân** và **luyện tập ghi nhớ từ vựng bằng Flashcard kết hợp thuật toán lặp lại ngắt quãng Leitner (Spaced Repetition)**.

### 1.1. Ngăn xếp công nghệ (Tech Stack)

| Thành phần | Công nghệ / Thư viện chính | Vai trò trong hệ thống |
| :--- | :--- | :--- |
| **Web Frontend** (`apps/frontend`) | React 19, Vite 5, React Router v7, Zustand 5, Tailwind CSS v4, Axios, Tiptap v3, `typo-js`, `@hello-pangea/dnd` | Giao diện người dùng (dịch streaming, phân tích câu, kho từ cá nhân, trình phát Flashcard) và Admin CMS |
| **Browser Extension** (`extension`) | Chrome Extension Manifest V3, Service Worker (`background.js`), Shadow DOM (`content.js`), Side Panel & Popup | Dịch nhanh văn bản bôi đen trên mọi trang web, cache LRU, blacklist tên miền, nhắc ôn tập Flashcard theo lịch `chrome.alarms` |
| **Backend API** (`backend`) | FastAPI, Uvicorn, Pydantic v2 (`pydantic-settings`), `slowapi`, Loguru | Cung cấp REST API & Streaming NDJSON, điều phối workflow dịch/NLP/Flashcard, quản trị & xác thực |
| **Translation Engines** | `google-genai` (`gemini-2.5-flash`), `transformers` + `torch` (`VietAI/envit5-translation`), `deep-translator`, `googletrans`, MyMemory | Dịch máy đa engine với cơ chế tự động failover và cooldown |
| **NLP, WSD & Spellcheck** | `spaCy` (`en_core_web_sm`), NLTK (`wordnet`, `omw-1.4`, `punkt`, `stopwords`), `lemminflect`, `pyspellchecker`, `eng-to-ipa`, `sentence-transformers` (`all-MiniLM-L6-v2`), `numpy`, `scikit-learn` | Phân tích cú pháp S-V-O, thì/thể, trích xuất từ loại, kiểm tra chính tả, tạo phiên âm IPA và tính toán vector ngữ nghĩa cho WSD |
| **Database & Auth** | Supabase (PostgreSQL + Supabase Auth + Google OAuth), Motor (MongoDB async driver), Local `/static` | Lưu trữ quan hệ (hồ sơ, từ điển chuẩn hóa, tiến độ Leitner, flashcard), xác thực JWT/OAuth, lưu avatar tĩnh |

---

## 2. Phân Tích Yêu Cầu & Sơ Đồ Use Case

### 2.1. Các tác nhân (Actors)

1. **Khách (Guest):** Chưa đăng nhập. Có thể dịch văn bản, xem phân tích ngữ pháp/WSD, làm các bộ Flashcard công khai không giới hạn lượt (hoặc lưu tiến độ cục bộ `localProficiency` trên trình duyệt).
2. **Người dùng đã đăng nhập (User):** Đăng nhập qua Google OAuth. Được lưu toàn bộ kho từ cá nhân (`user_words`, `user_word_statistics`), ghi chú ngữ cảnh, tiến độ học Leitner Box (`user_sense_progress`), tham gia bộ thẻ Private bằng mã mời, sử dụng AI xác thực từ & phân tích trình độ CEFR, đồng bộ tiến độ offline.
3. **Nhân sự nội dung (Creator / Manager):** Có quyền truy cập khu vực Admin CMS để quản lý nội dung Flashcard (theo phân quyền `require_staff`: `ADMIN`, `MANAGER`, `CREATOR`).
4. **Quản trị viên (Admin):** Toàn quyền quản trị hệ thống: quản lý người dùng & phân quyền (`ADMIN`, `MANAGER`, `CREATOR`, `USER`), cấu hình khoảng cách ngày của các Leitner Box (`repetition_loops`), dọn dẹp phiên học và từ điển.

### 2.2. Sơ đồ Use Case tổng quan

```mermaid
flowchart LR
    Guest([Khách / Guest])
    User([Người dùng / User])
    Staff([Creator / Manager])
    Admin([Quản trị viên / Admin])

    User -. kế thừa .-> Guest
    Staff -. kế thừa .-> User
    Admin -. kế thừa .-> Staff

    subgraph Platform ["Hệ thống DeepTranslate"]
        UC1["Dịch văn bản EN↔VI (Streaming NDJSON)"]
        UC2["Kiểm tra chính tả & Phân tích cấu trúc câu (POS, SVO)"]
        UC3["Trích xuất nghĩa từ vựng theo ngữ cảnh (WSD)"]
        UC4["Dịch nhanh trên Extension (Bôi đen / Side Panel)"]
        UC5["Đăng nhập Google OAuth & Đồng bộ Extension"]
        UC6["Quản lý kho từ cá nhân, IPA & AI Verify"]
        UC7["Phân tích trình độ từ vựng CEFR bằng AI"]
        UC8["Tạo & Chơi Flashcard (Manual, AI-Gen, Dynamic, Leitner Box)"]
        UC9["Tham gia bộ thẻ Private qua mã mời"]
        UC10["Quản lý User & Phân quyền RBAC"]
        UC11["Cấu hình Leitner Repetition Boxes toàn hệ thống"]
        UC12["Quản trị Flashcard CMS & Dọn dẹp Session"]
    end

    Guest --> UC1
    Guest --> UC2
    Guest --> UC3
    Guest --> UC4
    Guest --> UC8

    User --> UC5
    User --> UC6
    User --> UC7
    User --> UC9

    Staff --> UC12

    Admin --> UC10
    Admin --> UC11
```

---

## 3. Kiến Trúc Tổng Thể & Sơ Đồ Thiết Kế

### 3.1. Sơ đồ Kiến trúc hệ thống (System Architecture)

Hệ thống được thiết kế theo mô hình **Modular Layered Architecture** tách biệt lớp trình diễn (Web SPA + Chrome Extension), lớp API Gateway & Middleware, lớp Nghiệp vụ/Workflow bất đồng bộ và lớp Hạ tầng dữ liệu/AI.

```mermaid
flowchart TB
    subgraph Clients ["Lớp Khách (Presentation & Client Layer)"]
        WebApp["Web SPA (React 19 + Vite + Zustand)<br/>TranslatePage, FlashcardPlayer, MyProfile, Admin CMS"]
        Ext["Chrome Extension (MV3)<br/>content.js (Shadow DOM) · background.js (SW) · SidePanel"]
    end

    subgraph APILayer ["Lớp API & Bảo Mật (FastAPI - backend/src/main.py)"]
        Middleware["CORS · SlowAPI RateLimiter · Global Exception Handlers"]
        AuthMW["Auth Middleware (auth.py)<br/>get_current_user / get_optional_current_user / require_roles"]
        Routers["Routers<br/>/auth · /user · /api/admin · /flashcards · /api/v1/translate"]
    end

    subgraph DomainLayer ["Lớp Nghiệp Vụ & Điều Phối (Service & Workflow Layer)"]
        TWorkflow["TranslateWorkflow<br/>Async Producer-Consumer (asyncio.Queue)"]
        TEngineMgr["TranslateEngineManager<br/>Auto-Failover & Cooldown"]
        NLPServices["NLP & WSD Services<br/>AnalysService · TypoService · VocabService · EmbeddingService · IpaService"]
        AIVocab["AIVocabAssistant<br/>AI Verify & CEFR Proficiency Analysis"]
        FCService["FlashcardService<br/>DynamicGenerator · AIFlashcardGenerator · ScoringEngine"]
        AuthSvc["AuthService<br/>Google OAuth Token Verify & Profile Sync"]
    end

    subgraph EngineLayer ["Lớp Engines & Mô Hình AI / NLP"]
        CloudAI["Gemini API (gemini-2.5-flash)<br/>4 keys theo mục đích: translate, analysis, admin, backup"]
        LocalAI["Local AI Models<br/>VietAI/envit5-translation · all-MiniLM-L6-v2 · SpaCy en_core_web_sm"]
        ExtTrans["Public Translators & Corpora<br/>DeepGoogle · Googletrans · MyMemory · NLTK WordNet · PySpellChecker"]
    end

    subgraph DataLayer ["Lớp Dữ Liệu (Data & Storage Layer)"]
        SupaDB[("Supabase PostgreSQL<br/>19 bảng + RPC increment_sense_match")]
        SupaAuth["Supabase Auth<br/>auth.users & Session"]
        MongoDB[("MongoDB (Motor)<br/>TranslationCache / Graceful Degraded")]
        LocalFS["Local Static Storage<br/>static/avatars & uploads"]
    end

    WebApp -->|HTTP / NDJSON Stream + Bearer JWT| Middleware
    Ext -->|HTTP / NDJSON Stream + Bearer JWT| Middleware
    Middleware --> AuthMW --> Routers

    Routers --> TWorkflow
    Routers --> FCService
    Routers --> AIVocab
    Routers --> AuthSvc

    TWorkflow --> TEngineMgr
    TWorkflow --> NLPServices
    TEngineMgr --> CloudAI
    TEngineMgr --> LocalAI
    TEngineMgr --> ExtTrans
    NLPServices --> LocalAI
    NLPServices --> ExtTrans
    AIVocab --> CloudAI
    FCService --> CloudAI

    AuthSvc --> SupaAuth
    AuthSvc --> SupaDB
    NLPServices --> SupaDB
    FCService --> SupaDB
    AIVocab --> SupaDB
    TWorkflow -.-> MongoDB
    Routers --> LocalFS
```

### 3.2. Sơ đồ Thiết kế Module Backend (Component Design)

```mermaid
classDiagram
    class TranslateRouter {
        +POST /api/v1/translate/simple
        +POST /api/v1/translate/stream
        +POST /api/v1/translate/
    }
    class TranslateWorkflow {
        -TranslateService translator
        -AnalysService analysis
        -TypoService typo
        -StatsService stats
        -VocabService vocab
        -asyncio.Queue _queue
        +translate(req) AsyncGenerator
        +simple_translate(req) AsyncGenerator
        -_process_vi_en_flow(req, sentences)
    }
    class TranslateEngineManager {
        +list engines
        +current_engine
        +switch_available_engine()
        +select_engine_by_name(name)
        +translate(source, text)
        +translate_batch(source, texts)
        -_mark_failed_and_switch(name, cooldown)
    }
    class VocabService {
        +extract_and_save_vocab(sentence_text, ...)
        -_compute_lesk_score(...)
        -_compute_ctx_definition_score(...)
        -_rerank_senses(...)
    }
    class AnalysService {
        +analysis(lang, sentences)
        +token_analysis(doc)
        +extract_structure(sent)
        +analyze_sentence_rules(sent, structure)
    }
    class FlashcardRouter {
        +POST /flashcards/initialize
        +POST /flashcards/{id}/start
        +POST /flashcards/{id}/start-box/{box}
        +POST /flashcards/submit-answer
        +POST /flashcards/session-completed
        +POST /flashcards/generate-ai
    }
    class FlashcardService {
        +initialize_flashcard(req, creator_id)
        +start_session(set_id, user_id, is_guest)
        +start_session_by_box(set_id, box_number, user_id)
        +submit_answer(req, user_id)
        +complete_session(req, user_id)
    }
    class DynamicGenerator {
        +generate_user_dynamic_cards(user_id, settings)
        +generate_user_dynamic_cards_for_box(user_id, box_number)
        +generate_system_dynamic_cards(settings)
        +_select_task_type(proficiency, allowed_task_types)
    }
    class ScoringEngine {
        +calculate_correct_score(time_spent, time_limit) int
        +calculate_incorrect_penalty(encountered, translated, word) float
        +get_allowed_task_types_by_proficiency(proficiency) List
        +extract_english_words(text) List
    }

    TranslateRouter --> TranslateWorkflow
    TranslateWorkflow --> TranslateEngineManager
    TranslateWorkflow --> VocabService
    TranslateWorkflow --> AnalysService
    FlashcardRouter --> FlashcardService
    FlashcardService --> DynamicGenerator
    FlashcardService --> ScoringEngine
    DynamicGenerator --> ScoringEngine
```

---

## 4. Thiết Kế Cơ Sở Dữ Liệu & Sơ Đồ ERD

> **Lưu ý quan trọng khi đối chiếu mã nguồn:** Tài liệu thiết kế cũ tại `system-design/erd_database_design.md` sử dụng các tên bảng cũ (`users`, `word_meanings`, `flashcard_statistics`, `user_statistics`). Trong hệ thống thực tế hiện tại (`backend/database/schema.sql`), cơ sở dữ liệu Supabase PostgreSQL đã được chuẩn hóa thành **19 bảng** và **1 hàm RPC** như dưới đây (Lưu ý nhỏ: file `schema.sql` đang có định nghĩa `CREATE TABLE IF NOT EXISTS public.user_vocab_analysis` bị lặp lại ở cuối file từ dòng 535 và dòng 566).

### 4.1. Sơ đồ Quan hệ Thực thể (Mermaid ERD — Theo `schema.sql` thực tế)

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1 (id)"
    AUTH_USERS ||--o| USER_VOCAB_ANALYSIS : "1:1 cache phân tích AI"
    USER_ROLES ||--o{ PROFILES : "gán quyền (1:N)"

    WORDS ||--o{ SENSES : "có nhiều nghĩa (1:N)"
    WORDS ||--o{ WORD_FORMS : "có nhiều biến thể (1:N)"
    WORDS ||--o{ USER_WORDS : "được user lưu/tra (1:N)"

    PROFILES ||--o{ USER_WORDS : "sở hữu (1:N)"
    PROFILES ||--o{ USER_WORD_STATISTICS : "thống kê gặp/dịch từ (1:N)"
    PROFILES ||--|| USER_STATS : "tổng hợp thống kê (1:1)"
    PROFILES ||--o{ USER_SENSE_PROGRESS : "tiến độ SRS theo sense (1:N)"
    PROFILES ||--o{ USER_SENSE_NOTES : "ghi chú ngữ cảnh (1:N)"
    PROFILES ||--o{ USER_SENSE_STATS : "đúng/sai theo dạng bài (1:N)"
    PROFILES ||--o{ USER_SENSE_ATTEMPTS : "lịch sử lượt trả lời (1:N)"

    SENSES ||--o{ USER_SENSE_PROGRESS : "theo dõi SRS (1:N)"
    SENSES ||--o{ USER_SENSE_NOTES : "gắn ghi chú (1:N)"
    SENSES ||--o{ USER_SENSE_STATS : "thống kê kỹ năng (1:N)"
    SENSES ||--o{ USER_SENSE_ATTEMPTS : "ghi nhận lịch sử (1:N)"
    SENSES ||--o{ FLASHCARD_CARDS : "liên kết từ điển (1:N)"

    REPETITION_LOOPS ||--o{ USER_SENSE_PROGRESS : "định nghĩa box hiện tại (1:N)"
    REPETITION_LOOPS ||--o| REPETITION_LOOPS : "pre_loop_id / next_loop_id"

    PROFILES ||--o{ FLASHCARD_SETS : "tạo bộ thẻ (creator_id)"
    PROFILES ||--o{ FLASHCARD_SET_MEMBERS : "tham gia bộ Private (1:N)"
    PROFILES ||--o{ FLASHCARD_DAILY_USAGE : "lượt chơi ngày (1:N)"
    PROFILES ||--o{ FLASHCARD_SESSIONS : "phiên học (1:N)"

    FLASHCARD_SETS ||--o{ FLASHCARD_SET_MEMBERS : "thành viên được phép (1:N)"
    FLASHCARD_SETS ||--o{ FLASHCARD_CARDS : "chứa thẻ tĩnh (1:N)"
    FLASHCARD_SETS ||--o{ FLASHCARD_DAILY_USAGE : "giới hạn lượt ngày (1:N)"
    FLASHCARD_SETS ||--o{ FLASHCARD_SESSIONS : "lịch sử phiên (1:N)"

    USER_ROLES {
        bigint id PK
        varchar role_name UK "ADMIN, MANAGER, CREATOR, USER"
        text details
    }

    PROFILES {
        uuid id PK,FK "auth.users(id)"
        varchar user_name UK
        text email
        text display_name
        text avatar_url
        bigint role_id FK "user_roles(id)"
    }

    WORDS {
        uuid id PK
        varchar word_text UK
        boolean is_validated
        varchar validation_status "unverified, verified, no_meaning, invalid"
        boolean has_meaning
        timestamptz validated_at
    }

    SENSES {
        text id PK "vd: wn_bank.n.01 / custom_xxx"
        uuid word_id FK
        varchar meaning_vi
        text definition_en
        text definition_vi
        text example_en
        text example_vi
        text[] synonyms
        text[] antonyms
        integer match_count
        real confidence_score "0..1"
        boolean is_trusted
        varchar part_of_speech
        varchar ipa
    }

    WORD_FORMS {
        uuid id PK
        uuid word_id FK
        varchar form_text
        varchar form_type
    }

    REPETITION_LOOPS {
        integer id PK
        integer loop_order UK "1..5"
        integer day_repetition "1, 2, 5, 8, 14 ngày"
        integer pre_loop_id FK
        integer next_loop_id FK
    }

    USER_SENSE_PROGRESS {
        uuid id PK
        uuid user_id FK
        text sense_id FK
        real mastery_score "Điểm thông thạo >= 0"
        integer translated_count
        integer current_repetition_id FK "repetition_loops(id)"
        timestamptz last_review
        timestamptz next_review
        integer wrong_count
    }

    USER_WORDS {
        uuid id PK
        uuid user_id FK
        uuid word_id FK
        integer translated_count
        timestamptz last_translated
    }

    USER_WORD_STATISTICS {
        uuid id PK
        uuid user_id FK
        varchar word
        integer encountered_count
        integer translated_count
        integer total_count
        timestamptz last_seen
    }

    USER_SENSE_NOTES {
        uuid id PK
        uuid user_id FK
        text sense_id FK
        text meaning_note
        text context
    }

    USER_SENSE_STATS {
        uuid id PK
        uuid user_id FK
        text sense_id FK
        real hard_score
        integer choose_fail_count
        integer choose_true_count
        integer fill_fail_count
        integer fill_true_count
        integer write_fail_count
        integer write_true_count
        integer listen_fail_count
        integer listen_true_count
    }

    USER_STATS {
        uuid user_id PK,FK
        integer total_word_match
        integer total_sense_match
        timestamptz last_translated
        timestamptz last_review
    }

    USER_SENSE_ATTEMPTS {
        uuid id PK
        uuid user_id FK
        text sense_id FK
        varchar activity_type "choose, fill, write, listen, translate"
        boolean is_correct
        text user_answer
        text context
    }

    FLASHCARD_SETS {
        uuid id PK
        varchar title
        text description
        boolean is_public
        varchar set_type "manual, ai_gen, user_dynamic, system_dynamic"
        uuid creator_id FK
        varchar invite_code UK
        jsonb settings "total_cards, timer, daily_limit, reset_time, leitner_config"
    }

    FLASHCARD_SET_MEMBERS {
        uuid id PK
        uuid set_id FK
        uuid user_id FK
        varchar role "owner, editor, member"
    }

    FLASHCARD_CARDS {
        uuid id PK
        uuid set_id FK
        varchar word
        varchar meaning
        varchar ipa
        text context
        varchar difficulty "easy, medium, hard"
        integer timer
        integer points
        jsonb tasks
        text sense_id FK
    }

    FLASHCARD_DAILY_USAGE {
        uuid id PK
        uuid user_id FK
        uuid set_id FK
        varchar date_key
        integer play_count
        timestamptz last_played_at
    }

    FLASHCARD_SESSIONS {
        uuid id PK
        varchar session_id UK
        uuid set_id FK
        uuid user_id FK
        boolean is_guest
        integer score
        integer streak
        integer total_cards
        integer cards_reviewed
        integer correct_count
        real accuracy_rate
        boolean is_completed
        jsonb results
    }

    USER_VOCAB_ANALYSIS {
        uuid id PK
        uuid user_id FK,UK
        varchar cefr_level
        integer estimated_vocab_size
        integer active_vocab_size
        integer passive_vocab_size
        numeric accuracy_rate
        numeric retention_score
        jsonb level_breakdown
        jsonb strengths
        jsonb weaknesses
        jsonb error_patterns
        jsonb recommendations
        jsonb suggested_themes
        timestamptz analyzed_at
    }
```

### 4.2. Chi tiết thiết kế các nhóm bảng & Chỉ mục

1. **Nhóm Định danh & Phân quyền (`user_roles`, `profiles`):**
   - `profiles.id` tham chiếu 1:1 tới `auth.users(id)` của Supabase Auth (`ON DELETE CASCADE`).
   - `role_id` liên kết tới `user_roles` (`ADMIN`, `MANAGER`, `CREATOR`, `USER`).
2. **Nhóm Tri thức Từ vựng Dùng chung (`words`, `senses`, `word_forms`):**
   - Được cập nhật **bất kể user đã đăng nhập hay chưa** khi có hoạt động dịch thuật hoặc sinh/chơi flashcard.
   - `words` có index `idx_words_word_text_lower` trên `LOWER(word_text)` và cờ `is_validated`, `validation_status`, `has_meaning` để lọc bỏ từ nhiễu/vô nghĩa trước khi đưa vào ôn tập.
   - `senses.id` là `TEXT` (ứng với WordNet synset ID hoặc mã tự sinh như `custom_xxx`, `ipa_xxx`), chứa `confidence_score` (`0..1`), `is_trusted`, `match_count`.
   - Hàm RPC `increment_sense_match(p_word TEXT)` tăng `match_count` hàng loạt cho tất cả `senses` thuộc từ `p_word`.
3. **Nhóm Kho từ & Tiến độ Cá nhân (`user_words`, `user_word_statistics`, `user_sense_progress`, `user_sense_notes`, `user_sense_stats`, `user_sense_attempts`, `user_stats`):**
   - Tách biệt thống kê cấp độ **Từ** (`user_word_statistics`: `encountered_count`, `translated_count`, `total_count`) và cấp độ **Nghĩa** (`user_sense_progress`: `mastery_score`, `current_repetition_id`, `next_review`, `wrong_count`).
   - Index chuyên dụng `idx_user_sense_progress_due` trên `(user_id, next_review) WHERE next_review IS NOT NULL` tăng tốc truy vấn thẻ đến hạn ôn tập.
4. **Nhóm Flashcard & Lặp lại ngắt quãng (`repetition_loops`, `flashcard_sets`, `flashcard_set_members`, `flashcard_cards`, `flashcard_daily_usage`, `flashcard_sessions`):**
   - `repetition_loops` cấu hình danh sách liên kết hai chiều (`pre_loop_id`, `next_loop_id`) với dữ liệu mặc định 5 box: `1, 2, 5, 8, 14` ngày.
   - `flashcard_sets.settings` lưu dưới dạng `JSONB` cho phép tùy biến linh hoạt mà không cần thay đổi schema (`total_cards`, `allowed_task_types`, `time_limit_mode`, `per_card_timer`, `daily_limit`, `reset_time`, `event_start_at`, `event_end_at`, `leitner_config`).
5. **Nhóm Phân tích AI (`user_vocab_analysis`):**
   - Lưu cache kết quả phân tích CEFR cá nhân hóa (`UNIQUE(user_id)`), tránh gọi lại Gemini nhiều lần không cần thiết.

---

## 5. Sơ Đồ Tuần Tự (Sequence Diagrams)

### 5.1. Luồng Xác thực Google OAuth & Đồng bộ Hồ sơ

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant FE as Web SPA / ExtensionLogin
    participant API as AuthRouter (/auth/callback)
    participant Svc as AuthService
    participant Google as Google OAuth2 Verify
    participant Supa as Supabase Auth & DB

    User->>FE: Nhấn đăng nhập Google
    FE->>Google: Lấy Google ID Token (credential)
    FE->>API: POST /auth/callback { credential }
    API->>Svc: google_auth(req, response)
    Svc->>Google: id_token.verify_oauth2_token(credential, WEB_CLIENT_ID)
    Google-->>Svc: Xác thực issuer & claims hợp lệ
    Svc->>Supa: auth.sign_in_with_id_token(provider="google", token)
    Supa-->>Svc: session (access_token, refresh_token, user)
    Svc->>Supa: Upsert bảng profiles (id, email, display_name, avatar_url)
    Svc->>Supa: get_user_roles() (profiles → user_roles → metadata → admin_emails)
    Svc-->>API: Set Cookie HttpOnly "refresh_token" + AuthResponse(access_token, user)
    API-->>FE: 200 OK { access_token, user }
    FE->>FE: Lưu Zustand authStore & localStorage + Sync offline proficiency
```

### 5.2. Luồng Dịch & Phân tích Đa luồng Streaming NDJSON (`EN -> VI` và `VI -> EN`)

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant FE as useTranslate / translateApi
    participant API as TranslateRouter (/api/v1/translate/stream)
    participant WF as TranslateWorkflow
    participant Mgr as TranslateEngineManager
    participant NLP as Typo / Analys / Vocab / Stats
    participant DB as Supabase PostgreSQL

    User->>FE: Nhập văn bản (debounce 600ms)
    FE->>API: POST /api/v1/translate/stream { text, source, option }
    API->>WF: translate(req)
    WF->>WF: validate_and_normalize(text) & split_text_to_sentences()

    alt source_lang == "en" và target_lang == "vi" (Chạy song song)
        par Kiểm tra chính tả
            WF->>NLP: typo.sentence_spell_check()
            NLP-->>WF: Đẩy TypeResponse.TYPO vào _queue
        and Cập nhật thống kê từ
            WF->>NLP: stats.update_statistics(is_translated=False)
            NLP->>DB: Ghi user_words & user_word_statistics (nếu có user_id)
            NLP-->>WF: Đẩy TypeResponse.STATS vào _queue
        and Dịch văn bản
            WF->>Mgr: translator.translate_batch(chunks)
            Mgr-->>WF: Đẩy TypeResponse.TRANSLATE vào _queue
        and Phân tích ngữ pháp
            WF->>NLP: analysis.analysis(sentences)
            NLP-->>WF: Đẩy TypeResponse.ANALYSIS vào _queue
        and Khử nhập nhằng ngữ nghĩa (WSD)
            WF->>NLP: vocab.extract_and_save_vocab()
            NLP->>DB: Lưu words, senses (luôn lưu) + user tables (nếu đăng nhập)
            NLP-->>WF: Đẩy TypeResponse.VOCAB vào _queue
        end
    else source_lang == "vi" và target_lang == "en" (Dịch trước, phân tích sau)
        WF->>Mgr: translator.translate(chunks)
        Mgr-->>WF: Đẩy TypeResponse.TRANSLATE vào _queue & giữ translated_text
        WF->>WF: split_text_to_sentences(translated_text)
        par Chạy trên văn bản tiếng Anh đã dịch
            WF->>NLP: stats.update_statistics(is_translated=True)
        and
            WF->>NLP: analysis.analysis(english_sentences)
        and
            WF->>NLP: vocab.extract_and_save_vocab(eng_s, vi_context, is_translated=True)
        end
    end

    loop Cho tới khi finished == _event_count
        WF-->>API: yield TranslateWorkflowResponse (NDJSON line)
        API-->>FE: Stream chunk (reader.read()) -> Cập nhật UI từng phần
    end
```

### 5.3. Luồng Phiên học Flashcard & Cập nhật Leitner SRS

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant FE as FlashcardPlayerPage
    participant API as FlashcardRouter
    participant Svc as FlashcardService
    participant Gen as DynamicGenerator
    participant Score as ScoringEngine
    participant Repo as FlashcardRepository & DB

    User->>FE: Chọn bộ thẻ (hoặc chọn Leitner Box 1..5)
    FE->>API: POST /flashcards/{set_id}/start (hoặc ?box=N)
    API->>Svc: start_session() / start_session_by_box()
    Svc->>Repo: get_set_by_id() & kiểm tra quyền Private
    Svc->>Repo: get_user_usage() (kiểm tra event_start/end & daily_limit reset 07:00)
    Svc->>Repo: increment_usage()

    alt set_type == "user_dynamic" hoặc "system_dynamic"
        Svc->>Gen: generate_user_dynamic_cards() / generate_system_dynamic_cards()
        Gen->>Repo: Batch query words, senses, user_sense_progress, user_word_statistics
        Gen->>Score: _select_task_type(proficiency, allowed_task_types)
        Gen-->>Svc: Danh sách FlashcardCard kèm question_text & distractors
    else set_type == "manual" hoặc "ai_gen"
        Svc->>Repo: Lấy cards tĩnh & điền task/proficiency cho từng card
    end

    Svc->>Repo: create_session() & background _record_words_background()
    Svc-->>FE: FlashcardSessionStartResponse (session_id, cards)

    loop Từng thẻ từ vựng
        User->>FE: Trả lời câu hỏi (trắc nghiệm / điền từ / nghe / định nghĩa)
        FE->>API: POST /flashcards/submit-answer { session_id, word, is_correct, time_spent, ... }
        API->>Svc: submit_answer(req, user_id)
        Svc->>Repo: record_english_words_exposure() + RPC increment_sense_match()
        alt is_correct == True
            Svc->>Score: calculate_correct_score(time_spent, time_limit) -> +1..+10
        else is_correct == False
            Svc->>Score: calculate_incorrect_penalty(encountered, translated, word) -> -1..-10
        end
        Svc->>Repo: update_user_word_proficiency() (tăng box hoặc reset Box 1, tính next_review)
        Svc->>Repo: update_session(score, streak)
        Svc-->>FE: SubmitAnswerResponse (points_earned, new_proficiency, leitner_box)
    end

    User->>FE: Hoàn thành phiên
    FE->>API: POST /flashcards/session-completed
    API->>Svc: complete_session() -> xóa session active & cập nhật user_stats.last_review
```

### 5.4. Luồng AI Xác thực Từ vựng & Phân tích Trình độ CEFR

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant FE as MyProfilePage
    participant API as UserRouter (/user/words/ai-verify & /user/profile/ai-analysis)
    participant AI as AIVocabAssistant
    participant Gemini as Google Gemini (Structured Output)
    participant DB as Supabase PostgreSQL

    Note over User,DB: A. Xác thực từ vựng bằng AI
    User->>FE: Nhấn "AI Xác thực kho từ"
    FE->>API: POST /user/words/ai-verify
    API->>AI: verify_user_words(user_id, client)
    AI->>AI: Lọc typo/nhiễu & bỏ qua từ đã verified/no_meaning
    AI->>DB: Lấy user_sense_notes.context để gom nhóm ngữ cảnh (~10.000 ký tự/batch)
    AI->>Gemini: Gửi batch prompt + response_schema
    Gemini-->>AI: JSON (is_valid, meaning_vi, ipa, example_en, cefr)
    AI->>DB: Cập nhật words (is_validated, validation_status) & senses

    Note over User,DB: B. Phân tích trình độ CEFR cá nhân
    User->>FE: Nhấn "Phân tích AI cá nhân hóa"
    FE->>API: POST /user/profile/ai-analysis
    API->>AI: analyze_user_proficiency(user_id, client)
    AI->>DB: Tổng hợp user_word_statistics, user_sense_progress, flashcard_sessions
    AI->>AI: _cluster_words_by_domain() (phân cụm lĩnh vực từ vựng)
    AI->>Gemini: Gửi hồ sơ số liệu + mẫu lỗi sai + domain clusters
    Gemini-->>AI: JSON (cefr_level, vocab_size, strengths, weaknesses, recommendations)
    AI->>DB: Upsert bảng user_vocab_analysis
    AI-->>FE: Trả kết quả phân tích chi tiết
```

### 5.5. Luồng Hoạt động Chrome Extension

```mermaid
sequenceDiagram
    actor User as Người dùng
    participant Page as Trang Web bất kỳ (content.js + Shadow DOM)
    participant BG as Background Service Worker (background.js)
    participant API as Backend API

    User->>Page: Bôi đen đoạn văn bản tiếng Anh/Việt
    Page->>Page: Kiểm tra checkContext(), domain blacklist, regex ngôn ngữ
    Page->>BG: chrome.runtime.sendMessage({ action: "translate", text, mode })
    BG->>BG: Kiểm tra translationCache (LRU tối đa 50 mục) & inFlightRequests
    alt Cache Hit
        BG-->>Page: Trả kết quả ngay từ RAM cache
    else Cache Miss
        BG->>API: POST /api/v1/translate/stream (kèm Bearer access_token nếu đã login)
        API-->>BG: NDJSON stream (TRANSLATE, TYPO, ANALYSIS, VOCAB)
        BG->>BG: Lưu LRU cache & forward từng event về tab
        BG-->>Page: Hiển thị Tooltip Shadow DOM (nghĩa, IPA, nút nghe, phân tích)
    end

    Note over BG,Page: Cơ chế nhắc Flashcard tự động
    BG->>BG: chrome.tabs.onUpdated -> kiểm tra cooldown & cài chrome.alarms("entertainment_popup")
    BG-->>Page: Alarm kích hoạt -> sendMessage("show_flashcard_invite_trigger")
    Page->>Page: Hiển thị Mini Flashcard Overlay ngay trên trang đang đọc
```

---

## 6. Nguyên Lý Hoạt Động Các Chức Năng Cốt Lõi

### 6.1. Quản lý Engine Dịch Thuật & Cơ chế Failover / Cooldown (`TranslateEngineManager`)

Hệ thống tích hợp **5 Translation Engine** xếp theo thứ tự ưu tiên trong `backend/src/translate/engines/__init__.py`:
1. **`GeminiEngine`** (`gemini-2.5-flash` qua `google-genai`, có `rate_limit = ai_daily_limit` mặc định 500, hỗ trợ `gemini_api_key_translate` và `gemini_api_key_backup`).
2. **`EnViT5Engine`** (Local Neural Machine Translation sử dụng mô hình `VietAI/envit5-translation` tải qua `transformers`, cache trọng số module-level để không nạp lại RAM, tự động gắn tiền tố `"en: "` hoặc `"vi: "`).
3. **`DeepGoogleTranslate`** (`deep-translator`).
4. **`Googletrans`** (`googletrans`).
5. **`MyMemoryEngine`** (MyMemory API).

**Nguyên lý chuyển mạch (Failover):**
- Người dùng có thể chỉ định engine cụ thể qua `req.option["engine"]` (`select_engine_by_name`).
- Nếu không chỉ định, `TranslateEngineManager` chọn engine khả dụng đầu tiên. Khi dịch thất bại:
  - **Soft failure** (`ValueError`, kết quả rỗng, trùng văn bản gốc, vượt rate limit): gắn cờ `cooldown_until = now + 30 phút`, dừng engine đó và tự động chuyển sang engine kế tiếp.
  - **Hard failure** (lỗi mạng, lỗi parse): gắn cờ `cooldown_until = now + 60 phút` và chuyển engine.
  - Duy trì tập `tried` để tránh vòng lặp vô hạn khi toàn bộ engine đều lỗi (trả về văn bản gốc).

---

### 6.2. Pipeline Dịch Streaming NDJSON (`TranslateWorkflow` & `InputManager`)

`TranslateWorkflow` sử dụng mô hình **Producer-Consumer bất đồng bộ** với `asyncio.Queue` để giảm tối đa độ trễ cảm nhận (Time-to-First-Byte):

1. **Tiền xử lý (`InputManager`):** Chuẩn hóa Unicode NFC, loại bỏ ký tự ẩn/control chars, tách văn bản thành các câu (`split_text_to_sentences`) và chia đoạn (`Chunk`) theo `max_input_size` của từng dịch vụ (ví dụ `AnalysService` giới hạn 500, `GeminiEngine` 1000, `EnViT5Engine` 1500).
2. **Nhánh `EN -> VI`:** Kích hoạt **đồng thời** tối đa 5 tác vụ async (`_add_event` tăng `_event_count`):
   - `TypoService.sentence_spell_check()` → phát sự kiện `TYPO`
   - `StatsService.update_statistics()` → phát sự kiện `STATS`
   - `TranslateService.translate()` → phát sự kiện `TRANSLATE`
   - `AnalysService.analysis()` → phát sự kiện `ANALYSIS`
   - `VocabService.extract_and_save_vocab()` (cho từng câu) → phát sự kiện `VOCAB`
3. **Nhánh `VI -> EN` (`_process_vi_en_flow`):** Vì các bộ phân tích NLP/WSD và thống kê từ vựng hiện hoạt động trên tiếng Anh, hệ thống **dịch tiếng Việt sang tiếng Anh trước** (`TRANSLATE` stream ra ngay lập tức), lấy `translated_text`, tách lại thành các câu tiếng Anh rồi mới chạy song song `STATS`, `ANALYSIS`, và `VOCAB` (truyền thêm ngữ cảnh câu tiếng Việt gốc `vi_context`).
4. **Đóng luồng:** Mỗi tác vụ hoàn tất sẽ đẩy sentinel `None` vào hàng đợi; vòng lặp `while finished < self._event_count` đọc và stream từng dòng JSON (`application/x-ndjson`) về Client.

---

### 6.3. Phân Tích Ngữ Pháp & Cấu Trúc Câu Rule-based (`AnalysService`)

Dựa trên cây phụ thuộc cú pháp (Dependency Tree) của **SpaCy (`en_core_web_sm`)**:
- **Token Analysis:** Trích xuất `index`, `text`, `lemma`, `pos` (Universal POS), `tag` (Penn Treebank tag), `morph`, `dependency`, `head`, `entity` (NER), `is_stop`, `is_alpha`, `is_punct`.
- **Xác thực câu hợp lệ nghiêm ngặt (`extract_structure`):**
  - Kiểm tra vị ngữ chia thì (`has_verb`: loại trừ phân từ đứng một mình như `VBG`/`VBN` không có trợ động từ, hoặc động từ nguyên mẫu có `to`).
  - Loại bỏ mảnh câu phụ thuộc (có con `dep_ == "mark"` như *"Because it was raining."*).
  - Nhận diện chủ ngữ (`nsubj`, `nsubjpass`, `csubj`, `expl`), câu bị động (`auxpass` / `nsubjpass`), câu mệnh lệnh (`VB` đứng đầu hoặc sau `please/never/do/don't`), câu cảm thán (`What/How ...!`).
  - Nếu không đạt chuẩn câu hoàn chỉnh → trả về `pattern="Không xác định"`, `is_valid=False` thay vì đoán bừa.
- **Trích xuất thành phần & Nhãn câu:** Tách cụm từ bằng `_get_phrase_text` (loại bỏ dấu câu và mệnh đề phụ lồng nhau `relcl`, `advcl`, `ccomp`, `acl`, `csubj`), phân loại mẫu câu (`S-V`, `S-V-O`, `S-V-C`, `S-V-O-O`, `S-V-O-C`, `S-V-A`), nhận diện thì (`SentenceTense`), thể chủ động/bị động (`SentenceVoice`), loại câu (`SentenceFormType`), độ phức tạp (`SentenceComplexity`).

---

### 6.4. Thuật Toán Khử Nhập Nhằng Ngữ Nghĩa WSD 6 Phương Pháp (`VocabService`)

Để xác định đúng nghĩa của một từ đa nghĩa (ví dụ *"bank"* là *ngân hàng* hay *bờ sông*) dựa vào câu chứa nó, `VocabService` thực hiện pipeline sau:

1. **Lọc & Phân loại Token mục tiêu:**
   - Phát hiện **Idiom** trong `COMMON_IDIOMS` (ví dụ *"break the ice"*, *"under the weather"*) → gán nghĩa cố định.
   - Phát hiện **Thực thể tên riêng (NER)**: nhóm `PERSON`, `ORG`, `PRODUCT`, `EVENT`,... giữ nguyên bản gốc; nhóm địa danh `GPE`, `LOC`, `FAC` dịch trực tiếp; bỏ qua `DATE`, `TIME`, `MONEY`, `CARDINAL`,...
   - Lọc từ nhiễu/vô nghĩa qua `word_filter.is_valid_english_word`.
   - Từ có **0 synset** trong WordNet → dịch trực tiếp.
   - Từ có **1 synset** duy nhất → bỏ qua WSD, lấy định nghĩa/ví dụ/đồng nghĩa/trái nghĩa từ synset đó và dịch nghĩa.
2. **Chấm điểm WSD 6 phương pháp (với từ có $\ge 2$ synset):**
   Mỗi synset ứng viên được tính điểm qua tối đa 6 phương pháp (phương pháp nào có trọng số cấu hình `= 0` sẽ được bỏ qua để tiết kiệm tính toán; vector embedding được sinh bởi `EmbeddingService` dùng `all-MiniLM-L6-v2` 384 chiều, có LRU cache 256 mục theo từng câu):

   $$\text{Score}(s) = \sum_{i=1}^{6} w_i \cdot S_i(s), \quad \text{với } w_i = \frac{W_i}{\sum_{j=1}^{6} W_j}$$

   | Ký hiệu | Phương pháp | Trọng số mặc định (`.env`) | Nguyên lý tính điểm |
   | :---: | :--- | :---: | :--- |
   | **M1** | Sentence Embedding | `40.0` | Cosine similarity giữa embedding câu gốc và câu đã thay từ mục tiêu bằng từ đồng nghĩa của synset $s$ |
   | **M2** | Context Window Synonym | `30.0` | Cosine similarity giữa cửa sổ ngữ cảnh ($\pm 5$ từ) và cửa sổ ngữ cảnh đã thay từ đồng nghĩa |
   | **M3** | WordNet Lesk Overlap | `10.0` | Giao thoa từ vựng giữa gloss/examples của synset và cửa sổ ngữ cảnh/câu gốc (`0.6*jaccard + 0.4*ratio` + NLTK Lesk bonus) |
   | **M4** | Context vs Definition | `10.0` | Cosine similarity giữa embedding cửa sổ ngữ cảnh và embedding định nghĩa (`definition()`) của synset |
   | **M5** | Generated Example | `10.0` | Sinh câu ví dụ giả lập có độ dài bằng cửa sổ ngữ cảnh và tính cosine similarity embedding |
   | **M6** | Translated Similarity (Cross-lingual) | `0.0` *(tắt mặc định)* | Dịch câu thay thế sang tiếng Việt và so sánh embedding với câu dịch tiếng Việt gốc |

3. **Cơ chế Tin cậy & Rerank:**
   - Nếu điểm tổng hợp $\ge$ `wsd_trust_threshold` (mặc định `0.65`) → `is_trusted = True`.
   - Xếp hạng lại synset có cộng thưởng khớp từ loại (`POS match bonus`) để chọn synset tối ưu nhất.
4. **Dịch nghĩa & Lưu trữ 2 tầng (`SupabaseVocabRepository.save_translation_vocab_item`):**
   - **Tầng dùng chung (luôn lưu):** Lưu vào `words`, `word_forms`, `senses` (Global Knowledge Base).
   - **Tầng cá nhân (chỉ lưu khi có `user_id`):** Cập nhật `user_words`, `user_word_statistics`, `user_sense_progress`, `user_sense_notes` (kèm câu ngữ cảnh), `user_sense_stats`, `user_sense_attempts` (`activity_type='translate'`), và `user_stats`.

---

### 6.5. Hệ Thống Flashcard, Chấm Điểm Thích Ứng & Leitner SRS (`FlashcardService`, `DynamicGenerator`, `ScoringEngine`)

#### a) 4 Chế độ tạo bộ thẻ (`set_type`)
- `manual`: Người dùng/Admin tự tạo danh sách thẻ tĩnh trong `flashcard_cards`.
- `ai_gen`: Sinh thẻ tự động bằng `AIFlashcardGenerator` (Gemini Structured Output theo chủ đề, độ khó, kèm 3 phương án nhiễu distractors tiếng Việt). Có fallback pool nếu AI tắt hoặc lỗi.
- `system_dynamic`: Tạo câu hỏi động từ kho từ/senses chung toàn hệ thống.
- `user_dynamic`: Tạo câu hỏi động cá nhân hóa từ kho từ (`user_words`, `user_word_statistics`) và tiến độ SRS (`user_sense_progress`) của chính người dùng.

#### b) Kiểm soát quyền truy cập, giới hạn lượt ngày & sự kiện
- Bộ thẻ `is_public = false` chỉ cho phép `creator_id` hoặc user có mặt trong `flashcard_set_members` (tham gia qua `invite_code`).
- `daily_limit` (mặc định `5`, riêng `user_dynamic` là `0` — không giới hạn) được theo dõi trong `flashcard_daily_usage` theo cửa sổ ngày tính từ mốc `reset_time` (mặc định `07:00`). Khi ôn tập theo **Leitner Box** (`start_session_by_box`), giới hạn ngày được bỏ qua để khuyến khích ôn tập có chủ đích.
- Hỗ trợ khung giờ mở/đóng `event_start_at` và `event_end_at`.

#### c) Thuật toán Chấm điểm Thông thạo (`ScoringEngine`)
- **Khi trả lời đúng** ($\Delta \in [1, 10]$):
  $$\Delta_+ = \text{round}\left(10.0 - 9.0 \times \text{clamp}\left(\frac{\text{time\_spent}}{\text{time\_limit}}, 0, 1\right)\right)$$
  Trả lời càng nhanh điểm cộng càng gần `10`, càng sát giờ điểm cộng tiệm cận `1`.
- **Khi trả lời sai** ($\text{penalty} \in [1.0, 10.0]$):
  $$\text{length\_factor} = \text{clamp}\left(\frac{\text{len(word)}}{10.0}, 0.1, 1.0\right)$$
  $$\text{familiarity\_protection} = \frac{1.0}{1.0 + 0.15 \times (\text{encountered\_count} + 2 \times \text{translated\_count})}$$
  $$\text{penalty} = 1.0 + (0.45 \times \text{length\_factor} + 0.55 \times \text{familiarity\_protection}) \times 9.0$$
  Từ càng dài bị trừ càng nhiều; từ đã gặp và dịch nhiều lần được bảo vệ nên bị trừ ít hơn.
- **Ghi nhận tiếp xúc từ vựng (`record_english_words_exposure`):** Mọi từ tiếng Anh xuất hiện trong câu hỏi/câu trả lời đều được trích xuất, lưu vào `words`/`user_words`/`user_word_statistics` và gọi RPC `increment_sense_match` để tăng `match_count`. Nếu trả lời đúng, tăng thêm `translated_count`.

#### d) Phân cấp dạng bài tập theo Độ thông thạo (`proficiency`)
Hệ thống tự động chọn dạng bài phù hợp giữa cấu hình `allowed_task_types` của bộ thẻ và ngưỡng thông thạo hiện tại của người dùng với từ đó (`DynamicGenerator._select_task_type`, với trọng số 50% cho dạng thử thách cao nhất và 50% chia đều cho các dạng đã mở khóa để giữ sự đa dạng):

| Ngưỡng thông thạo | Dạng bài được mở khóa | Mô tả |
| :--- | :--- | :--- |
| `< 0` | `choice` | Chọn nghĩa đúng (Trắc nghiệm) |
| `>= 0` | `+ listen_choice` | Nghe phát âm tiếng Anh → chọn nghĩa |
| `>= 20` | `+ complete` | Hoàn thành ký tự khuyết của từ (ẩn 30%–50% chữ cái) |
| `>= 30` | `+ fill`, `listen_write` | Viết từ tiếng Anh theo nghĩa / Nghe và viết lại từ |
| `>= 40` | `+ listen_write_vi`, `context_def_choice` | Nghe viết nghĩa Việt / Chọn định nghĩa tiếng Anh trong câu |
| `>= 50` | `+ def_choice` | Cho định nghĩa → chọn từ tiếng Anh |
| `>= 60` | `+ def_write` | Cho định nghĩa → viết từ tiếng Anh |
| `>= 70` | `+ context_def_vi` | Cho từ trong câu → viết định nghĩa tiếng Việt |
| `>= 80` | `+ context_def_en` | Cho từ trong câu → viết định nghĩa tiếng Anh |

#### e) Chu trình Leitner Space Repetition (`repetition_loops`)
- Mặc định gồm 5 Box tương ứng chu kỳ ôn tập: **Box 1 (1 ngày)** → **Box 2 (2 ngày)** → **Box 3 (5 ngày)** → **Box 4 (8 ngày)** → **Box 5 (14 ngày)** (Admin có thể tùy chỉnh qua `/api/admin/repetition-config`).
- **Trả lời đúng:** `new_box = min(max_boxes, current_box + 1)`.
- **Trả lời sai:** Reset ngay về **Box 1** (`new_box = 1`) và tăng `wrong_count`.
- Cập nhật `next_review = now + timedelta(days=day_repetition)` trong `user_sense_progress`.
- Trong `DynamicGenerator.generate_user_dynamic_cards`, danh sách từ được ưu tiên lấy nhóm **`verified` trước `unverified`**, sau đó ưu tiên các từ nằm trong ngưỡng `[min_threshold, max_threshold]` và **đến hạn ôn tập** (`next_review <= now`), cuối cùng sắp xếp theo tiêu chí `priority` (`translated_desc`, `translated_asc`, `encounter_desc`, `encounter_asc`, `due_first`).

---

### 6.6. Trợ lý AI Từ Vựng & Phân Tích Trình Độ CEFR (`AIVocabAssistant`)

1. **AI Vocabulary Verification (`verify_user_words`):**
   - Quét các từ trong `user_word_statistics` chưa được xác thực (`unverified`), loại bỏ các từ đã biết là vô nghĩa (`no_meaning`) hoặc nhiễu rõ ràng (`_is_obvious_typo_or_noise`).
   - Gom nhóm các từ có **cùng câu ngữ cảnh** trong `user_sense_notes.context` và đóng gói thành các batch tối đa ~10.000 ký tự để tối ưu token Gemini.
   - Yêu cầu Gemini trả về Structured Output gồm: tính hợp lệ (`is_valid`), nghĩa tiếng Việt, IPA, câu ví dụ tiếng Anh, cấp độ CEFR. Từ hợp lệ được cập nhật `is_validated = True`, `validation_status = 'verified'`; từ rác bị đánh dấu `'no_meaning'`.
2. **AI Proficiency Analysis (`analyze_user_proficiency`):**
   - Thu thập toàn diện 3 nguồn dữ liệu: tần suất từ (`user_word_statistics`), phân bố Leitner Box & số lần sai (`user_sense_progress`), độ chính xác & lỗi sai chi tiết trong 10 phiên gần nhất (`flashcard_sessions`).
   - Thực hiện phân cụm từ vựng theo lĩnh vực (`_cluster_words_by_domain`) trước khi gửi lên Gemini.
   - Gemini đánh giá và trả về báo cáo: trình độ CEFR (`A1`–`C2`), ước lượng vốn từ (`estimated_vocab_size`, `active_vocab_size`, `passive_vocab_size`), phân rã theo cấp độ, điểm mạnh, điểm yếu, mẫu lỗi sai, khuyến nghị học tập và chủ đề gợi ý. Kết quả được lưu cache vào `user_vocab_analysis`.

---

### 6.7. Phân Quyền RBAC, Đồng Bộ Offline & Chrome Extension

- **RBAC (`backend/src/middleware/auth.py`):** Hệ thống hỗ trợ 4 vai trò `ADMIN`, `MANAGER`, `CREATOR`, `USER`. Thứ tự phân giải quyền trong `get_user_roles()`:
  1. Truy vấn bảng `profiles` join `user_roles`.
  2. Kiểm tra `app_metadata` / `user_metadata` của Supabase Auth.
  3. Đối chiếu `settings.admin_emails` (nếu khớp, tự động gán và đồng bộ role `ADMIN` vào DB).
  4. Mặc định gán `USER`.
- **Đồng bộ Offline (Frontend):** Khi người dùng luyện tập lúc chưa đăng nhập, tiến độ được lưu tạm vào `localProficiency` (`SettingsContext`). Ngay khi đăng nhập (`App.jsx`), Frontend tự động gọi `syncLocalData` đẩy dữ liệu lên backend qua `POST /flashcards/sync-progress`.
- **Chrome Extension (`extension/`):**
  - `content.js` gắn UI tooltip vào **Shadow DOM** để cô lập hoàn toàn CSS khỏi trang web chủ.
  - `background.js` quản lý xác thực độc lập (refresh token tự động mỗi 55 phút qua `chrome.alarms`), cache LRU 50 bản dịch gần nhất, gộp request trùng (`inFlightRequests`), blacklist tên miền (theo phiên hoặc vĩnh viễn), và bộ hẹn giờ `entertainment_popup` để nhắc người dùng làm bài Flashcard mini ngay trên trình duyệt.

---

## 7. Danh Mục API Chính (Endpoint Summary)

| Nhóm API | Prefix | Các Endpoint tiêu biểu | Chức năng |
| :--- | :--- | :--- | :--- |
| **Auth** | `/auth`, `/api/v1/auth` | `POST /callback`, `POST /refresh`, `POST /logout`, `GET /me` | Xác thực Google OAuth, làm mới token qua HttpOnly cookie, lấy thông tin user & roles |
| **Translate** | `/api/v1/translate` | `POST /simple`, `POST /stream`, `POST /` | Dịch nhanh, dịch streaming NDJSON (kèm typo, stats, analysis, vocab), và JSON chuẩn cho OpenAPI |
| **User & Vocab** | `/user`, `/api/user`, `/api/v1/user` | `GET/PUT /profile`, `POST /avatar`, `GET/POST/PUT/DELETE /words`, `POST /words/{w}/mark-invalid`, `GET /words/{w}/details`, `POST /words/{w}/enrich`, `POST /words/add-ipa`, `POST /words/ai-verify`, `POST /words/delete-by-option`, `GET/POST /profile/ai-analysis` | Quản lý hồ sơ, CRUD kho từ cá nhân, làm giàu WordNet/IPA, AI xác thực từ, xóa hàng loạt, phân tích CEFR |
| **Flashcard** | `/flashcards`, `/api/v1/flashcards` | `POST /initialize`, `GET/PUT /repetition-config`, `GET /user-leitner-stats`, `GET/POST /`, `GET/PUT/DELETE /{set_id}`, `POST /join-private`, `GET /{set_id}/usage`, `POST /{set_id}/start`, `POST /{set_id}/start-box/{box}`, `POST /{set_id}/start-guest`, `POST /submit-answer`, `POST /session-completed`, `POST /sync-progress`, `POST /generate-ai`, `POST /mark-invalid` | Khởi tạo/quản lý bộ thẻ, tham gia private, bắt đầu phiên (thường/box/guest), chấm điểm SRS, đồng bộ offline, AI tạo thẻ |
| **Admin** | `/api/admin` | `GET /users`, `GET /users/roles`, `PATCH /users/{id}/role`, `GET/PUT /repetition-config`, `POST /flashcards/sessions/cleanup`, `POST /dictionary/cleanup` | Quản lý người dùng & phân quyền, cấu hình Leitner Box toàn hệ thống, bảo trì hệ thống |
| **Health** | `/health` | `GET /health` | Kiểm tra trạng thái hoạt động của Backend API |

