// Vercel Function: GET /rss.xml (rewritten here by vercel.json) (logic in server/rss.ts)
import { rssHandler } from '../server/rss.js';

export default { fetch: rssHandler };
