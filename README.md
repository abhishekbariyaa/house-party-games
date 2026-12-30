# 🕹️ HouseParty Arcade (v1.0 MVP)

> **Pocket Arcade Controller — Heads Up, Not Heads Down.**  
> A mobile-first, tactile web application that turns every guest's smartphone into a physical-feeling arcade controller and game-show buzzer for real-world house parties.

---

## 🌟 Key Highlights

- **Zero-Friction Onboarding:** Zero app store downloads, zero account signups, zero database costs.
- **Tactile Real-World Arcade UI:**
  - Chunky 3D push-buttons with hard bottom lips and spring physics.
  - Armored hazard-tape secret role shutters (`HOLD TO PEEK` with mechanical slam on release).
  - Notched analog radio spectrum dial with auditory tick marks and haptic feedback.
  - Top recessed LED dot-matrix marquee (`RM: K9X2`, ticket counter, AFK toggle, Host Operator bar).
  - Strictly locked mobile cabinet viewport (`100dvh`, `max-w-[430px] mx-auto` on desktop).
- **Static web client with Supabase multiplayer:**
  - Compiled to 100% static client assets with `public/_redirects` (`/* /index.html 200`).
  - Multiplayer uses authenticated Edge Functions, private Postgres state, and private Realtime notifications.
  - **Zero-Config Local Fallback:** Automatically falls back to browser `BroadcastChannel` if Supabase environment variables are omitted!
- **Native Web Audio API & Haptics:**
  - Synthesized 8-bit coin chimes, mechanical relay clicks, rotary ticks, 3-2-1 horns, and game-show buzzers (0 external MP3 files).
  - Synchronized `navigator.vibrate()` haptic pulses.
- **Built-in "Simulate 4 Players" Developer Bar:**
  - Wrench icon in the marquee spawns 3 virtual bot players (`ROHIT`, `ADITYA`, `SURAJ`).
  - 4 quick-switch tabs (`[YOU (HOST)]`, `[ROHIT]`, `[ADITYA]`, `[SURAJ]`) + `AUTO-BOTS` button allow testing entire multi-device party loops in a single browser tab!

---

## 🎮 The 4 Starter Cartridges

### 1. `CHAMELEON_OS` (Hidden Role & 4x4 Word Grid Decoder)
- **Players:** 3–12 (2+ in Dev Mode)
- **DEAL:** Category with a 4x4 word grid (16 words). Innocents see the illuminated target word; the Chameleon sees scrambled static.
- **ACTION:** Clue Relay. Each player says 1 word out loud and taps `END TURN (CLACK)`.
- **VOTING & REVEAL:** Vote out the Chameleon (+200 Tickets to Chameleon if they escape). If caught, the Chameleon gets a **15-Second Sudden Death Guess** to steal the win (+150 Tickets)!

### 2. `WAVELENGTH DIAL` (Analog Mind-Reading Tuner)
- **Players:** 2–15
- **DEAL/ACTION:** Radio Operator sees the secret target frequency (10–90) on a binary spectrum (e.g. *TRASHY ← → CLASSY*), announces a clue, and hits `BROADCAST CLUE`.
- **VOTING (TUNING):** Players drag their notched `<TactileDial />` and lock their frequency.
- **REVEAL:** Player pins drop with spring physics! Bullseye (±4) awards **+400 Tickets**; ±10 awards **+300 Tickets**; Operator earns bonus if room average is within ±12.

### 3. `FAKIN' IT!` (Synchronized Physical Reflex Buzzer)
- **Players:** 3–10
- **DEAL:** Real prompt given to Innocents (e.g., *Hold up fingers for hours of sleep* or *Point at the person most likely to get arrested abroad*). The Faker only sees the action category (*FINGERS*, *POINT*, or *FACE*).
- **ACTION:** Synchronized full-screen neon **`3... 2... 1... DO IT NOW!`** countdown with audio horns and heavy haptics!
- **DISCUSSION & VOTING:** 45-second interrogation timer reveals the prompt to everyone. Catching the Faker awards **+100 Tickets**; escaping awards the Faker **+250 Tickets**.

### 4. `HOT SEAT / CAP DETECTOR` (Polygraph Debate)
- **Players:** 2–12
- **DEAL:** Speaker is dealt a polarizing hot take card (or an injected custom inside joke) and secretly assigned **`SPEAK YOUR TRUTH`** or **`DEVIL'S ADVOCATE`**.
- **ACTION:** 45-second live rant. An animated polygraph oscilloscope waveform pulses while listeners tap live reaction badges (`🚨 SUS`, `🔥 SPICY`, `🧢 CAP`) that float across all screens.
- **VOTING & REVEAL:** Listeners slam giant 3D dome buttons: **`100% REAL (TRUTH)`** vs. **`TOTAL CAP (BLUFF)`**.

### 🧾 Thermal Arcade Ticket Receipt
- When the Host taps **`CASH OUT / END PARTY`**, an animated jagged-edge thermal receipt prints down displaying:
  - **GRAND CHAMPION** (Most Tickets Won)
  - **MASTER DECEIVER** (Most bluffs won)
  - **EASY TARGET** (Fooled the most times)
  - Complete Party Leaderboard and Inside Jokes summary.

---

## Getting started

```bash
npm install
npm run dev
npm test
npm run build
```

Without Supabase configuration, the app uses a local BroadcastChannel for development. This mode shares game state between tabs and provides no role security. Use it only for local testing.

### Secure multiplayer deployment

1. In the Supabase dashboard, enable **Anonymous Sign-Ins** under Authentication. Review Auth rate limits for your expected party traffic.
2. Authenticate the Supabase CLI and link this repository to the intended project.

   ```bash
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   supabase functions deploy multiplayer
   ```

3. In Realtime settings, disable **Allow public access to channels**. The app subscribes to private, membership-authorized notification channels and fetches player-specific views through the Edge Function.
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the web deployment environment using the project URL and publishable/anon key. Never put a service-role or secret key in a `VITE_` variable.
5. Deploy the web build after the migration and function are ready. The migration revokes access to the old public rooms table, so older clients will stop working. Schedule a coordinated rollout and test with fresh rooms.

The Edge Function validates the user's JWT, membership, actions and host permissions. It runs the game engine on the server and returns a filtered view for each player. Postgres stores full state in a private schema and uses version checks to serialize updates. Private Realtime messages contain only change notifications. Polling provides a fallback and drives timeouts and presence expiry.

### Verification

```bash
npm test
npm run lint
npm run build
deno check supabase/functions/multiplayer/index.ts
npx playwright install chromium
npm run test:browser
```

The server tests cover all four games, role redaction, unauthorized actions, duplicate votes, timers, capacity, and reconnection. The browser suite runs three independent sessions against a loopback mock, including a mobile viewport. Set `PLAYWRIGHT_CHROME_PATH` to use an existing Chrome executable. After deployment, test with separate devices or browser profiles against the linked Supabase project. Check that anonymous clients cannot read `houseparty_private` or the legacy `rooms` table and that private channel authorization works. Review existing Realtime policies for broad access grants.

### Local configuration

Copy `.env.example` to `.env` and fill in the two public Supabase settings to use the secure backend. With these settings present, the app requires the deployed migration and function. It does not fall back to insecure local play on a backend error.
