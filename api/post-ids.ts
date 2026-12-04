// Vercel Function: GET /api/post-ids (logic in server/post-ids.ts)
import { postIdsHandler } from '../server/post-ids.js';

export default { fetch: postIdsHandler };
