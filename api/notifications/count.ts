// Vercel Function: GET /api/notifications/count?account=… (logic in server/notifications.ts)
import { notificationsHandler } from '../../server/notifications.js';

export default { fetch: notificationsHandler };
