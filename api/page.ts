// Vercel Function: GET /api/page?path=<page path>, the server-rendered page for crawlers (logic in server/pages.ts)
import { pageHandler } from '../server/pages.js';

export default { fetch: pageHandler };
