/**
 * In-memory API stub middleware for Vite dev/preview server.
 * Replaces the external Python FastAPI backend when running standalone in AI Studio.
 */

const SAMPLE_SETS = [
  {
    id: "essential-academic-vocab",
    title: "Essential Academic Vocabulary",
    description:
      "Core English academic words frequently appearing in reading comprehension and essays.",
    is_public: true,
    is_dynamic: false,
    set_type: "default_seed",
    card_count: 5,
    settings: {
      daily_limit: 0,
      total_cards: 5,
      per_card_timer: 15,
      time_limit_mode: "per_card",
    },
    cards: [
      {
        id: "card-1",
        word: "analyze",
        meaning: "phân tích",
        ipa: "/ˈæn.ə.laɪz/",
        definition_en: "To examine something methodically and in detail.",
        definition_vi: "Xem xét, phân tích một cách có hệ thống và chi tiết.",
        example: "Researchers analyze the data carefully.",
        timer: 15,
        selected_task_type: "choice",
        tasks: {
          choice: {
            enabled: true,
            options: [
              { text: "phân tích", is_correct: true },
              { text: "tổng hợp", is_correct: false },
              { text: "phỏng đoán", is_correct: false },
              { text: "bỏ qua", is_correct: false },
            ],
          },
          fill: { enabled: true, answers: ["analyze", "analyse"] },
        },
      },
      {
        id: "card-2",
        word: "coherent",
        meaning: "mạch lạc, chặt chẽ",
        ipa: "/koʊˈhɪr.ənt/",
        definition_en: "Logical and consistent; easy to understand.",
        definition_vi: "Hợp lý, nhất quán và dễ hiểu.",
        example: "She presented a coherent argument.",
        timer: 15,
        selected_task_type: "choice",
        tasks: {
          choice: {
            enabled: true,
            options: [
              { text: "mạch lạc, chặt chẽ", is_correct: true },
              { text: "mơ hồ", is_correct: false },
              { text: "ngẫu nhiên", is_correct: false },
              { text: "phức tạp", is_correct: false },
            ],
          },
          fill: { enabled: true, answers: ["coherent"] },
        },
      },
      {
        id: "card-3",
        word: "demonstrate",
        meaning: "chứng minh, minh họa",
        ipa: "/ˈdem.ən.streɪt/",
        definition_en: "To clearly show the existence or truth of something.",
        definition_vi: "Thể hiện rõ ràng hoặc chứng minh điều gì đó.",
        example: "These results demonstrate the effectiveness of the method.",
        timer: 15,
        selected_task_type: "fill",
        tasks: {
          choice: {
            enabled: true,
            options: [
              { text: "chứng minh, minh họa", is_correct: true },
              { text: "che giấu", is_correct: false },
              { text: "trì hoãn", is_correct: false },
              { text: "từ chối", is_correct: false },
            ],
          },
          fill: { enabled: true, answers: ["demonstrate"] },
        },
      },
      {
        id: "card-4",
        word: "significant",
        meaning: "đáng kể, quan trọng",
        ipa: "/sɪɡˈnɪf.ɪ.kənt/",
        definition_en: "Sufficiently great or important to be worthy of attention.",
        definition_vi: "Đủ lớn hoặc quan trọng để đáng chú ý.",
        example: "There was a significant improvement in test scores.",
        timer: 15,
        selected_task_type: "choice",
        tasks: {
          choice: {
            enabled: true,
            options: [
              { text: "đáng kể, quan trọng", is_correct: true },
              { text: "không đáng kể", is_correct: false },
              { text: "tạm thời", is_correct: false },
              { text: "tương tự", is_correct: false },
            ],
          },
          fill: { enabled: true, answers: ["significant"] },
        },
      },
      {
        id: "card-5",
        word: "context",
        meaning: "ngữ cảnh, bối cảnh",
        ipa: "/ˈkɑːn.tekst/",
        definition_en: "The circumstances that form the setting for an event or statement.",
        definition_vi: "Hoàn cảnh tạo nên bối cảnh cho một sự kiện hoặc lời nói.",
        example: "You should understand the word in context.",
        timer: 15,
        selected_task_type: "choice",
        tasks: {
          choice: {
            enabled: true,
            options: [
              { text: "ngữ cảnh, bối cảnh", is_correct: true },
              { text: "kết luận", is_correct: false },
              { text: "nguyên nhân", is_correct: false },
              { text: "định nghĩa", is_correct: false },
            ],
          },
          fill: { enabled: true, answers: ["context"] },
        },
      },
    ],
  },
  {
    id: "daily-communication",
    title: "Daily Communication Phrases",
    description:
      "Practical everyday English vocabulary for smooth conversations at work and study.",
    is_public: true,
    is_dynamic: false,
    set_type: "default_seed",
    card_count: 4,
    settings: {
      daily_limit: 0,
      total_cards: 4,
      per_card_timer: 15,
      time_limit_mode: "per_card",
    },
    cards: [
      {
        id: "dc-1",
        word: "collaborate",
        meaning: "hợp tác",
        ipa: "/kəˈlæb.ə.reɪt/",
        definition_en: "To work jointly on an activity or project.",
        definition_vi: "Cùng làm việc chung trong một hoạt động hoặc dự án.",
        example: "Teams collaborate across different time zones.",
        timer: 15,
        selected_task_type: "choice",
        tasks: {
          choice: {
            enabled: true,
            options: [
              { text: "hợp tác", is_correct: true },
              { text: "cạnh tranh", is_correct: false },
              { text: "tách biệt", is_correct: false },
              { text: "phản đối", is_correct: false },
            ],
          },
          fill: { enabled: true, answers: ["collaborate"] },
        },
      },
      {
        id: "dc-2",
        word: "clarify",
        meaning: "làm rõ",
        ipa: "/ˈkler.ə.faɪ/",
        definition_en: "To make a statement or situation less confused.",
        definition_vi: "Làm cho một phát biểu hoặc tình huống trở nên rõ ràng hơn.",
        example: "Could you clarify that point?",
        timer: 15,
        selected_task_type: "choice",
        tasks: {
          choice: {
            enabled: true,
            options: [
              { text: "làm rõ", is_correct: true },
              { text: "làm rối", is_correct: false },
              { text: "phóng đại", is_correct: false },
              { text: "tóm tắt", is_correct: false },
            ],
          },
          fill: { enabled: true, answers: ["clarify"] },
        },
      },
      {
        id: "dc-3",
        word: "efficient",
        meaning: "hiệu quả",
        ipa: "/ɪˈfɪʃ.ənt/",
        definition_en: "Achieving maximum productivity with minimum wasted effort.",
        definition_vi: "Đạt năng suất tối đa với ít lãng phí công sức nhất.",
        example: "We need a more efficient workflow.",
        timer: 15,
        selected_task_type: "choice",
        tasks: {
          choice: {
            enabled: true,
            options: [
              { text: "hiệu quả", is_correct: true },
              { text: "chậm chạp", is_correct: false },
              { text: "tốn kém", is_correct: false },
              { text: "bất tiện", is_correct: false },
            ],
          },
          fill: { enabled: true, answers: ["efficient"] },
        },
      },
      {
        id: "dc-4",
        word: "priority",
        meaning: "sự ưu tiên",
        ipa: "/praɪˈɔːr.ə.t̬i/",
        definition_en: "Something that is regarded as more important than another.",
        definition_vi: "Điều được coi là quan trọng hơn những việc khác.",
        example: "Safety is our top priority.",
        timer: 15,
        selected_task_type: "choice",
        tasks: {
          choice: {
            enabled: true,
            options: [
              { text: "sự ưu tiên", is_correct: true },
              { text: "sự trì hoãn", is_correct: false },
              { text: "sự lựa chọn", is_correct: false },
              { text: "kế hoạch", is_correct: false },
            ],
          },
          fill: { enabled: true, answers: ["priority"] },
        },
      },
    ],
  },
];

const PRONOUNS = new Set(["i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us", "them", "my", "your", "his", "its", "our", "their", "this", "that", "these", "those"]);
const ARTICLES = new Set(["a", "an", "the"]);
const PREPOSITIONS = new Set(["in", "on", "at", "to", "for", "with", "by", "from", "of", "about", "under", "over", "through", "between", "into", "during", "before", "after"]);
const AUX_VERBS = new Set(["am", "is", "are", "was", "were", "be", "been", "being", "do", "does", "did", "have", "has", "had", "will", "would", "can", "could", "should", "may", "might", "must"]);
const COMMON_VERBS = new Set(["go", "goes", "went", "make", "makes", "made", "learn", "learns", "learned", "study", "studies", "studied", "read", "reads", "write", "writes", "wrote", "speak", "speaks", "spoke", "love", "loves", "like", "likes", "want", "wants", "need", "needs", "work", "works", "worked", "run", "runs", "ran", "see", "sees", "saw", "think", "thinks", "thought", "analyze", "understand", "help", "helps", "translate", "translates"]);

function guessPos(word) {
  const lower = word.toLowerCase();
  if (/^[.,!?;:"'()]+$/.test(word)) return "PUNCT";
  if (ARTICLES.has(lower)) return "DET";
  if (PRONOUNS.has(lower)) return "PRON";
  if (PREPOSITIONS.has(lower)) return "ADP";
  if (AUX_VERBS.has(lower)) return "AUX";
  if (COMMON_VERBS.has(lower) || lower.endsWith("ing") || lower.endsWith("ed")) return "VERB";
  if (lower.endsWith("ly")) return "ADV";
  if (lower.endsWith("ful") || lower.endsWith("ous") || lower.endsWith("ive") || lower.endsWith("able") || lower.endsWith("ant") || lower.endsWith("ent")) return "ADJ";
  return "NOUN";
}

async function translateViaGoogle(text, sl, tl) {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error("Translate HTTP error");
    const json = await res.json();
    if (Array.isArray(json?.[0])) {
      return json[0].map((seg) => seg?.[0] || "").join("");
    }
  } catch {
    // Fallback if offline
  }
  return tl === "en" ? `[EN] ${text}` : `[VI] ${text}`;
}

function tokenizeEnglish(sentence) {
  const matches = sentence.match(/[A-Za-z0-9'-]+|[.,!?;:]/g) || [];
  return matches.map((tok) => ({
    text: tok,
    pos: guessPos(tok),
    lemma: tok.toLowerCase(),
    dictionary_form: tok.toLowerCase(),
  }));
}

function analyzeSentence(enText) {
  const tokens = tokenizeEnglish(enText);
  const words = tokens.filter((t) => t.pos !== "PUNCT");
  const lowerWords = words.map((w) => w.text.toLowerCase());
  const isQuestion = enText.trim().endsWith("?");
  const isPast = lowerWords.some((w) => ["was", "were", "did", "had"].includes(w) || w.endsWith("ed"));
  const isFuture = lowerWords.includes("will");
  const tense = isFuture ? "Future Simple" : isPast ? "Past Simple" : "Present Simple";

  const verbIdx = words.findIndex((w) => w.pos === "VERB" || w.pos === "AUX");
  const subject = verbIdx > 0 ? words.slice(0, verbIdx).map((w) => w.text).join(" ") : words[0]?.text || "";
  const verb = verbIdx >= 0 ? words[verbIdx].text : "";
  const object = verbIdx >= 0 ? words.slice(verbIdx + 1).map((w) => w.text).join(" ") : "";

  return {
    tokens,
    sentence_info: {
      tense,
      complexity: words.length > 10 ? "Complex" : "Simple",
      voice: "Active",
      form_type: isQuestion ? "Interrogative" : "Declarative",
      rule_explanation: `Câu được nhận diện ở thì ${tense} dựa trên cấu trúc động từ trong câu.`,
    },
    structure: {
      is_valid: words.length >= 2 && Boolean(verb),
      pattern: verb && object ? "S + V + O" : verb ? "S + V" : "Cụm từ",
      subject,
      verb,
      object,
      complement: "",
    },
  };
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(data));
}

const DICTIONARY_POOL = [
  ["abandon", "từ bỏ", "/əˈbændən/", "To leave a place, thing, or person forever.", "They had to abandon the car in the snow."],
  ["ability", "khả năng, năng lực", "/əˈbɪləti/", "The physical or mental power to do something.", "She has the ability to solve complex problems."],
  ["academic", "học thuật", "/ˌækəˈdemɪk/", "Relating to education and scholarship.", "He achieved strong academic results."],
  ["accelerate", "tăng tốc, đẩy nhanh", "/əkˈseləreɪt/", "To begin to move more quickly.", "The program will accelerate digital growth."],
  ["accessible", "dễ tiếp cận", "/əkˈsesəbl/", "Able to be reached or easily understood.", "Online courses make learning more accessible."],
  ["accomplish", "hoàn thành, đạt được", "/əˈkɑːmplɪʃ/", "To succeed in doing or completing something.", "We can accomplish more together."],
  ["accurate", "chính xác", "/ˈækjərət/", "Correct, exact, and without any mistakes.", "The weather forecast was remarkably accurate."],
  ["achieve", "đạt được", "/əˈtʃiːv/", "To succeed in reaching a particular goal.", "She worked hard to achieve her dream."],
  ["acknowledge", "công nhận, thừa nhận", "/əkˈnɑːlɪdʒ/", "To accept or admit the existence or truth of.", "He acknowledged his mistake immediately."],
  ["acquire", "tiếp thu, thu được", "/əˈkwaɪər/", "To buy or obtain an object or skill.", "Children acquire language skills naturally."],
  ["adapt", "thích nghi", "/əˈdæpt/", "To change to suit different conditions.", "Animals adapt to their surroundings."],
  ["adequate", "đầy đủ, thỏa đáng", "/ˈædɪkwət/", "Enough or satisfactory for a particular purpose.", "Ensure you have adequate time to prepare."],
  ["adjust", "điều chỉnh", "/əˈdʒʌst/", "To change something slightly to make it fit.", "You can adjust the screen brightness."],
  ["advantage", "lợi thế", "/ədˈvæntɪdʒ/", "A condition giving a greater chance of success.", "Speaking two languages is a huge advantage."],
  ["advocate", "ủng hộ, biện hộ", "/ˈædvəkeɪt/", "To publicly recommend or support.", "Doctors advocate regular physical exercise."],
  ["allocate", "phân bổ", "/ˈæləkeɪt/", "To distribute resources for a particular purpose.", "The team allocated funds for research."],
  ["alternative", "lựa chọn thay thế", "/ɔːlˈtɜːrnətɪv/", "Another possibility or choice.", "Solar power is a clean alternative to coal."],
  ["ambitious", "tham vọng, hoài bão", "/æmˈbɪʃəs/", "Having a strong desire to succeed.", "She has ambitious plans for her startup."],
  ["analyze", "phân tích", "/ˈænəlaɪz/", "To examine methodically and in detail.", "Researchers analyze the survey data."],
  ["anticipate", "dự đoán, lường trước", "/ænˈtɪsɪpeɪt/", "To expect or predict something.", "We anticipate high demand this season."],
  ["apparent", "rõ ràng, hiển nhiên", "/əˈpærənt/", "Clearly visible or understood.", "Her relief was immediately apparent."],
  ["approach", "cách tiếp cận", "/əˈproʊtʃ/", "A way of dealing with something.", "We need a fresh approach to this issue."],
  ["appropriate", "phù hợp, thích hợp", "/əˈproʊpriət/", "Suitable or proper in the circumstances.", "Wear appropriate clothing for the interview."],
  ["approve", "phê duyệt, chấp thuận", "/əˈpruːv/", "To officially agree to or accept.", "The board approved the new budget."],
  ["assess", "đánh giá", "/əˈses/", "To evaluate or estimate the nature or quality.", "Exams help assess student understanding."],
  ["assign", "phân công, giao việc", "/əˈsaɪn/", "To give someone a particular job or duty.", "The manager assigned each member a task."],
  ["assist", "hỗ trợ, giúp đỡ", "/əˈsɪst/", "To help someone typically by doing part of the work.", "Volunteers assist elderly residents daily."],
  ["assume", "giả định, cho rằng", "/əˈsuːm/", "To suppose to be the case without proof.", "Do not assume everything will stay the same."],
  ["attain", "đạt tới", "/əˈteɪn/", "To succeed in achieving something.", "Consistent practice helps you attain fluency."],
  ["attitude", "thái độ", "/ˈætɪtuːd/", "A settled way of thinking or feeling.", "A positive attitude makes challenges easier."],
  ["authentic", "đích thực, xác thực", "/ɔːˈθentɪk/", "Genuine and not a copy.", "The restaurant serves authentic local food."],
  ["authority", "thẩm quyền, cơ quan", "/əˈθɔːrəti/", "The power or right to give orders and make decisions.", "Local authorities improved public transit."],
  ["available", "có sẵn", "/əˈveɪləbl/", "Able to be used or obtained.", "Tickets are available online."],
  ["awareness", "nhận thức", "/əˈwernəs/", "Knowledge or perception of a situation or fact.", "Campaigns raise awareness of recycling."],
  ["balance", "sự cân bằng", "/ˈbæləns/", "An even distribution of weight or elements.", "Maintain a healthy work-life balance."],
  ["barrier", "rào cản", "/ˈbæriər/", "An obstacle that prevents movement or access.", "Language need not be a barrier."],
  ["beneficial", "có lợi, hữu ích", "/ˌbenɪˈfɪʃl/", "Resulting in good; favorable or advantageous.", "Reading daily is beneficial for vocabulary."],
  ["benefit", "lợi ích", "/ˈbenɪfɪt/", "An advantage or profit gained from something.", "Regular exercise provides many health benefits."],
  ["capable", "có khả năng", "/ˈkeɪpəbl/", "Having the ability or quality necessary.", "She is capable of leading the project."],
  ["capacity", "sức chứa, năng lực", "/kəˈpæsəti/", "The maximum amount that something can contain.", "The stadium reached full capacity."],
  ["challenge", "thử thách", "/ˈtʃælɪndʒ/", "A task or situation that tests someone's abilities.", "Learning a new skill is an exciting challenge."],
  ["clarify", "làm rõ", "/ˈklærəfaɪ/", "To make a statement less confused and clearer.", "Could you clarify your last point?"],
  ["coherent", "mạch lạc, chặt chẽ", "/koʊˈhɪrənt/", "Logical and consistent.", "She presented a coherent argument."],
  ["collaborate", "hợp tác", "/kəˈlæbəreɪt/", "To work jointly on an activity or project.", "Teams collaborate across different time zones."],
  ["commit", "cam kết", "/kəˈmɪt/", "To pledge or bind to a certain course.", "They committed to reducing waste."],
  ["communicate", "giao tiếp, truyền đạt", "/kəˈmjuːnɪkeɪt/", "To share or exchange information.", "Good leaders communicate clearly."],
  ["community", "cộng đồng", "/kəˈmjuːnəti/", "A group of people living in the same place or sharing interests.", "Our online community supports new learners."],
  ["compare", "so sánh", "/kəmˈper/", "To estimate or note similarities and differences.", "Compare both options before deciding."],
  ["compatible", "tương thích", "/kəmˈpætəbl/", "Able to exist or work together without conflict.", "The software is compatible with all devices."],
  ["compete", "cạnh tranh", "/kəmˈpiːt/", "To strive to gain or win something.", "Small firms compete on service quality."],
  ["complex", "phức tạp", "/kəmˈpleks/", "Consisting of many different connected parts.", "Climate systems are highly complex."],
  ["component", "thành phần, linh kiện", "/kəmˈpoʊnənt/", "A part or element of a larger whole.", "Trust is a key component of teamwork."],
  ["comprehensive", "toàn diện", "/ˌkɑːmprɪˈhensɪv/", "Complete and including everything.", "We offer a comprehensive study guide."],
  ["concentrate", "tập trung", "/ˈkɑːnsntreɪt/", "To focus all one's attention on a task.", "It is quiet enough to concentrate here."],
  ["concept", "khái niệm", "/ˈkɑːnsept/", "An abstract idea or general notion.", "The book explains basic economic concepts."],
  ["conclude", "kết luận", "/kənˈkluːd/", "To arrive at a judgment by reasoning.", "The study concluded that sleep aids memory."],
  ["confident", "tự tin", "/ˈkɑːnfɪdənt/", "Feeling or showing certainty about something.", "Practice makes speakers more confident."],
  ["confirm", "xác nhận", "/kənˈfɜːrm/", "To establish the truth or correctness of.", "Please confirm your attendance by Friday."],
  ["consequence", "hậu quả, hệ quả", "/ˈkɑːnsɪkwens/", "A result or effect of an action.", "Every choice carries a consequence."],
  ["considerable", "đáng kể", "/kənˈsɪdərəbl/", "Notably large in size, amount, or extent.", "The project saved considerable time."],
  ["consistent", "nhất quán, kiên định", "/kənˈsɪstənt/", "Acting or done in the same way over time.", "Consistent effort leads to mastery."],
  ["construct", "xây dựng, kiến tạo", "/kənˈstrʌkt/", "To build or erect something.", "They plan to construct a new library."],
  ["consume", "tiêu thụ", "/kənˈsuːm/", "To eat, drink, or use up.", "Modern LED bulbs consume less power."],
  ["context", "ngữ cảnh, bối cảnh", "/ˈkɑːntekst/", "The circumstances that form the setting.", "Always learn new words in context."],
  ["contribute", "đóng góp", "/kənˈtrɪbjuːt/", "To give in order to help achieve something.", "Everyone can contribute ideas to the plan."],
  ["convenient", "thuận tiện", "/kənˈviːniənt/", "Fitting in well with needs and plans.", "Mobile flashcards are convenient on trips."],
  ["convince", "thuyết phục", "/kənˈvɪns/", "To cause someone to believe firmly.", "The evidence convinced the committee."],
  ["cooperate", "phối hợp, hợp tác", "/koʊˈɑːpəreɪt/", "To work together toward the same end.", "Departments cooperate smoothly on launches."],
  ["core", "cốt lõi", "/kɔːr/", "The central or most important part.", "Focus on the core vocabulary first."],
  ["creative", "sáng tạo", "/kriˈeɪtɪv/", "Relating to or involving original ideas.", "She found a creative solution."],
  ["criteria", "tiêu chí", "/kraɪˈtɪriə/", "Principles or standards by which something is judged.", "Applications are graded on clear criteria."],
  ["crucial", "then chốt, quan trọng", "/ˈkruːʃl/", "Decisive or critical in success or failure.", "Clear communication is crucial in crises."],
  ["culture", "văn hóa", "/ˈkʌltʃər/", "The ideas, customs, and social behavior of a society.", "Travel broadens appreciation of culture."],
  ["curious", "tò mò, ham học hỏi", "/ˈkjʊriəs/", "Eager to know or learn something.", "Curious minds ask better questions."],
  ["decade", "thập kỷ", "/ˈdekeɪd/", "A period of ten years.", "Technology evolved rapidly over the decade."],
  ["decline", "suy giảm, từ chối", "/dɪˈklaɪn/", "To become smaller, fewer, or politely refuse.", "Sales declined slightly in winter."],
  ["dedicate", "cống hiến, dành trọn", "/ˈdedɪkeɪt/", "To devote time or effort to a task.", "She dedicated an hour daily to reading."],
  ["define", "định nghĩa", "/dɪˈfaɪn/", "To state or describe exactly the nature of.", "Can you define this term simply?"],
  ["deliver", "giao, truyền tải", "/dɪˈlɪvər/", "To bring and hand over or express.", "He delivered an inspiring presentation."],
  ["demonstrate", "chứng minh, minh họa", "/ˈdemənstreɪt/", "To clearly show the existence or truth.", "These results demonstrate clear progress."],
  ["dependable", "đáng tin cậy", "/dɪˈpendəbl/", "Trustworthy and reliable.", "We need a dependable cloud backup."],
  ["derive", "bắt nguồn, thu được", "/dɪˈraɪv/", "To obtain something from a specified source.", "Many English words derive from Latin."],
  ["describe", "mô tả", "/dɪˈskraɪb/", "To give an account in words of.", "Describe the main idea in two sentences."],
  ["design", "thiết kế", "/dɪˈzaɪn/", "To decide upon the look and functioning of.", "Clean design improves user focus."],
  ["determine", "xác định, quyết tâm", "/dɪˈtɜːrmɪn/", "To cause something to occur in a particular way.", "Data helps determine the best strategy."],
  ["develop", "phát triển", "/dɪˈveləp/", "To grow or cause to grow and become advanced.", "Daily writing helps develop fluency."],
  ["device", "thiết bị", "/dɪˈvaɪs/", "A thing made or adapted for a particular purpose.", "Sync your flashcards across every device."],
  ["diagnose", "chẩn đoán", "/ˌdaɪəɡˈnoʊs/", "To identify the nature of an illness or problem.", "Tests help diagnose system bottlenecks."],
  ["diligent", "chăm chỉ, siêng năng", "/ˈdɪlɪdʒənt/", "Having or showing care in one's work.", "Diligent review prevents forgetting."],
  ["dimension", "khía cạnh, kích thước", "/daɪˈmenʃn/", "An aspect or measurable extent.", "Ethics adds an important dimension."],
  ["discover", "khám phá", "/dɪˈskʌvər/", "To find unexpectedly or during a search.", "Scientists discovered a new exoplanet."],
  ["distinct", "riêng biệt, khác biệt", "/dɪˈstɪŋkt/", "Recognizably different in nature.", "Each region has a distinct accent."],
  ["distribute", "phân phối", "/dɪˈstrɪbjuːt/", "To give a share or deal out.", "The app distributes reviews evenly."],
  ["diverse", "đa dạng", "/daɪˈvɜːrs/", "Showing a great deal of variety.", "Our team comes from diverse backgrounds."],
  ["diversity", "sự đa dạng", "/daɪˈvɜːrsəti/", "The state of being diverse; variety.", "Biodiversity keeps ecosystems resilient."],
  ["document", "tài liệu, ghi chép", "/ˈdɑːkjumənt/", "A piece of written, printed, or electronic matter.", "Document your findings clearly."],
  ["dynamic", "năng động, linh hoạt", "/daɪˈnæmɪk/", "Characterized by constant change or activity.", "Dynamic flashcards adapt to your memory."],
  ["effective", "hiệu quả (đạt kết quả)", "/ɪˈfektɪv/", "Successful in producing a desired result.", "Spaced repetition is highly effective."],
  ["efficient", "hiệu quả (tối ưu nguồn lực)", "/ɪˈfɪʃnt/", "Achieving maximum productivity with minimum waste.", "We built a more efficient workflow."],
  ["elaborate", "trình bày chi tiết", "/ɪˈlæbəreɪt/", "To develop or present in further detail.", "Could you elaborate on that example?"],
  ["element", "yếu tố", "/ˈelɪmənt/", "A part or aspect of something abstract.", "Timing is a key element of comedy."],
  ["emerge", "nổi lên, xuất hiện", "/ɪˈmɜːrdʒ/", "To move out of or come into view.", "New trends emerge every year."],
  ["emphasize", "nhấn mạnh", "/ˈemfəsaɪz/", "To give special importance to.", "Teachers emphasize active recall."],
  ["enable", "cho phép, kích hoạt", "/ɪˈneɪbl/", "To give the authority or means to do.", "Shortcuts enable faster navigation."],
  ["encounter", "bắt gặp, đối mặt", "/ɪnˈkaʊntər/", "To unexpectedly experience or meet.", "You will encounter this idiom often."],
  ["encourage", "khuyến khích", "/ɪnˈkɜːrɪdʒ/", "To give support, confidence, or hope.", "Feedback encourages steady improvement."],
  ["engage", "thu hút, tham gia", "/ɪnˈɡeɪdʒ/", "To participate or become involved in.", "Interactive quizzes engage learners."],
  ["enhance", "nâng cao, cải thiện", "/ɪnˈhæns/", "To intensify, increase, or further improve.", "Examples enhance word retention."],
  ["enormous", "to lớn, khổng lồ", "/ɪˈnɔːrməs/", "Very large in size, quantity, or extent.", "The database stores enormous archives."],
  ["ensure", "đảm bảo", "/ɪnˈʃʊr/", "To make certain that something shall occur.", "Double-check to ensure accuracy."],
  ["environment", "môi trường", "/ɪnˈvaɪrənmənt/", "The surroundings or conditions.", "A quiet environment aids study."],
  ["essential", "thiết yếu", "/ɪˈsenʃl/", "Absolutely necessary; extremely important.", "Sleep is essential for memory."],
  ["establish", "thiết lập, thành lập", "/ɪˈstæblɪʃ/", "To set up on a firm or permanent basis.", "Establish a daily study routine."],
  ["estimate", "ước tính", "/ˈestɪmeɪt/", "To roughly calculate or judge value.", "Estimate the time needed before starting."],
  ["evaluate", "đánh giá", "/ɪˈvæljueɪt/", "To form an idea of the amount or value.", "Evaluate your progress every week."],
  ["evidence", "bằng chứng", "/ˈevɪdəns/", "Available facts indicating truth.", "Scientific evidence supports SRS."],
  ["evolve", "tiến hóa, phát triển dần", "/ɪˈvɑːlv/", "To develop gradually over time.", "Languages evolve across generations."],
  ["examine", "xem xét, kiểm tra", "/ɪɡˈzæmɪn/", "To inspect thoroughly.", "Examine each sentence carefully."],
  ["exceed", "vượt quá", "/ɪkˈsiːd/", "To be greater in number or size than.", "Results exceeded our expectations."],
  ["exclude", "loại trừ", "/ɪkˈskluːd/", "To deny access or omit.", "Exclude duplicate words from the list."],
  ["expand", "mở rộng", "/ɪkˈspænd/", "To become or make larger or more extensive.", "Reading expands your active vocabulary."],
  ["expectation", "kỳ vọng", "/ˌekspekˈteɪʃn/", "A strong belief that something will happen.", "Set realistic expectations for daily goals."],
  ["experience", "kinh nghiệm, trải nghiệm", "/ɪkˈspɪriəns/", "Practical contact with facts or events.", "Hands-on experience builds confidence."],
  ["explain", "giải thích", "/ɪkˈspleɪn/", "To make clear by describing in detail.", "Explain the rule in plain words."],
  ["explore", "khám phá, tìm hiểu", "/ɪkˈsplɔːr/", "To inquire into or discuss in detail.", "Explore new topics in the library."],
  ["express", "biểu đạt, thể hiện", "/ɪkˈspres/", "To convey a thought or feeling.", "Learn phrases to express agreement."],
  ["extend", "kéo dài, mở rộng", "/ɪkˈstend/", "To cause to cover a larger area or longer time.", "Extend your streak by reviewing today."],
  ["facilitate", "tạo điều kiện thuận lợi", "/fəˈsɪlɪteɪt/", "To make an action or process easy or easier.", "Good tools facilitate faster learning."],
  ["factor", "nhân tố, yếu tố", "/ˈfæktər/", "A circumstance or fact contributing to a result.", "Motivation is a major factor in success."],
  ["feature", "tính năng, đặc điểm", "/ˈfiːtʃər/", "A distinctive attribute or aspect.", "Audio playback is a helpful feature."],
  ["flexible", "linh hoạt", "/ˈfleksəbl/", "Capable of bending or adapting easily.", "A flexible schedule helps busy students."],
  ["fluent", "trôi chảy, lưu loát", "/ˈfluːənt/", "Able to express oneself easily and articulately.", "She became fluent after two years."],
  ["focus", "tập trung", "/ˈfoʊkəs/", "The center of interest or activity.", "Stay focused on one topic at a time."],
  ["foundation", "nền tảng", "/faʊnˈdeɪʃn/", "An underlying basis or principle.", "Core verbs form a strong foundation."],
  ["framework", "khung sườn, hệ thống", "/ˈfreɪmwɜːrk/", "A basic structure underlying a system.", "Leitner boxes provide a clear framework."],
  ["frequent", "thường xuyên", "/ˈfriːkwənt/", "Occurring or done many times at short intervals.", "Frequent short reviews beat cramming."],
  ["function", "chức năng", "/ˈfʌŋkʃn/", "An activity natural to a purpose.", "Each word serves a grammatical function."],
  ["fundamental", "cơ bản, nền tảng", "/ˌfʌndəˈmentl/", "Forming a necessary base or core.", "Master fundamental grammar first."],
  ["generate", "tạo ra, sinh ra", "/ˈdʒenəreɪt/", "To cause something to arise or come about.", "AI can generate practice flashcards."],
  ["genuine", "chân thật, chính hiệu", "/ˈdʒenjuɪn/", "Truly what something is said to be.", "She showed genuine curiosity."],
  ["global", "toàn cầu", "/ˈɡloʊbl/", "Relating to the whole world.", "English connects a global workforce."],
  ["goal", "mục tiêu", "/ɡoʊl/", "The object of a person's ambition or effort.", "Set a daily goal of twenty cards."],
  ["gradual", "từ từ, dần dần", "/ˈɡrædʒuəl/", "Taking place or progressing slowly.", "Progress is gradual but steady."],
  ["guarantee", "bảo đảm", "/ˌɡærənˈtiː/", "A formal assurance of quality or fulfillment.", "Effort does not guarantee instant mastery."],
  ["guideline", "hướng dẫn, nguyên tắc", "/ˈɡaɪdlaɪn/", "A general rule, principle, or advice.", "Follow the style guidelines carefully."],
  ["harmony", "sự hài hòa", "/ˈhɑːrməni/", "Agreement or concord.", "Colors and typography work in harmony."],
  ["hesitate", "do dự, ngập ngừng", "/ˈhezɪteɪt/", "To pause before saying or doing something.", "Do not hesitate to ask questions."],
  ["highlight", "làm nổi bật", "/ˈhaɪlaɪt/", "To pick out and emphasize.", "Highlight key phrases while reading."],
  ["hypothesis", "giả thuyết", "/haɪˈpɑːθəsɪs/", "A proposed explanation for a phenomenon.", "Experiments test each hypothesis."],
  ["identify", "nhận diện, xác định", "/aɪˈdentɪfaɪ/", "To establish or indicate who or what.", "Identify the verb in this clause."],
  ["illustrate", "minh họa", "/ˈɪləstreɪt/", "To explain or make clear using examples.", "Examples illustrate proper usage."],
  ["impact", "tác động, ảnh hưởng", "/ˈɪmpækt/", "A marked effect or influence.", "Small habits have a big impact."],
  ["implement", "triển khai, thực thi", "/ˈɪmplɪment/", "To put a decision or plan into effect.", "Teams implement new features weekly."],
  ["implication", "hàm ý, hệ quả", "/ˌɪmplɪˈkeɪʃn/", "A conclusion that can be drawn implicitly.", "Consider the implications of that policy."],
  ["improve", "cải thiện", "/ɪmˈpruːv/", "To make or become better.", "Practice daily to improve listening."],
  ["incentive", "động lực, sự khích lệ", "/ɪnˈsentɪv/", "A thing that motivates someone to do something.", "Streaks provide a daily incentive."],
  ["include", "bao gồm", "/ɪnˈkluːd/", "To comprise or contain as part of a whole.", "Include an example sentence per card."],
  ["indicate", "chỉ ra, biểu thị", "/ˈɪndɪkeɪt/", "To point out or show.", "Green badges indicate verified words."],
  ["individual", "cá nhân", "/ˌɪndɪˈvɪdʒuəl/", "Single; separate.", "Tailor lessons to individual needs."],
  ["influence", "ảnh hưởng", "/ˈɪnfluəns/", "The capacity to have an effect on character or behavior.", "Peers strongly influence study habits."],
  ["initial", "ban đầu", "/ɪˈnɪʃl/", "Existing or occurring at the beginning.", "The initial step is always the hardest."],
  ["initiative", "sáng kiến", "/ɪˈnɪʃətɪv/", "The ability to assess and initiate things independently.", "She took the initiative to organize notes."],
  ["innovate", "đổi mới, sáng tạo", "/ˈɪnəveɪt/", "To make changes in something established.", "Educators innovate with interactive media."],
  ["insight", "cái nhìn sâu sắc", "/ˈɪnsaɪt/", "A deep understanding of a person or thing.", "Analytics offer insight into weak areas."],
  ["inspire", "truyền cảm hứng", "/ɪnˈspaɪər/", "To fill someone with the urge or ability.", "Great stories inspire lifelong learning."],
  ["integrate", "tích hợp", "/ˈɪntɪɡreɪt/", "To combine one thing with another.", "Integrate vocabulary into daily chats."],
  ["integrity", "tính toàn vẹn, chính trực", "/ɪnˈteɡrəti/", "The quality of being honest and whole.", "Data integrity ensures reliable reports."],
  ["intelligent", "thông minh", "/ɪnˈtelɪdʒənt/", "Having or showing intelligence.", "Adaptive quizzes make intelligent picks."],
  ["intense", "mãnh liệt, chuyên sâu", "/ɪnˈtens/", "Of extreme force, degree, or strength.", "Intense focus speeds up retention."],
  ["interact", "tương tác", "/ˌɪntərˈækt/", "To act in such a way as to have an effect on each other.", "Learners interact with real examples."],
  ["interpret", "diễn giải, phiên dịch", "/ɪnˈtɜːrprət/", "To explain the meaning of.", "Context helps interpret idioms accurately."],
  ["interval", "khoảng thời gian", "/ˈɪntərvl/", "An intervening time or space.", "Leitner boxes set the review interval."],
  ["introduce", "giới thiệu", "/ˌɪntrəˈduːs/", "To bring into use or operation for the first time.", "Introduce ten new cards each morning."],
  ["investigate", "điều tra, nghiên cứu kỹ", "/ɪnˈvestɪɡeɪt/", "To carry out research or study into.", "Let's investigate why the query stalled."],
  ["involve", "liên quan, bao gồm", "/ɪnˈvɑːlv/", "To include as a necessary part or result.", "The exercise involves active recall."],
  ["isolate", "cô lập, tách riêng", "/ˈaɪsəleɪt/", "To cause to be or remain alone or apart.", "Isolate tricky words for extra practice."],
  ["issue", "vấn đề", "/ˈɪʃuː/", "An important topic or problem for debate.", "We resolved the sync issue quickly."],
  ["justify", "biện minh, chứng minh hợp lý", "/ˈdʒʌstɪfaɪ/", "To show or prove to be right or reasonable.", "Clear metrics justify the upgrade."],
  ["knowledge", "kiến thức", "/ˈnɑːlɪdʒ/", "Facts, information, and skills acquired.", "Share knowledge openly with peers."],
  ["launch", "ra mắt, khởi chạy", "/lɔːntʃ/", "To start or set in motion.", "They will launch the update tomorrow."],
  ["logical", "hợp lý, có logic", "/ˈlɑːdʒɪkl/", "Characterized by clear, sound reasoning.", "Break the problem into logical steps."],
  ["maintain", "duy trì", "/meɪnˈteɪn/", "To cause or enable a condition to continue.", "Review daily to maintain memory."],
  ["manage", "quản lý", "/ˈmænɪdʒ/", "To be in charge of or succeed in doing.", "Admins manage decks from this panel."],
  ["measure", "đo lường", "/ˈmeʒər/", "To ascertain the size, amount, or degree of.", "Quizzes measure recall speed accurately."],
  ["mechanism", "cơ chế", "/ˈmekənɪzəm/", "A system of parts working together.", "Spaced repetition is a proven mechanism."],
  ["method", "phương pháp", "/ˈmeθəd/", "A particular form of procedure.", "Choose a study method that fits you."],
  ["minimize", "giảm thiểu", "/ˈmɪnɪmaɪz/", "To reduce to the smallest possible amount.", "Batch requests minimize network delay."],
  ["modify", "chỉnh sửa, thay đổi", "/ˈmɑːdɪfaɪ/", "To make partial or minor changes to.", "You can modify any card before saving."],
  ["monitor", "theo dõi, giám sát", "/ˈmɑːnɪtər/", "To observe and check the progress over time.", "Monitor accuracy trends in your profile."],
  ["motivate", "tạo động lực", "/ˈmoʊtɪveɪt/", "To provide someone with a reason for acting.", "Small milestones motivate learners."],
  ["navigate", "điều hướng", "/ˈnævɪɡeɪt/", "To plan and direct the route or course.", "Use tabs to navigate between libraries."],
  ["necessary", "cần thiết", "/ˈnesəseri/", "Required to be done, achieved, or present.", "Daily practice is necessary for fluency."],
  ["negotiate", "đàm phán", "/nɪˈɡoʊʃieɪt/", "To obtain or bring about by discussion.", "They negotiated a flexible deadline."],
  ["network", "mạng lưới", "/ˈnetwɜːrk/", "An interconnected system of things or people.", "Build a strong professional network."],
  ["notable", "đáng chú ý", "/ˈnoʊtəbl/", "Worthy of attention or notice.", "There was a notable jump in scores."],
  ["objective", "mục tiêu, khách quan", "/əbˈdʒektɪv/", "A thing aimed at or sought; not influenced by bias.", "Our objective is long-term retention."],
  ["observe", "quan sát", "/əbˈzɜːrv/", "To notice or perceive something.", "Observe how native speakers use phrasal verbs."],
  ["obtain", "đạt được, thu được", "/əbˈteɪn/", "To get, acquire, or secure.", "Obtain verified meanings from the cache."],
  ["obvious", "hiển nhiên, rõ ràng", "/ˈɑːbviəs/", "Easily perceived or understood.", "The solution became obvious after testing."],
  ["occur", "xảy ra", "/əˈkɜːr/", "To happen or take place.", "Errors occur when limits mismatch."],
  ["opportunity", "cơ hội", "/ˌɑːpərˈtuːnəti/", "A set of circumstances making it possible.", "Every conversation is a learning opportunity."],
  ["optimize", "tối ưu hóa", "/ˈɑːptɪmaɪz/", "To make the best or most effective use of.", "We optimized the flashcard generator."],
  ["organize", "tổ chức, sắp xếp", "/ˈɔːrɡənaɪz/", "To arrange into a structured whole.", "Organize cards by topic and level."],
  ["outcome", "kết quả, đầu ra", "/ˈaʊtkʌm/", "The way a thing turns out; a consequence.", "Consistent review improves exam outcomes."],
  ["overcome", "vượt qua", "/ˌoʊvərˈkʌm/", "To succeed in dealing with a problem.", "Practice helps overcome speaking anxiety."],
  ["participate", "tham gia", "/pɑːrˈtɪsɪpeɪt/", "To take part in an action or endeavor.", "Students participate in weekly challenges."],
  ["pattern", "mẫu, khuôn mẫu", "/ˈpætərn/", "A repeated decorative or structural design.", "Recognize common spelling patterns."],
  ["perceive", "nhận thức, cảm nhận", "/pərˈsiːv/", "To become aware or conscious of.", "Learners perceive progress through feedback."],
  ["perform", "thực hiện, thể hiện", "/pərˈfɔːrm/", "To carry out, accomplish, or fulfill.", "Review well to perform under time limits."],
  ["persist", "kiên trì, tồn tại", "/pərˈsɪst/", "To continue firmly in a course of action.", "Persist even when concepts feel tough."],
  ["perspective", "góc nhìn, quan điểm", "/pərˈspektɪv/", "A particular attitude toward or way of regarding.", "Reading fiction offers new perspectives."],
  ["persuade", "thuyết phục", "/pərˈsweɪd/", "To cause someone to do something through reasoning.", "Use clear data to persuade stakeholders."],
  ["phenomenon", "hiện tượng", "/fəˈnɑːmɪnən/", "A fact or situation observed to exist or happen.", "Memory decay is a natural phenomenon."],
  ["potential", "tiềm năng", "/pəˈtenʃl/", "Having the capacity to develop into something.", "Every learner has great potential."],
  ["practical", "thực tế, thiết thực", "/ˈpræktɪkl/", "Concerned with actual doing or use.", "Focus on practical everyday phrases."],
  ["precise", "chính xác, tỉ mỉ", "/prɪˈsaɪs/", "Marked by exactness and accuracy.", "Choose precise words in formal essays."],
  ["predict", "dự đoán", "/prɪˈdɪkt/", "To say or estimate that something will happen.", "Analytics predict when you might forget."],
  ["prepare", "chuẩn bị", "/prɪˈper/", "To make ready for use or consideration.", "Prepare twenty cards for tonight's review."],
  ["preserve", "bảo tồn, giữ gìn", "/prɪˈzɜːrv/", "To maintain something in its original state.", "Preserve your study streak each day."],
  ["prevent", "ngăn ngừa", "/prɪˈvent/", "To keep something from happening.", "Deduplication prevents repeated cards."],
  ["primary", "chính, chủ yếu", "/ˈpraɪmeri/", "Of chief importance; principal.", "Comprehension is our primary goal."],
  ["principle", "nguyên lý, nguyên tắc", "/ˈprɪnsəpl/", "A fundamental truth or proposition.", "Active recall is a core learning principle."],
  ["priority", "sự ưu tiên", "/praɪˈɔːrəti/", "Something regarded as more important.", "Accuracy is our top priority."],
  ["procedure", "quy trình, thủ tục", "/prəˈsiːdʒər/", "An established or official way of doing.", "Follow the deployment procedure carefully."],
  ["process", "quá trình, xử lý", "/ˈprɑːses/", "A series of actions or steps taken.", "Learning is an ongoing process."],
  ["produce", "sản xuất, tạo ra", "/prəˈduːs/", "To make or manufacture from components.", "Batching can produce 200 cards cleanly."],
  ["productive", "năng suất, hiệu quả", "/prəˈdʌktɪv/", "Producing or able to produce large amounts.", "Morning sessions are often most productive."],
  ["proficient", "thành thạo", "/prəˈfɪʃnt/", "Competent or skilled in doing something.", "Aim to become proficient in core idioms."],
  ["progress", "tiến bộ, tiến trình", "/ˈprɑːɡres/", "Forward or onward movement toward a destination.", "Track your daily progress on the chart."],
  ["promote", "thúc đẩy, quảng bá", "/prəˈmoʊt/", "To further the progress of something.", "Quizzes promote active engagement."],
  ["proportion", "tỷ lệ", "/prəˈpɔːrʃn/", "A part, share, or number in comparative relation.", "A high proportion of words were retained."],
  ["propose", "đề xuất", "/prəˈpoʊz/", "To put forward an idea or plan.", "She proposed a faster batch strategy."],
  ["protect", "bảo vệ", "/prəˈtekt/", "To keep safe from harm or injury.", "Backups protect user data safely."],
  ["provide", "cung cấp", "/prəˈvaɪd/", "To make available for use; supply.", "Context clues provide helpful hints."],
  ["publish", "xuất bản, công bố", "/ˈpʌblɪʃ/", "To prepare and issue for public access.", "Click publish once all cards look right."],
  ["purpose", "mục đích", "/ˈpɜːrpəs/", "The reason for which something is done.", "Every example serves a clear purpose."],
  ["pursue", "theo đuổi", "/pərˈsuː/", "To follow or chase in order to achieve.", "Pursue continuous growth each week."],
  ["qualify", "đủ điều kiện", "/ˈkwɑːlɪfaɪ/", "To be entitled to a particular benefit or role.", "High scores qualify you for harder tasks."],
  ["quantity", "số lượng", "/ˈkwɑːntəti/", "The amount or number of a material or thing.", "Both quality and quantity matter here."],
  ["rapid", "nhanh chóng", "/ˈræpɪd/", "Happening in a short time or at a fast pace.", "Immersion leads to rapid improvement."],
  ["rational", "hợp lý, có lý trí", "/ˈræʃnəl/", "Based on or in accordance with reason.", "Make rational choices under pressure."],
  ["react", "phản ứng", "/riˈækt/", "To respond or behave in a particular way.", "How did users react to the new layout?"],
  ["realize", "nhận ra, hiện thực hóa", "/ˈriːəlaɪz/", "To become fully aware of as a fact.", "She realized the limit was set to thirty."],
  ["reasonable", "hợp lý, phải chăng", "/ˈriːznəbl/", "Having sound judgment; fair and sensible.", "Thirty minutes a day is reasonable."],
  ["recall", "nhớ lại, gợi nhớ", "/rɪˈkɔːl/", "To bring a fact or event back into one's mind.", "Flashcards strengthen active recall."],
  ["recognize", "nhận ra", "/ˈrekəɡnaɪz/", "To identify from having encountered before.", "Practice helps you recognize roots."],
  ["recommend", "gợi ý, đề xuất", "/ˌrekəˈmend/", "To put forward as being suitable.", "We recommend reviewing Box 1 daily."],
  ["recover", "khôi phục, hồi phục", "/rɪˈkʌvər/", "To return to a normal state.", "Quick reviews help recover forgotten words."],
  ["reduce", "giảm bớt", "/rɪˈduːs/", "To make smaller or less in amount.", "Chunking reduces API timeout risk."],
  ["reflect", "phản ánh, suy ngẫm", "/rɪˈflekt/", "To think deeply or carefully about.", "Scores reflect consistent review."],
  ["reinforce", "củng cố", "/ˌriːɪnˈfɔːrs/", "To strengthen or support an existing feeling or idea.", "Examples reinforce memory pathways."],
  ["relevant", "liên quan, phù hợp", "/ˈreləvənt/", "Closely connected or appropriate to the matter.", "Pick relevant vocabulary for your domain."],
  ["reliable", "đáng tin cậy", "/rɪˈlaɪəbl/", "Consistently good in quality or performance.", "The updated importer is fast and reliable."],
  ["reluctant", "miễn cưỡng, do dự", "/rɪˈlʌktənt/", "Unwilling and hesitant.", "Don't be reluctant to speak aloud."],
  ["rely", "dựa vào, tin cậy", "/rɪˈlaɪ/", "To depend on with full trust.", "Learners rely on accurate definitions."],
  ["remark", "nhận xét", "/rɪˈmɑːrk/", "To say something as a comment.", "Notice how clear the new labels are."],
  ["require", "yêu cầu, đòi hỏi", "/rɪˈkwaɪər/", "To need for a particular purpose.", "Large sets require batched requests."],
  ["research", "nghiên cứu", "/ˈriːsɜːrtʃ/", "Systematic investigation into materials.", "Memory research backs spaced intervals."],
  ["resilient", "kiên cường, bền bỉ", "/rɪˈzɪliənt/", "Able to withstand or recover quickly.", "Resilient learners treat mistakes as clues."],
  ["resolve", "giải quyết", "/rɪˈzɑːlv/", "To settle or find a solution to.", "We resolved all three editor bugs."],
  ["resource", "tài nguyên, nguồn lực", "/ˈriːsɔːrs/", "A stock or supply that can be drawn on.", "The dictionary cache is a rich resource."],
  ["respond", "phản hồi", "/rɪˈspɑːnd/", "To say or do something in reply.", "Respond before the timer runs out."],
  ["responsible", "có trách nhiệm", "/rɪˈspɑːnsəbl/", "Having an obligation to do something.", "Take responsibility for daily study."],
  ["restore", "khôi phục", "/rɪˈstɔːr/", "To bring back or re-establish.", "Syncing can restore offline progress."],
  ["retain", "ghi nhớ, giữ lại", "/rɪˈteɪn/", "To continue to have; keep possession of.", "Reviewing helps retain new vocabulary."],
  ["reveal", "tiết lộ, cho thấy", "/rɪˈviːl/", "To make previously unknown information known.", "Flip the card to reveal the answer."],
  ["review", "ôn tập, xem lại", "/rɪˈvjuː/", "To examine or assess something formally.", "Schedule a quick review before bed."],
  ["revise", "chỉnh sửa, ôn lại", "/rɪˈvaɪz/", "To reconsider and alter something.", "Revise tricky words from Box 1."],
  ["reward", "phần thưởng", "/rɪˈwɔːrd/", "A thing given in recognition of effort.", "XP points reward consistent streaks."],
  ["rigorous", "nghiêm ngặt, chặt chẽ", "/ˈrɪɡərəs/", "Extremely thorough and careful.", "Rigorous validation keeps data clean."],
  ["schedule", "lịch trình", "/ˈskedʒuːl/", "A plan for carrying out a process.", "Stick to a realistic study schedule."],
  ["secure", "an toàn, bảo mật", "/sɪˈkjʊr/", "Fixed or fastened so as not to give way.", "Keep user tokens secure at all times."],
  ["select", "lựa chọn", "/sɪˈlekt/", "To carefully choose as the best.", "Select up to 300 cards in the generator."],
  ["significant", "đáng kể, quan trọng", "/sɪɡˈnɪfɪkənt/", "Sufficiently great or important.", "There was a significant gain in speed."],
  ["simplify", "đơn giản hóa", "/ˈsɪmplɪfaɪ/", "To make something simpler or easier.", "We simplified the flashcard type options."],
  ["simulate", "mô phỏng", "/ˈsɪmjuleɪt/", "To imitate the appearance or character of.", "Practice tests simulate real exams."],
  ["solution", "giải pháp", "/səˈluːʃn/", "A means of solving a problem.", "Batching was the cleanest solution."],
  ["sophisticated", "tinh vi, phức tạp", "/səˈfɪstɪkeɪtɪd/", "Developed to a high degree of complexity.", "Modern NLP uses sophisticated models."],
  ["specific", "cụ thể", "/spəˈsɪfɪk/", "Clearly defined or identified.", "Provide a specific topic in the prompt."],
  ["strategy", "chiến lược", "/ˈstrætədʒi/", "A plan of action designed to achieve an aim.", "Spaced repetition is a smart strategy."],
  ["strengthen", "tăng cường, củng cố", "/ˈstreŋθn/", "To make or become stronger.", "Writing sentences strengthens memory."],
  ["structure", "cấu trúc", "/ˈstrʌktʃər/", "The arrangement of parts of something.", "Analyze the sentence structure first."],
  ["substantial", "đáng kể, lớn", "/səbˈstænʃl/", "Of considerable importance, size, or worth.", "You made substantial progress this month."],
  ["sufficient", "đủ", "/səˈfɪʃnt/", "Enough; adequate.", "Verify you have sufficient examples."],
  ["summarize", "tóm tắt", "/ˈsʌməraɪz/", "To give a brief statement of the main points.", "Summarize each chapter in three lines."],
  ["support", "hỗ trợ", "/səˈpɔːrt/", "To bear all or part of the weight; assist.", "The platform supports multiple task types."],
  ["sustain", "duy trì bền vững", "/səˈsteɪn/", "To strengthen or support physically or mentally.", "Small wins sustain long-term habits."],
  ["sustainable", "bền vững", "/səˈsteɪnəbl/", "Able to be maintained at a certain rate.", "Build a sustainable learning routine."],
  ["technique", "kỹ thuật, phương pháp", "/tekˈniːk/", "A way of carrying out a particular task.", "Use the Leitner box technique daily."],
  ["temporary", "tạm thời", "/ˈtempəreri/", "Lasting for only a limited period of time.", "Cache entries are only temporary."],
  ["thorough", "kỹ lưỡng, thấu đáo", "/ˈθɜːroʊ/", "Complete with regard to every detail.", "Run a thorough test after every edit."],
  ["transform", "biến đổi, chuyển hóa", "/trænsˈfɔːrm/", "To make a thorough or dramatic change.", "Daily reading can transform your writing."],
  ["transition", "sự chuyển đổi", "/trænˈzɪʃn/", "The process of changing from one state to another.", "Smooth transitions improve flow."],
  ["transparent", "minh bạch, rõ ràng", "/trænsˈpærənt/", "Easy to perceive or detect.", "Keep scoring rules transparent to users."],
  ["universal", "phổ quát, toàn cầu", "/ˌjuːnɪˈvɜːrsl/", "Of, affecting, or done by all.", "Curiosity is a universal trait."],
  ["utilize", "tận dụng, sử dụng", "/ˈjuːtəlaɪz/", "To make practical and effective use of.", "Utilize spare minutes to review cards."],
  ["validate", "xác thực, kiểm chứng", "/ˈvælɪdeɪt/", "To check or prove the validity or accuracy of.", "Validate every word before importing."],
  ["variety", "sự đa dạng", "/vəˈraɪəti/", "The quality or state of being different.", "Mix question types for greater variety."],
  ["verify", "xác minh", "/ˈverɪfaɪ/", "To make sure or demonstrate that something is true.", "Verify definitions against trusted sources."],
  ["versatile", "đa năng, linh hoạt", "/ˈvɜːrsətl/", "Able to adapt or be adapted to many functions.", "She is a versatile communicator."],
  ["vital", "sống còn, thiết yếu", "/ˈvaɪtl/", "Absolutely necessary or important.", "Context is vital for disambiguation."],
  ["vivid", "sinh động, rõ nét", "/ˈvɪvɪd/", "Producing powerful feelings or clear images.", "Vivid examples stick in memory longer."],
  ["willing", "sẵn lòng", "/ˈwɪlɪŋ/", "Ready, eager, or prepared to do something.", "Stay willing to learn from mistakes."],
  ["wisdom", "sự thông thái, trí tuệ", "/ˈwɪzdəm/", "The quality of having experience and good judgment.", "Experience turns knowledge into wisdom."],
];

function buildCompletePatterns(word) {
  const clean = word.trim();
  if (clean.length < 2) return [{ display_text: clean, blanks: [] }];
  const patterns = [];
  for (let p = 0; p < 3; p++) {
    const blankCount = Math.max(1, Math.min(clean.length - 1, Math.floor(clean.length * 0.35)));
    const step = Math.max(1, Math.floor(clean.length / blankCount));
    const indices = new Set();
    for (let i = p % clean.length; indices.size < blankCount && indices.size < clean.length; i = (i + step) % clean.length) {
      indices.add(i);
    }
    let displayText = "";
    const blanks = [];
    for (let j = 0; j < clean.length; j++) {
      if (indices.has(j)) {
        displayText += "_";
        blanks.push(clean[j]);
      } else {
        displayText += clean[j];
      }
    }
    patterns.push({ display_text: displayText, blanks });
  }
  return patterns;
}

function makeRichCardFromTuple([word, meaning, ipa, defEn, example], index, opts = {}) {
  const otherMeanings = DICTIONARY_POOL
    .filter(([w]) => w !== word)
    .slice((index * 3) % Math.max(1, DICTIONARY_POOL.length - 10), ((index * 3) % Math.max(1, DICTIONARY_POOL.length - 10)) + 10)
    .map(([, m]) => m)
    .filter((m) => m !== meaning);
  const distractors = otherMeanings.slice(0, 3);
  while (distractors.length < 3) {
    distractors.push(`Nghĩa khác ${distractors.length + 1}`);
  }
  const options = [
    { text: meaning, is_correct: true },
    ...distractors.map((text) => ({ text, is_correct: false })),
  ].sort(() => 0.5 - Math.random());

  const diffList = Array.isArray(opts.difficulty) && opts.difficulty.length ? opts.difficulty : ["medium"];
  const taskTypes = Array.isArray(opts.task_types) && opts.task_types.length ? opts.task_types : ["choice", "fill", "complete"];
  const includeHint = opts.include_hint !== false;

  return {
    id: `${opts.prefix || "ai"}_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    word,
    meaning,
    ipa,
    question: "",
    question_text: `Nghĩa của từ "${word}" là gì?`,
    hint: includeHint ? `Bắt đầu bằng chữ '${word[0]}' — ${meaning}` : "",
    context: example,
    definition_en: defEn,
    definition_vi: meaning,
    difficulty: diffList[index % diffList.length],
    timer: opts.timer || 15,
    points: 10,
    selected_task_type: taskTypes[0] || "choice",
    tasks: {
      choice: { enabled: taskTypes.includes("choice"), multiple: false, options },
      fill: { enabled: taskTypes.includes("fill"), answers: [word] },
      complete: { enabled: taskTypes.includes("complete"), patterns: buildCompletePatterns(word) },
    },
  };
}

const USER_WORDS_STORE = DICTIONARY_POOL.slice(0, 30).map(
  ([word, meaning_vi, ipa, definition_en, example_en], idx) => ({
    id: `uw_${idx + 1}`,
    word,
    default_meaning: meaning_vi,
    personal_translation: meaning_vi,
    personal_context: example_en || "",
    ipa,
    definition_en,
    example_en,
    encountered_count: 1,
    translated_count: 1,
    total_count: 2,
    validation_status: "verified",
    is_validated: true,
    has_meaning: true,
    last_seen: new Date().toISOString(),
  }),
);

function upsertMockUserWord(item = {}) {
  const cleanWord = String(item.word || "").trim().toLowerCase();
  if (!cleanWord) return;
  const meaning = String(item.meaning || item.default_meaning || item.definition_vi || "").trim();
  const existing = USER_WORDS_STORE.find((w) => w.word.toLowerCase() === cleanWord);
  const nowIso = new Date().toISOString();
  if (existing) {
    existing.encountered_count = (existing.encountered_count || 0) + 1;
    if (item.is_correct) {
      existing.translated_count = (existing.translated_count || 0) + 1;
    }
    existing.total_count = existing.encountered_count + (existing.translated_count || 0);
    existing.last_seen = nowIso;
    if (meaning && !existing.default_meaning) {
      existing.default_meaning = meaning;
      existing.has_meaning = true;
      existing.validation_status = "unverified";
    }
    if (meaning && !existing.personal_translation) {
      existing.personal_translation = meaning;
    }
    if (item.ipa && !existing.ipa) existing.ipa = item.ipa;
    if (item.definition_en && !existing.definition_en) existing.definition_en = item.definition_en;
    if ((item.example_en || item.context) && !existing.personal_context) {
      existing.personal_context = item.example_en || item.context;
    }
  } else {
    USER_WORDS_STORE.unshift({
      id: `uw_fc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      word: cleanWord,
      default_meaning: meaning,
      personal_translation: meaning,
      personal_context: item.example_en || item.context || "",
      ipa: item.ipa || "",
      definition_en: item.definition_en || "",
      example_en: item.example_en || item.context || "",
      encountered_count: 1,
      translated_count: item.is_correct ? 1 : 0,
      total_count: item.is_correct ? 2 : 1,
      validation_status: meaning ? "unverified" : "no_meaning",
      is_validated: false,
      has_meaning: Boolean(meaning),
      last_seen: nowIso,
    });
  }
}

function attachMockRoutes(middlewares) {
  middlewares.use(async (req, res, next) => {
    const rawUrl = req.url || "/";
    const [pathname, queryStr = ""] = rawUrl.split("?");
    const searchParams = new URLSearchParams(queryStr);

    if (
      !pathname.startsWith("/api/") &&
      !pathname.startsWith("/user/") &&
      !pathname.startsWith("/library")
    ) {
      return next();
    }

    // Health
    if (pathname === "/api/health" || pathname === "/health") {
      return sendJson(res, 200, { status: "ok" });
    }

    // Translation stream / simple / json
    if (
      req.method === "POST" &&
      (pathname === "/api/v1/translate/stream" ||
        pathname === "/api/v1/translate/simple" ||
        pathname === "/api/v1/translate" ||
        pathname === "/api/v1/translate/")
    ) {
      const body = await readJsonBody(req);
      const rawText = (body.text || body.raw_text || "").trim();
      const sourceLang = body.source?.source_lang || "vi";
      const targetLang = body.source?.target_lang || (sourceLang === "vi" ? "en" : "vi");
      const option = body.option || { translate: true, analysis: true, vocab: true };

      const translatedText = rawText
        ? await translateViaGoogle(rawText, sourceLang, targetLang)
        : "";
      const englishSentence = targetLang === "en" ? translatedText : rawText;
      const analysis = analyzeSentence(englishSentence);

      const contentWords = analysis.tokens
        .filter((t) => ["NOUN", "VERB", "ADJ", "ADV"].includes(t.pos) && t.text.length > 2)
        .slice(0, 6);

      const vocabularies = await Promise.all(
        contentWords.map(async (tok) => {
          const viMeaning =
            targetLang === "en"
              ? await translateViaGoogle(tok.text, "en", "vi")
              : await translateViaGoogle(tok.text, "en", "vi");
          return {
            word: tok.text,
            is_phrase: false,
            ipa: "",
            contextual_meaning: viMeaning.replace(/^\[VI\]\s*/, ""),
            concept_definition: `${tok.pos.toLowerCase()} in context: "${englishSentence}"`,
            definition_vi: "",
            simple_example: englishSentence,
            synonyms: [],
            antonyms: [],
          };
        }),
      );

      const events = [];
      if (option.translate !== false) {
        events.push({
          type_response: "TRANSLATE",
          data: {
            original_text: rawText,
            translated_text: translatedText,
            source_lang: sourceLang,
          },
        });
      }

      if (option.analysis !== false) {
        events.push({
          type_response: "ANALYSIS",
          data: {
            original_text: englishSentence,
            tokens: analysis.tokens,
            sentence_info: analysis.sentence_info,
            structure: analysis.structure,
          },
        });
      }

      if (option.vocab !== false) {
        events.push({
          type_response: "VOCAB",
          data: { vocabularies },
        });
      }

      if (pathname.endsWith("/stream") || pathname.endsWith("/simple")) {
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
        for (const ev of events) {
          res.write(JSON.stringify(ev) + "\n");
        }
        return res.end();
      }
      return sendJson(res, 200, events);
    }

    // Dictionary Cache for Flashcard Import
    if (
      req.method === "GET" &&
      (pathname === "/api/v1/flashcards/dictionary-cache" ||
        pathname === "/api/admin/flashcards/dictionary-cache")
    ) {
      const limit = Math.max(1, Math.min(5000, parseInt(searchParams.get("limit") || "200", 10) || 200));
      const offset = Math.max(0, parseInt(searchParams.get("offset") || "0", 10) || 0);
      const search = (searchParams.get("search") || "").trim().toLowerCase();

      let filtered = DICTIONARY_POOL.map(([word, meaning_vi, ipa, definition_en, example_en]) => ({
        id: `dict_${word}`,
        word,
        meaning_vi,
        ipa,
        definition_en,
        definition_vi: meaning_vi,
        example_en,
        audio_url: null,
      }));

      if (search) {
        filtered = filtered.filter(
          (item) =>
            item.word.toLowerCase().includes(search) ||
            item.meaning_vi.toLowerCase().includes(search),
        );
      }

      return sendJson(res, 200, filtered.slice(offset, offset + limit));
    }

    // AI Flashcard Generation (supports up to 300 cards)
    if (
      req.method === "POST" &&
      (pathname === "/api/v1/flashcards/generate-ai" ||
        pathname === "/api/admin/flashcards/generate-ai")
    ) {
      const body = await readJsonBody(req);
      const count = Math.max(1, Math.min(300, parseInt(body.count || "10", 10) || 10));
      const includeHint =
        body.include_hint !== undefined
          ? Boolean(body.include_hint)
          : body.hint !== undefined
            ? Boolean(body.hint)
            : true;
      const cards = [];
      for (let i = 0; i < count; i++) {
        const tuple = DICTIONARY_POOL[i % DICTIONARY_POOL.length];
        cards.push(
          makeRichCardFromTuple(tuple, i, {
            difficulty: body.difficulty,
            task_types: body.task_types,
            include_hint: includeHint,
            prefix: "ai",
          }),
        );
      }
      return sendJson(res, 200, cards);
    }

    // Flashcards list
    if (
      req.method === "GET" &&
      (pathname === "/api/admin/flashcards" || pathname === "/api/v1/flashcards")
    ) {
      return sendJson(res, 200, SAMPLE_SETS);
    }

    // Flashcard create
    if (
      req.method === "POST" &&
      (pathname === "/api/admin/flashcards" || pathname === "/api/v1/flashcards")
    ) {
      const body = await readJsonBody(req);
      const newSet = {
        ...body,
        id: `set-${Date.now()}`,
        card_count: Array.isArray(body.cards) ? body.cards.length : 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      SAMPLE_SETS.unshift(newSet);
      return sendJson(res, 200, newSet);
    }

    // Repetition config
    if (
      req.method === "GET" &&
      (pathname === "/api/admin/flashcards/repetition-config" ||
        pathname === "/api/v1/flashcards/repetition-config")
    ) {
      return sendJson(res, 200, { boxes: [1, 2, 5, 8, 14] });
    }

    // Flashcard single CRUD: GET / PUT / DELETE /api/admin/flashcards/:id
    const setDetailMatch = pathname.match(/^\/api\/(?:admin|v1)\/flashcards\/([^/]+)$/);
    if (setDetailMatch) {
      const setId = setDetailMatch[1];
      const idx = SAMPLE_SETS.findIndex((s) => s.id === setId);
      if (req.method === "GET") {
        if (idx === -1) return sendJson(res, 404, { detail: "Flashcard set not found" });
        return sendJson(res, 200, SAMPLE_SETS[idx]);
      }
      if (req.method === "PUT") {
        if (idx === -1) return sendJson(res, 404, { detail: "Flashcard set not found" });
        const body = await readJsonBody(req);
        SAMPLE_SETS[idx] = {
          ...SAMPLE_SETS[idx],
          ...body,
          id: setId,
          card_count: Array.isArray(body.cards)
            ? body.cards.length
            : SAMPLE_SETS[idx].card_count,
          updated_at: new Date().toISOString(),
        };
        return sendJson(res, 200, SAMPLE_SETS[idx]);
      }
      if (req.method === "DELETE") {
        if (idx !== -1) SAMPLE_SETS.splice(idx, 1);
        return sendJson(res, 200, { status: "success" });
      }
    }

    // Flashcard usage
    const usageMatch = pathname.match(/^\/api\/(?:admin|v1)\/flashcards\/([^/]+)\/usage$/);
    if (req.method === "GET" && usageMatch) {
      return sendJson(res, 200, {
        can_play: true,
        daily_limit: 0,
        remaining_attempts: 99999,
        require_login: false,
      });
    }

    // Flashcard start guest / authenticated
    const startMatch = pathname.match(
      /^\/api\/(?:admin|v1)\/flashcards\/([^/]+)\/(?:start-guest|start)$/,
    );
    if (req.method === "POST" && startMatch) {
      const setId = startMatch[1];
      const found = SAMPLE_SETS.find((s) => s.id === setId) || SAMPLE_SETS[0];
      let cards = found.cards || [];
      if (found.set_type === "system_dynamic" || found.is_dynamic) {
        const total = Math.max(1, Math.min(200, found.settings?.total_cards || 20));
        cards = DICTIONARY_POOL.slice(0, total).map((tuple, i) =>
          makeRichCardFromTuple(tuple, i, { prefix: "dyn_sys", timer: found.settings?.per_card_timer || 15 }),
        );
      }
      return sendJson(res, 200, {
        ...found,
        cards,
        session_id: `local-session-${Date.now()}`,
        usage: {
          can_play: true,
          daily_limit: 0,
          remaining_attempts: 99999,
        },
      });
    }

    // Flashcard submit answer
    if (
      req.method === "POST" &&
      (pathname === "/api/admin/flashcards/submit-answer" ||
        pathname === "/api/v1/flashcards/submit-answer")
    ) {
      const body = await readJsonBody(req);
      upsertMockUserWord(body);
      return sendJson(res, 200, {
        is_correct: Boolean(body.is_correct),
        points_earned: body.is_correct ? 10 : -2,
        score_delta: body.is_correct ? 10 : 0,
        new_proficiency: body.is_correct ? 25 : 0,
        proficiency: body.is_correct ? 25 : 0,
        leitner_box: body.is_correct ? 2 : 1,
      });
    }

    // Flashcard sync offline progress
    if (
      req.method === "POST" &&
      (pathname === "/api/admin/flashcards/sync-progress" ||
        pathname === "/api/v1/flashcards/sync-progress")
    ) {
      const body = await readJsonBody(req);
      const items = Array.isArray(body.items) ? body.items : [];
      items.forEach((it) => upsertMockUserWord(it));
      return sendJson(res, 200, { status: "success", synced_count: items.length });
    }

    // Flashcard session completed
    if (
      req.method === "POST" &&
      (pathname === "/api/admin/flashcards/session-completed" ||
        pathname === "/api/v1/flashcards/session-completed")
    ) {
      return sendJson(res, 200, {
        xp_gained: 20,
        total_xp: 120,
        streak: 1,
      });
    }

    // Library fallback
    if (pathname === "/library" || pathname.startsWith("/library/")) {
      return sendJson(res, 200, { topics: [] });
    }

    // Auth & User stubs
    if (pathname.startsWith("/api/v1/auth/")) {
      if (pathname === "/api/v1/auth/logout") {
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 401, {
        detail: "Authentication requires a configured backend server.",
      });
    }

    if (pathname === "/user/words" || pathname === "/api/user/words" || pathname === "/api/v1/user/words") {
      const limit = Math.max(1, Math.min(200, parseInt(searchParams.get("limit") || "50", 10) || 50));
      const offset = Math.max(0, parseInt(searchParams.get("offset") || "0", 10) || 0);
      const search = (searchParams.get("search") || "").trim().toLowerCase();

      let items = [...USER_WORDS_STORE];
      if (search) {
        items = items.filter(
          (it) =>
            it.word.toLowerCase().includes(search) ||
            (it.default_meaning || "").toLowerCase().includes(search) ||
            (it.personal_translation || "").toLowerCase().includes(search),
        );
      }
      return sendJson(res, 200, {
        items: items.slice(offset, offset + limit),
        total: items.length,
        limit,
        offset,
      });
    }

    if (pathname.startsWith("/user/")) {
      return sendJson(res, 200, { items: [], total: 0 });
    }

    return sendJson(res, 200, {});
  });
}

export default function mockApiPlugin() {
  return {
    name: "deeptranslate-mock-api",
    configureServer(server) {
      attachMockRoutes(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMockRoutes(server.middlewares);
    },
  };
}
