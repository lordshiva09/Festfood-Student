# FestPass — College Fest Registration & Food Collection Management System

A full-stack **College Fest Registration, Digital Student ID Card, Food Collection QR Pass, and Food Counter Scanner PWA** system built with **React + Tailwind CSS**, **Node.js + Express.js**, and **PostgreSQL**.

---

## Key Features

- **Website Registration Form (`/`)**: Recreates the College Fest Registration Form directly on your website (`PENDING` verification on submit, photo upload up to 10 MB, unique Registration ID generated, no QR issued before admin approval).
- **Admin Dashboard (`/admin`)**: Search & filter registrations, view & edit student details, **APPROVE** / **REJECT** / **Delete with confirmation**, view scan history, create/disable scanner staff accounts, view security audit logs, and export scan reports to **CSV** and **Excel (`.xlsx`)**.
- **Email Verification System**: Sends `"Your FestPass Registration Has Been Approved!"` with a cryptographically secure, expiring `/verify/:token` link via **Resend** or **SMTP** (plus safe dev preview logging when credentials are unset).
- **Digital Student ID Card & Food Collection QR Card (`/verify/:token`)**: Dedicated FestPass green/white card designs with independent **PRINT ID CARD** and **PRINT QR CARD** modes (`@media print`) and live remaining scan counters (`3` → `2` → `1` → `0 / SCAN LIMIT REACHED`).
- **Food Counter Scanner PWA (`/scanner`)**: Installable mobile-first PWA with rear camera default, flashlight toggle, start/stop controls, and atomic backend enforcement (`SELECT ... FOR UPDATE`) ensuring **maximum 3 successful scans total per QR code**.

---

## Project Structure

```text
festpass/
├── docker-compose.yml
├── backend/                  # Express.js + PostgreSQL API (independently deployable)
│   ├── .env.example
│   ├── Dockerfile
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/           # Env validation & PostgreSQL pool / embedded Postgres dev mode
│   │   ├── db/               # schema.sql, migrate.js, seed.js
│   │   ├── middleware/       # JWT RBAC auth, Zod validation, error handling
│   │   ├── routes/           # auth, registrations, admin, verify, scanner
│   │   ├── services/         # registration, atomic QR scan tx, email, CSV/XLSX export
│   │   └── utils/            # Crypto tokens/AES-256-GCM/SHA-256, audit logger
│   └── tests/workflow.test.js
└── frontend/                 # React + Vite + Tailwind + PWA (independently deployable)
    ├── .env.example
    ├── vercel.json
    ├── public/               # manifest.webmanifest, sw.js, icon.svg
    └── src/
        ├── components/       # StudentIdCard, FoodQrCard, Navbar, ProtectedRoute
        ├── pages/            # RegisterPage, VerifyPassPage, LoginPage, AdminDashboardPage, ScannerPwaPage
        └── lib/              # API client & form options
```

---

## Local Setup & Running

### 1. Backend Setup

```bash
cd festpass/backend
cp .env.example .env
npm install
npm run seed
npm run dev
```

> **Local PostgreSQL note:** Set `USE_EMBEDDED_POSTGRES=true` in `backend/.env` to run a local self-contained PostgreSQL 17 cluster automatically, or set `DATABASE_URL=postgresql://...` with `USE_EMBEDDED_POSTGRES=false` for any external PostgreSQL database (Supabase, Neon, RDS, Docker).

### 2. Frontend Setup

```bash
cd festpass/frontend
cp .env.example .env
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

---

## Default Seeded Accounts (Development)

Configured via `backend/.env` (`SEED_ADMIN_*` / `SEED_SCANNER_*` — **change before production**):

- **Admin Portal (`/login` → Admin)**:
  - Username: `admin` (or `admin@festpass.edu`)
  - Password: `Admin@FestPass2026!`
- **Food Counter Scanner PWA (`/login` → Food Scanner)**:
  - Username: `counter1` (or `counter1@festpass.edu`)
  - Password: `Scanner@FestPass2026!`

---

## Automated End-to-End Verification

```bash
cd festpass/backend
npm test
```

The test suite verifies registration creation (`PENDING`), RBAC enforcement, admin approval/rejection/editing/deletion, secure email verification links, invalid/forged QR rejection, idempotency, **5-way concurrent race-condition safety on the 3rd scan limit**, and CSV/XLSX report exports.

---

## Independent Deployment

- **Backend**: Deploy `festpass/backend` to Render, Railway, Fly.io, or Docker with `NODE_ENV=production`, HTTPS, a PostgreSQL `DATABASE_URL`, `FRONTEND_URL`, `CORS_ORIGINS`, strong `JWT_SECRET` & `QR_ENCRYPTION_SECRET`, and `EMAIL_PROVIDER=resend` (or `smtp`).
- **Frontend**: Deploy `festpass/frontend` (`npm run build` → `dist/`) to Vercel, Netlify, or Cloudflare Pages with `VITE_API_URL=https://your-backend-domain.com`. Note `vercel.json` is included for SPA routing (`/verify/:token`, `/admin`, `/scanner`).
