import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

/**
 * Serves the Vercel functions (api/*) and the link-preview middleware (middleware.ts) from the
 * Vite dev server, so `npm run dev` behaves like production. Both run the same modules in
 * server/; this table must match api/ and middleware.ts's matcher.
 */
const API_ROUTES: Record<string, [module: string, handler: string]> = {
  "/api/blog": ["/server/blog.ts", "blogHandler"],
  "/api/post-ids": ["/server/post-ids.ts", "postIdsHandler"],
  "/api/tags": ["/server/tags.ts", "tagsHandler"],
  "/api/sbd-price": ["/server/sbd-price.ts", "sbdPriceHandler"],
  "/api/notifications": ["/server/notifications.ts", "notificationsHandler"],
  "/api/notifications/count": ["/server/notifications.ts", "notificationsHandler"],
};
const OG_PATHS = /^\/(about\/?|post\/.+|p\/\d+\/?|user\/.+)?$/;

function vercelDev(): Plugin {
  return {
    name: "vercel-dev",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.originalUrl || req.url || "/", `http://${req.headers.host || "localhost"}`);
        const route = API_ROUTES[url.pathname];
        if (!route && !(req.method === "GET" && OG_PATHS.test(url.pathname))) return next();
        try {
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
          const request = new Request(url, { method: req.method, headers });
          const response: Response | null = route
            ? await (await server.ssrLoadModule(route[0]))[route[1]](request)
            : await (await server.ssrLoadModule("/server/og.ts")).ogResponse(request);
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
