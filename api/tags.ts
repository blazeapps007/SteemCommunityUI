// Vercel Function: GET /api/tags (logic in server/tags.ts)
import { tagsHandler } from '../server/tags.js';

export default { fetch: tagsHandler };
