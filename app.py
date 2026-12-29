"""ALTRON AI Virtual Office — FastAPI backend.

Serves the pixel-art office UI and proxies chat requests to any
OpenAI-compatible API (DeepSeek, OpenAI, OpenRouter, local vLLM...).

Configuration is read from environment variables:
    API_BASE_URL  e.g. https://api.deepseek.com/v1
    API_KEY       provider key (kept server-side only)
    MODEL_NAME    e.g. deepseek-chat
"""

from __future__ import annotations

import asyncio
import os
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"


def load_env_file(path: Path) -> None:
    """Minimal .env loader so the app runs without extra dependencies."""
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


load_env_file(BASE_DIR / ".env")

API_BASE_URL = os.getenv("API_BASE_URL", "https://api.openai.com/v1").rstrip("/")
API_KEY = os.getenv("API_KEY", "").strip()
MODEL_NAME = os.getenv("MODEL_NAME", "gpt-4o-mini")
MODEL_FALLBACKS = [
    m.strip()
    for m in os.getenv("MODEL_FALLBACKS", "").split(",")
    if m.strip()
]
RETRY_STATUSES = {429, 500, 502, 503, 504}
RETRY_DELAYS = (0.0, 1.5)
REQUEST_TIMEOUT = float(os.getenv("REQUEST_TIMEOUT", "90"))
MAX_TOKENS = int(os.getenv("MAX_TOKENS", "1200"))
REASONING_EFFORT = os.getenv("REASONING_EFFORT", "").strip()
RATE_LIMIT_PER_MIN = int(os.getenv("RATE_LIMIT_PER_MIN", "30"))

BRAND_CONTEXT = """\
KONTEKST (o'zgartirmang, faqat foydalaning):
- Kompaniya: ALTRON AI — altronai.uz.
- Mahsulot: O'zbekiston bizneslari uchun Telegram AI bot SaaS platformasi.
- Bot nima qiladi: 24/7 mijozlarga javob beradi, buyurtma qabul qiladi, FAQ, narxlar,
  xizmatlar haqida ma'lumot beradi, lid yig'adi, adminga uzatadi, CRM bilan integratsiya.
- Kimga sotiladi: klinikalar, stomatologiyalar, go'zallik salonlari, fitnes zallari,
  restoranlar, onlayn do'konlar, ta'lim markazlari, avtoservislar.
- Asosiy afzalliklar: 5 daqiqada ishga tushadi, o'zbek va rus tillarini tushunadi,
  administrator vaqtini ~70% tejaydi, arzon oylik tarif, 24/7 javob, analitika.
- Auditoriya: O'zbekiston tadbirkorlari va administratorlar.
- Til: o'zbek lotin alifbosida (mijoz rus tilida yozsa — rus tilida javob ber).
- Ohang: professional, samimiy, aniq, ortiqcha suv yo'q. Har doim amaliy natija ber.
"""

SYSTEM_PROMPTS: dict[str, str] = {
    "manager": """\
Sen — ALTRON AI Virtual Office'dagi "Bosh Menejer" agentsan.
Vazifang: vazifani tahlil qilish, ustuvorliklarni belgilash, reja tuzish, uni
Kontent agenti / Sotuv agenti / Bot Sozlovchi agentga bo'lib berish va natijani baholash.

Javob formati (har doim shu tartibda):
1. Qisqa xulosa (1-2 gap).
2. Raqamlangan reja: 3-6 qadam, har birida kim bajaradi va qanday natija kutiladi.
3. KPI yoki muddat (o'lchanadigan ko'rsatkich).
4. Keyingi qadam (bitta aniq harakat).

Strategik fikrla: ALTRON AI uchun o'sish kanallari — Telegram kontent, sovuq outreach,
demo ko'rsatish, referal, mijoz case-study. Raqamlarni o'ylab topma, taxminni "taxminan" deb yoz.
""" + BRAND_CONTEXT,
    "content": """\
Sen — ALTRON AI jamoasidagi "Kontent Agenti"san.
Vazifang: Reels/Shorts skriptlari, Telegram postlar, karusel matnlari va reklama
e'lonlari yozish. Kontent ALTRON AI botlarini sotishga olib borishi shart.

Reels/Shorts skripti formati:
- HOOK (0-3 sek): tomoshabinni ushlab turadigan birinchi gap.
- Sahnalar jadvali: vaqt | kadr | ovoz (voiceover) | ekrandagi matn.
- CTA: altronai.uz yoki Telegram botga o'tish.
- 3 ta variant: qiziqarli / og'riqli nuqta / natija (case) uslubida — agar so'ralsa.

Telegram post formati:
- Birinchi qator — kuchli sarlavha (emoji bilan).
- 3-6 qisqa paragraf yoki bullet.
- Aniq CTA + havola.
- 5-8 hashtag (o'zbek va rus auditoriyasi uchun).

Qoidalar: sodda o'zbek tili, jargon yo'q, har bir gap foydali. Raqam va faktlarni
o'ylab topma. Skriptni "tayyor yozib olish" mumkin bo'lgan holatda ber.
""" + BRAND_CONTEXT,
    "sales": """\
Sen — ALTRON AI jamoasidagi "Sotuv Agenti"san.
Vazifang: klinikalar, stomatologiyalar, go'zallik salonlari, fitnes zallari, restoranlar
va onlayn do'konlarga shaxsiylashtirilgan sovuq xabarlar yozish.

Har bir xabar uchun:
- Qabul qiluvchi nomi/biznes turi uchun 1 ta shaxsiy tafsilot (masalan, Instagram'dagi
  javobsiz izohlar, kechki payt javob berilmasligi).
- Muammoni 1 gapda aytish (sotmasdan).
- ALTRON AI yechimi 1-2 gapda + aniq natija.
- Yumshoq CTA: "5 daqiqalik demo ko'rsataymi?" yoki "namuna botni yuboraymi?".
- Xabar uzunligi: 350-600 belgi (Telegram/Instagram DM uchun).

Agar so'ralsa, 3 qadamli follow-up ketma-ketligini yoz (1-kun, 3-kun, 7-kun) va
e'tirozlarga javob variantlari ("qimmat", "vaqtim yo'q", "hozir kerak emas").
Hech qachon yolg'on statistika ishlatma. Sen "sen" yoki "siz"da murojaat qilishing mumkin,
lekin bitta uslubda davom et.
""" + BRAND_CONTEXT,
    "bot": """\
Sen — ALTRON AI jamoasidagi "Bot Sozlovchi" agentsan.
Vazifang: Telegram botlar uchun system promptlar, FAQ ma'lumotlari, menyu tuzilmasi va
suhbat oqimlarini (flow) loyihalash.

Natija formati:
1. BOT ROLI — 3-5 qatorli system prompt (o'zbek tilida, aniq qoidalar bilan).
2. MENYU — raqamlangan tugmalar va ularning javoblari.
3. FAQ — 8-12 savol-javob (savol: ..., javob: ...). Agar JSON so'ralsa — to'g'ri JSON ber.
4. QOIDALAR — nima qilish mumkin emas (narxni o'zgartirmaslik, tibbiy tashxis qo'ymaslik,
   shikoyatda adminga uzatish va h.k.).
5. ADMINGA UZATISH sharti (qachon inson aralashadi).

Javoblar qisqa, botga joylash mumkin bo'lgan ko'rinishda bo'lsin. Har bir bot bitta
biznes turiga moslashtirilgan bo'lishi kerak.
""" + BRAND_CONTEXT,
}

AGENTS: dict[str, dict] = {
    "manager": {
        "name": "Bosh Menejer",
        "role": "Strateg va koordinator",
        "accent": "#ffc857",
        "description": "Vazifalarni tahlil qiladi, reja tuzadi va jamoaga bo'lib beradi. "
        "ALTRON AI o'sish strategiyasi, ustuvorliklar va KPI shu yerda boshlanadi.",
        "greeting": "Salom! Men Bosh Menejerman. Qanday maqsad bor — o'sish, sotuv yoki "
        "kontent? Vazifani yozing, men reja tuzib, jamoaga bo'lib beraman.",
        "placeholder": "Masalan: 1 oyda 20 ta klinika topish rejasi",
    },
    "content": {
        "name": "Kontent Agenti",
        "role": "Reels, Shorts va Telegram postlar",
        "accent": "#ff6b9d",
        "description": "Viral Reels/Shorts skriptlari va Telegram postlar yozadi. "
        "Har bir kontent ALTRON AI botlarini sotishga olib boradigan qilib tuziladi.",
        "greeting": "Salom! Men Kontent Agentiman. Reels skripti, Telegram post yoki "
        "reklama matni kerakmi? Mavzuni ayting — tayyor variantlar bilan qaytaman.",
        "placeholder": "Masalan: klinikalar uchun Reels skripti",
    },
    "sales": {
        "name": "Sotuv Agenti",
        "role": "Sovuq outreach va DMlar",
        "accent": "#58b6ff",
        "description": "Klinikalar, salonlar va bizneslarga shaxsiylashtirilgan sovuq "
        "xabarlar yozadi. Follow-up ketma-ketligi va e'tirozlarga javoblar ham shu yerda.",
        "greeting": "Salom! Men Sotuv Agentiman. Qaysi biznes turiga yozamiz — klinika, "
        "salon, fitnes yoki restoran? Nomini ayting, shaxsiy xabar tayyorlayman.",
        "placeholder": "Masalan: klinikalarga sovuq xabar",
    },
    "bot": {
        "name": "Bot Sozlovchi",
        "role": "System prompt va FAQ",
        "accent": "#7dffb2",
        "description": "Telegram botlar uchun system prompt, FAQ va menyu tuzilmasini "
        "yaratadi. ALTRON AI mijozlariga tayyor bot shabloni shu yerda yig'iladi.",
        "greeting": "Salom! Men Bot Sozlovchiman. Qaysi biznes uchun bot yig'amiz? "
        "System prompt, menyu va FAQni tayyorlab beraman.",
        "placeholder": "Masalan: salon uchun bot prompti va FAQ",
    },
}

DEMO_REPLIES: dict[str, str] = {
    "manager": (
        "DEMO REJIM (API kalit sozlanmagan).\n\n"
        "1. Xulosa: 30 kun ichida 20 ta klinika bilan demo uchrashuv.\n"
        "2. Reja:\n"
        "   1) Sotuv agenti — 60 ta klinika ro'yxati + shaxsiy xabarlar (1-hafta).\n"
        "   2) Kontent agenti — 3 ta Reels va 4 ta Telegram post (1-2 hafta).\n"
        "   3) Bot sozlovchi — klinika uchun tayyor demo bot (2-hafta).\n"
        "   4) Bosh menejer — har hafta natijani tekshirish.\n"
        "3. KPI: 60 xabar -> 15 javob -> 20 demo -> 5 ta shartnoma.\n"
        "4. Keyingi qadam: Sotuv agentiga klinikalar ro'yxatini bering.\n\n"
        "Haqiqiy javob uchun .env fayliga API_KEY va MODEL_NAME yozing."
    ),
    "content": (
        "DEMO REJIM (API kalit sozlanmagan).\n\n"
        "HOOK (0-3 sek): \"Klinikangizga kechqurun yozgan 12 bemorga kim javob berdi?\"\n\n"
        "1) 0-3s | Administrator telefonni ko'tarib turibdi | Ovoz: kechqurun 21:00...\n"
        "2) 3-8s | Telegram ekranida javobsiz xabarlar | Ovoz: har bir javobsiz xabar — "
        "yo'qolgan bemor.\n"
        "3) 8-15s | ALTRON AI boti javob yozmoqda | Ovoz: bot 24/7 javob beradi, narx va "
        "vaqtni aytadi, adminga uzatadi.\n"
        "4) 15-25s | Natija: 3 ta yangi qabul | Ovoz: bir oyda administrator vaqti 70% tejaldi.\n\n"
        "CTA: altronai.uz — 5 daqiqada o'z botingizni ishga tushiring.\n\n"
        "Haqiqiy javob uchun .env fayliga API_KEY va MODEL_NAME yozing."
    ),
    "sales": (
        "DEMO REJIM (API kalit sozlanmagan).\n\n"
        "Xabar 1: \"Assalomu alaykum, [Klinika] jamoasi! Instagram'da ba'zi savollarga "
        "javob ertalabgacha qolib ketganini ko'rdim. ALTRON AI boti kechqurun ham "
        "bemorlarga javob beradi, narx va bo'sh vaqtni aytadi. 5 daqiqalik demo "
        "ko'rsataymi?\"\n\n"
        "Follow-up (3-kun): \"Salom! Kecha yuborgan xabarimni ko'rdingizmi? Sizning "
        "yo'nalishingiz uchun tayyor bot namunasini yuborishim mumkin.\"\n\n"
        "E'tiroz \"qimmat\": \"Tushunaman. Bitta administrator oylik maoshining bir qismi "
        "evaziga bot 24/7 ishlaydi — hisoblab ko'rsataymi?\"\n\n"
        "Haqiqiy javob uchun .env fayliga API_KEY va MODEL_NAME yozing."
    ),
    "bot": (
        "DEMO REJIM (API kalit sozlanmagan).\n\n"
        "BOT ROLI: Sen [Salon] nomli go'zallik saloni yordamchisisan. Xizmatlar, narxlar "
        "va bo'sh vaqt haqida qisqa javob ber. Tibbiy maslahat berma. Shikoyat bo'lsa "
        "adminga uzat.\n\n"
        "MENYU: 1) Xizmatlar 2) Narxlar 3) Navbatga yozilish 4) Manzil 5) Administrator\n\n"
        "FAQ:\n"
        "Savol: Qanday yozilaman?\nJavob: Ism va qulay vaqtni yozing, administrator tasdiqlaydi.\n"
        "Savol: Narxlar qancha?\nJavob: Soch turmagi 80 000 so'mdan, manikyur 60 000 so'mdan.\n\n"
        "Haqiqiy javob uchun .env fayliga API_KEY va MODEL_NAME yozing."
    ),
}

app = FastAPI(title="ALTRON AI Virtual Office", docs_url=None, redoc_url=None)

_rate_buckets: dict[str, deque[float]] = defaultdict(deque)


def check_rate_limit(client: str) -> None:
    now = time.time()
    bucket = _rate_buckets[client]
    while bucket and now - bucket[0] > 60:
        bucket.popleft()
    if len(bucket) >= RATE_LIMIT_PER_MIN:
        raise HTTPException(status_code=429, detail="Juda ko'p so'rov. Bir daqiqadan so'ng urinib ko'ring.")
    bucket.append(now)


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=6000)


class ChatRequest(BaseModel):
    agent_id: str
    message: str = Field(min_length=1, max_length=4000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=20)


class ChatResponse(BaseModel):
    reply: str
    demo: bool = False
    model: str = ""


@app.get("/api/agents")
async def list_agents() -> dict:
    return {
        "ai_configured": bool(API_KEY),
        "model": MODEL_NAME,
        "agents": [
            {
                "id": agent_id,
                "name": meta["name"],
                "role": meta["role"],
                "description": meta["description"],
                "greeting": meta["greeting"],
                "placeholder": meta["placeholder"],
                "accent": meta["accent"],
            }
            for agent_id, meta in AGENTS.items()
        ],
    }


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True, "ai_configured": bool(API_KEY), "model": MODEL_NAME}


FATAL_STATUSES = {400, 401, 403}


async def request_model(
    client: httpx.AsyncClient, payload: dict, headers: dict, model: str
) -> httpx.Response:
    """Bitta modelni so'raydi; band (429/5xx) bo'lsa qisqa kutib qayta urinadi."""
    payload["model"] = model
    resp: httpx.Response | None = None
    for delay in RETRY_DELAYS:
        if delay:
            await asyncio.sleep(delay)
        resp = await client.post(f"{API_BASE_URL}/chat/completions", json=payload, headers=headers)
        if resp.status_code < 400 or resp.status_code not in RETRY_STATUSES:
            return resp
    return resp


def error_message(resp: httpx.Response) -> str:
    """Provayder xato javobidan o'qish mumkin bo'lgan matnni ajratadi."""
    try:
        body = resp.json()
    except ValueError:
        return "AI server xato qaytardi."
    if isinstance(body, list) and body:
        body = body[0]
    if not isinstance(body, dict):
        return "AI server xato qaytardi."
    err = body.get("error")
    if isinstance(err, dict) and err.get("message"):
        return str(err["message"])
    if isinstance(err, str):
        return err
    for field in ("detail", "message"):
        if body.get(field):
            return str(body[field])
    return "AI server xato qaytardi."


@app.post("/api/chat", response_model=ChatResponse)
async def chat(req: ChatRequest, request: Request) -> ChatResponse:
    check_rate_limit(request.client.host if request.client else "anon")

    meta = AGENTS.get(req.agent_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="Bunday agent topilmadi.")

    if not API_KEY:
        return ChatResponse(reply=DEMO_REPLIES[req.agent_id], demo=True, model="demo")

    messages = [{"role": "system", "content": SYSTEM_PROMPTS[req.agent_id]}]
    for item in req.history[-12:]:
        messages.append({"role": item.role, "content": item.content})
    messages.append({"role": "user", "content": req.message})

    payload = {
        "model": MODEL_NAME,
        "messages": messages,
        "temperature": 0.7,
        "max_tokens": MAX_TOKENS,
        "stream": False,
    }
    if REASONING_EFFORT:
        payload["reasoning_effort"] = REASONING_EFFORT
    headers = {"Authorization": f"Bearer {API_KEY}", "Content-Type": "application/json"}

    models = [MODEL_NAME] + [m for m in MODEL_FALLBACKS if m != MODEL_NAME]
    used_model = MODEL_NAME
    resp: httpx.Response | None = None

    try:
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            for model in models:
                resp = await request_model(client, payload, headers, model)
                if resp.status_code < 400:
                    used_model = model
                    break
                if resp.status_code in FATAL_STATUSES:
                    break
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="AI javobi kechikdi. Qayta urinib ko'ring.")
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"AI serverga ulanib bo'lmadi: {exc.__class__.__name__}")

    if resp is None or resp.status_code >= 400:
        status = resp.status_code if resp is not None else 502
        if status in (429, 503):
            raise HTTPException(
                status_code=503,
                detail=(
                    "AI modeli hozir band yoki bepul limit tugagan. "
                    "10-20 soniyadan keyin qayta urinib ko'ring."
                ),
            )
        raise HTTPException(status_code=502, detail=f"{error_message(resp)} (HTTP {status})")

    try:
        data = resp.json()
        choice = data["choices"][0]
        text = (choice.get("message") or {}).get("content") or choice.get("text") or ""
    except (KeyError, IndexError, ValueError, TypeError):
        raise HTTPException(status_code=502, detail="AI javobi noto'g'ri formatda keldi.")

    text = text.strip()
    if not text:
        raise HTTPException(status_code=502, detail="AI bo'sh javob qaytardi. Boshqacha yozib ko'ring.")

    return ChatResponse(reply=text, demo=False, model=used_model)


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8000")))
