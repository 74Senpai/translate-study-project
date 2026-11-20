"""
Test Suite: Kiểm thử việc trích xuất và xác định nghĩa tiếng Việt của từ vựng theo ngữ cảnh câu (WSD).
Mỗi test case gồm:
- Một câu tiếng Anh đầu vào.
- Mảng các nghĩa mong đợi (chấp nhận được) cho từng từ trong câu.
Kết quả mong đợi: Nghĩa thực tế của từng từ được VocabService xác định phải nằm trong mảng mong đợi.
Hỗ trợ thống kê chi tiết số lượng từ ĐÚNG, SAI NGHĨA và KHÔNG TRÍCH XUẤT ĐƯỢC.
"""

import pytest
import asyncio
from typing import List, Dict, Any, Optional
from dataclasses import dataclass, field

from src.translate.services.embedding_service import EmbeddingService
from src.translate.services.vocab_service import VocabService


@dataclass
class SentenceVocabTestCase:
    id: str
    sentence: str
    # Map từ tiếng Anh (lemma hoặc word) -> Danh sách các nghĩa tiếng Việt hợp lệ được chấp nhận
    expected_meanings: Dict[str, List[str]]
    description: str = ""
    # Nếu True: tất cả từ trong expected_meanings BẮT BUỘC phải được trích xuất
    strict_extraction: bool = False


# ── DANH SÁCH BỘ TEST CASE ───────────────────────────────────────────────────

TEST_CASES: List[SentenceVocabTestCase] = [
    SentenceVocabTestCase(
        id="TC01_FINANCIAL_BANK",
        description="Từ 'bank' mang nghĩa tài chính (ngân hàng), không phải bờ sông",
        sentence="She deposited money in the bank account yesterday.",
        expected_meanings={
            "bank": ["ngân hàng", "nhà băng"],
            "money": ["tiền", "tiền bạc", "tiền tệ"],
            "deposit": ["gửi", "gửi tiền", "tiền gửi", "đặt cọc", "nộp tiền", "gửi vào"],
            "account": ["tài khoản"],
        },
    ),
    SentenceVocabTestCase(
        id="TC02_RIVER_BANK",
        description="Từ 'bank' mang nghĩa tự nhiên (bờ sông), không phải tổ chức tài chính",
        sentence="The boy sat on the river bank and caught a big fish.",
        expected_meanings={
            "bank": ["bờ", "bờ sông", "bờ đê", "dải đất", "con đê", "bên bờ"],
            "river": ["sông", "dòng sông"],
            "catch": ["bắt", "câu", "bắt được", "câu được"],
            "fish": ["cá", "con cá"],
        },
    ),
    SentenceVocabTestCase(
        id="TC03_MEDICAL_PATIENT",
        description="Từ 'patient' là danh từ (bệnh nhân), không phải tính từ kiên nhẫn",
        sentence="The doctor examined the sick patient in the hospital.",
        expected_meanings={
            "doctor": ["bác sĩ", "bác sỹ", "thầy thuốc"],
            "patient": ["bệnh nhân", "người bệnh"],
            "examine": ["khám", "kiểm tra", "xem xét"],
            "hospital": ["bệnh viện", "nhà thương", "bệnh xá"],
        },
    ),
    SentenceVocabTestCase(
        id="TC04_ADJECTIVE_PATIENT",
        description="Từ 'patient' là tính từ (kiên nhẫn, nhẫn nại), không phải bệnh nhân",
        sentence="Please be patient while the customer is waiting in line.",
        expected_meanings={
            "patient": ["kiên nhẫn", "nhẫn nại", "kiên trì", "chịu đựng"],
            "wait": ["chờ", "đợi", "chờ đợi"],
            "customer": ["khách hàng", "khách"],
            "line": ["hàng", "dòng", "xếp hàng"],
        },
    ),
    SentenceVocabTestCase(
        id="TC05_TECH_MOUSE",
        description="Từ 'mouse' mang nghĩa chuột máy tính, không phải con chuột gặm nhấm",
        sentence="He clicked the wireless mouse to open the application.",
        expected_meanings={
            "mouse": ["chuột", "con chuột", "chuột máy tính"],
            "wireless": ["không dây", "không có dây"],
            "click": ["nhấp", "bấm", "nhấp chuột", "bấm chuột"],
            "open": ["mở"],
            "application": ["ứng dụng", "phần mềm"],
        },
    ),
    SentenceVocabTestCase(
        id="TC06_ANIMAL_MOUSE",
        description="Từ 'mouse' mang nghĩa con vật (động vật gặm nhấm)",
        sentence="The hungry cat chased a small mouse in the kitchen.",
        expected_meanings={
            "mouse": ["chuột", "con chuột"],
            "cat": ["mèo", "con mèo"],
            "kitchen": ["bếp", "nhà bếp", "phòng bếp"],
            "hungry": ["đói", "đói bụng"],
        },
    ),
    SentenceVocabTestCase(
        id="TC07_TRANSPORT_DRIVE",
        description="Động từ 'drive' (lái xe) và danh từ phương tiện 'car'",
        sentence="He drives a fast car on the highway every morning.",
        expected_meanings={
            "drive": ["lái", "lái xe", "chạy xe", "đi xe"],
            "car": ["xe", "xe hơi", "ô tô", "xe ô tô"],
            "highway": ["xa lộ", "đường cao tốc", "quốc lộ", "đường chính"],
            "fast": ["nhanh", "chạy nhanh"],
        },
    ),
    SentenceVocabTestCase(
        id="TC08_EDUCATION_TEACH",
        description="Thuật ngữ giáo dục: teacher (giáo viên), student (học sinh), lesson (bài học)",
        sentence="The teacher explained the difficult lesson to every student.",
        expected_meanings={
            "teacher": ["giáo viên", "thầy giáo", "cô giáo", "người hướng dẫn"],
            "explain": ["giải thích", "giảng giải", "trình bày"],
            "lesson": ["bài học", "tiết học"],
            "student": ["học sinh", "sinh viên", "học viên"],
            "difficult": ["khó", "khó khăn", "phức tạp"],
        },
    ),
    SentenceVocabTestCase(
        id="TC09_FRUIT_APPLE",
        description="Từ 'apple' là trái cây (quả táo) trong ngữ cảnh ẩm thực",
        sentence="She ate a sweet red apple for breakfast.",
        expected_meanings={
            "apple": ["táo", "quả táo", "trái táo"],
            "sweet": ["ngọt", "ngọt ngào"],
            "red": ["đỏ", "màu đỏ"],
            "breakfast": ["bữa sáng", "điểm tâm"],
        },
    ),
    SentenceVocabTestCase(
        id="TC10_TECH_BRANCH",
        description="Từ 'branch' là chi nhánh tổ chức/công ty",
        sentence="The company opened a new branch in the city center.",
        expected_meanings={
            "branch": ["chi nhánh", "nhánh"],
            "company": ["công ty"],
            "open": ["mở", "khai trương"],
            "new": ["mới"],
            "city center": ["trung tâm thành phố"],
        },
    ),

    # ============================================================
    # GROUP 1: POLYSEMY - MỘT TỪ NHIỀU NGHĨA
    # ============================================================

    SentenceVocabTestCase(
        id="TC11_BAT_ANIMAL",
        description="Bat mang nghĩa con dơi, không phải gậy bóng chày",
        sentence="A bat flew out of the cave during the night.",
        expected_meanings={
            "bat": ["con dơi", "dơi"],
            "cave": ["hang động", "hang"],
            "flew": ["bay", "đã bay"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC12_BAT_SPORT",
        description="Bat mang nghĩa gậy bóng chày",
        sentence="The baseball player swung his bat and hit the ball.",
        expected_meanings={
            "bat": ["gậy bóng chày", "gậy đánh bóng", "gậy"],
            "player": ["người chơi", "cầu thủ"],
            "swung": ["vung", "vung lên", "xoay"],
            "hit": ["đánh", "đập", "đánh trúng"],
            "ball": ["quả bóng", "bóng"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC13_BARK_DOG",
        description="Bark là tiếng chó sủa",
        sentence="The dog barked loudly when the stranger approached the house.",
        expected_meanings={
            "bark": ["sủa", "tiếng sủa"],
            "dog": ["chó", "con chó"],
            "stranger": ["người lạ", "kẻ lạ mặt"],
            "approach": ["tiến đến", "tiếp cận"],
            "house": ["nhà", "ngôi nhà"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC14_BARK_TREE",
        description="Bark là vỏ cây",
        sentence="The rough bark of the old tree was covered with moss.",
        expected_meanings={
            "bark": ["vỏ cây"],
            "rough": ["thô ráp", "xù xì", "gồ ghề"],
            "tree": ["cây"],
            "moss": ["rêu"],
            "cover": ["bao phủ", "phủ", "che", "che đậy", "che phủ"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC15_LIGHT_ADJECTIVE",
        description="Light mang nghĩa nhẹ, không phải ánh sáng",
        sentence="This lightweight laptop is very light and easy to carry.",
        expected_meanings={
            "light": ["nhẹ", "nhẹ cân"],
            "laptop": ["máy tính xách tay", "laptop"],
            "easy": ["dễ", "dễ dàng"],
            "carry": ["mang", "mang theo", "xách"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC16_LIGHT_NOUN",
        description="Light mang nghĩa ánh sáng",
        sentence="The sunlight provides natural light for the entire room.",
        expected_meanings={
            "light": ["ánh sáng", "ánh sáng tự nhiên"],
            "sunlight": ["ánh sáng mặt trời", "ánh nắng"],
            "natural": ["tự nhiên"],
            "room": ["phòng", "căn phòng"],
            "provide": ["cung cấp", "đem lại"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC17_CHARGE_FINANCIAL",
        description="Charge mang nghĩa tính phí",
        sentence="The hotel charged me fifty dollars for one night.",
        expected_meanings={
            "charge": ["tính phí", "thu phí", "tính tiền", "cước"],
            "hotel": ["khách sạn"],
            "dollar": ["đô la", "đồng đô la"],
            "night": ["đêm", "buổi tối"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC18_CHARGE_ELECTRICITY",
        description="Charge mang nghĩa sạc điện",
        sentence="I need to charge my phone because its battery is almost empty.",
        expected_meanings={
            "charge": ["sạc", "nạp điện"],
            "phone": ["điện thoại"],
            "battery": ["pin", "ắc quy"],
            "empty": ["hết", "cạn", "trống rỗng"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC19_SEAL_ANIMAL",
        description="Seal mang nghĩa hải cẩu",
        sentence="The seal was swimming in the cold ocean water.",
        expected_meanings={
            "seal": ["hải cẩu", "con hải cẩu"],
            "swim": ["bơi"],
            "ocean": ["đại dương", "biển"],
            "cold": ["lạnh"],
            "water": ["nước"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC20_SEAL_DOCUMENT",
        description="Seal mang nghĩa con dấu hoặc niêm phong",
        sentence="The official document bears the company's red seal.",
        expected_meanings={
            "seal": ["con dấu", "dấu", "dấu niêm phong"],
            "official": ["chính thức"],
            "document": ["tài liệu", "văn bản"],
            "company": ["công ty"],
            "red": ["đỏ"],
        },
        strict_extraction=True,
    ),

    # ============================================================
    # GROUP 2: PART OF SPEECH - PHÂN BIỆT TỪ LOẠI
    # ============================================================

    SentenceVocabTestCase(
        id="TC21_BOOK_VERB",
        description="Book là động từ, mang nghĩa đặt trước",
        sentence="She booked a hotel room for her vacation.",
        expected_meanings={
            "book": ["đặt trước", "đặt chỗ", "đặt phòng"],
            "hotel": ["khách sạn"],
            "room": ["phòng"],
            "vacation": ["kỳ nghỉ", "kỳ nghỉ phép"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC22_BOOK_NOUN",
        description="Book là danh từ, mang nghĩa quyển sách",
        sentence="He borrowed an interesting book from the library.",
        expected_meanings={
            "book": ["sách", "quyển sách", "cuốn sách"],
            "borrow": ["mượn"],
            "interesting": ["thú vị", "hấp dẫn"],
            "library": ["thư viện"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC23_WATCH_VERB",
        description="Watch là động từ xem hoặc theo dõi",
        sentence="They watched a documentary about climate change.",
        expected_meanings={
            "watch": ["xem", "theo dõi"],
            "documentary": ["phim tài liệu"],
            "climate": ["khí hậu"],
            "change": ["sự thay đổi", "thay đổi"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC24_WATCH_NOUN",
        description="Watch là danh từ đồng hồ đeo tay",
        sentence="My grandfather gave me an expensive watch for my birthday.",
        expected_meanings={
            "watch": ["đồng hồ", "đồng hồ đeo tay"],
            "grandfather": ["ông", "ông nội", "ông ngoại"],
            "expensive": ["đắt", "đắt tiền"],
            "birthday": ["sinh nhật"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC25_MEAN_VERB",
        description="Mean là động từ mang nghĩa có nghĩa là",
        sentence="What does this English expression mean?",
        expected_meanings={
            "mean": ["có nghĩa là", "nghĩa là"],
            "expression": ["biểu thức", "cách diễn đạt", "thành ngữ"],
        },
        strict_extraction=True,
    ),

    # ============================================================
    # GROUP 3: PHRASAL VERBS - CỤM ĐỘNG TỪ
    # ============================================================

    SentenceVocabTestCase(
        id="TC26_GIVE_UP",
        description="Give up mang nghĩa từ bỏ, không dịch riêng từng từ",
        sentence="He decided to give up smoking after many years.",
        expected_meanings={
            "give up": ["từ bỏ", "bỏ"],
            "decide": ["quyết định"],
            "smoking": ["việc hút thuốc", "hút thuốc"],
            "year": ["năm"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC27_LOOK_AFTER",
        description="Look after mang nghĩa chăm sóc",
        sentence="She looks after her younger brother while their parents work.",
        expected_meanings={
            "look after": ["chăm sóc", "trông nom", "chăm nom"],
            "younger": ["nhỏ tuổi hơn", "em", "trẻ hơn"],
            "brother": ["anh trai", "em trai"],
            "parent": ["cha mẹ", "bố mẹ"],
            "work": ["làm việc"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC28_FIND_OUT",
        description="Find out mang nghĩa tìm ra hoặc phát hiện",
        sentence="The detective tried to find out who stole the valuable painting.",
        expected_meanings={
            "find out": ["tìm ra", "phát hiện", "tìm hiểu", "xác định"],
            "detective": ["thám tử", "điều tra viên"],
            "steal": ["đánh cắp", "ăn trộm"],
            "valuable": ["có giá trị", "quý giá"],
            "painting": ["bức tranh", "tranh vẽ"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC29_TAKE_OFF",
        description="Take off mang nghĩa cất cánh trong ngữ cảnh hàng không",
        sentence="The airplane took off despite the heavy rain.",
        expected_meanings={
            "take off": ["cất cánh"],
            "airplane": ["máy bay"],
            "despite": ["mặc dù", "bất chấp"],
            "heavy": ["nặng", "dữ dội"],
            "rain": ["mưa", "cơn mưa"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC30_RUN_OUT_OF",
        description="Run out of mang nghĩa cạn kiệt hoặc hết",
        sentence="We have run out of fresh water during the journey.",
        expected_meanings={
            "run out of": ["hết", "cạn kiệt", "không còn"],
            "fresh": ["tươi", "sạch", "nước ngọt"],
            "water": ["nước"],
            "journey": ["hành trình", "chuyến đi"],
        },
        strict_extraction=True,
    ),

    # ============================================================
    # GROUP 4: IDIOMS - THÀNH NGỮ
    # ============================================================

    SentenceVocabTestCase(
        id="TC31_IDIOM_BREAK_THE_ICE",
        description="Break the ice mang nghĩa phá vỡ sự ngại ngùng",
        sentence="He told a funny joke to break the ice at the meeting.",
        expected_meanings={
            "break the ice": [
                "phá vỡ sự ngại ngùng",
                "phá tan bầu không khí im lặng",
                "làm quen",
            ],
            "funny": ["hài hước", "buồn cười"],
            "joke": ["trò đùa", "câu chuyện cười"],
            "meeting": ["cuộc họp", "buổi gặp mặt"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC32_IDIOM_UNDER_THE_WEATHER",
        description="Under the weather mang nghĩa cảm thấy không khỏe",
        sentence="I am feeling under the weather today, so I will stay home.",
        expected_meanings={
            "under the weather": [
                "không khỏe",
                "cảm thấy không khỏe",
                "khó chịu trong người",
            ],
            "feel": ["cảm thấy"],
            "today": ["hôm nay"],
            "stay": ["ở lại"],
            "home": ["nhà", "ở nhà"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC33_IDIOM_ONCE_IN_A_BLUE_MOON",
        description="Once in a blue moon mang nghĩa rất hiếm khi",
        sentence="He visits his hometown once in a blue moon.",
        expected_meanings={
            "once in a blue moon": [
                "rất hiếm khi",
                "thỉnh thoảng rất hiếm",
                "lâu lâu mới",
            ],
            "visit": ["thăm", "ghé thăm"],
            "hometown": ["quê hương", "quê nhà"],
        },
        strict_extraction=True,
    ),

    # ============================================================
    # GROUP 5: BUSINESS & ACADEMIC VOCABULARY
    # ============================================================

    SentenceVocabTestCase(
        id="TC34_BUSINESS_PROFIT",
        description="Profit mang nghĩa lợi nhuận trong kinh doanh",
        sentence="The company increased its annual profit by twenty percent.",
        expected_meanings={
            "profit": ["lợi nhuận", "tiền lãi"],
            "company": ["công ty"],
            "increase": ["tăng", "gia tăng"],
            "annual": ["hằng năm", "hàng năm"],
            "percent": ["phần trăm"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC35_ACADEMIC_CONDUCT_RESEARCH",
        description="Conduct mang nghĩa tiến hành trong nghiên cứu khoa học",
        sentence="Researchers conducted an experiment to investigate the effects of pollution.",
        expected_meanings={
            "researcher": ["nhà nghiên cứu"],
            "conduct": ["tiến hành", "thực hiện"],
            "experiment": ["thí nghiệm", "thử nghiệm"],
            "investigate": ["điều tra", "nghiên cứu", "khảo sát"],
            "effect": ["tác động", "ảnh hưởng"],
            "pollution": ["ô nhiễm"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC36_CURRENT_ELECTRICITY",
        description="current = dòng điện",
        sentence="A strong electric current flows through the copper wire.",
        expected_meanings={
            "current": ["dòng điện", "cường độ dòng điện"],
            "electric": ["điện", "thuộc về điện"],
            "flow": ["chảy", "truyền"],
            "copper": ["đồng"],
            "wire": ["dây điện", "dây dẫn"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC37_CURRENT_PRESENT",
        description="current = hiện tại, đương thời",
        sentence="The current manager will retire at the end of this year.",
        expected_meanings={
            "current": ["hiện tại", "đương nhiệm", "đương thời", "hiện thời"],
            "manager": ["người quản lý", "quản lý", "giám đốc"],
            "retire": ["nghỉ hưu"],
            "year": ["năm"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC38_SPRING_SEASON",
        description="spring = mùa xuân",
        sentence="Many flowers bloom in spring after the cold winter.",
        expected_meanings={
            "spring": ["mùa xuân"],
            "flower": ["hoa"],
            "bloom": ["nở", "ra hoa"],
            "winter": ["mùa đông"],
            "cold": ["lạnh"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC39_SPRING_MECHANICAL",
        description="spring = lò xo",
        sentence="The metal spring inside the machine needs to be replaced.",
        expected_meanings={
            "spring": ["lò xo", "nhíp"],
            "metal": ["kim loại"],
            "machine": ["máy", "máy móc"],
            "replace": ["thay thế", "thay"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC40_SCALE_MEASURE",
        description="scale = cân, cân đo",
        sentence="Please use the kitchen scale to weigh the flour accurately.",
        expected_meanings={
            "scale": ["cái cân", "cân"],
            "kitchen": ["nhà bếp", "bếp"],
            "weigh": ["cân", "cân trọng lượng"],
            "flour": ["bột mì", "bột"],
            "accurately": ["chính xác"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC41_SCALE_SIZE",
        description="scale = quy mô, tỷ lệ",
        sentence="The project expanded on a global scale within two years.",
        expected_meanings={
            "scale": ["quy mô", "tầm cỡ"],
            "project": ["dự án"],
            "expand": ["mở rộng", "phát triển"],
            "global": ["toàn cầu", "toàn thế giới"],
            "year": ["năm"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC42_FILE_COMPUTER",
        description="file = tập tin máy tính",
        sentence="Save the document as a PDF file before closing the program.",
        expected_meanings={
            "file": ["tập tin", "tệp", "tệp tin"],
            "save": ["lưu"],
            "document": ["tài liệu", "văn bản"],
            "close": ["đóng"],
            "program": ["chương trình", "phần mềm"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC43_FILE_OFFICIAL",
        description="file = hồ sơ, tài liệu lưu trữ",
        sentence="The lawyer reviewed the client's medical file before the hearing.",
        expected_meanings={
            "file": ["hồ sơ", "tập hồ sơ"],
            "lawyer": ["luật sư"],
            "review": ["xem xét", "rà soát", "đánh giá"],
            "client": ["khách hàng", "thân chủ"],
            "medical": ["thuộc y tế", "y khoa"],
            "hearing": ["phiên điều trần", "buổi xét xử"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC44_DRAFT_DOCUMENT",
        description="draft = bản nháp",
        sentence="I sent my first draft of the research paper to my supervisor.",
        expected_meanings={
            "draft": ["bản nháp", "bản thảo"],
            "research": ["nghiên cứu"],
            "paper": ["bài báo", "bài viết", "bài nghiên cứu"],
            "supervisor": ["người hướng dẫn", "giám sát viên", "người giám sát"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC45_DRAFT_AIR",
        description="draft = luồng gió lùa",
        sentence="Close the window because a cold draft is coming into the room.",
        expected_meanings={
            "draft": ["luồng gió", "gió lùa"],
            "close": ["đóng"],
            "window": ["cửa sổ"],
            "cold": ["lạnh"],
            "room": ["phòng", "căn phòng"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC46_INTEREST_FINANCE",
        description="interest = tiền lãi",
        sentence="The bank pays interest on savings accounts every month.",
        expected_meanings={
            "interest": ["tiền lãi", "lãi suất", "tiền lãi tiết kiệm"],
            "bank": ["ngân hàng"],
            "pay": ["trả", "thanh toán"],
            "saving": ["tiết kiệm", "khoản tiết kiệm"],
            "account": ["tài khoản"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC47_INTEREST_CURIOSITY",
        description="interest = sự quan tâm, hứng thú",
        sentence="She has a strong interest in classical music and history.",
        expected_meanings={
            "interest": ["sự quan tâm", "hứng thú", "niềm yêu thích"],
            "strong": ["mạnh", "lớn"],
            "classical": ["cổ điển"],
            "music": ["âm nhạc"],
            "history": ["lịch sử"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC48_CAPITAL_CITY",
        description="capital = thủ đô",
        sentence="Paris is the capital of France and attracts millions of tourists.",
        expected_meanings={
            "capital": ["thủ đô"],
            "attract": ["thu hút"],
            "million": ["triệu", "hàng triệu"],
            "tourist": ["khách du lịch", "du khách"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC49_CAPITAL_FINANCE",
        description="capital = vốn",
        sentence="The startup needs additional capital to develop its new product.",
        expected_meanings={
            "capital": ["vốn", "nguồn vốn", "tư bản"],
            "startup": ["công ty khởi nghiệp", "doanh nghiệp khởi nghiệp"],
            "additional": ["bổ sung", "thêm"],
            "develop": ["phát triển"],
            "product": ["sản phẩm"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC50_FINE_PENALTY",
        description="fine = tiền phạt",
        sentence="Drivers must pay a fine if they park illegally.",
        expected_meanings={
            "fine": ["tiền phạt", "khoản phạt"],
            "driver": ["tài xế", "người lái xe"],
            "pay": ["trả", "nộp"],
            "park": ["đỗ xe", "đậu xe"],
            "illegally": ["trái phép", "bất hợp pháp"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC51_FINE_QUALITY",
        description="fine = tốt, đẹp, tinh tế",
        sentence="The artist used a fine brush to paint delicate details.",
        expected_meanings={
            "fine": ["tinh", "mảnh", "nhỏ", "tinh tế"],
            "artist": ["nghệ sĩ", "họa sĩ"],
            "brush": ["cọ", "bút lông"],
            "paint": ["vẽ", "sơn"],
            "delicate": ["tinh xảo", "tinh tế", "mỏng manh"],
            "detail": ["chi tiết"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC52_MATCH_COMPETITION",
        description="match = trận đấu",
        sentence="Our team won the football match by three goals.",
        expected_meanings={
            "match": ["trận đấu", "cuộc thi đấu"],
            "team": ["đội", "đội tuyển"],
            "win": ["thắng", "chiến thắng"],
            "football": ["bóng đá"],
            "goal": ["bàn thắng"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC53_MATCH_COMPATIBLE",
        description="match = phù hợp, tương xứng",
        sentence="The blue curtains match the color of the sofa perfectly.",
        expected_meanings={
            "match": ["phù hợp", "hợp với", "tương xứng", "đồng bộ"],
            "curtain": ["rèm cửa", "màn cửa"],
            "color": ["màu sắc", "màu"],
            "sofa": ["ghế sofa", "ghế dài"],
            "perfectly": ["hoàn hảo", "một cách hoàn hảo"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC54_PLANT_FACTORY",
        description="plant = nhà máy, cơ sở sản xuất",
        sentence="The car plant employs thousands of workers in this region.",
        expected_meanings={
            "plant": ["nhà máy", "xí nghiệp", "cơ sở sản xuất"],
            "car": ["ô tô", "xe hơi"],
            "employ": ["thuê", "tuyển dụng", "sử dụng lao động"],
            "thousand": ["nghìn", "ngàn"],
            "worker": ["công nhân", "người lao động"],
            "region": ["khu vực", "vùng"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC55_PLANT_LIVING",
        description="plant = thực vật, cây",
        sentence="This tropical plant grows well in warm and humid environments.",
        expected_meanings={
            "plant": ["thực vật", "cây", "loài cây"],
            "tropical": ["nhiệt đới"],
            "grow": ["phát triển", "mọc", "sinh trưởng"],
            "warm": ["ấm"],
            "humid": ["ẩm", "ẩm ướt"],
            "environment": ["môi trường"],
        },
        strict_extraction=True,
    ),

    # ============================================================
    # PHRASAL VERBS: NGHĨA KHÁC NHAU THEO NGỮ CẢNH
    # ============================================================
    SentenceVocabTestCase(
        id="TC56_TURN_DOWN_REJECT",
        description="turn down = từ chối lời đề nghị",
        sentence="She turned down the job offer because the salary was too low.",
        expected_meanings={
            "turn down": ["từ chối", "khước từ"],
            "job": ["công việc", "việc làm"],
            "offer": ["lời đề nghị", "đề nghị"],
            "salary": ["mức lương", "tiền lương", "tiền công", "lương"],
            "low": ["thấp"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC57_TURN_DOWN_VOLUME",
        description="turn down = giảm âm lượng",
        sentence="Could you turn down the television? It is too loud.",
        expected_meanings={
            "turn down": ["giảm", "vặn nhỏ", "giảm âm lượng"],
            "television": ["ti vi", "tivi", "truyền hình", "tv"],
            "loud": ["to", "ồn", "lớn tiếng"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC58_LOOK_UP_DICTIONARY",
        description="look up = tra cứu thông tin",
        sentence="You can look up unfamiliar words in an English dictionary.",
        expected_meanings={
            "look up": ["tra cứu", "tìm kiếm thông tin", "tham khảo", "tra"],
            "unfamiliar": ["không quen thuộc", "lạ"],
            "word": ["từ", "từ vựng"],
            "dictionary": ["từ điển"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC59_LOOK_UP_SKY",
        description="look up = ngước nhìn lên",
        sentence="He looked up at the stars shining above the mountains.",
        expected_meanings={
            "look up": ["ngước nhìn", "nhìn lên"],
            "star": ["ngôi sao", "sao"],
            "shine": ["tỏa sáng", "chiếu sáng"],
            "above": ["phía trên", "bên trên"],
            "mountain": ["núi", "ngọn núi"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC60_PUT_OFF_POSTPONE",
        description="put off = trì hoãn",
        sentence="They had to put off the meeting until next Monday.",
        expected_meanings={
            "put off": ["trì hoãn", "hoãn lại", "dời lại"],
            "meeting": ["cuộc họp", "buổi họp"],
            "until": ["cho đến", "đến khi"],
            "Monday": ["thứ Hai"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC61_PUT_ON_CLOTHES",
        description="put on = mặc, đeo quần áo",
        sentence="She put on her coat before leaving the house.",
        expected_meanings={
            "put on": ["mặc", "mặc vào", "khoác lên"],
            "coat": ["áo khoác"],
            "before": ["trước khi"],
            "leave": ["rời khỏi", "ra khỏi"],
            "house": ["nhà"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC62_TAKE_OVER_CONTROL",
        description="take over = tiếp quản",
        sentence="A larger company plans to take over the small business.",
        expected_meanings={
            "take over": ["tiếp quản", "thâu tóm", "nắm quyền kiểm soát"],
            "larger": ["lớn hơn"],
            "company": ["công ty"],
            "plan": ["lên kế hoạch", "dự định"],
            "business": ["doanh nghiệp", "việc kinh doanh"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC63_GET_OVER_ILLNESS",
        description="get over = hồi phục sau bệnh",
        sentence="It took him two weeks to get over the flu.",
        expected_meanings={
            "get over": ["hồi phục", "khỏi bệnh", "bình phục"],
            "week": ["tuần"],
            "flu": ["bệnh cúm", "cúm"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC64_CALL_OFF_CANCEL",
        description="call off = hủy bỏ",
        sentence="The organizers called off the outdoor concert because of the storm.",
        expected_meanings={
            "call off": ["hủy bỏ", "hoãn hủy"],
            "organizer": ["người tổ chức", "ban tổ chức"],
            "outdoor": ["ngoài trời"],
            "concert": ["buổi hòa nhạc", "buổi biểu diễn"],
            "storm": ["cơn bão", "bão"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC65_MAKE_UP_INVENT",
        description="make up = bịa ra câu chuyện",
        sentence="The child made up an excuse to avoid doing his homework.",
        expected_meanings={
            "make up": ["bịa ra", "nghĩ ra", "dựng chuyện"],
            "excuse": ["lý do", "lời bào chữa", "cái cớ"],
            "avoid": ["tránh"],
            "homework": ["bài tập về nhà"],
        },
        strict_extraction=True,
    ),

    # ============================================================
    # GRAMMATICAL / CONTEXTUAL DISAMBIGUATION
    # ============================================================
    SentenceVocabTestCase(
        id="TC66_SINCE_TIME",
        description="since = kể từ khi, chỉ mốc thời gian",
        sentence="She has worked at this company since 2020.",
        expected_meanings={
            "since": ["kể từ", "từ khi"],
            "work": ["làm việc"],
            "company": ["công ty"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC67_SINCE_REASON",
        description="since = bởi vì, chỉ nguyên nhân",
        sentence="Since it was raining heavily, we decided to stay indoors.",
        expected_meanings={
            "since": ["bởi vì", "vì", "do"],
            "rain": ["mưa"],
            "heavily": ["nặng hạt", "dữ dội"],
            "decide": ["quyết định"],
            "stay": ["ở lại"],
            "indoors": ["trong nhà"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC68_WHILE_TIME",
        description="while = trong khi, chỉ hai hành động đồng thời",
        sentence="I listened to music while I was cooking dinner.",
        expected_meanings={
            "while": ["trong khi", "trong lúc"],
            "listen": ["nghe"],
            "music": ["âm nhạc", "nhạc"],
            "cook": ["nấu ăn"],
            "dinner": ["bữa tối"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC69_WHILE_CONTRAST",
        description="while = trong khi đó, thể hiện sự tương phản",
        sentence="Some people prefer working alone, while others enjoy teamwork.",
        expected_meanings={
            "while": ["trong khi", "trái lại", "trong khi đó"],
            "prefer": ["thích hơn", "ưa thích"],
            "work": ["làm việc"],
            "alone": ["một mình", "riêng lẻ"],
            "other": ["những người khác"],
            "enjoy": ["thích", "tận hưởng"],
            "teamwork": ["làm việc nhóm", "tinh thần đồng đội"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC70_AS_ROLE",
        description="as = với tư cách là",
        sentence="She works as a software engineer for an international company.",
        expected_meanings={
            "as": ["với tư cách là", "là"],
            "software": ["phần mềm"],
            "engineer": ["kỹ sư"],
            "international": ["quốc tế"],
            "company": ["công ty"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC71_AS_REASON",
        description="as = bởi vì",
        sentence="As the road was blocked, the driver chose another route.",
        expected_meanings={
            "as": ["bởi vì", "vì", "do"],
            "road": ["con đường", "đường"],
            "block": ["chặn", "bị chặn"],
            "driver": ["tài xế", "người lái xe"],
            "choose": ["chọn", "lựa chọn"],
            "route": ["tuyến đường", "lộ trình"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC72_PRESENT_NOUN",
        description="present = món quà, danh từ",
        sentence="He bought a birthday present for his younger sister.",
        expected_meanings={
            "present": ["món quà", "quà tặng"],
            "birthday": ["sinh nhật"],
            "buy": ["mua"],
            "younger": ["nhỏ tuổi hơn"],
            "sister": ["chị gái", "em gái"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC73_PRESENT_VERB",
        description="present = trình bày, động từ",
        sentence="The students will present their findings at the conference.",
        expected_meanings={
            "present": ["trình bày", "thuyết trình", "giới thiệu"],
            "student": ["học sinh", "sinh viên"],
            "finding": ["phát hiện", "kết quả nghiên cứu"],
            "conference": ["hội nghị", "hội thảo"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC74_OBJECT_NOUN",
        description="object = đồ vật, danh từ",
        sentence="The police found a strange object near the entrance.",
        expected_meanings={
            "object": ["đồ vật", "vật thể", "vật"],
            "police": ["cảnh sát"],
            "find": ["tìm thấy", "phát hiện"],
            "strange": ["kỳ lạ", "lạ"],
            "entrance": ["lối vào", "cửa vào"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC75_OBJECT_VERB",
        description="object = phản đối, động từ",
        sentence="Several residents objected to the construction of the new airport.",
        expected_meanings={
            "object": ["phản đối", "không đồng tình"],
            "resident": ["cư dân", "người dân"],
            "construction": ["việc xây dựng", "sự xây dựng"],
            "airport": ["sân bay"],
        },
        strict_extraction=True,
    ),

    # ============================================================
    # MORPHOLOGY / INFLECTION / COMPLEX CONTEXT
    # ============================================================
    SentenceVocabTestCase(
        id="TC76_RUN_NOUN",
        description="run = lượt chạy, danh từ",
        sentence="She completed a five-kilometer run before breakfast.",
        expected_meanings={
            "run": ["lượt chạy", "cuộc chạy", "chạy bộ"],
            "complete": ["hoàn thành"],
            "kilometer": ["ki-lô-mét", "kilomet"],
            "breakfast": ["bữa sáng"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC77_RUN_BUSINESS",
        description="run = điều hành, quản lý doanh nghiệp",
        sentence="Her parents run a successful family restaurant.",
        expected_meanings={
            "run": ["điều hành", "quản lý", "kinh doanh"],
            "parent": ["cha mẹ", "bố mẹ"],
            "successful": ["thành công"],
            "family": ["gia đình"],
            "restaurant": ["nhà hàng", "quán ăn"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC78_BREAK_NOUN",
        description="break = giờ nghỉ",
        sentence="Let's take a short break after two hours of studying.",
        expected_meanings={
            "break": ["giờ nghỉ", "khoảng nghỉ", "sự nghỉ ngơi"],
            "short": ["ngắn"],
            "hour": ["giờ", "tiếng"],
            "study": ["học", "việc học"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC79_BREAK_VERB",
        description="break = làm vỡ, phá vỡ",
        sentence="Be careful not to break the fragile glass vase.",
        expected_meanings={
            "break": ["làm vỡ", "phá vỡ", "đập vỡ"],
            "careful": ["cẩn thận"],
            "fragile": ["dễ vỡ", "mong manh"],
            "glass": ["thủy tinh"],
            "vase": ["bình hoa", "lọ hoa"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC80_MEANING_CONTEXT_NEGATION",
        description="Kiểm tra ngữ cảnh phủ định và sắc thái của mean",
        sentence="His silence does not mean that he agrees with the decision.",
        expected_meanings={
            "silence": ["sự im lặng", "im lặng"],
            "mean": ["có nghĩa là", "không có nghĩa là"],
            "agree": ["đồng ý", "tán thành"],
            "decision": ["quyết định"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC81_BANK_VERB",
        description="bank = gửi tiền vào ngân hàng, động từ",
        sentence="Many employees bank their salaries at the same financial institution.",
        expected_meanings={
            "bank": ["gửi tiền vào ngân hàng", "giao dịch ngân hàng", "gửi tiền", "tiền gửi"],
            "employee": ["nhân viên", "người lao động"],
            "salary": ["lương", "tiền lương", "tiền công"],
            "financial": ["tài chính"],
            "institution": ["tổ chức", "định chế"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC82_WIND_NOUN",
        description="wind = gió",
        sentence="Strong winds damaged several houses along the coast.",
        expected_meanings={
            "wind": ["gió", "luồng gió"],
            "strong": ["mạnh"],
            "damage": ["làm hư hại", "phá hỏng"],
            "house": ["nhà", "ngôi nhà"],
            "coast": ["bờ biển", "ven biển"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC83_WIND_VERB",
        description="wind = uốn lượn, quanh co",
        sentence="A narrow road winds through the forest and reaches the village.",
        expected_meanings={
            "wind": ["uốn lượn", "quanh co", "uốn quanh"],
            "narrow": ["hẹp"],
            "road": ["con đường", "đường"],
            "forest": ["khu rừng", "rừng"],
            "reach": ["đến", "tới"],
            "village": ["ngôi làng", "làng"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC84_CONTENT_NOUN",
        description="content = nội dung",
        sentence="The website publishes educational content for young learners.",
        expected_meanings={
            "content": ["nội dung"],
            "website": ["trang web", "website"],
            "publish": ["xuất bản", "đăng tải"],
            "educational": ["mang tính giáo dục"],
            "learner": ["người học", "học viên"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC85_CONTENT_ADJECTIVE",
        description="content = hài lòng",
        sentence="After finding a stable job, he felt content with his life.",
        expected_meanings={
            "content": ["hài lòng", "mãn nguyện", "thỏa mãn"],
            "stable": ["ổn định"],
            "job": ["công việc"],
            "feel": ["cảm thấy"],
            "life": ["cuộc sống"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC86_ROW_NOUN",
        description="row = hàng, dãy",
        sentence="Please sit in the front row during the graduation ceremony.",
        expected_meanings={
            "row": ["hàng", "dãy"],
            "front": ["phía trước", "hàng đầu"],
            "sit": ["ngồi"],
            "graduation": ["tốt nghiệp", "lễ tốt nghiệp"],
            "ceremony": ["buổi lễ", "nghi lễ"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC87_ROW_VERB",
        description="row = chèo thuyền",
        sentence="They rowed across the lake in a small wooden boat.",
        expected_meanings={
            "row": ["chèo thuyền", "chèo"],
            "across": ["băng qua", "qua"],
            "lake": ["hồ"],
            "wooden": ["bằng gỗ", "làm bằng gỗ"],
            "boat": ["thuyền", "con thuyền"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC88_CLOSE_ADJECTIVE",
        description="close = gần",
        sentence="The nearest pharmacy is close to the central railway station.",
        expected_meanings={
            "close": ["gần", "ở gần"],
            "nearest": ["gần nhất"],
            "pharmacy": ["nhà thuốc", "hiệu thuốc"],
            "central": ["trung tâm", "ở trung tâm"],
            "railway": ["đường sắt"],
            "station": ["nhà ga", "trạm"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC89_CLOSE_VERB",
        description="close = đóng",
        sentence="Please close the door quietly when you leave the office.",
        expected_meanings={
            "close": ["đóng", "khép"],
            "door": ["cửa", "cánh cửa"],
            "quietly": ["nhẹ nhàng", "yên lặng"],
            "leave": ["rời khỏi"],
            "office": ["văn phòng"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC90_LAST_ADJECTIVE",
        description="last = cuối cùng",
        sentence="This is the last chapter of the textbook.",
        expected_meanings={
            "last": ["cuối cùng", "cuối"],
            "chapter": ["chương"],
            "textbook": ["sách giáo khoa", "giáo trình"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC91_LAST_VERB",
        description="last = kéo dài",
        sentence="The meeting lasted for more than three hours.",
        expected_meanings={
            "last": ["kéo dài", "diễn ra"],
            "meeting": ["cuộc họp"],
            "hour": ["giờ", "tiếng"],
        },
        strict_extraction=False,
    ),
    SentenceVocabTestCase(
        id="TC92_FALL_SEASON",
        description="fall = mùa thu",
        sentence="The leaves turn orange and yellow in the fall.",
        expected_meanings={
            "fall": ["mùa thu"],
            "leaf": ["lá", "chiếc lá"],
            "turn": ["chuyển sang", "trở nên"],
            "orange": ["màu cam"],
            "yellow": ["màu vàng"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC93_FALL_VERB",
        description="fall = ngã, rơi",
        sentence="Be careful not to fall on the slippery floor.",
        expected_meanings={
            "fall": ["ngã", "rơi", "té"],
            "careful": ["cẩn thận"],
            "slippery": ["trơn", "trơn trượt"],
            "floor": ["sàn nhà", "sàn"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC94_CASE_EXAMPLE",
        description="case = trường hợp",
        sentence="In this case, users should reset their passwords immediately.",
        expected_meanings={
            "case": ["trường hợp", "tình huống"],
            "user": ["người dùng"],
            "reset": ["đặt lại", "thiết lập lại"],
            "password": ["mật khẩu"],
            "immediately": ["ngay lập tức"],
        },
        strict_extraction=True,
    ),
    SentenceVocabTestCase(
        id="TC95_CASE_CONTAINER",
        description="case = hộp, vỏ bảo vệ",
        sentence="He placed his glasses inside a protective case.",
        expected_meanings={
            "case": ["hộp", "bao", "vỏ", "hộp đựng"],
            "glasses": ["kính", "mắt kính"],
            "inside": ["bên trong", "ở trong"],
            "protective": ["bảo vệ"],
            "place": ["đặt", "để"],
        },
        strict_extraction=False,
    ),
]


# ── LOGIC SO KHỚP NGHĨA ──────────────────────────────────────────────────────

def is_meaning_in_expected(actual_meaning: Optional[str], expected_meanings: List[str]) -> bool:
    """
    Kiểm tra xem nghĩa thực tế của từ có nằm trong (hoặc khớp với) danh sách mong đợi hay không:
    - Không phân biệt hoa/thường.
    - So khớp chính xác hoặc khớp từ khóa con (substring matching).
    """
    if not actual_meaning or not isinstance(actual_meaning, str):
        return False

    actual_norm = actual_meaning.strip().lower()
    if not actual_norm:
        return False

    for exp in expected_meanings:
        exp_norm = exp.strip().lower()
        if actual_norm == exp_norm:
            return True
        if exp_norm in actual_norm or actual_norm in exp_norm:
            return True

    return False


# ── HÀM ĐÁNH GIÁ CẤP ĐỘ TỪ VỰNG ──────────────────────────────────────────────

async def evaluate_single_sentence(
    sentence: str,
    expected_meanings: Dict[str, List[str]],
    vocab_service: Optional[VocabService] = None,
    strict_extraction: bool = False,
) -> Dict[str, Any]:
    """
    Hàm tiện ích đánh giá một câu đơn lẻ:
    - Trích xuất từ vựng qua VocabService.
    - Đếm chi tiết số lượng từ ĐÚNG, SAI NGHĨA, KHÔNG TRÍCH XUẤT ĐƯỢC.
    """
    if vocab_service is None:
        embed_service = EmbeddingService()
        vocab_service = VocabService(embedding_service=embed_service)

    res = await vocab_service.extract_and_save_vocab(sentence_text=sentence)
    vocabularies = res.vocabularies if (res and res.vocabularies) else []
    extracted_map = {v.word.lower(): v for v in vocabularies}

    results = []
    correct_words = []
    wrong_words = []
    missing_words = []

    for expected_word, expected_list in expected_meanings.items():
        w_lower = expected_word.lower()
        w_norm = w_lower.replace("_", " ")
        vocab_item = extracted_map.get(w_lower) or extracted_map.get(w_norm)
        if not vocab_item:
            for k, v in extracted_map.items():
                k_norm = k.replace("_", " ")
                if w_norm == k_norm or w_lower in k or k in w_lower or w_norm in k_norm or k_norm in w_norm:
                    vocab_item = v
                    break

        if not vocab_item:
            try:
                from nltk.corpus import wordnet as wn
                for pos in (wn.VERB, wn.NOUN, wn.ADJ, wn.ADV):
                    m = wn.morphy(w_lower, pos)
                    if m and (m in extracted_map or m.replace("_", " ") in extracted_map):
                        vocab_item = extracted_map.get(m) or extracted_map.get(m.replace("_", " "))
                        break
            except Exception:
                pass

        if not vocab_item:
            missing_words.append(expected_word)
            results.append({
                "word": expected_word,
                "extracted": False,
                "actual_meaning": None,
                "expected_meanings": expected_list,
                "matched": False,
                "status": "MISSING",
                "pos": None,
                "definition": None,
            })
            continue

        actual_meaning = vocab_item.contextual_meaning or ""
        matched = is_meaning_in_expected(actual_meaning, expected_list)

        if matched:
            correct_words.append(expected_word)
            status = "CORRECT"
        else:
            wrong_words.append(expected_word)
            status = "WRONG"

        results.append({
            "word": expected_word,
            "extracted": True,
            "actual_meaning": actual_meaning,
            "expected_meanings": expected_list,
            "matched": matched,
            "status": status,
            "pos": vocab_item.pos,
            "definition": vocab_item.concept_definition,
        })

    total_expected = len(expected_meanings)
    correct_count = len(correct_words)
    wrong_count = len(wrong_words)
    missing_count = len(missing_words)
    checked_count = correct_count + wrong_count

    # Nếu strict_extraction=True thì từ không được trích xuất cũng tính là sai/không đạt
    total_failed_words = wrong_count + (missing_count if strict_extraction else 0)
    all_passed = (
        res is not None
        and len(vocabularies) > 0
        and checked_count > 0
        and total_failed_words == 0
    )

    word_accuracy = (correct_count / checked_count * 100.0) if checked_count > 0 else 0.0
    overall_accuracy = (correct_count / total_expected * 100.0) if total_expected > 0 else 0.0

    return {
        "sentence": sentence,
        "response_valid": res is not None,
        "all_passed": all_passed,
        "strict_extraction": strict_extraction,
        "extracted_words_count": len(vocabularies),
        "extracted_keys": list(extracted_map.keys()),
        "total_expected_words": total_expected,
        "checked_words_count": checked_count,
        "correct_count": correct_count,
        "wrong_count": wrong_count,
        "missing_count": missing_count,
        "total_failed_words": total_failed_words,
        "correct_words": correct_words,
        "wrong_words": wrong_words,
        "missing_words": missing_words,
        "word_accuracy": word_accuracy,
        "overall_accuracy": overall_accuracy,
        "results": results,
    }


# ── PYTEST FIXTURES ──────────────────────────────────────────────────────────

@pytest.fixture(scope="module")
def vocab_service():
    """Khởi tạo VocabService dùng chung cho module kiểm thử."""
    embed_service = EmbeddingService()
    return VocabService(embedding_service=embed_service)


@pytest.fixture(scope="module")
def word_stats():
    """Lưu thống kê số lượng từ đúng / sai trên toàn bộ suite khi chạy pytest."""
    stats = {
        "total_cases": 0,
        "passed_cases": 0,
        "failed_cases": 0,
        "total_expected_words": 0,
        "checked_words": 0,
        "correct_words": 0,
        "wrong_words": 0,
        "missing_words": 0,
        "strict_missing_words": 0,
        "wrong_details": [],
        "missing_details": [],
    }
    yield stats

    checked = stats["checked_words"]
    expected = stats["total_expected_words"]
    checked_acc = (stats["correct_words"] / checked * 100.0) if checked > 0 else 0.0
    overall_acc = (stats["correct_words"] / expected * 100.0) if expected > 0 else 0.0

    print("\n" + "=" * 80)
    print(" BÁO CÁO THỐNG KÊ TỪ VỰNG (PYTEST)")
    print("=" * 80)
    print(f"  Test Cases ĐẠT          : {stats['passed_cases']}/{stats['total_cases']}")
    print(f"  Test Cases KHÔNG ĐẠT    : {stats['failed_cases']}/{stats['total_cases']}")
    print("-" * 80)
    print(f"  Tổng số từ mong đợi     : {expected}")
    print(f"  Số từ đã trích xuất     : {checked}")
    print(f"  ✅ Số từ ĐÚNG nghĩa     : {stats['correct_words']}")
    print(f"  ❌ Số từ SAI nghĩa      : {stats['wrong_words']}")
    print(f"  ⚠️  Số từ KHÔNG trích xuất: {stats['missing_words']} (Strict: {stats['strict_missing_words']})")
    print(f"  🎯 Tỉ lệ đúng (đã trích xuất): {checked_acc:.1f}% ({stats['correct_words']}/{checked})")
    print(f"  🎯 Tỉ lệ đúng (tổng mong đợi): {overall_acc:.1f}% ({stats['correct_words']}/{expected})")
    print("=" * 80)


# ── PYTEST TEST CASE ─────────────────────────────────────────────────────────

@pytest.mark.asyncio
@pytest.mark.parametrize("tc", TEST_CASES, ids=[tc.id for tc in TEST_CASES])
async def test_sentence_vocab_meanings(
    vocab_service: VocabService,
    word_stats: Dict[str, Any],
    tc: SentenceVocabTestCase,
):
    """
    Test case chính:
    1. Gọi VocabService để trích xuất từ vựng kèm nghĩa theo ngữ cảnh.
    2. Đếm số lượng từ đúng, từ sai nghĩa, từ không trích xuất được.
    3. Cập nhật thống kê toàn cục và assert kết quả chi tiết.
    """
    eval_res = await evaluate_single_sentence(
        sentence=tc.sentence,
        expected_meanings=tc.expected_meanings,
        vocab_service=vocab_service,
        strict_extraction=tc.strict_extraction,
    )

    # Cập nhật thống kê toàn bộ suite
    word_stats["total_cases"] += 1
    word_stats["total_expected_words"] += eval_res["total_expected_words"]
    word_stats["checked_words"] += eval_res["checked_words_count"]
    word_stats["correct_words"] += eval_res["correct_count"]
    word_stats["wrong_words"] += eval_res["wrong_count"]
    word_stats["missing_words"] += eval_res["missing_count"]
    if tc.strict_extraction:
        word_stats["strict_missing_words"] += eval_res["missing_count"]

    mismatches = []
    for r in eval_res["results"]:
        if r["status"] == "MISSING":
            if tc.strict_extraction:
                mismatches.append(f"Từ '{r['word']}' KHÔNG được trích xuất trong câu.")
                word_stats["missing_details"].append((tc.id, r["word"]))
        elif r["status"] == "WRONG":
            mismatches.append(
                f"Từ '{r['word']}': nghĩa thực tế '{r['actual_meaning']}' "
                f"KHÔNG nằm trong mảng mong đợi {r['expected_meanings']} "
                f"(Định nghĩa EN: '{r['definition']}')"
            )
            word_stats["wrong_details"].append((tc.id, r["word"], r["actual_meaning"], r["expected_meanings"]))

    if eval_res["all_passed"]:
        word_stats["passed_cases"] += 1
    else:
        word_stats["failed_cases"] += 1

    assert eval_res["response_valid"], f"[{tc.id}] VocabAnalysisResponse trả về None"
    assert eval_res["extracted_words_count"] > 0, (
        f"[{tc.id}] Không trích xuất được từ vựng nào trong câu: '{tc.sentence}'"
    )
    assert eval_res["checked_words_count"] > 0, (
        f"[{tc.id}] Không tìm thấy từ nào trong expected_meanings được trích xuất từ câu: '{tc.sentence}'. "
        f"Từ đã trích xuất: {eval_res['extracted_keys']}"
    )
    assert len(mismatches) == 0, (
        f"[{tc.id}] Đúng: {eval_res['correct_count']}/{eval_res['total_expected_words']} | "
        f"Sai nghĩa: {eval_res['wrong_count']} | "
        f"Không trích xuất được: {eval_res['missing_count']}\n"
        + "\n".join(f"  - {m}" for m in mismatches)
    )


# ── RUNNER ĐỘC LẬP (CLI BÁO CÁO CHI TIẾT) ────────────────────────────────────

async def run_standalone_test_suite():
    """Chạy toàn bộ bộ test case và in báo cáo chi tiết số lượng từ đúng / sai ra console."""
    import sys
    import json

    # Hỗ trợ chạy dòng lệnh tùy biến:
    # python test_vocab_sentence_meanings.py --sentence "..." --expected '{"word": ["nghia"]}'
    if "--sentence" in sys.argv:
        try:
            s_idx = sys.argv.index("--sentence") + 1
            custom_sentence = sys.argv[s_idx]
            custom_expected = {}
            if "--expected" in sys.argv:
                e_idx = sys.argv.index("--expected") + 1
                custom_expected = json.loads(sys.argv[e_idx])

            print(f"\n🔍 Đang kiểm tra câu tùy biến: \"{custom_sentence}\"")
            embed_service = EmbeddingService()
            svc = VocabService(embedding_service=embed_service)
            eval_res = await evaluate_single_sentence(custom_sentence, custom_expected, svc)

            for r in eval_res["results"]:
                if r["status"] == "MISSING":
                    print(f"  ⚠️  MISSING | Từ: '{r['word']}' | Không được trích xuất")
                elif r["status"] == "CORRECT":
                    print(f"  ✅ ĐÚNG   | Từ: '{r['word']}' | Nghĩa thực tế: '{r['actual_meaning']}' | Mong đợi: {r['expected_meanings']}")
                else:
                    print(f"  ❌ SAI    | Từ: '{r['word']}' | Nghĩa thực tế: '{r['actual_meaning']}' | Mong đợi: {r['expected_meanings']}")

            print("-" * 80)
            print(
                f"Thống kê câu: Đúng {eval_res['correct_count']} | "
                f"Sai nghĩa {eval_res['wrong_count']} | "
                f"Không trích xuất {eval_res['missing_count']} "
                f"(Tổng mong đợi: {eval_res['total_expected_words']})"
            )
            return
        except Exception as e:
            print(f"Lỗi tham số tùy biến: {e}")
            return

    print("=" * 80)
    print(" BỘ TEST CASE KIỂM THỬ NGHĨA VOCABULARY THEO NGỮ CẢNH CÂU (WSD)")
    print("=" * 80)

    embed_service = EmbeddingService()
    svc = VocabService(embedding_service=embed_service)

    total_cases = len(TEST_CASES)
    passed_cases = 0
    failed_cases = 0

    total_expected_words = 0
    total_checked_words = 0
    total_correct_words = 0
    total_wrong_words = 0
    total_missing_words = 0
    total_strict_missing_words = 0

    wrong_word_records = []
    missing_word_records = []

    for idx, tc in enumerate(TEST_CASES, start=1):
        print(f"\n[{idx}/{total_cases}] Test Case: {tc.id} (strict={tc.strict_extraction})")
        print(f"  Câu: \"{tc.sentence}\"")
        print(f"  Mô tả: {tc.description}")
        print("  " + "-" * 74)

        try:
            eval_res = await evaluate_single_sentence(
                tc.sentence,
                tc.expected_meanings,
                svc,
                strict_extraction=tc.strict_extraction,
            )

            total_expected_words += eval_res["total_expected_words"]
            total_checked_words += eval_res["checked_words_count"]
            total_correct_words += eval_res["correct_count"]
            total_wrong_words += eval_res["wrong_count"]
            total_missing_words += eval_res["missing_count"]
            if tc.strict_extraction:
                total_strict_missing_words += eval_res["missing_count"]

            for r in eval_res["results"]:
                if r["status"] == "MISSING":
                    label = "❌ THIẾU (Strict)" if tc.strict_extraction else "⚠️  BỎ QUA"
                    print(f"  {label:<12} | Từ: '{r['word']:<14}' | Không được trích xuất")
                    if tc.strict_extraction:
                        missing_word_records.append((tc.id, r["word"]))
                    continue

                if r["status"] == "CORRECT":
                    status_icon = "✅ ĐÚNG"
                else:
                    status_icon = "❌ SAI "
                    wrong_word_records.append(
                        (tc.id, r["word"], r["actual_meaning"], r["expected_meanings"])
                    )

                print(
                    f"  {status_icon} | Từ: '{r['word']:<14}' | "
                    f"Nghĩa thực tế: '{r['actual_meaning']:<18}' | "
                    f"Mảng mong đợi: {r['expected_meanings']}"
                )

            summary_line = (
                f"Đúng: {eval_res['correct_count']} | "
                f"Sai nghĩa: {eval_res['wrong_count']} | "
                f"Không trích xuất: {eval_res['missing_count']} "
                f"(Tỉ lệ đúng: {eval_res['word_accuracy']:.1f}%)"
            )

            if eval_res["all_passed"]:
                passed_cases += 1
                print(f"  => KẾT QUẢ: ✅ ĐẠT ({tc.id}) | {summary_line}")
            else:
                failed_cases += 1
                print(f"  => KẾT QUẢ: ❌ KHÔNG ĐẠT ({tc.id}) | {summary_line}")

        except Exception as e:
            failed_cases += 1
            total_expected_words += len(tc.expected_meanings)
            total_missing_words += len(tc.expected_meanings)
            print(f"  => LỖI THỰC THI: {e}")

    checked_accuracy = (total_correct_words / total_checked_words * 100.0) if total_checked_words > 0 else 0.0
    overall_accuracy = (total_correct_words / total_expected_words * 100.0) if total_expected_words > 0 else 0.0
    total_all_incorrect = total_wrong_words + total_strict_missing_words

    print("\n" + "=" * 80)
    print(" TỔNG KẾT KẾT QUẢ KIỂM THỬ")
    print("=" * 80)
    print(f"  [1] CẤP ĐỘ CÂU (TEST CASE):")
    print(f"      - Đạt           : {passed_cases}/{total_cases} ({passed_cases / total_cases * 100:.1f}%)")
    print(f"      - Không đạt     : {failed_cases}/{total_cases}")
    print("-" * 80)
    print(f"  [2] CẤP ĐỘ TỪ VỰNG (WORD-LEVEL):")
    print(f"      - Tổng số từ mong đợi            : {total_expected_words}")
    print(f"      - Số từ đã trích xuất để kiểm tra: {total_checked_words}")
    print(f"      - ✅ Số từ ĐÚNG nghĩa            : {total_correct_words}")
    print(f"      - ❌ Số từ SAI nghĩa             : {total_wrong_words}")
    print(f"      - ⚠️  Số từ KHÔNG trích xuất được : {total_missing_words} (trong đó strict: {total_strict_missing_words})")
    print(f"      - ❌ Tổng số từ KHÔNG ĐẠT (Sai + Thiếu strict): {total_all_incorrect}")
    print(f"      - 🎯 Độ chính xác (trên từ trích xuất) : {checked_accuracy:.1f}% ({total_correct_words}/{total_checked_words})")
    print(f"      - 🎯 Độ chính xác (trên tổng mong đợi) : {overall_accuracy:.1f}% ({total_correct_words}/{total_expected_words})")

    if wrong_word_records:
        print("-" * 80)
        print(f"  [3] CHI TIẾT {len(wrong_word_records)} TỪ SAI NGHĨA:")
        for tc_id, w, actual, exp in wrong_word_records:
            print(f"      - [{tc_id}] '{w}': thực tế='{actual}' | mong đợi={exp}")

    if missing_word_records:
        print("-" * 80)
        print(f"  [4] CHI TIẾT {len(missing_word_records)} TỪ BẮT BUỘC NHƯNG KHÔNG TRÍCH XUẤT ĐƯỢC:")
        for tc_id, w in missing_word_records:
            print(f"      - [{tc_id}] '{w}'")

    print("=" * 80)


if __name__ == "__main__":
    asyncio.run(run_standalone_test_suite())