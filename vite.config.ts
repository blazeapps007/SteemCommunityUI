import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

/**
 * Serves the Vercel functions (api/*), the vercel.json rewrites to them and the crawler middleware
 * (middleware.ts) from the Vite dev server, so `npm run dev` behaves like production. All run the same
 * modules in server/; this table must match api/ and vercel.json.
 */
const API_ROUTES: Record<string, [module: string, handler: string]> = {
  "/api/blog": ["/server/blog.ts", "blogHandler"],
  "/api/post-ids": ["/server/post-ids.ts", "postIdsHandler"],
  "/api/tags": ["/server/tags.ts", "tagsHandler"],
  "/api/about": ["/server/about.ts", "aboutHandler"],
  "/api/archive": ["/server/archive.ts", "archiveHandler"],
  "/api/page": ["/server/pages.ts", "pageHandler"],
  "/api/indexnow": ["/server/indexnow.ts", "indexNowHandler"],
  "/api/sbd-price": ["/server/sbd-price.ts", "sbdPriceHandler"],
  "/api/notifications": ["/server/notifications.ts", "notificationsHandler"],
  "/api/notifications/count": ["/server/notifications.ts", "notificationsHandler"],
  "/sitemap.xml": ["/server/sitemap.ts", "sitemapHandler"],
  "/rss.xml": ["/server/rss.ts", "rssHandler"],
};

function vercelDev(): Plugin {
  return {
    name: "vercel-dev",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.originalUrl || req.url || "/", `http://${req.headers.host || "localhost"}`);
        let route = API_ROUTES[url.pathname];
        try {
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
          let request = new Request(url, { method: req.method, headers });
          if (!route) {
            // middleware.ts: crawlers get the server-rendered page for this path
            const { isCrawler, isPagePath } = await server.ssrLoadModule("/server/crawlers.ts");
            if (req.method !== "GET" || url.pathname.startsWith("/src/") || !isPagePath(url.pathname) || !isCrawler(request)) return next();
            route = API_ROUTES["/api/page"];
            request = new Request(new URL(`/api/page?path=${encodeURIComponent(url.pathname)}`, url), { headers });
          } else if (req.method !== "GET" && req.method !== "HEAD") {
            const chunks: Buffer[] = [];
            for await (const chunk of req) chunks.push(chunk as Buffer);
            request = new Request(url, { method: req.method, headers, body: Buffer.concat(chunks) });
          }
          const response: Response | null = await (await server.ssrLoadModule(route[0]))[route[1]](request);
          if (!response) return next();
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (err) {
          next(err);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Give the server/ modules the same env they get on Vercel (process.env, incl. non-VITE_ keys)
  for (const [k, v] of Object.entries(loadEnv(mode, process.cwd(), ""))) process.env[k] ??= v;

  return {
    server: {
      host: "0.0.0.0",
      port: 5000,
      allowedHosts: true,
    },
    plugins: [react(), vercelDev()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
      dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
    },
  };
});
