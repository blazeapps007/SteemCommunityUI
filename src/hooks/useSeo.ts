import { useEffect } from 'react';
import { siteConfig } from '@/config/site';

interface Seo {
  /** Page title; the site name is appended. Omit for the home page's default title. */
  title?: string;
  description?: string;
  /** Path of the page's canonical URL (e.g. /p/123/slug); omit for none */
  path?: string | null;
  /** Keep the page out of search results (links on it are still followed) */
  noindex?: boolean;
}

// The home page's defaults, from index.html
const DEFAULT_TITLE = typeof document !== 'undefined' ? document.title : siteConfig.name;

function headTag(selector: string, create: () => HTMLElement): HTMLElement {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  return el;
}

function setMeta(name: string, content: string | null) {
  const selector = `meta[name="${name}"]`;
  if (content == null) {
    document.head.querySelector(selector)?.remove();
    return;
  }
  headTag(selector, () => Object.assign(document.createElement('meta'), { name })).setAttribute('content', content);
}

function setCanonical(href: string | null) {
  if (href == null) {
    document.head.querySelector('link[rel="canonical"]')?.remove();
    return;
  }
  headTag('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' })).setAttribute('href', href);
}

/**
 * Sets the document title, meta description, canonical link and robots tag for the current page and
 * restores the defaults when it goes away. Search engines get the same values from the server-rendered
 * pages (server/pages.ts); this keeps the app consistent with them (tab titles, bookmarks, JS-rendering
 * crawlers).
 */
export function useSeo({ title, description, path, noindex }: Seo) {
  useEffect(() => {
    document.title = title ? `${title} — ${siteConfig.name}` : DEFAULT_TITLE;
    setMeta('description', (description || siteConfig.description).slice(0, 300));
    setCanonical(path ? `${siteConfig.siteUrl || window.location.origin}${path}` : null);
    setMeta('robots', noindex ? 'noindex, follow' : null);
    return () => {
      document.title = DEFAULT_TITLE;
      setMeta('description', siteConfig.description);
      setCanonical(null);
      setMeta('robots', null);
    };
  }, [title, description, path, noindex]);
}
