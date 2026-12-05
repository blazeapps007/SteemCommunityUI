// The only Vercel Function: every API route, the sitemap, RSS and crawler pages (see server/router.ts)
import { routeRequest } from '../server/router.js';

export default { fetch: routeRequest };
