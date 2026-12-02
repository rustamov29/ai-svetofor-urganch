# 🚦 Aqlli svetofor — Urganch

**AKHU Hackathon 2026 · Smart City yo'nalishi**

Urganch markazidagi 9 ta **haqiqiy** chorrahada (OpenStreetMap ma'lumotlari asosida) ishlaydigan aqlli svetofor tizimi. AI har bir chorrahada qizil va yashil chiroq qachon yonishini **mashinalar, piyodalar va maxsus xizmatlarga** qarab o'zi hal qiladi. Chorrahalarning kameralari bir-biri bilan ma'lumot almashadi.

> Toshkentda 2025–2026 yillarda aqlli svetoforlarning "ko'zi va asab tizimi" (kameralar, datchiklar, markaz) qurilmoqda. Bu loyiha esa unga **"miya"** qo'shadi: o'zi o'rganadigan AI, tez yordam uchun yashil koridor, piyodalarni himoya qilish va har bir qarorni tushuntirib berish.

---

## ✨ Imkoniyatlar

| | Funksiya |
|---|---|
| 🧠 | **AI model** mashinalar navbati, kutish vaqti, piyodalar va prognozga qarab yashil chiroqni taqsimlaydi |
| 📡 | **Kameralar suhbati**: chorrahalar bir-biriga "senga 25 s ichida 12 ta mashina boradi", "men to'ldim, mashina yuborma", "tez yordam yo'lda" degan xabarlar yuboradi |
| 🚦 | **Tirbandlikka moslashish**: qaysi tomonda mashina ko'p bo'lsa, o'sha tomonga ko'proq yashil beriladi, yashildan hech kim foydalanmasa, u darhol almashtiriladi |
| 💬 | **"Nega yashil?"** paneli: har bir qaror o'zbek tilida tushuntiriladi |
| 📱 | **QR orqali o'ynash**: tomoshabinlar telefonda o'z mashinasini Urganch ko'chasiga chiqaradi |
| 🤖 | **Botlar**: tirbandlik rejimida mashinalar kam bo'lsa, botlar avtomatik qo'shiladi |
| 🚑 | **Hayot taymeri**: 103, 101, 102 va 104 xizmatlari uchun yashil koridor; AI bilan va oddiy svetofor bilan yetib borish vaqti yonma-yon ko'rsatiladi |
| 🚸 | **Hammaga piyoda yo'li**: piyodalar ko'p bo'lganda barcha yo'nalishda, diagonal bo'ylab ham o'tish |
| 👵 | **Sekin piyodani himoya qilish**: keksa odam, nogironlik aravachasidagi kishi yoki bola o'tib ulgurmasa, mashinalarga yashil berish kechiktiriladi |
| 🏫 | **"Maktab tugadi"** stsenariysi |
| 🌧 | **Yomg'ir va qor** stsenariylari (tezlik pasayadi, sariq va umumiy qizil oraliq uzayadi) |
| 💥 | **Avariya** stsenariysi: yo'lni bosasiz, u yopiladi, qo'shnilarga xabar ketadi, mashinalar aylanma yo'lga buriladi |
| ⏩ | **Bir kun 2 daqiqada**: butun kun tezlashtirib o'ynaladi va ma'lumotlar bazaga yoziladi |
| 📊 | **AI tahlil**: kunlik va oylik hisobotlar, tavsiyalar, ertangi kun prognozi va shu prognoz asosidagi AI rejasi |
| ⚙️ | **Boshqaruv paneli**: ma'lumotlar bazasi, chorraha sozlamalari, Reset va To'xtatish tugmalari, CSV eksport |
| 🎟 | **Natija kartasi**: o'yinchi "AI sizga N soniya tejadi" degan kartani telefonda ulashadi |

## 📈 O'lchangan natijalar (benchmark)

Har bir stsenariy 30 daqiqalik simulyatsiyada, 2 xil tasodifiy urug' (seed) bilan o'lchangan (`backend/models/benchmark.json`):

| Stsenariy | Oddiy svetofor | AI | Yaxshilanish |
|---|---|---|---|
| Ertalabki cho'qqi (08:00) | 88.6 s | 51.3 s | **−42%** |
| Tushlik (13:00) | 56.8 s | 29.6 s | **−48%** |
| Kechki tirbandlik (18:00) | 146.2 s | 118.3 s | **−19%** |
| Yomg'irli ertalab | 119.4 s | 93.0 s | **−22%** |
| 🚑 Tez yordam (8 ta sinov) | 63 s | 36 s | **43% tezroq** |

*Jadvaldagi raqam: bitta safar davomidagi o'rtacha kechikish. "Oddiy svetofor" deganda qat'iy vaqt bo'yicha ishlaydigan 2 fazali reja tushuniladi (asosiy ko'chada 35/25 s).*

---

## 🚀 Ishga tushirish

### Eng oson yo'li (Windows)
`start.bat` faylini ikki marta bosing. Birinchi marta u Python muhitini yaratadi, keyin serverni ishga tushiradi.

Keyin brauzerda **http://localhost:8000** ni oching.

### Qo'lda
```bash
py -3.11 -m venv .venv
.venv\Scripts\python -m pip install -r backend/requirements.txt
cd backend
..\.venv\Scripts\python run.py
```
Sayt allaqachon yig'ilgan holda `frontend/dist` papkasida turibdi. Frontend kodini o'zgartirsangiz, qayta yig'ing:
```bash
cd frontend
npm install
npm run build
```

### 🔐 Boshqaruv paneli
Standart PIN kod: **`2026`**. Uni o'zgartirish uchun serverni `ADMIN_PIN` muhit o'zgaruvchisi bilan ishga tushiring:
```bash
set ADMIN_PIN=yangi_pin
```

---

## 📱 Telefonlar QR orqali qanday ulanadi

1. **Bitta Wi-Fi tarmog'ida bo'lsa** — QR avtomatik ravishda noutbukning lokal manziliga (`http://192.168.x.x:8000/join`) ishora qiladi. Windows Firewall 8000-portni so'rasa, ruxsat bering.
2. **Internet orqali (tavsiya etiladi)** — istalgan tarmoqdan, mobil internetdan ham:
   - `start.bat` o'rniga **`start_internet.bat`** ni ikki marta bosing. U serverni va Cloudflare'ning bepul tunnelini birga ishga tushiradi;
   - tunnel bergan `https://....trycloudflare.com` manzil oynada chiqadi va **Ommaviy manzil** sozlamasiga o'zi yoziladi — QR shu manzilni ko'rsatadi, katta ekranni `localhost` orqali ochsangiz ham;
   - manzil har ishga tushirishda yangilanadi; noutbuk yoqiq va internetga ulangan bo'lishi kerak;
   - `cloudflared` o'rnatilmagan bo'lsa: `winget install Cloudflare.cloudflared`.
3. Zaxira variant: telefondan mobil hotspot yoqib, noutbukni unga ulash.

---

## ☁️ Internetga joylash: sayt Vercelda, backend Renderda

Vercel faqat statik saytni beradi, simulyatsiya esa doim ishlab turadigan server va WebSocket talab qiladi. Shuning uchun ikki qism:

1. **Backend — Render** (bepul): [render.com](https://render.com) → GitHub bilan kiring → **New → Blueprint** → shu repo. `render.yaml` hamma narsani sozlaydi; `ADMIN_PIN` ni o'zingiz kiriting. Tayyor bo'lgach manzil chiqadi, masalan `https://ai-svetofor-api.onrender.com`. Shu manzilning o'zida ham to'liq sayt ochiladi.
2. **Sayt — Vercel**: [vercel.com](https://vercel.com) → **Add New → Project** → shu repo → **Root Directory: `frontend`** → **Environment Variables**: `VITE_API_URL` = Render manzili → **Deploy**. `frontend/vercel.json` qolganini sozlaydi.
3. Xavfsizlik uchun Renderda `ALLOWED_ORIGINS` ga Vercel manzilini yozing (masalan `https://ai-svetofor.vercel.app`).

Eslatmalar: Renderning bepul serveri 15 daqiqa ishlatilmasa uxlaydi va birinchi ochilishda ~1 daqiqa uyg'onadi — taqdimotdan oldin saytni ochib qo'ying. Server qayta ishga tushganda ma'lumotlar bazasi yangidan yaratiladi (90 kunlik namuna tarix ham).

---

## 🧠 AI qanday ishlaydi

```
1. XAVFSIZLIK   eng qisqa yashil · sariq · umumiy qizil · max kutish 90 s ·
                piyoda o'tib bo'lmaguncha mashinaga yashil yo'q   ← AI buni buzolmaydi
2. ADAPTIV      har bir faza uchun ball = navbat + kutish + yaqinlashayotganlar
                + qo'shnidan keladiganlar − to'lgan ko'chaga yuborish jarimasi
                + piyodalar + prognoz moyilligi
                + "yashildan hech kim foydalanmayapti" → darhol almashtirish
                + navbat boshidagi mashina to'lgan ko'chaga sig'masa → u tomonga yashil berilmaydi
3. O'RGANISH    og'irliklarni Cross-Entropy Method simulyatsiyada o'zi topadi
                (backend/app/train.py) → models/controller_weights.json
```

- **Tez yordam ustuvorligi:** mashina 300 m oldindan seziladi, marshrutdagi barcha chorrahalarga xabar boradi, navbat oldindan bo'shatiladi.
- **Prognoz:** ridge-regressiya. Belgilari: soat, hafta kuni, ob-havo, kechagi va o'tgan haftadagi shu soat. Oxirgi 7 kun bo'yicha tekshirilgan aniqlik saytda ko'rsatiladi.
- **"Oddiy svetofor bilan qancha bo'lardi?"** savoliga javob berish uchun joriy holat nusxalanadi va alohida jarayonda oddiy svetofor bilan tezlashtirib o'ynaladi (soya simulyatsiya).

Modelni qayta o'qitish (taxminan 3 daqiqa):
```bash
cd backend
..\.venv\Scripts\python -m app.train
```

---

## 🎬 Hakatonda demo stsenariysi (5 daqiqa)

1. **Monitoring** sahifasida haqiqiy Urganch xaritasini ko'rsating. Chorrahani bosing, "Nega yashil?" panelini oching.
2. **Simulyatsiya** sahifasiga o'ting va zalga QR-kodni skanerlashni taklif qiling. Mashinalar ekranda ismlari bilan paydo bo'ladi.
3. **🚗 Tirbandlik** tugmasini bosing. Mashinalar kam bo'lsa, botlar qo'shiladi.
4. **🚑 103** tugmasini bosing va **Hayot taymeri**ni ko'rsating: AI bilan va oddiy svetofor bilan yetib borish vaqti.
5. **🏫 Maktab tugadi** tugmasini bosing: piyodalar ko'payadi, hammaga piyoda yo'li yoqiladi, keksa piyoda uchun svetofor kutib turadi.
6. **💥 Avariya** tugmasini bosib, yo'lni tanlang: qo'shni kameralarga xabar ketadi, mashinalar aylanma yo'lga buriladi.
7. **Tahlil** sahifasida kunlik va oylik hisobot, prognoz va benchmark jadvalini ko'rsating.
8. O'yinchilar telefonda **natija kartasi**ni olishadi.

---

## 📁 Tuzilma

```
backend/
  app/network.py     Urganch chorrahalari (OSM) va yo'llar grafi
  app/sim.py         mikro-simulyatsiya: IDM mashina modeli, piyodalar, maxsus xizmatlar, kameralar suhbati
  app/controller.py  svetofor: xavfsizlik qatlami, oddiy va AI boshqaruvchi, tushuntirishlar
  app/train.py       modelni o'qitish va benchmark
  app/shadow.py      "oddiy svetofor bilan qancha bo'lardi" soya simulyatsiyasi
  app/analytics.py   kunlik/oylik hisobot, prognoz, AI rejasi
  app/history.py     sintetik 90 kunlik tarix
  app/db.py          SQLite ma'lumotlar bazasi
  app/server.py      FastAPI, WebSocket, API
frontend/            React + TypeScript (Vite): Monitoring, Simulyatsiya, Tahlil, Boshqaruv paneli, /join
```

## ⚠️ Ochiq aytilishi kerak bo'lgan cheklovlar
- **Tarix sintetik.** Haqiqiy kamera ma'lumoti hozircha yo'q, shuning uchun 90 kunlik tarix Urganchga xos qonuniyatlar asosida yaratilgan va saytda **🧪 Sintetik** deb belgilangan. Simulyatsiya ishlagan soatlar bazaga **🎮 Simulyatsiyadan** degan belgi bilan yoziladi.
- **Xarita sxematik.** Chorrahalar va ko'cha nomlari haqiqiy, ammo masofalar 150 m ga keltirilgan va har yo'nalishda 1 tadan bo'lak modellashtirilgan.
- **"Oddiy svetofor bilan" vaqtlari** soya simulyatsiyasidan olingan. Soatlik statistikadagi taqqoslash esa benchmark koeffitsiyenti asosidagi taxmin.

## 📜 Ma'lumot manbalari
- Xarita va ko'cha nomlari: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL).
- Ilhom manbalari: Shanghai va Pekindagi AI svetoforlar, Xanchjou City Brain (tez yordam koridori), Pittsburgh Surtrac, Koreyaning Paju shahridagi aqlli piyoda o'tish joylari.
