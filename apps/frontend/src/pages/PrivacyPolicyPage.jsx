import { useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import {
  Clock3,
  Database,
  Eye,
  LockKeyhole,
  ShieldCheck,
  Languages,
} from "lucide-react";

import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";

const content = {
  vi: {
    pageTitle: "Chính sách quyền riêng tư - DeepTranslate",
    description:
      "Thông tin về dữ liệu DeepTranslate thu thập, cách sử dụng, lưu trữ và bảo vệ thông tin cá nhân của người dùng.",

    badge: "DeepTranslate",
    title: "Chính sách quyền riêng tư",
    subtitle:
      "Chúng tôi tôn trọng quyền riêng tư của bạn. Chính sách này giải thích những thông tin được xử lý khi bạn sử dụng website và extension DeepTranslate, cách chúng tôi sử dụng và bảo vệ dữ liệu đó.",
    updated: "Cập nhật lần cuối: 02/12/2026",

    backHome: "Quay lại DeepTranslate",
    switchLanguage: "English",

    sections: [
      {
        title: "Thông tin chúng tôi xử lý",
        icon: Database,
        content: (
          <>
            <p>
              Tùy thuộc vào tính năng bạn sử dụng, DeepTranslate có thể xử lý
              các nhóm thông tin sau:
            </p>

            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Thông tin tài khoản:</strong> Email, tên hiển thị, ảnh
                đại diện và mã định danh tài khoản được nhận thông qua quá trình
                đăng nhập bằng Google.
              </li>

              <li>
                <strong>Nội dung bạn gửi:</strong> Văn bản được gửi để dịch,
                kiểm tra chính tả hoặc phân tích ngữ pháp. Nội dung này được xử
                lý để cung cấp kết quả tương ứng với yêu cầu của bạn.
              </li>

              <li>
                <strong>Dữ liệu từ vựng:</strong> Các từ được nhận diện hoặc lưu
                lại trong quá trình dịch, bao gồm từ vựng, nghĩa, bản dịch, câu
                ngữ cảnh và ghi chú do bạn thêm. Những dữ liệu này được sử dụng
                để xây dựng kho từ vựng cá nhân.
              </li>

              <li>
                <strong>Dữ liệu học tập:</strong> Số lần gặp từ, kết quả trả lời
                Flashcard, trạng thái ghi nhớ, mức độ thành thạo và lịch ôn tập.
              </li>

              <li>
                <strong>Dữ liệu kỹ thuật:</strong> Địa chỉ IP có thể được máy
                chủ tiếp nhận nhằm giới hạn tần suất yêu cầu, phát hiện lạm dụng
                và bảo vệ dịch vụ.
              </li>

              <li>
                <strong>Cài đặt và dữ liệu trên thiết bị:</strong> Tùy chọn
                dịch, giọng đọc, chế độ hiển thị, tiến độ học chưa đồng bộ, bộ
                nhớ đệm và thông tin xác thực cần thiết để Extension hoạt động.
              </li>
            </ul>
          </>
        ),
      },

      {
        title: "Cách sử dụng thông tin",
        icon: Eye,
        content: (
          <>
            <p>DeepTranslate sử dụng thông tin để:</p>

            <ul className="list-disc space-y-2 pl-5">
              <li>
                Cung cấp chức năng dịch thuật, tra cứu từ vựng, kiểm tra chính
                tả và phân tích ngữ pháp.
              </li>

              <li>
                Lưu trữ và đồng bộ từ vựng, ghi chú cá nhân giữa Website và
                Extension.
              </li>

              <li>
                Cung cấp Flashcard và các tính năng ôn tập từ vựng dựa trên dữ
                liệu học tập.
              </li>

              <li>
                Xác thực tài khoản, duy trì phiên đăng nhập và bảo vệ hệ thống.
              </li>

              <li>
                Tạo thống kê học tập và hỗ trợ cá nhân hóa quá trình học từ
                vựng.
              </li>
            </ul>

            <p>
              Văn bản bạn gửi được chuyển đến máy chủ DeepTranslate để xử lý.
              Tùy thuộc vào chức năng, hệ thống có thể sử dụng các nhà cung cấp
              dịch thuật hoặc AI được tích hợp, bao gồm Gemini khi cấu hình đó
              được sử dụng.
            </p>

            <p>
              Nội dung câu có thể được lưu làm ngữ cảnh từ vựng khi tính năng
              tương ứng được bật. Dữ liệu thống kê học tập chủ yếu bao gồm các
              từ vựng và thông tin tiến độ, không đồng nghĩa với việc lưu trữ
              toàn bộ lịch sử văn bản dịch.
            </p>
          </>
        ),
      },

      {
        title: "Extension trên trình duyệt",
        icon: ShieldCheck,
        content: (
          <>
            <p>
              Extension DeepTranslate được thiết kế để hỗ trợ dịch thuật và học
              từ vựng ngay trên trình duyệt. Extension chỉ xử lý những dữ liệu
              cần thiết để cung cấp các chức năng mà bạn sử dụng.
            </p>

            <p>
              <strong>1. Văn bản được chọn:</strong> Khi bạn chọn văn bản trên
              một trang web, Extension có thể xử lý tối đa 100 ký tự để nhận
              diện nhanh. Khi bạn chủ động yêu cầu dịch, đoạn văn bản được chọn
              sẽ được gửi đến máy chủ DeepTranslate để xử lý và trả về kết quả.
            </p>

            <p>
              <strong>2. Dữ liệu từ vựng:</strong> Các từ vựng được nhận diện
              hoặc lưu lại trong quá trình dịch có thể được lưu trữ cùng nghĩa,
              bản dịch và câu ngữ cảnh nhằm phục vụ tra cứu, quản lý từ vựng và
              ôn tập cá nhân.
            </p>

            <p>
              <strong>3. Thông tin đăng nhập Google:</strong> Khi bạn đăng nhập
              bằng Google, Extension sử dụng cơ chế xác thực để nhận thông tin
              tài khoản cần thiết như email, tên hiển thị, ảnh đại diện và mã
              định danh tài khoản. Những thông tin này được sử dụng để xác thực
              và liên kết dữ liệu với tài khoản DeepTranslate.
            </p>

            <p>
              <strong>4. Dữ liệu lưu trữ cục bộ:</strong> Một số thông tin như
              cài đặt, tùy chọn sử dụng, bộ nhớ đệm và token xác thực được lưu
              trong bộ nhớ cục bộ của Chrome để duy trì hoạt động của Extension.
            </p>

            <p>
              <strong>Cam kết về quyền riêng tư:</strong> DeepTranslate không
              thu thập lịch sử duyệt web, không theo dõi các website bạn truy
              cập và không thu thập toàn bộ nội dung trang web. Extension không
              gửi thông tin trang web lên máy chủ nhằm mục đích theo dõi hoạt
              động duyệt web. Việc xử lý nội dung chỉ diễn ra khi bạn sử dụng
              các chức năng liên quan.
            </p>

            <p>
              Các quyền truy cập của Extension được sử dụng cho những mục đích
              kỹ thuật cụ thể như lưu trữ dữ liệu, xác thực tài khoản, tương tác
              với tab hiện tại, hiển thị Side Panel và quản lý các tác vụ định
              kỳ. Quyền truy cập trình duyệt không đồng nghĩa với việc thu thập
              hoặc theo dõi lịch sử duyệt web.
            </p>

            <p>
              Quyền <code>alarms</code> được sử dụng để lên lịch làm mới token
              xác thực định kỳ (mỗi 55 phút), không nhằm theo dõi hoạt động
              duyệt web.
            </p>
          </>
        ),
      },

      {
        title: "Lưu trữ, chia sẻ và bảo vệ thông tin",
        icon: LockKeyhole,
        content: (
          <>
            <p>
              DeepTranslate lưu trữ dữ liệu cần thiết để cung cấp các chức năng
              dịch thuật, quản lý từ vựng và cá nhân hóa quá trình học tập.
            </p>

            <p>
              Thông tin tài khoản, từ vựng và tiến độ học tập có thể được lưu
              trên máy chủ để đồng bộ giữa các thiết bị. Trong khi đó, cài đặt,
              token xác thực và một số dữ liệu tạm thời được lưu trực tiếp trên
              thiết bị của bạn.
            </p>

            <p>
              Dữ liệu có thể được xử lý bởi các nhà cung cấp dịch vụ cần thiết
              cho hoạt động của DeepTranslate, bao gồm:
            </p>

            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Google:</strong> Hỗ trợ xác thực và đăng nhập tài khoản.
              </li>

              <li>
                <strong>Supabase:</strong> Hỗ trợ xác thực và lưu trữ dữ liệu.
              </li>

              <li>
                <strong>Nhà cung cấp dịch thuật và AI:</strong> Xử lý nội dung
                văn bản khi bạn sử dụng các chức năng tương ứng.
              </li>
            </ul>

            <p>Chúng tôi không bán thông tin cá nhân của bạn cho bên thứ ba.</p>

            <p>
              DeepTranslate áp dụng các biện pháp bảo vệ phù hợp nhằm hạn chế
              truy cập trái phép, mất mát hoặc sử dụng sai mục đích dữ liệu. Tuy
              nhiên, không có phương thức truyền tải hoặc lưu trữ dữ liệu nào
              trên Internet có thể bảo đảm an toàn tuyệt đối.
            </p>

            <p>
              Các nhà cung cấp dịch vụ bên thứ ba có thể áp dụng chính sách bảo
              mật và lưu trữ dữ liệu riêng đối với thông tin được xử lý thông
              qua dịch vụ của họ.
            </p>
          </>
        ),
      },

      {
        title: "Lựa chọn và quyền của bạn",
        icon: Clock3,
        content: (
          <>
            <p>
              Bạn có quyền kiểm soát một số thông tin và dữ liệu được xử lý
              trong quá trình sử dụng DeepTranslate.
            </p>

            <ul className="list-disc space-y-2 pl-5">
              <li>
                Bạn có thể tắt các tính năng phân tích hoặc lưu từ vựng trong
                phần cài đặt Extension nếu không muốn sử dụng những chức năng
                này.
              </li>

              <li>
                Bạn có thể sử dụng các chức năng công khai mà không cần đăng
                nhập tài khoản, nếu chức năng đó không yêu cầu xác thực.
              </li>

              <li>
                Bạn có thể quản lý và xóa từ vựng đã lưu, ghi chú cá nhân và dữ
                liệu học tập thông qua các chức năng tương ứng trên
                DeepTranslate.
              </li>

              <li>
                Bạn có thể yêu cầu xóa tài khoản và dữ liệu liên quan trên hệ
                thống. Một số dữ liệu tạm thời hoặc bản sao lưu có thể được giữ
                lại trong khoảng thời gian cần thiết cho mục đích vận hành và
                bảo mật.
              </li>

              <li>
                Bạn có thể xóa dữ liệu Extension bằng cách gỡ Extension hoặc xóa
                dữ liệu của Extension trong cài đặt Chrome. Tuy nhiên, thao tác
                này không tự động xóa dữ liệu đã được đồng bộ lên máy chủ
                DeepTranslate.
              </li>
            </ul>

            <p>
              Nếu có câu hỏi hoặc yêu cầu hỗ trợ liên quan đến dữ liệu cá nhân,
              vui lòng liên hệ DeepTranslate thông qua kênh hỗ trợ chính thức.
            </p>
          </>
        ),
      },
    ],
  },

  en: {
    pageTitle: "Privacy Policy - DeepTranslate",
    description:
      "Learn how DeepTranslate collects, uses, stores, and protects your personal information.",

    badge: "DeepTranslate",
    title: "Privacy Policy",
    subtitle:
      "We respect your privacy. This policy explains what information is processed when you use the DeepTranslate website and browser extension, how it is used, and how your data is protected.",
    updated: "Last updated: December 2, 2026",

    backHome: "Back to DeepTranslate",
    switchLanguage: "Tiếng Việt",

    sections: [
      {
        title: "Information We Process",
        icon: Database,
        content: (
          <>
            <p>
              Depending on the features you use, DeepTranslate may process the
              following categories of information:
            </p>

            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Account information:</strong> Email address, display
                name, profile picture, and account identifier obtained through
                Google sign-in.
              </li>

              <li>
                <strong>Content you submit:</strong> Text submitted for
                translation, spell checking, or grammar analysis. This content
                is processed to provide the requested results.
              </li>

              <li>
                <strong>Vocabulary data:</strong> Words identified or saved
                during translation, including vocabulary, meanings,
                translations, contextual sentences, and notes you add. This
                information is used to build your personal vocabulary
                collection.
              </li>

              <li>
                <strong>Learning data:</strong> Word encounter counts, Flashcard
                answers, memorization status, proficiency levels, and review
                schedules.
              </li>

              <li>
                <strong>Technical data:</strong> Your IP address may be received
                by our servers to enforce rate limits, detect abuse, and protect
                the service.
              </li>

              <li>
                <strong>Device settings and local data:</strong> Translation
                preferences, voice settings, display preferences, unsynchronized
                learning progress, cached data, and authentication information
                required for the extension to function.
              </li>
            </ul>
          </>
        ),
      },

      {
        title: "How We Use Your Information",
        icon: Eye,
        content: (
          <>
            <p>DeepTranslate uses information to:</p>

            <ul className="list-disc space-y-2 pl-5">
              <li>
                Provide translation, vocabulary lookup, spell checking, and
                grammar analysis features.
              </li>

              <li>
                Store and synchronize vocabulary and personal notes between the
                website and browser extension.
              </li>

              <li>
                Provide Flashcards and vocabulary review features based on your
                learning data.
              </li>

              <li>
                Authenticate accounts, maintain login sessions, and protect the
                system.
              </li>

              <li>
                Generate learning statistics and support personalized vocabulary
                learning.
              </li>
            </ul>

            <p>
              Text you submit is sent to DeepTranslate servers for processing.
              Depending on the feature, the system may use integrated
              translation or AI providers, including Gemini when that
              configuration is enabled.
            </p>

            <p>
              Sentence content may be stored as vocabulary context when the
              relevant feature is enabled. Learning statistics primarily consist
              of vocabulary items and progress information. This does not mean
              that the entire history of translated text is stored.
            </p>
          </>
        ),
      },

      {
        title: "Browser Extension",
        icon: ShieldCheck,
        content: (
          <>
            <p>
              The DeepTranslate browser extension is designed to support
              translation and vocabulary learning directly in your browser. It
              only processes the data necessary to provide the features you use.
            </p>

            <p>
              <strong>1. Selected text:</strong> When you select text on a
              webpage, the extension may process up to 100 characters for quick
              recognition. When you explicitly request a translation, the
              selected text is sent to DeepTranslate servers for processing and
              translation.
            </p>

            <p>
              <strong>2. Vocabulary data:</strong> Words identified or saved
              during translation may be stored together with their meanings,
              translations, and contextual sentences to support vocabulary
              lookup, personal vocabulary management, and review.
            </p>

            <p>
              <strong>3. Google sign-in information:</strong> When you sign in
              with Google, the extension uses Google's authentication mechanism
              to obtain necessary account information, such as your email
              address, display name, profile picture, and account identifier.
              This information is used to authenticate you and associate your
              data with your DeepTranslate account.
            </p>

            <p>
              <strong>4. Local storage:</strong> Certain information, including
              settings, user preferences, cached data, and authentication
              tokens, is stored locally in Chrome to maintain the extension's
              functionality.
            </p>

            <p>
              <strong>Privacy commitment:</strong> DeepTranslate does not
              collect your browsing history, track the websites you visit, or
              collect entire webpage contents. The extension does not send
              website information to our servers for browsing activity tracking.
              Content is processed only when you use the relevant features.
            </p>

            <p>
              The extension's permissions are used for specific technical
              purposes, such as data storage, account authentication,
              interaction with the current browser tab, displaying the Side
              Panel, and managing scheduled tasks. Browser permissions do not
              mean that your browsing history is collected or tracked.
            </p>

            <p>
              The <code>alarms</code> permission is used to schedule periodic
              authentication token refreshes (every 55 minutes). It is not used
              to monitor your browsing activity.
            </p>
          </>
        ),
      },

      {
        title: "Data Storage, Sharing, and Security",
        icon: LockKeyhole,
        content: (
          <>
            <p>
              DeepTranslate stores the information necessary to provide
              translation, vocabulary management, and personalized learning
              features.
            </p>

            <p>
              Account information, vocabulary, and learning progress may be
              stored on our servers to synchronize data across devices.
              Meanwhile, settings, authentication tokens, and certain temporary
              data are stored locally on your device.
            </p>

            <p>
              Data may be processed by third-party service providers necessary
              for DeepTranslate to operate, including:
            </p>

            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Google:</strong> Account authentication and sign-in
                services.
              </li>

              <li>
                <strong>Supabase:</strong> Authentication and data storage
                services.
              </li>

              <li>
                <strong>Translation and AI providers:</strong> Processing text
                content when you use the corresponding features.
              </li>
            </ul>

            <p>We do not sell your personal information to third parties.</p>

            <p>
              DeepTranslate applies appropriate security measures to help
              prevent unauthorized access, data loss, and misuse. However, no
              method of data transmission or storage over the Internet can
              guarantee absolute security.
            </p>

            <p>
              Third-party service providers may apply their own privacy and data
              retention policies to information processed through their
              services.
            </p>
          </>
        ),
      },

      {
        title: "Your Choices and Rights",
        icon: Clock3,
        content: (
          <>
            <p>
              You have control over certain information and data processed while
              using DeepTranslate.
            </p>

            <ul className="list-disc space-y-2 pl-5">
              <li>
                You can disable analysis or vocabulary-saving features in the
                extension settings if you do not wish to use these features.
              </li>

              <li>
                You can use publicly available features without signing in,
                provided that those features do not require authentication.
              </li>

              <li>
                You can manage and delete saved vocabulary, personal notes, and
                learning data through the corresponding features on
                DeepTranslate.
              </li>

              <li>
                You can request the deletion of your account and associated data
                from our system. Certain temporary data or backups may be
                retained for the period necessary for operational and security
                purposes.
              </li>

              <li>
                You can remove extension data by uninstalling the extension or
                clearing its data through Chrome settings. However, this does
                not automatically delete data already synchronized with
                DeepTranslate servers.
              </li>
            </ul>

            <p>
              If you have questions or requests regarding your personal data,
              please contact DeepTranslate through our official support channel.
            </p>
          </>
        ),
      },
    ],
  },
};

export default function PrivacyPolicyPage() {
  const [language, setLanguage] = useState("vi");

  const current = content[language];

  return (
    <div className="mx-auto flex min-h-screen max-w-7xl flex-col p-5 font-sans md:p-8">
      <Helmet>
        <title>{current.pageTitle}</title>

        <meta name="description" content={current.description} />

        <link rel="canonical" href="https://deeptranslate.org/privacy-policy" />

        <html lang={language} />
      </Helmet>

      <Header />

      <main className="mx-auto w-full max-w-4xl flex-1 py-8 md:py-12">
        {/* Hero */}
        <div className="relative mb-8 overflow-hidden rounded-[2rem] bg-gradient-to-br from-blue-700 to-indigo-800 p-7 text-white shadow-xl shadow-blue-200/50 md:p-10">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-start">
            <div>
              <p className="mb-3 text-xs font-black uppercase tracking-[0.2em] text-blue-200">
                {current.badge}
              </p>

              <h1 className="mb-4 text-3xl font-black tracking-tight md:text-4xl">
                {current.title}
              </h1>

              <p className="max-w-2xl leading-relaxed text-blue-100">
                {current.subtitle}
              </p>

              <p className="mb-0 mt-5 text-sm text-blue-200">
                {current.updated}
              </p>
            </div>

            {/* Language Switch */}
            <button
              type="button"
              onClick={() =>
                setLanguage((prev) => (prev === "vi" ? "en" : "vi"))
              }
              className="flex shrink-0 items-center justify-center gap-2 self-start rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/20"
              aria-label="Switch language"
            >
              <Languages className="h-4 w-4" />
              {current.switchLanguage}
            </button>
          </div>
        </div>

        {/* Policy Sections */}
        <div className="space-y-5">
          {current.sections.map(({ title, icon: Icon, content }, index) => (
            <section
              key={`${language}-${title}`}
              className="rounded-3xl border border-slate-100 bg-white p-6 shadow-sm md:p-8"
            >
              <div className="mb-5 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>

                <h2 className="m-0 text-xl font-black text-slate-900">
                  {index + 1}. {title}
                </h2>
              </div>

              <div
                className="
                    space-y-4 leading-relaxed text-slate-600
                    [&_p]:m-0
                    [&_strong]:text-slate-800
                    [&_code]:rounded
                    [&_code]:bg-slate-100
                    [&_code]:px-1.5
                    [&_code]:py-0.5
                    [&_code]:font-mono
                    [&_code]:text-sm
                    [&_code]:text-blue-700
                  "
              >
                {content}
              </div>
            </section>
          ))}
        </div>

        {/* Back Home */}
        <p className="mt-8 text-center text-sm text-slate-500">
          <Link
            to="/"
            className="font-bold text-blue-600 no-underline hover:text-blue-800"
          >
            {current.backHome}
          </Link>
        </p>
      </main>

      <Footer />
    </div>
  );
}
