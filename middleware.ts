// Vercel Routing Middleware: link previews (OG/Twitter meta) for crawlers on the page routes
// below; everyone else continues to the SPA. Logic in server/og.ts.
import { next } from '@vercel/functions';
import { ogResponse } from './server/og.js';

export const config = {
  matcher: ['/', '/about', '/post/:path*', '/p/:path*', '/user/:path*'],
};

export default async function middleware(request: Request): Promise<Response> {
  return (await ogResponse(request)) ?? next();
}
