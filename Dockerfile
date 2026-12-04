# Local dev container: the Vite dev server, which also serves the Vercel functions (api/*)
# and the link-preview middleware through the plugin in vite.config.ts. No Vercel CLI needed.
FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

EXPOSE 8888
CMD ["npx", "vite", "--host", "0.0.0.0", "--port", "8888", "--strictPort"]
