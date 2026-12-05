// Vercel Function: GET /sitemap.xml (rewritten here by vercel.json) (logic in server/sitemap.ts)
import { sitemapHandler } from '../server/sitemap.js';

export default { fetch: sitemapHandler };
