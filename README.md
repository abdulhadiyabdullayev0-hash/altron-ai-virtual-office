# ALTRON AI — Virtual Office

2D pixel-art virtual ofis: 4 ta AI agent bilan bitta sahifada ishlaysiz.
Ofis HTML5 Canvas'da chiziladi (hech qanday rasm fayli yo'q), interfeys esa
mobil brauzer uchun optimallashtirilgan. AI so'rovlari FastAPI backend orqali
ketadi — API kalit brauzerga hech qachon chiqmaydi.

![ALTRON AI Virtual Office](docs/preview.png)

![Agent bilan chat](docs/chat.png)

## Nima bor

**Ofis (pixel art, canvas):**
- 4 ta stol, stul, monitor, klaviatura, krujka, o'simliklar, kofe apparati, lounge burchagi
- 4 ta animatsiyalangan agent: nafas olish, ko'z pirpiratish, kofe ichish
- Ish holati: `ISHLAYAPTI...` pufakchasi, tez yozayotgan qo'llar, monitorning miltillashi
- Tayyor holati: yashil `TAYYOR!` pufakchasi, uchqunlar va ovozli signal
- Xato holati: qizil `XATO!` pufakchasi
- Tunda shahar manzarali deraza, tirik soat, doska, poster

**Agentlar (o'zbek tilida, altronai.uz uchun):**
| Agent | Vazifasi |
|---|---|
| **Bosh Menejer** | Strategiya, reja, KPI, vazifalarni taqsimlash |
| **Kontent Agenti** | Reels/Shorts skriptlari, Telegram postlar |
| **Sotuv Agenti** | Klinika/salon/bizneslarga sovuq xabarlar, follow-up |
| **Bot Sozlovchi** | Telegram bot uchun system prompt, menyu, FAQ |

**Interfeys:**
- Agentga (yoki pastdagi kartaga) bosish → pastdan chiqadigan drawer
- Vazifa yozish maydoni + `Vazifa berish` tugmasi
- Javobni bir bosishda `Nusxalash`
- Tezkor vazifa tugmalari, ofis jurnali, ovozni yoqish/o'chirish
- Suhbat `localStorage`da saqlanadi (sahifa yangilansa ham qoladi)
- Portrait va landscape uchun alohida tartib, `safe-area` hisobga olingan

## Tez ishga tushirish (Linux)

```bash
cd project
python3 -m venv .venv && source .venv/bin/activate     # ixtiyoriy
pip install -r requirements.txt

cp .env.example .env        # API kalitni yozing (pastga qarang)
./run.sh                    # yoki: python3 app.py
```

Brauzerda: <http://localhost:8000>

Portni o'zgartirish:

```bash
PORT=12000 ./run.sh
```

> **404 / 502 ko'rsangiz** — server ishlamayapti (masalan, muhit qayta
> yuklangan). `PORT=12000 ./run.sh` bilan qayta ishga tushiring: skript
> `.venv` va kutubxonalarni o'zi tiklaydi.

> API kalit bo'lmasa ham ilova ishlaydi — **demo rejim**da har bir agent
> tayyor namuna javob qaytaradi. Yuqori o'ng burchakda `DEMO REJIM` yozuvi turadi.

## AI ulanishi (Gemini / DeepSeek / OpenAI / OpenRouter)

Loyihadagi `.env` allaqachon **Gemini** uchun tayyorlangan — faqat
`API_KEY` ni qo'yish kifoya (kalit: <https://aistudio.google.com/apikey>):

```env
API_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
MODEL_NAME=gemini-flash-latest
API_KEY=AQ...
REASONING_EFFORT=low
```

> `gemini-2.5-flash` yangi kalitlar uchun yopilgan — `gemini-flash-latest`
> (yoki `gemini-3.5-flash`, `gemini-3.5-flash-lite`) ishlatiladi.
> `REASONING_EFFORT=low` Gemini 3.x ning "o'ylash" tokenlarini qisqartiradi:
> javob tezroq va arzonroq bo'ladi.

Boshqa provayderlar ham ishlaydi, chunki endpoint OpenAI formatida
(`POST {API_BASE_URL}/chat/completions`):

| Provayder | API_BASE_URL | MODEL_NAME |
|---|---|---|
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-flash-latest` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` |
| OpenRouter | `https://openrouter.ai/api/v1` | `deepseek/deepseek-chat` |
| Local vLLM / Ollama | `http://127.0.0.1:11434/v1` | `qwen2.5:7b` |

### Barqarorlik: qayta urinish va zaxira model

Bepul (AI Studio) kalitlarda model vaqti-vaqti bilan
`503 This model is currently experiencing high demand` yoki `429` qaytaradi.
Kod buni avtomatik yengadi:

1. Har bir model 2 marta so'raladi (1.5 s tanaffus bilan).
2. Baribir band bo'lsa — `MODEL_FALLBACKS` dagi keyingi model sinaladi.
3. Hammasi band bo'lsa, ilova 503 qaytaradi va chatda **Qayta urinish**
   tugmasi chiqadi (vazifa qayta yuboriladi).

Qo'shimcha sozlamalar: `REASONING_EFFORT` (bo'sh), `MODEL_FALLBACKS` (bo'sh),
`REQUEST_TIMEOUT` (90),
`MAX_TOKENS` (1200), `RATE_LIMIT_PER_MIN` (30).

## Tuzilma

```
app.py                 FastAPI: statik fayllar + /api/agents + /api/chat
static/index.html      sahifa
static/style.css       mobil-first dizayn, pixel uslub
static/office.js       canvas ofis renderer (320×200 piksel dunyo)
static/app.js          drawer, chat, ovoz, localStorage, jurnal
requirements.txt
.env.example
run.sh
```

## API

| Metod | Yo'l | Tavsif |
|---|---|---|
| `GET` | `/api/agents` | agentlar ro'yxati, model holati |
| `GET` | `/api/health` | `{ok, ai_configured, model}` |
| `POST` | `/api/chat` | `{agent_id, message, history[]}` → `{reply, demo, model}` |

`/api/chat` da: agent ID tekshiriladi, xabar uzunligi 4000 belgi bilan
cheklanadi, daqiqasiga 30 so'rov (IP bo'yicha), AI xatolari o'zbekcha
xabarga aylantiriladi.

## Qanday ishlaydi

1. Agentga bosasiz → drawer ochiladi, agent holati `ishlayapti`ga o'tadi.
2. `POST /api/chat` — backend system prompt + oxirgi 10 xabar + yangi vazifani
   modelga yuboradi.
3. Javob kelganda pufakcha `TAYYOR!` bo'ladi, ovoz chalinadi, matn chatga
   tushadi va `Nusxalash` tugmasi bilan olinadi.

## Eslatmalar

- API kalit faqat serverda (`.env`) saqlanadi, frontendda ko'rinmaydi.
- `.env` `.gitignore`da — commit qilinmaydi.
- Shrift `Press Start 2P` Google Fonts'dan olinadi; internet bo'lmasa
  monospace shriftga tushadi va ilova baribir ishlaydi.
