# TimeVault

TimeVault is a full-stack web application built with **Next.js (App Router)**, **TypeScript**, and **Tailwind CSS** that stores sensitive text behind both a password and a mandatory **48-hour server-enforced cooling-off countdown**.

## How It Works

Each vault lives at an unguessable URL (`/v/[id]`) and strictly follows a server-enforced state machine:

1. **`LOCKED`** — Secret data is encrypted at rest using **AES-256-GCM** (unique 12-byte IV + `vaultId` AAD binding) and the password is hashed with **`crypto.scrypt`** (random salt) and verified using `crypto.timingSafeEqual`. No ciphertext or plaintext is ever sent to the client.
2. **`COUNTDOWN`** — Entering the correct password transitions the vault to `COUNTDOWN` and sets `unlockAt = Date.now() + LOCK_DURATION_MS` on the server (defaulting to `172800` seconds / **48 hours**). The client displays a live `HH:MM:SS` countdown synced against the server's clock. Clicking **Abort Countdown** immediately resets the vault back to `LOCKED`, requiring password re-entry for a fresh full countdown. Any reveal request before `unlockAt` returns `403 Forbidden`.
3. **`UNLOCKED`** — Once `serverNow >= unlockAt` (and the countdown was not aborted), the server decrypts and reveals the secret with a **Copy** button, a **Re-lock Vault** button, and a **Delete Vault** button (permanently removes the vault with confirmation).

## Security Highlights

- **Zero early leakage:** Ciphertext and plaintext are never returned before `serverNow >= unlockAt`.
- **Constant-time password verification:** `crypto.scrypt` + `crypto.timingSafeEqual`.
- **Rate limiting:** Failed password attempts are limited per `(vaultId, clientIp)` (5 attempts per 15-minute window, returning `429 Too Many Requests`).
- **No caching:** All `/api/vaults/**` routes set `Cache-Control: no-store, no-cache, must-revalidate, private`.
- **Security headers:** `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`.

## Local Development

No external database is required for local development. When `UPSTASH_REDIS_REST_URL` is not configured, TimeVault automatically falls back to a local JSON file (`.local-vaults.json`, gitignored).

```bash
npm install
cp .env.example .env.local
```

For fast local testing, set a short countdown in `.env.local`:

```env
LOCK_DURATION_SECONDS=15
```

Start the dev server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VAULT_ENCRYPTION_KEY` | **Yes** (production) | Dev-only fallback | 32-byte hex string (64 hex chars) used for AES-256-GCM encryption at rest |
| `LOCK_DURATION_SECONDS` | No | `172800` (48h) | Server-enforced cooling-off countdown duration in seconds |
| `UPSTASH_REDIS_REST_URL` | Yes (Vercel prod) | Local JSON fallback | Auto-provisioned by the Upstash Redis Vercel Marketplace integration |
| `UPSTASH_REDIS_REST_TOKEN` | Yes (Vercel prod) | Local JSON fallback | Auto-provisioned by the Upstash Redis Vercel Marketplace integration |

Generate a secure `VAULT_ENCRYPTION_KEY` with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Deploying to Vercel with Upstash Redis

1. **Push your repository** to GitHub, GitLab, or Bitbucket.
2. **Import the project on Vercel** (Dashboard → *Add New…* → *Project*) or link it with the CLI:
   ```bash
   npx vercel link
   ```
3. **Connect Upstash Redis via the Vercel Marketplace:**
   - **Dashboard:** Go to your project → **Storage** / **Marketplace** → select **Upstash Redis** → create a database and connect it to your project. Vercel automatically injects `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
   - **Or via Vercel CLI:**
     ```bash
     vercel install upstash
     ```
4. **Set `VAULT_ENCRYPTION_KEY` in Vercel Environment Variables:**
   - Generate a 32-byte hex key:
     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
   - Add it under **Project Settings → Environment Variables** for Production (and Preview/Development as needed), or via CLI:
     ```bash
     vercel env add VAULT_ENCRYPTION_KEY production
     ```
   - *(Optional)* Set `LOCK_DURATION_SECONDS` if you want a duration other than the default `172800` (48 hours).
5. **Deploy to production:**
   ```bash
   vercel --prod
   ```
   *(Or push to your connected Git branch.)*

> Keep your `VAULT_ENCRYPTION_KEY` backed up securely. Rotating or losing it will make existing encrypted vaults unreadable.

## Scripts & Testing

```bash
npm test          # Run Vitest unit & API route tests
npm run typecheck # Run TypeScript type checking
npm run lint      # Run ESLint
npm run build     # Build for production
```

The automated test suite covers:
- AES-256-GCM encryption/decryption, unique IVs, AAD binding, and tamper rejection.
- `scrypt` password hashing and constant-time verification.
- Wrong password rejection (`401`) and rate limiting (`429`).
- Premature reveal requests returning `403` before `unlockAt`.
- Aborting mid-countdown resetting state to `LOCKED` and requiring password re-entry for a fresh countdown.
- Successful decryption only after timer expiry, plus re-lock and permanent deletion.
- `Cache-Control: no-store` headers on API routes.
