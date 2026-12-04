// Vercel Function: GET /api/blog (logic in server/blog.ts)
import { blogHandler } from '../server/blog.js';

export default { fetch: blogHandler };
