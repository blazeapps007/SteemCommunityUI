// Vercel Function: GET /api/archive (logic in server/archive.ts)
import { archiveHandler } from '../server/archive.js';

export default { fetch: archiveHandler };
