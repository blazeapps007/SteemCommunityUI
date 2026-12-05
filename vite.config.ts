import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

/**
 * Serves the Vercel function (api/router.ts → server/router.ts, whose ROUTES are the public paths the
 * vercel.json rewrites send to it) and the crawler middleware (middleware.ts) from the Vite dev server, so
 * `npm run dev` behaves like production.
 */
const ROUTER = "/server/router.ts";

function vercelDev(): Plugin {
  return {
    name: "vercel-dev",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.originalUrl || req.url || "/", `http://${req.headers.host || "localhost"}`);
        // What the vercel.json rewrites send to the router; anything else is the SPA or Vite's own files
        const routed = url.pathname.startsWith("/api/") || url.pathname === "/sitemap.xml" || url.pathname === "/rss.xml";
        try {
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
          let request = new Request(url, { method: req.method, headers });
          if (!routed) {
            // middleware.ts: crawlers get the server-rendered page for this path
            const { isCrawler, isPagePath } = await server.ssrLoadModule("/server/crawlers.ts");
            if (req.method !== "GET" || url.pathname.startsWith("/src/") || !isPagePath(url.pathname) || !isCrawler(request)) return next();
            request = new Request(new URL(`/api/page?path=${encodeURIComponent(url.pathname)}`, url), { headers });
          } else if (req.method !== "GET" && req.method !== "HEAD") {
            const chunks: Buffer[] = [];
            for await (const chunk of req) chunks.push(chunk as Buffer);
            request = new Request(url, { method: req.method, headers, body: Buffer.concat(chunks) });
          }
          const { routeRequest } = await server.ssrLoadModule(ROUTER);
          const response: Response = await routeRequest(request);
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
