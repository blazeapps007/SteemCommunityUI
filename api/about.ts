// Vercel Function: GET /api/about (logic in server/about.ts)
import { aboutHandler } from '../server/about.js';

export default { fetch: aboutHandler };
