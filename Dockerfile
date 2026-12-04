# Local dev container: runs the site through `netlify dev`, so the Netlify Functions
# (steem-auth, bookmarks, drafts) and Edge Functions (og, sbd-price, notifications)
# work exactly as /api/* routes alongside the Vite dev server.
FROM node:22-bookworm-slim

# netlify-cli downloads Deno for edge functions on first start; it needs CA certs
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g netlify-cli@latest --no-audit --no-fund

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

ENV NETLIFY_TELEMETRY_DISABLED=1
EXPOSE 8888

# 8888 = netlify dev proxy (site + /api/* functions); Vite runs behind it on 5000
CMD ["netlify", "dev", "--port", "8888", "--target-port", "5000", "--command", "npx vite", "--framework", "#custom", "--no-open"]
