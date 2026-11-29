# Market & Data Flow — How the Platform Runs

This document describes how the **Real-Time Options Trading & Portfolio Monitoring Platform** is designed to run, the current state, and the intended data flow from start to finish.

---

## 0. Platform Purpose: Training / Education

**This is a training platform** — users learn trading with **simulated orders**. No real money is deployed.

| What | Where | Notes |
|------|-------|-------|
| **Market data (LTP, ticks)** | From Kite WebSocket | Real live prices from exchanges |
| **User orders** | Our MySQL only | Never sent to Kite — simulated execution |
| **Positions** | Our MySQL | Derived from our simulated orders |
| **GTT / Bids** | Our MySQL + memory | Trigger checks against our tick engine |

**Kite is used only for:** instruments CSV (sync tokens) + WebSocket ticks (live LTP). **No Kite order API.**

---

## 1. High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              KITE (Read-Only)                                     │
│  • Instruments CSV (sync CE/PE tokens)                                            │
│  • WebSocket ticks → Live LTP from NSE/BSE/MCX                                    │
└──────────────┬──────────────────────────────────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              BACKEND (Node.js)                                    │
│  Tick Engine (LTP in memory)  │  Socket.IO (broadcast ticks)  │  MySQL             │
│  GTT trigger check (memory)   │  Orders/Positions/GTT in DB  │  (no Kite orders)  │
└──────────────┬──────────────────────────────────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              FRONTEND (Next.js)                                   │
│  Watchlist (live LTP)  │  Orders (our DB)  │  Portfolio (our DB)  │  Bids/GTT    │
└─────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Current State (What Exists Today)

### ✅ Built & Working

| Component | Status | Description |
|-----------|--------|-------------|
| **Auth** | Done | Signup, login, JWT, admin approval |
| **Users** | Done | `users` table with wallet balances, loss limits |
| **Admin Panel** | Done | Users, settings, market status (IST), instruments |
| **Stocks / Instruments** | Done | `instruments` table, CRUD, Kite `instrument_token` |
| **Option Instruments** | Done | `option_instruments` + expires + strikes (CE/PE tokens) |
| **Sync Tokens** | Done | Download Kite CSV, match by kite_search_name + expiry + strike |
| **Market Status** | Done | Equity (09:30–15:30) & MCX (17:00–23:30) windows, holidays |
| **Socket.IO** | Partial | Server accepts connections, no events yet |
| **Kite Credentials** | Done | Stored in `app_settings` (api_key, access_token) |

### ❌ Not Built Yet (Placeholders / Mock Data)

| Component | Status | Notes |
|-----------|--------|-------|
| **Tick Engine** | None | Kite WebSocket → LTP in memory → Socket.IO broadcast |
| **Market Ticker** | Mock | Hardcoded prices; needs real ticks |
| **Watchlist** | Mock | Static data; needs option instruments + live LTP |
| **Orders** | Empty | Store in our DB (simulated, never sent to Kite) |
| **Portfolio** | Empty | Positions from our orders (DB) |
| **Bids / GTT** | Empty | DB + memory; trigger check on each tick |

---

## 3. Intended Market Flow (How It Will Run)

### 3.1 Market Sessions (IST)

| Session | Time (IST) | Exchanges | Use Case |
|---------|------------|-----------|----------|
| **Equity / F&O** | 09:15 – 15:30 | NSE, BSE (NFO, BFO) | Nifty, Bank Nifty, Sensex options |
| **MCX** | 17:00 – 23:30 | MCX | Gold, Silver, Crude, Natural Gas options |

- Admin configures `market_start_1`, `market_end_1`, `market_start_2`, `market_end_2` in Settings.
- `GET /api/admin/settings/market-status` returns `open`, `session`, `reason` based on IST.

### 3.2 Data Flow — End to End

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 1: SETUP (Admin, one-time / periodic)                                        │
└──────────────────────────────────────────────────────────────────────────────────┘

  Admin → Option Instruments → Add Nifty, Bank Nifty, Sensex, MCX indices
       → Add Expiry dates (weekly/monthly)
       → Bulk generate strikes OR Sync tokens from Kite CSV
       → CE/PE instrument_token stored in option_instrument_strikes

  Admin → Settings → Kite API (api_key, access_token)
       → Market hours, holidays

┌──────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 2: LIVE DATA (When market is open)                                           │
└──────────────────────────────────────────────────────────────────────────────────┘

  Kite WebSocket (KiteTicker)
       │
       │  Subscribe: [instrument_token_1, instrument_token_2, ...]
       │  (Index LTP: Nifty, Bank Nifty, Sensex + CE/PE option tokens from strikes)
       │
       ▼
  Backend Tick Engine (TO BUILD)
       │
       │  • Receive ticks from Kite
       │  • Store LTP in memory (Map<instrument_token, { ltp, ... }>)
       │  • Emit to Socket.IO: io.emit('tick', { instrument_token, ltp, ... })
       │
       ▼
  Frontend (Dashboard, Watchlist)
       │
       │  • socket.on('tick', ...) → update UI
       │  • Show live LTP for indices + options
       │

┌──────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 3: USER ACTIONS (Simulated Trading — All in Our DB)                          │
└──────────────────────────────────────────────────────────────────────────────────┘

  User → Watchlist → Select instrument (e.g. Bank Nifty)
       → Pick expiry, strike, CE/PE
       → Place order OR set GTT / bid

  User → Place order (e.g. "Buy CE 60500 @ 150")
       │
       ▼
  Backend (TO BUILD)
       │
       │  • Store order in MySQL (status: pending/executed/closed)
       │  • If market order: mark executed immediately at current LTP
       │  • If limit: keep in DB + memory; tick engine checks on each tick
       │  • NEVER send to Kite — simulated only
       │
       ▼
  User → GTT / Bids
       │
       │  • Store in MySQL
       │  • Active GTT kept in memory (Map) for fast trigger check
       │  • On each tick: if (ltp hits trigger) → "execute" our order in DB
       │  • Create/update position in DB
       │
       ▼
  User → Orders → See all orders (our DB)
       → Portfolio → See positions, P&L (our DB)
```

---

## 4. Database Schema (Relevant Tables)

```
users
├── id, name, email, phone, role, status
├── main_wallet_balance, options_balance, options_loss_limit
├── stocks_balance, stocks_loss_limit
└── ...

app_settings (key-value)
├── kite_api_key, kite_access_token, kite_api_secret
├── market_start_1, market_end_1, market_start_2, market_end_2
├── weekend_holiday, today_holiday, today_holiday_date
└── app_name, app_logo_url, support_*, payment_*, ...

instruments (stocks / indices for display)
├── id, name, logo_url, instrument_token, is_active
└── Used for: equity watchlist, Kite token for index LTP

option_instruments (F&O indices: Nifty, Bank Nifty, Sensex, MCX)
├── id, name, kite_search_name, logo_url, lot_size, is_mcx
├── instrument_token (index token, e.g. Nifty 50)
├── step_range, sell_margin_atm, increase_per_step
└── option_instrument_expires
    ├── id, option_instrument_id, expiry_date
    └── option_instrument_strikes
        ├── id, option_instrument_expire_id, strike_price
        ├── ce_token (Kite instrument_token for CE option)
        └── pe_token (Kite instrument_token for PE option)

TO BUILD (all simulated — our DB only, no Kite orders):
├── orders (user_id, instrument_token, side, qty, price, status, ...)
│   • status: pending | executed | closed | cancelled
│   • Executed orders: filled at LTP from our tick engine
├── positions (user_id, instrument_token, qty, avg_price, ...)
│   • Derived from executed orders
├── gtt_orders / bids (user_id, instrument_token, trigger_price, trigger_type, ...)
│   • Active: DB + in-memory Map for fast trigger check
│   • Closed/triggered: remove from memory, update order
└── watchlists (user_id, instrument_tokens[])
```

---

## 5. Key APIs & Endpoints

### Public
- `GET /api/option-instruments` — List option instruments with expires (no strikes for users)
- `GET /api/instruments` — List stocks/instruments
- `GET /api/settings` — App name, logo, support links
- `POST /api/auth/signup`, `POST /api/auth/login`

### Admin
- `GET/PATCH /api/admin/settings` — All settings including Kite
- `GET /api/admin/settings/market-status` — Is market open? Which session?
- Option instruments CRUD, expires, strikes, sync-tokens, import-tokens

### To Build (User Trading — Simulated, Our DB Only)
- `GET /api/orders` — User's orders (from our DB)
- `POST /api/orders` — Place order (store in DB, simulate execution)
- `GET /api/portfolio` — Positions, P&L (from our DB)
- `GET/POST /api/bids` — Bids / GTT (DB + memory for active)
- `GET /api/watchlist` — User's watchlist
- Socket.IO `tick` — Live LTP broadcast from tick engine

---

## 6. Kite Connect — Read-Only (No Orders)

| Feature | Kite API | Status | Use |
|---------|----------|--------|-----|
| Instruments CSV | `GET /instruments` | ✅ Done | Sync CE/PE tokens |
| WebSocket ticks | KiteTicker | ❌ To build | Live LTP → Tick Engine |
| Quote / LTP | `GET /quote/ltp` | Optional fallback | — |
| Place order | — | **Not used** | Training platform |
| Orders / positions | — | **Not used** | We use our DB |

---

## 7. What We Need to Build

### 7.1 Tick Engine (Priority 1) — ✅ Built
- Connect **KiteTicker** WebSocket with `instrument_token`s from:
  - `option_instruments.instrument_token` (indices: Nifty, Bank Nifty, Sensex)
  - `option_instrument_strikes.ce_token`, `pe_token` (CE/PE options)
- On each tick: store `Map<instrument_token, { ltp, ... }>` in memory
- Broadcast via Socket.IO: `io.emit('tick', { instrument_token, ltp })`
- **Admin:** Start/Stop from Admin Overview. Kite token expires 6 AM IST daily — refresh in Settings, then restart.

### 7.2 Orders (Our DB)
- Table: `orders` (user_id, instrument_token, side, qty, price, order_type, status, ...)
- `POST /api/orders` → insert into DB
- Market order: execute immediately at current LTP from tick engine
- Limit order: store as pending; tick engine or GTT engine checks on each tick

### 7.3 Positions (Our DB)
- Table: `positions` (user_id, instrument_token, qty, avg_price, ...)
- Derived from executed orders
- Update on order execution / position close

### 7.4 GTT / Active Orders (DB + Memory)
- Table: `gtt_orders` (user_id, instrument_token, trigger_price, trigger_type, ...)
- **Active only** (not closed/executed) loaded into memory: `Map<gtt_id, gtt>`
- On each tick: loop active GTTs, check `ltp` vs `trigger_price`
- On trigger: create order in DB, update position, remove from memory
- Persist all GTT to DB; memory holds only active subset

### 7.5 Watchlist + Frontend
- Replace mock data with `option_instruments` + strikes
- Subscribe to Socket.IO `tick` → update LTP in UI

---

## 8. Recommended Build Order

1. **Tick Engine** — Kite WebSocket → LTP in memory → Socket.IO broadcast
2. **Watchlist** — Real option instruments + live LTP from Socket.IO
3. **Orders** — DB schema, API, simulated execution
4. **Positions** — DB schema, derive from orders
5. **GTT** — DB + memory, trigger check on each tick

---

## 9. Summary

| Layer | Current | Target |
|-------|---------|--------|
| **Instruments** | ✅ Option instruments + expires + strikes | Same |
| **Market Data** | ❌ Mock | Kite WebSocket → Tick Engine → Socket.IO |
| **Orders** | ❌ Empty | Our DB only (simulated) |
| **Positions** | ❌ Empty | Our DB (from our orders) |
| **GTT / Bids** | ❌ Empty | Our DB + memory (active only in memory) |

**Main work:** Tick engine (Kite WebSocket → memory → Socket.IO), then Orders/Positions/GTT in our DB. **No Kite order API.**
