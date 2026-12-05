// Vercel Routing Middleware: search engines and link-preview fetchers get the server-rendered page
// (server/pages.ts, through the router function's /api/page route so the CDN caches it); everyone else
// continues to the SPA.
import { next, rewrite } from '@vercel/functions';
import { isCrawler, isPagePath } from './server/crawlers.js';

export const config = {
  // Every route except the API, built assets and Vercel's own routes (/_vercel/image); files (robots.txt, images, …) are skipped below
  matcher: ['/((?!api/|assets/|_vercel/).*)'],
};

export default function middleware(request: Request): Response {
  const url = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') return next();
  if (!isPagePath(url.pathname) || !isCrawler(request)) return next();
  const target = new URL('/api/router', url);
  target.searchParams.set('route', 'page');
  target.searchParams.set('path', url.pathname);
  return rewrite(target);
}
