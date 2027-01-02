# BasFive — Virtual Queue & Smart Slot Booking Platform

> *"Sir, bas 5 minute aur."* — Every clinic, barber shop, and college canteen in India has said it. **BasFive** replaces fake wait times with a live virtual queue.

**Live Links:**
- 🌐 **Web App & Vendor Console (Vercel):** [https://basfive.vercel.app](https://basfive.vercel.app)
- ⚡ **Backend API & Swagger Docs (Render):** [https://basfive-api.onrender.com/api/docs](https://basfive-api.onrender.com/api/docs) · [Health Check](https://basfive-api.onrender.com/health)
- 📱 **Android App APK (EAS Build):** [Download BasFive.apk](https://expo.dev/accounts/nilanshu/projects/basfive/builds/2674fcc0-d385-41bb-b5d6-74faf8509062)

**Stack:** React Native (Expo) · ReactJS (Vite) · Node.js / Express · PostgreSQL (Neon) · Redis + BullMQ · Socket.IO · Docker · GitHub Actions (`workflow_dispatch`) · RAG AI Assistant

---

## Project Structure

```text
BasFive/
├── .github/workflows/ci.yml        # CI build/syntax checks + manual workflow_dispatch
├── backend/
│   ├── db/init.sql                 # Schema, B-Tree/GIN/Partial indexes, analytics view & seed data
│   ├── src/
│   │   ├── config/                 # PostgreSQL pool (db.js) & Redis client (redis.js)
│   │   ├── middleware/auth.js      # JWT access verification & RBAC guard
│   │   ├── queues/noShowQueue.js   # BullMQ 5-minute delayed auto-skip worker
│   │   ├── routes/                 # auth.js, shops.js (FTS + RAG), tokens.js (ACID + Idempotency)
│   │   └── server.js               # Express entry point & worker bootstrap
│   └── Dockerfile
├── web/                            # ReactJS (Vite) Landing + Auth + Vendor Console
│   ├── public/                     # favicon.png, icon.png
│   └── src/
│       ├── components/             # Navbar.jsx, Footer.jsx, ThemeToggle.jsx
│       ├── context/                # ThemeContext.jsx (Light & Dark mode)
│       ├── pages/                  # LandingPage.jsx, AuthPage.jsx, VendorDashboard.jsx
│       ├── services/api.js         # Axios instance + refresh token interceptor
│       ├── App.jsx
│       ├── index.css
│       └── main.jsx
├── mobile/                         # React Native (Expo) Customer App
│   ├── assets/                     # icon.png, adaptive-icon.png
│   └── src/
│       ├── components/ShopCard.js  # React.memo optimized card
│       ├── screens/                # LoginScreen.js, ShopListScreen.js, QueueScreen.js
│       └── api.js                  # Axios + Idempotency-Key generator
├── docker-compose.yml              # PostgreSQL + Redis + Backend with persistent volumes
├── .env.example
└── README.md
```

---

## Key Features & Engineering Highlights

| Area | Implementation |
| --- | --- |
| **Editorial Web Landing + Theme** | Non-generic Light & Dark mode UI with live Counter Display simulator, Before vs. After comparison, production navbar, and structured footer (GitHub, LinkedIn, Email). |
| **Auth & RBAC** | 15m JWT Access Token + bcrypt-hashed 7d Refresh Token rotation, Sign Up with role cards (`VENDOR` / `CUSTOMER`) and password strength meter, plus `requireRole` middleware. |
| **Concurrency & Idempotency** | PostgreSQL `BEGIN ... COMMIT` transaction with `FOR UPDATE` row lock, `pg_advisory_xact_lock`, partial unique index (`WAITING`/`CALLED`), and `ledger_transactions.idempotency_key UNIQUE`. |
| **Async Job Processing** | BullMQ `no-show-queue` schedules a persistent 5-minute delayed job when a token is called. Checking in cancels the job and refunds ₹20 atomically; no-shows auto-skip and record a penalty. |
| **Indexing & Analytics** | Composite B-Tree `(shop_id, status, created_at)`, GIN full-text search index on shops, and `shop_hourly_wait_analytics` SQL view (`DATE_TRUNC` + `EXTRACT(EPOCH FROM ...)`). |
| **RAG Shop Assistant** | `POST /api/shops/:id/ask` retrieves live queue depth + shop menu/policy from PostgreSQL and calls Gemini/OpenAI when keys are configured (with a grounded offline fallback). |
| **React Native Mobile App** | `useMemo` filtering/sorting, `useCallback` + `React.memo` list cards, `Idempotency-Key` booking header, live countdown timer, and RAG Q&A box. |

---

## Quick Start

### 1. Start PostgreSQL, Redis, and Backend API
```bash
docker compose up --build -d
curl http://localhost:5000/health
```

> **Tip for fast demos:** Set `NO_SHOW_GRACE_MS=15000` in your environment so BullMQ auto-skips unconfirmed tokens in 15 seconds instead of 5 minutes.

### 2. Start Vendor Web App (React + Vite)
```bash
cd web
npm install
npm run dev
```
Open `http://localhost:5173`. Toggle Light/Dark mode from the navbar, test the live queue simulator, or sign in with the demo vendor account.

### 3. Start Customer Mobile App (React Native / Expo)
```bash
cd mobile
npm install
npx expo start
```

---

## Demo Accounts
Password for all seeded accounts: **`demo1234`**

- **Vendor:** `vendor@basfive.app`
- **Customer:** `customer@basfive.app` (₹500 starting wallet balance)

---

## Verified End-to-End Against Live Docker Stack
- `GET /health` → PostgreSQL connected & Redis ready
- Customer & Vendor JWT login + RBAC (`403` when `CUSTOMER` calls vendor endpoint)
- GIN Full-Text shop search (`GET /api/shops?q=beard`)
- Transactional booking (`POST /api/tokens/book`) + Idempotency replay (`idempotentReplay: true`, zero double-charge)
- Partial unique index blocking duplicate active booking (`409 Conflict`)
- BullMQ delayed timer scheduled on `/call`, cleanly cancelled on `/checkin` with exact ₹20 refund
- Grounded RAG answer (`POST /api/shops/:id/ask`) + SQL view analytics (`GET /api/shops/:id/analytics`)

---

## Architecture

```mermaid
flowchart LR
  Mobile["Mobile App"] -->|REST + Socket.IO| API["Node.js + Express API"]
  Web["Vendor Dashboard"] -->|REST + Socket.IO| API
  API -->|ACID Tx + Indexes + FTS| PG["PostgreSQL 16"]
  API -->|Cache + Delayed Jobs| Redis["Redis 7 + BullMQ"]
  API -->|RAG Grounded Q&A| LLM["Gemini / OpenAI (or Offline Fallback)"]
```

## API Docs, Security & Tests
- **Interactive Swagger Docs**: `http://localhost:5000/api/docs` (raw JSON at `/api/docs.json`)
- **Security**: `helmet` headers, `express-rate-limit` on `/api/auth` and `/api/tokens/book`, `zod` request validation
- **Redis Caching**: `GET /api/shops` cached (20s TTL), automatically invalidated on booking, cancel, and check-in
- **Integration Tests**:
  ```bash
  cd backend
  npm test
  ```
  Covers `/health`, `/api/docs.json`, idempotent replay, partial unique index double-booking guard (`409`), full `CANCEL_REFUND`, and Redis cache hits.

## Cloud Deploy Blueprint
- Includes [`render.yaml`](./render.yaml) to deploy **BasFive API**, **PostgreSQL**, and **Redis** on Render with one blueprint import.

---

## Connect
Built by **Nilanshu Kumar Singh** — [GitHub](https://github.com/nilanshukumarsingh/BasFive) · [LinkedIn](https://www.linkedin.com/in/nilanshukumarsingh)
