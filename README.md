# Novabridge POS — Setup Guide

Full fiscalisation POS system built with Next.js 14 + PostgreSQL.

## Prerequisites

- Node.js 18+
- PostgreSQL 14+ (local or cloud)
- The `API` folder (zimra-fiscal engine) sitting **next to** this folder

## Folder structure expected

```
Desktop/
  API/                  ← zimra-fiscal engine (your existing folder)
  novabridge-pos/       ← this project
```

---

## 1. Install dependencies

```bash
cd novabridge-pos
npm install
```

---

## 2. Configure environment

Edit `.env.local`:

```env
DATABASE_URL=postgresql://postgres:yourpassword@localhost:5432/novabridge_pos
JWT_SECRET=pick-a-long-random-string-here
ZIMRA_ENV=test
```

---

## 3. Create the database

```bash
# Create database in PostgreSQL
psql -U postgres -c "CREATE DATABASE novabridge_pos;"

# Run migrations (creates all tables + default superadmin)
npm run db:migrate
```

Default superadmin credentials:
- Email: `admin@novabridge.co.zw`
- Password: `novabridge2024`

---

## 4. Start the development server

```bash
npm run dev
```

Open: http://localhost:3000

---

## 5. First login

1. Go to http://localhost:3000
2. Log in with `admin@novabridge.co.zw` / `novabridge2024`
3. You'll land on the Dashboard

---

## 6. Add a business & device

1. Go to **Devices** → Add Device
2. Enter your ZIMRA device credentials (deviceID, activation key, serial no)
3. The system generates your private key automatically
4. Go to **Dashboard** → Open Fiscal Day

---

## Pages

| Page | URL | Access |
|------|-----|--------|
| Login | `/auth/login` | Public |
| Dashboard | `/dashboard` | All roles |
| POS (Cashier) | `/pos` | All roles |
| Receipt History | `/receipts` | All roles |
| Devices | `/devices` | Admin, Manager |
| Users | `/users` | Admin, Manager |
| Settings | `/settings` | Admin |

---

## Roles

| Role | Can do |
|------|--------|
| `superadmin` | Everything across all businesses |
| `admin` | Manage business, devices, users, reports |
| `manager` | Open/close day, view reports, manage cashiers |
| `cashier` | Issue receipts only |

---

## Production deployment

```bash
npm run build
npm start
```

For production:
- Use a managed PostgreSQL (Supabase, Neon, Railway, AWS RDS)
- Set `ZIMRA_ENV=production` in environment variables
- Use a proper secrets manager for `JWT_SECRET`
- Store private keys in an HSM — do NOT store in plain DB in production

---

## Tech stack

- **Next.js 14** — App Router, Server Components, API Routes
- **PostgreSQL** — multi-tenant schema
- **Tailwind CSS** — UI styling
- **bcryptjs** — password hashing
- **jsonwebtoken** — JWT auth
- **zimra-fiscal (../API)** — ZIMRA signature engine
