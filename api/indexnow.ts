// Vercel Function: POST /api/indexnow (logic in server/indexnow.ts)
import { indexNowHandler } from '../server/indexnow.js';

export default { fetch: indexNowHandler };
