# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Vite dev server on port 5000, incl. /api/* and crawler link previews
npm run build        # Production build to dist/
npm run build:dev    # Build in development mode
npm run lint         # ESLint
npm run test         # Vitest, single run (jsdom, setup in src/test/setup.ts)
npm run test:watch   # Vitest watch mode
npm run preview      # Serve the production build
```

Single test file: `npx vitest run src/path/to/file.test.ts`. Vitest only picks up `src/**/*.{test,spec}.{ts,tsx}`.

Typecheck the server side (`server/`, `api/`, `middleware.ts`) with `npx tsc -p tsconfig.server.json`. `tsconfig.app.json` covers only `src/`.

`docker compose up --build` runs the same Vite dev server on http://localhost:8888. It reads `.env` if present. There is no source mount, so rebuild after code changes.

## Architecture

A personal blog for one Steem account (the `main` branch, for `@blaze.apps`; the earlier World of Xpilar scaffold lives on `WorldofXpilar`). It was forked from a community app (branch `SteemDevUi`), with forums, polls, wallet and the members list removed. It reads and writes the Steem blockchain directly from the browser and is deployed on Vercel. There is no database: bookmarks and drafts live in the browser's localStorage.

How the app is scoped to the owner account (`siteConfig.ownerAccount`):
- `/` is the owner's blog, including resteems, read from the chain's blog index (`condenser_api.get_blog_entries`, each entry loaded with `bridge.get_post`; `src/lib/blogIndex.ts`). The browser gets it from `/api/blog` (`server/blog.ts`, cached at the CDN) and falls back to running the same code itself when that API isn't served. The "My Posts" and "Comments" tabs page through `bridge.get_account_posts` (sort `posts` / `comments`) with a `start_author`/`start_permlink` cursor; the blog pages by entry id.
- `/about` ("About Me") shows the owner's profile, stats, top tags, the communities they belong to, and their recent posts. `/community/*` redirects there.
- Anyone can sign in to vote, comment and bookmark. Only the owner sees Write, and `/write` refuses everyone else (`isOwner()`). The Write page posts either to the owner's blog (parent_permlink = first tag) or into a chosen community they subscribe to (parent_permlink = the `hive-…` id, which is also prepended to tags).
- Editing: the owner edits their posts from the post page's Edit button (`/write?edit=author/permlink`, the Write page in edit mode). Anyone signed in edits their own comments inline (`CommentThread`). An edit is a `comment` op on the same author/permlink, built by `buildEdit` (`src/lib/postEdit.ts`) from the chain's current copy (`fetchEditable`) and sent by `broadcastEdit` (`src/services/steem.edit.ts`). Chain rules: parent_author/parent_permlink can't change (so community and category are fixed; a blog post's first tag is locked), title and json_metadata are replaced whole (every existing metadata key is kept; tags and `image` are updated), beneficiaries can't change (no `comment_options` is sent), one edit per block, and paid-out posts can still be edited. The site footer is written again only if the original had one. After a post edit, Write pings IndexNow and invalidates the React Query cache. `Post.updatedAt` (`last_update`/`updated`) shows "Edited" on the post page.
- Topic lists (sidebar, home, About) use `useBlogTags` → `fetchBlogTags()` → `/api/tags` (`server/tags.ts`), which counts tags over every own post on the server and is cached at the CDN (10 min fresh, stale-while-revalidate) and in memory. Tag extraction and counting are shared in `src/lib/tags.ts`; without the API the browser counts from the archive.
- Tag pages and the navbar search use `fetchBlogArchive()`. It is a once-per-page-load fetch of every own post (sort `posts`) plus the resteems from sort `blog`, exposed through the React Query hooks in `src/hooks/useOwner.ts`. Tag pages and topic counts exclude resteems.
- The home "Comments" tab (`?tab=comments`, sort `comments`, `CommentCard`) lists the owner's comments. A comment's URL (`/post/author/permlink` with depth > 0) opens its root post, loads the thread deep enough to reach it, and highlights and scrolls to it (`focusId` on `CommentThread`).
- About reads profile, follow counts and communities from `/api/about` (`server/about.ts`, one request shared through `fetchAboutSummary`), and "Recent writing" from one `fetchBlogPage('posts', 3)` call. Communities are subscriptions plus the owner's posts and comments, grouped by `groupCommunities` (`src/lib/communityActivity.ts`, shared with the server) into run (owner/admin/mod), publish (has posts) and subscribed (every other community subscribed to or commented in), ordered by posts, then comments, then latest activity. Without the API, `useCommunityActivity()` computes it in the browser from the archive and `fetchOwnComments` (slow). A response with `complete: false` (server still loading after a cold start) is retried every 3 s, up to 5 times.
- Spam: accounts in `src/lib/spam.ts` (`SPAM_ACCOUNTS`) are hidden although they stay on chain. Their comments and the replies under them are dropped in `fetchRepliesRecursive`, notifications from them are dropped, links to their posts or comments show "Post not found", and crawlers get a 404 for them (`server/pages.ts`). Chain reply counts (`children`) still include them.
- Footer: the owner's posts (Write) and comments (`CommentThread`) get `withFooter` from `src/lib/postFooter.ts`: a hidden `[//]: # (This content was originally created on <site>)` note (an unused markdown link definition; not an HTML comment, which Steemit displays as "(html comment removed: …)") and a visible "View on <site>" link to `/post/author/permlink` (the permlink is chosen before broadcasting). Visitors' comments get none. `stripFooter` removes it (and older footers) wherever bodies are read, including the server code.
- Short-form "spark-…" posts have no title: the start of the body is used (`shortTitle` in `src/lib/postText.ts`, which also has the excerpt, slug and first-image helpers shared by the app and `server/`).
- Short links: `/p/<chain id>`, built by `postPath()` / `shortPath()`; they are the canonical URLs. There is deliberately no title slug: links stay short, and the URL doesn't change when a title is edited. Older `/p/<id>/<slug>` links still work (`/p/:postId/:slug?` route): `ArticlePage` replaces them with `/p/<id>`, and crawlers get a 308. The id is the chain's comment id (`condenser_api.get_content` `id`, which becomes `Post.postId`), not bridge's `post_id`. Only the owner's own top-level posts get one (`Post.shortLink`, set in `fetchPost`). No API looks a post up by chain id, so `resolveShortId` takes the owner's posts from `condenser_api.get_blog_entries` (oldest first) and runs `searchByChainId` (`src/lib/chainIdSearch.ts`). That is a k-ary search over the posts, relying on chain ids being assigned in creation order. Results are cached in localStorage (`blaze_short_links`). `server/pages.ts` runs the same search for crawlers when the archive doesn't have the id. Bridge listings carry no chain id, so `attachShortLinks` (run on every `fetchBlogPage` page and the archive) fills it in from the localStorage cache or `/api/post-ids` (`server/post-ids.ts`: one `database_api.find_comments` batch, cached at the CDN for a year), and the blog index adds ids itself. Feed links therefore go straight to `/p/<id>`. If an id is missing, the card links to `/post/author/permlink` and `ArticlePage` swaps in the short link after loading.
- The bridge `blog` listing (`bridge.get_account_posts` sort `blog`) is missing many community posts (hivemind's feed cache: 150 of the owner's 394 posts). It still has every resteem, which is all the archive takes from it. `get_blog_entries` is complete; use the chain index when completeness matters.

**Stack:** React 18, Vite 5 (SWC), TypeScript, shadcn/ui (Radix), Tailwind, TanStack Query v5, Zustand, React Router v6, react-hook-form + Zod. The `@/` alias points to `src/`.

### Browser and server

1. **Browser SPA** (`src/`): all Steem RPC reads and transaction signing happen here.
2. **Server code** (`server/`): Web-standard `(Request) => Response` handlers that read env from `process.env`, all served by one function through `router.ts`.
   - `post-ids.ts`: `/api/post-ids?permlinks=a,b`, chain ids of the owner's posts (≤ 50 per call).
   - `rpc.ts`: shared Steem RPC (all nodes at once) and `OWNER` for the handlers.
   - `tags.ts`: `/api/tags`, every topic on the owner's posts with its count.
   - `about.ts`: `/api/about`, the About page's data: account fields, follow counts and grouped communities. Profile, follows and subscriptions are read on each call; posts (archive) and comments come from memory. On a cold instance it waits at most 2.5 s for those, then answers `complete: false` uncached while they load in the background. Complete answers: CDN 5 min fresh, stale-while-revalidate a day.
   - `memo.ts`: `swrMemo`, the in-memory stale-while-revalidate (fresh 10 min, stale value served up to a day while refreshing via `waitUntil`; a failed refresh keeps the last value) used by the archive and About's comments.
   - `blog.ts`: `/api/blog?start=<entry id>&limit=<n>`, one page of the owner's blog from the chain index (owner only, limit ≤ 50).
   - `sbd-price.ts`: SBD/USD from CoinMarketCap when `COINMARKETCAP_API_KEY` is set, otherwise CoinGecko, with a $1 fallback.
   - `notifications.ts`: proxies SteemWorld SDS (`sds.steemworld.org`).
   - `archive.ts`: every own top-level post in compact form (chain id, title, dates, tags, image, excerpt), loaded from bridge sort `posts` plus `find_comments` ids and kept in memory with `swrMemo` (reloaded after 10 minutes, in the background; a cold load takes ~5 s). Shared by `/api/tags`, the crawler pages, the sitemap and RSS; `/api/archive` serves it without excerpts (used for "Related posts").
   - `pages.ts`: `/api/page?path=…`, the server-rendered page for crawlers (see SEO below).
   - `sitemap.ts` (`/sitemap.xml`), `rss.ts` (`/rss.xml`), `indexnow.ts` (`POST /api/indexnow {permlink}`).
   - `crawlers.ts`: `isCrawler` (search engines and link-preview bots, or `?_og=1`) and `isPagePath`; no other imports, so the middleware stays small.
   - `site.ts`: site name, owner name, description and URL (`siteUrlFor`) for server code, plus HTML/XML escaping.
   - `markdown.ts`: post body to sanitized HTML (unified/remark/rehype, `rehype-sanitize`).

The same server code runs in two places:
- **On Vercel:** there is one Vercel Function, `api/router.ts` (`export default { fetch }`), which calls `routeRequest` in `server/router.ts`. Its `ROUTES` table maps each public path (`/api/blog`, `/api/post-ids`, `/api/tags`, `/api/about`, `/api/archive`, `/api/page`, `/api/indexnow`, `/api/sbd-price`, `/api/notifications`, `/api/notifications/count`, `/sitemap.xml`, `/rss.xml`) to its handler. The Hobby plan allows 12 functions per deployment, Routing Middleware included, so add routes to `ROUTES`, not files to `api/`. One function also shares the in-memory archive across routes. `vercel.json` rewrites `/sitemap.xml`, `/rss.xml` and `/api/<name>` to `/api/router?route=<name>` (the original query string is kept), then adds the SPA fallback, excluding `/api/`. The router hands each handler the public URL without `route`. `middleware.ts` is Routing Middleware: for crawlers on page routes it `rewrite`s to `/api/router?route=page&path=…` (so the CDN caches each page), otherwise `next()`.
- **Locally:** the `vercelDev()` plugin in `vite.config.ts` sends `/api/*`, `/sitemap.xml` and `/rss.xml` to the same `routeRequest` through `ssrLoadModule`, and applies the middleware's crawler check itself. It also loads `.env` into `process.env`. Inside `api/` and `middleware.ts`, import `server/` modules with a `.js` extension.

### SEO

- Search engines and link-preview bots get server-rendered HTML (`server/pages.ts`, "dynamic rendering"); people get the SPA. The pages carry the same content: full article text, post lists, topics, related posts, plus title, description, canonical, Open Graph/Twitter and JSON-LD (`BlogPosting`, `Blog`/`WebSite`, `ProfilePage`/`Person`, `CollectionPage`, `BreadcrumbList`).
- Only the owner's own posts, `/`, `/about` and tag pages are indexable. `/post/owner/permlink` 308-redirects to `/p/<id>` (as do older `/p/<id>/<slug>` links), comments and other authors' posts are `noindex, follow`, `/user/*` and private pages are `noindex`, and unknown or spam URLs return a real 404. If the chain can't be read the answer is 503, never 404.
- In the SPA, `useSeo` (`src/hooks/useSeo.ts`) sets the same title, description, canonical and robots per page. Titles use `VITE_OWNER_NAME`, not the Steem display name (stylised Unicode).
- New posts from Write carry `canonical_url` (the long `/post/…` URL, which redirects; the chain id isn't known before broadcasting) and `image` in json_metadata. Steemit's condenser uses `canonical_url` for its `<link rel="canonical">`, so search engines credit this site. After publishing, Write calls `/api/indexnow` (Bing, Yandex, …); the key file is `public/<key>.txt`.
- `robots.txt` points to the sitemap and disallows `/api/` and the private pages. Steem's image resize proxy (`steemitimages.com/<w>x<h>/…`) currently returns "Not found", so post images go through Vercel Image Optimization instead (`src/lib/images.ts`: `/_vercel/image?url=…&w=…&q=75`, WebP, cached). `OptimizedImage` (cards, covers, related posts) and `optimizedBodyImages` (article bodies) use it; only hosts in `OPTIMIZED_HOSTS` are optimized, and `vercel.json` `images` must list the same sizes, quality and hosts (`images.test.ts` checks). It is off in the dev server unless `VITE_IMAGE_OPTIMIZER=vercel` (`off` disables it everywhere). An image the optimizer fails to serve falls back to its original URL. The middleware and SPA rewrite skip `/_vercel/`.
- Pages other than the home page are `React.lazy` chunks (`App.tsx`).

### Services layer (`src/services/`)

- `steem.rpc.ts`: `steemRpc(method, params)` sends each call to every node in `VITE_STEEM_RPC_NODES` in parallel and returns the first success. It rejects only after every node fails. Each node is aborted after `VITE_STEEM_RPC_TIMEOUT` ms.
- `steem.posts.ts`, `steem.accounts.ts`, `steem.comments.ts`, `steem.community.ts`: domain reads (`condenser_api`, `bridge`, `follow_api`). `bridge.get_account_posts` includes the start entry on each page and rejects `limit` > 100. `fetchBlogPage` handles both.
- `steem.api.ts` implements the `ApiService` interface from `api.interface.ts`, which also defines the shared `User` and `Post` types. `services/index.ts` exports it as `api`.
- `steem.broadcast.ts`: writes. For posting-key users it builds the transaction from `get_dynamic_global_properties`, serializes the ops to Steem binary format, signs `sha256(chainId ‖ tx)` with `@noble/secp256k1` (chainId is 32 zero bytes), and broadcasts with `broadcast_transaction_synchronous`. For Keychain users it calls `window.steem_keychain.requestBroadcast`. Components branch on `currentUser.loginMethod` (`'keychain' | 'posting_key'`). See `VoteButtons.tsx`, `CommentThread.tsx` and `WritePage.tsx`.
- Beneficiaries: the Write page and both comment forms take them (`BeneficiariesEditor` / `BeneficiariesToggle`). `src/lib/beneficiaries.ts` holds the chain rules (sorted by account, total ≤ 100%, weights in basis points), and `resolveBeneficiaries` (`src/services/beneficiaries.ts`) also checks that the accounts exist before signing. They go out as a `comment_options` op in the same transaction; its binary serializer is tested byte for byte against dsteem (`steem.broadcast.test.ts`).
- `steem.auth.ts`: Keychain `requestSignBuffer`, and `verifyPostingKey`, which derives the STM public key from the WIF and compares it with the account's posting `key_auths`.
- `bookmarks.service.ts` and `drafts.service.ts`: localStorage, keyed per account (`blaze_bookmarks:<user>`, `blaze_drafts:<user>`). They are not synced across devices. `BookmarkButton` and `SavedPage` use `useBookmark` / `useBookmarkIds`; `SavedPage` refetches each saved post from the chain.
- `FollowButton` broadcasts the `follow` custom_json (`broadcastFollow` in `steem.broadcast.ts`).

### Auth and session state

`src/store/useAppStore.ts` (Zustand) holds `currentUser`. Session state lives in `sessionStorage`: `wox_user`, plus `posting_key` (the WIF, managed in `steem.broadcast.ts`). Logout clears both.

Login ownership is proven only in the browser: a Keychain signature or the posting-key check. There is no server session. Anything that must be trusted is enforced by the chain, which requires a signed transaction.

### Configuration

- Frontend config is in `src/config/site.ts` (`siteConfig`: `ownerAccount`, `name`, `siteUrl`, RPC nodes, timeout, each with a default) plus `isOwner()`. The logo is `public/logo.png` (512 px), with `public/logo-192.png` (`AppLogo`, touch icon) and a favicon at `public/logo-32.png`. The link-preview image is `public/og-image.jpg` (1200×630). `index.html` meta tags are hardcoded for blaze.apps.
- `sample-env` is the env template. Variables the code reads: `VITE_OWNER_ACCOUNT`, `VITE_OWNER_NAME` (display name, e.g. on resteem labels), `VITE_SITE_NAME`, `VITE_SITE_DESCRIPTION` (home meta description), `VITE_IMAGE_OPTIMIZER`, `VITE_SITE_URL` (canonical URLs; if unset, posts get no footer or canonical_url), `VITE_STEEM_FRONTEND_URL` (where profile and community links open; default blazedit.xyz), `VITE_STEEM_RPC_NODES` (defaults to api.steemit.com), `VITE_STEEM_RPC_TIMEOUT`, and the server-only `COINMARKETCAP_API_KEY` and `INDEXNOW_KEY`. `server/site.ts` and `server/rpc.ts` read the same `VITE_*` names from `process.env`. On Vercel, set them under Project → Settings → Environment Variables.

### Ads

`SideAd` (`src/components/Ads.tsx`) is an A-ADS "Adaptive" iframe at the bottom of `Layout`'s right column (xl+, every page except `wide` ones and `sidebar={false}`). It can be closed for the browser session (`blaze_ad_closed` in sessionStorage). Unit id: `siteConfig.adsUnit` (`VITE_AADS_UNIT`; empty turns it off).

### Styling

Dark mode only by default (`next-themes`, `defaultTheme="dark"`, `enableSystem={false}`). Colors are HSL CSS variables in `src/index.css`. Fonts: Space Grotesk (headings), Inter (body), JetBrains Mono (code/tags). shadcn primitives are in `src/components/ui/`.

Post and comment bodies (and the Write preview) all render through `SteemMarkdown` (`src/components/SteemMarkdown.tsx`): `normalizeSteemMarkdown`, the `.md-preview-themed` theme, `data-color-mode` from the site theme (not the OS), optimized images with fallback (`optimizedBodyImages` / `optimizedCommentImages`), and wrapping of long links and code (`.steem-markdown` in `index.css`). `variant="comment"` is the same look at a smaller size with tall images capped.

### Other agent docs

`README.md`, `AGENTS.md`, `QWEN.md`, `replit.md` and `.replit` describe an older Express + Drizzle community setup that no longer exists. Their `server/` is not today's `server/`. Where they conflict with this file, trust the code.
