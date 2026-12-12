# ExpressAI-2026: стартување во VS Code + тестирање на Android

Проектот има два дела:

- **Frontend**: React + Vite (+ Capacitor за Android). Локална SQLite во `src/database/db.js`.
- **Backend**: Python FastAPI во `backend/` (калкулатор на промили + чат). Има своја база `backend/drivecheck.db`.

Апликацијата работи и без backend: тестовите и историјата се чуваат локално, а калкулаторот има вграден fallback. Backend-от е дополнение.

---

## 1. Што мора да е инсталирано

| Алатка | Верзија | Проверка |
|---|---|---|
| Node.js | 22 LTS (минимум 20.19) | `node -v` |
| Python | 3.10 или понов | `python --version` |
| VS Code | било која | n/a |
| Android Studio | најнова (само за Android) | n/a |

Android Studio носи свој JDK 21, кој е токму потребниот. Посебен JDK не инсталираш.

---

## 2. Прво подесување (еднаш)

### 2.1 PowerShell блокира скрипти
Ако `npm` пријави „running scripts is disabled“, во терминалот изврши:
```
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```
Потврди со `Y`, затвори го терминалот и отвори нов. Алтернатива: во VS Code терминалот избери **Command Prompt** (стрелката до `+`).

### 2.2 Пакети
Во Terminal (Ctrl+`) во главната папка `ExpressAI-2026`:
```
npm install
pip install -r backend/requirements.txt
```
Ако `python` не работи, пробај `py`. Тогаш во `package.json` замени го `python` со `py` во скриптите `backend` и `backend:lan`.

### 2.3 Опционално: LLM за чатот
Копирај `backend/.env.example` во `backend/.env` и пополни ги `LLM_BASE_URL`, `LLM_MODEL` и по потреба `LLM_API_KEY`. Без ова чатот користи вграден парсер, кој препознава основни зборови во еднина (пиво, Скопско, вино, ракија).

---

## 3. Секојдневно стартување (веб)

Потребни се **два терминали** (во VS Code: `+` горе десно во панелот Terminal).

**Терминал 1: backend**
```
npm run backend
```
Очекувано: `Uvicorn running on http://127.0.0.1:8000`.

**Терминал 2: frontend**
```
npm run dev
```
Отвори го линкот што го печати Vite, обично `http://localhost:5173`.

**Проверки**
- `http://127.0.0.1:8000/health` треба да врати `{"status":"ok","database":"sqlite"}`.
- `http://127.0.0.1:8000/docs` е интерактивна документација на API-то.

**Запирање:** `Ctrl+C` во соодветниот терминал.

> Ако `.env` или кодот на frontend-от се менува, Vite се освежува сам. Backend-от се рестартира сам (`--reload`) кога ќе се сними `.py` фајл.

---

## 4. Android: што е веќе подесено во проектот

Овие промени се веќе направени во овој проект. Ако користиш постара копија, направи ги рачно.

**1. `capacitor.config.json`** (дозвола за http повици од апликацијата):
```json
{
  "appId": "com.safedrive.app",
  "appName": "Safe Drive",
  "webDir": "dist",
  "android": {
    "allowMixedContent": true
  }
}
```

**2. `android/app/src/main/AndroidManifest.xml`** (Android 9+ по default блокира http). Во таг `<application ...>` додади:
```xml
android:usesCleartextTraffic="true"
```

**3. `src/api.js`** ја одредува адресата на backend-от:
- веб: `http://127.0.0.1:8000`
- Android емулатор: `http://10.0.2.2:8000` (специјална адреса на компјутерот)
- друго (вистински телефон): се задава со `VITE_API_URL` (дел 6)

> `usesCleartextTraffic` и `allowMixedContent` се потребни само додека backend-от е на `http`. За продукција користи HTTPS и тие две поставки тргни ги.

---

## 5. Android емулатор

### 5.1 Подготовка во Android Studio (еднаш)
1. Отвори **Android Studio** → More Actions → **SDK Manager**. Во „SDK Platforms“ инсталирај **Android 17 (API 37)**, колку што бара `compileSdkVersion` во `android/variables.gradle`. Во „SDK Tools“ чекирај Android SDK Build-Tools, Platform-Tools и Emulator.
2. **Device Manager** → Create Device → избери телефон и system image (API 26 или повисок) → Finish.
3. Ако Gradle се жали на Java: Settings → Build, Execution, Deployment → Build Tools → Gradle → **Gradle JDK** = „jbr-21“ (Embedded JDK 21).

### 5.2 Секој пат кога сакаш да тестираш
Во VS Code терминал:
```
npm run backend          # терминал 1 (остави го да работи)
```
Во втор терминал:
```
npm run build            # ја гради веб верзијата во dist/
npx cap sync android     # ја копира во Android проектот
npx cap open android     # го отвора Android Studio
```
Во Android Studio избери го емулаторот и притисни **Run** (зелениот триаголник). Прв пат Gradle превзема пакети и трае неколку минути.

Накусо, наместо Android Studio: `npx cap run android` (ќе те праша за уред).

> **Важно:** по секоја промена во `src/` повтори `npm run build` + `npx cap sync android`. Android апликацијата користи копија од билдот, не го гледа `npm run dev`.

---

## 6. Вистински Android телефон

Телефонот и компјутерот мора да бидат на **иста Wi-Fi мрежа**.

1. **Режим за програмер на телефонот:** Settings → About phone → 7× допри „Build number“. Потоа Developer options → вклучи **USB debugging**. Поврзи со USB кабел и потврди „Allow USB debugging“.
2. **IP адреса на компјутерот:** во терминал `ipconfig`, па земи ја **IPv4 Address** од Wi-Fi адаптерот (на пр. `192.168.1.10`).
3. **Backend за локална мрежа:**
   ```
   npm run backend:lan
   ```
   (ова слуша на `0.0.0.0`, не само на `127.0.0.1`).
4. **Windows Firewall:** при првото стартување Windows прашува за дозвола. Чекирај **Private networks** и потврди. Ако не прашал, дозволи ја портата 8000 рачно.
5. **Тест од телефонот:** во Chrome на телефонот отвори `http://192.168.1.10:8000/health`. Ако се гледа `{"status":"ok",...}`, мрежата е во ред.
6. **Кажи му на frontend-от каде е backend-от.** Во главната папка создај фајл `.env` (копирај го `.env.example`):
   ```
   VITE_API_URL=http://192.168.1.10:8000
   ```
   Користи ја твојата IP адреса.
7. **Build и инсталирање:**
   ```
   npm run build
   npx cap sync android
   npx cap open android
   ```
   Во Android Studio избери го телефонот во листата на уреди и притисни **Run**.

> `.env` се чита само при `npm run build`. Ако ја смениш IP адресата, повтори build и sync. IP адресата на компјутерот може да се смени при секое поврзување на Wi-Fi.

---

## 7. Како да провериш дека backend-от добива податоци

- Заврши еден тест во апликацијата. Во терминалот на backend-от треба да се појави `POST /api/sessions ... 200 OK`.
- Калкулаторот на промили праќа `POST /api/alcohol-chat`.
- Податоците на backend-от се во `backend/drivecheck.db`. Може да се прегледаат со VS Code екстензија „SQLite Viewer“.
- Локалната SQLite на Android (база `safedrive`, табела `test_sessions`) е посебна и е во самиот уред.

Дебагирање на WebView: на компјутерот отвори Chrome → `chrome://inspect` → избери ја апликацијата → Console/Network.

---

## 8. Чести проблеми

| Симптом | Причина / решение |
|---|---|
| `npm ... running scripts is disabled` | Дел 2.1 |
| `python` не е препознаен | Користи `py`, или чекирај „Add Python to PATH“ при инсталација |
| `No module named uvicorn` | Повтори `pip install -r backend/requirements.txt`; провери дека `pip` и `python` се од иста инсталација |
| `Address already in use` (порта 8000 или 5173) | Затвори го стариот терминал или процес што ја користи портата |
| Во апликацијата калкулаторот работи, но backend не прима податоци | Адресата не е точна: емулатор користи `10.0.2.2`, телефон бара `VITE_API_URL` и повторен build + sync |
| На телефон `/health` не се отвора | Firewall, различна Wi-Fi мрежа или е стартуван `npm run backend` наместо `npm run backend:lan` |
| Android: `Cleartext HTTP traffic not permitted` | Недостасува `usesCleartextTraffic` во манифестот (дел 4) |
| Измените во кодот не се гледаат на Android | Заборавен `npm run build` и `npx cap sync android` |
| Gradle: грешка за Java верзија | Дел 5.1, точка 3 (Gradle JDK = 21) |
| `SDK location not found` | Android Studio ќе создаде `android/local.properties` сам; отвори го проектот со `npx cap open android` |
| Чатот не ги препознава пијалоците | Без LLM препознава само основни зборови во еднина; подеси LLM во `backend/.env` |

---

## 9. Брз преглед на командите

| Што | Команда |
|---|---|
| Инсталација | `npm install` и `pip install -r backend/requirements.txt` |
| Backend (веб/емулатор) | `npm run backend` |
| Backend (вистински телефон) | `npm run backend:lan` |
| Frontend (веб) | `npm run dev` |
| Build за Android | `npm run build` |
| Копирање во Android | `npx cap sync android` |
| Отвори Android Studio | `npx cap open android` |
| Директно на уред | `npx cap run android` |
