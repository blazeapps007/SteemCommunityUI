// Vercel Function: GET /api/sbd-price (logic in server/sbd-price.ts)
import { sbdPriceHandler } from '../server/sbd-price.js';

export default { fetch: sbdPriceHandler };
