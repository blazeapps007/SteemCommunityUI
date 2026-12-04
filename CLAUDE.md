# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Vite dev server only, on port 5000 (no API server)
npm run build        # Production build to dist/
npm run build:dev    # Build in development mode
npm run lint         # ESLint
npm run test         # Vitest, single run (jsdom, setup in src/test/setup.ts)
npm run test:watch   # Vitest watch mode
npm run preview      # Serve the production build
```

Single test file: `npx vitest run src/path/to/file.test.ts`. Vitest only picks up `src/**/*.{test,spec}.{ts,tsx}`.

`docker compose up --build` runs everything, functions included, on http://localhost:8888. The container runs `netlify dev`: Vite sits on port 5000 behind the Netlify proxy, and the Node and Deno edge functions are served under `/api/*`. It reads `.env` if present. There is no source mount, so rebuild after code changes.

`npm run dev` serves the frontend only. There is no Express server and no Vite proxy, so every `/api/*` route (bookmarks, drafts, auth, notifications, SBD price) fails locally unless you run the app through the Netlify CLI (`netlify dev`). The Netlify CLI is not a project dependency. Blockchain reads and writes work under plain `npm run dev`.

## Architecture

A personal blog for one Steem account (the `BlazeUI` branch, for `@blaze.apps`). It was forked from a community app (branch `SteemDevUi`), with forums, polls, wallet and the members list removed. It reads and writes the Steem blockchain directly from the browser. Netlify Functions backed by Supabase provide the off-chain features (bookmarks, drafts, login JWT).

How the app is scoped to the owner account (`siteConfig.ownerAccount`):
- `/` is the owner's blog, including resteems (`bridge.get_account_posts`, sort `blog`). The "My Posts" tab uses sort `posts`. Pages load from the chain with a `start_author`/`start_permlink` cursor as you scroll.
- `/about` ("About Me") shows the owner's profile, stats, top tags, the communities they belong to, and their recent posts. `/community/*` redirects there.
- Anyone can sign in to vote, comment and bookmark. Only the owner sees Write, and `/write` refuses everyone else (`isOwner()`). The Write page posts either to the owner's blog (parent_permlink = first tag) or into a chosen community they subscribe to (parent_permlink = the `hive-…` id, which is also prepended to tags).
- Tags, the sidebar Topics and the navbar search use `fetchBlogArchive()`. It is a once-per-page-load fetch of the whole blog (up to 5×100 entries), exposed through the React Query hooks in `src/hooks/useOwner.ts`. Tag pages and topic counts exclude resteems.
- Short-form "spark-…" posts have no title. `mapPost` uses the start of the body as the title.

**Stack:** React 18, Vite 5 (SWC), TypeScript, shadcn/ui (Radix), Tailwind, TanStack Query v5, Zustand, React Router v6, react-hook-form + Zod. The `@/` alias points to `src/`.

### Three runtimes

1. **Browser SPA** (`src/`): all Steem RPC reads and transaction signing happen here.
2. **Netlify Functions** (`netlify/functions/`, Node): the database-backed routes `steem-auth`, `bookmarks` and `drafts`. `netlify.toml` redirects `/api/<name>` and `/api/<name>/*` to `/.netlify/functions/<name>`. Each handler parses sub-paths itself from `event.path` (for example `["api","bookmarks",":id"]`). Each one creates its own Supabase client from `VITE_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, and falls back to `VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY` if the service-role key is unset.
3. **Netlify Edge Functions** (`netlify/edge-functions/`, Deno): `og.ts` injects OG meta tags for crawlers on `/`, `/about` (the owner's profile), `/post/*` and `/user/*`. `sbd-price.ts` proxies CoinMarketCap. `notifications.ts` queries SteemWorld SDS (`sds.steemworld.org`). Routes are mapped in `netlify.toml`. Edge functions read env with `Deno.env.get`, not `import.meta.env`.

The frontend never talks to Supabase directly. `src/lib/supabase.ts` and `src/integrations/supabase/` (Lovable-generated) are not imported anywhere. DB-backed services such as `src/services/bookmarks.service.ts` call `/api/*` with `fetch`.

### Services layer (`src/services/`)

- `steem.rpc.ts`: `steemRpc(method, params)` sends each call to every node in `VITE_STEEM_RPC_NODES` in parallel and returns the first success. It rejects only after every node fails. Each node is aborted after `VITE_STEEM_RPC_TIMEOUT` ms.
- `steem.posts.ts`, `steem.accounts.ts`, `steem.comments.ts`, `steem.community.ts`: domain reads (`condenser_api`, `bridge`, `follow_api`). `bridge.get_account_posts` includes the start entry on each page and rejects `limit` > 100. `fetchBlogPage` handles both.
- `steem.api.ts` implements the `ApiService` interface from `api.interface.ts`, which also defines the shared `User` and `Post` types. `services/index.ts` exports it as `api`.
- `steem.broadcast.ts`: writes. For posting-key users it builds the transaction from `get_dynamic_global_properties`, serializes the ops to Steem binary format, signs `sha256(chainId ‖ tx)` with `@noble/secp256k1` (chainId is 32 zero bytes), and broadcasts with `broadcast_transaction_synchronous`. For Keychain users it calls `window.steem_keychain.requestBroadcast`. Components branch on `currentUser.loginMethod` (`'keychain' | 'posting_key'`). See `VoteButtons.tsx`, `CommentThread.tsx` and `WritePage.tsx`.
- `steem.auth.ts`: Keychain `requestSignBuffer`, and `verifyPostingKey`, which derives the STM public key from the WIF and compares it with the account's posting `key_auths`. `registerLogin` then calls `/api/steem-auth` for a JWT.

### Auth and session state

`src/store/useAppStore.ts` (Zustand) holds `currentUser` and `jwt`. Everything lives in `sessionStorage`: `wox_user`, `wox_jwt`, and `posting_key` (the WIF, managed in `steem.broadcast.ts`). Logout clears all three.

Login ownership is proven only in the browser. `/api/steem-auth` takes just a `username` and returns a 7-day HS256 JWT. The DB functions do not verify that JWT; they trust the `username`, `author` or `voter` fields in the request. Keep this in mind when you touch auth or the DB routes.

### Configuration

- Frontend config is in `src/config/site.ts` (`siteConfig`: `ownerAccount`, `name`, `siteUrl`, RPC nodes, timeout, each with a default) plus `isOwner()`. The logo (`AppLogo`, favicon, and the OG image for `/`) is `public/logo.png`, with a small copy at `public/logo-192.png` and a favicon at `public/logo-32.png`. `index.html` meta tags are hardcoded for blaze.apps.
- `sample-env` is the env template. Variables the code reads: `VITE_OWNER_ACCOUNT`, `VITE_OWNER_NAME` (display name, e.g. on resteem labels), `VITE_SITE_NAME`, `VITE_SITE_URL` (if unset, posts get no footer), `VITE_STEEM_RPC_NODES` (defaults to api.steemit.com), `VITE_STEEM_RPC_TIMEOUT`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `COINMARKETCAP_API_KEY`. `og.ts` reads the same `VITE_*` names through `Deno.env`.

### Database (Supabase Postgres)

Tables are inferred from the functions, since the repo has no migrations: `steem_users`, `bookmarks`, `drafts`. (The `polls`/`forum_*` tables belong to the community branch.)

### Styling

Dark mode only by default (`next-themes`, `defaultTheme="dark"`, `enableSystem={false}`). Colors are HSL CSS variables in `src/index.css`. Fonts: Space Grotesk (headings), Inter (body), JetBrains Mono (code/tags). shadcn primitives are in `src/components/ui/`.

### Other agent docs

`README.md`, `AGENTS.md`, `QWEN.md` and `replit.md` describe an older Express/`server/` + Drizzle community setup that no longer exists. Where they conflict with this file, trust the code.
