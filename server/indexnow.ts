/**
 * POST /api/indexnow { permlink }: tells IndexNow search engines (Bing, Yandex, Seznam, Naver, …) about
 * one of the owner's posts right after it's published, with the home page and its topic pages.
 *
 * Only the owner's own top-level posts are sent, at their canonical URL, so the endpoint can't be used
 * to submit anything else. The key is public by design: IndexNow checks it against the key file served
 * at /<key>.txt (public/). Google doesn't use IndexNow; it reads the sitemap.
 */

import { shortPath, shortTitle } from "../src/lib/postText.js";
import { stripFooter } from "../src/lib/postFooter.js";
import { extractTags } from "../src/lib/tags.js";
import { OWNER, rpc } from "./rpc.js";
import { siteUrlFor } from "./site.js";

const KEY = process.env.INDEXNOW_KEY || "8b67c3ce770d1934115f78e7d24b2226";
const PERMLINK = /^[a-z0-9-]{1,256}$/;
/** Don't resubmit the same post within 10 minutes (per instance) */
const recent = new Map<string, number>();

interface RawPost {
  id?: number;
  author: string;
  title: string;
  body: string;
  depth: number;
  json_metadata: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The post can take a block or two to show up on the API node after broadcasting */
async function findPost(permlink: string): Promise<RawPost | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const post = await rpc<RawPost>("condenser_api.get_content", [OWNER, permlink]).catch(() => null);
    if (post?.author && post.id) return post;
    await sleep(3000);
  }
  return null;
}

export async function indexNowHandler(req: Request): Promise<Response> {
  if (req.method !== "POST") return Response.json({ error: "POST { permlink }" }, { status: 405 });
  let permlink = "";
  try {
    permlink = String((await req.json())?.permlink || "");
  } catch {
    /* handled below */
  }
  if (!PERMLINK.test(permlink)) return Response.json({ error: "Pass { permlink }" }, { status: 400 });

  const siteUrl = siteUrlFor(req);
  const host = new URL(siteUrl).hostname;
  if (host === "localhost" || host === "127.0.0.1") return Response.json({ skipped: "local" });
  const last = recent.get(permlink);
  if (last && Date.now() - last < 10 * 60 * 1000) return Response.json({ skipped: "recently submitted" });

  const post = await findPost(permlink);
  if (!post || post.depth !== 0) return Response.json({ error: "No such post by the site owner" }, { status: 404 });

  let tags: string[] = [];
  try {
    tags = extractTags(JSON.parse(post.json_metadata || "{}"));
  } catch {
    /* none */
  }
  const urlList = [
    `${siteUrl}${shortPath(post.id!, post.title?.trim() || shortTitle(stripFooter(post.body || "")))}`,
    `${siteUrl}/`,
    ...tags.map((t) => `${siteUrl}/tag/${encodeURIComponent(t)}`),
  ];
  recent.set(permlink, Date.now());

  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host, key: KEY, keyLocation: `${siteUrl}/${KEY}.txt`, urlList }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  // 200 and 202 both mean accepted
  return Response.json({ submitted: urlList, status: res?.status ?? null }, { status: res && res.ok ? 200 : 502 });
}
