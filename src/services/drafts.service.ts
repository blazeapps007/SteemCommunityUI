/**
 * Post drafts, stored in this browser's localStorage (per Steem account). They are not synced
 * between devices or browsers.
 */
export interface Draft {
  id: string;
  username: string;
  title: string;
  body: string;
  tags: string[];
  created_at: string;
  updated_at: string;
}

const key = (username: string) => `blaze_drafts:${username}`;

function read(username: string): Draft[] {
  try {
    const raw = localStorage.getItem(key(username));
    return raw ? (JSON.parse(raw) as Draft[]) : [];
  } catch {
    return [];
  }
}

function write(username: string, drafts: Draft[]): void {
  localStorage.setItem(key(username), JSON.stringify(drafts));
}

/** Find which account's list holds a draft (ids are unique across accounts) */
function ownerOf(id: string): string | null {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k?.startsWith('blaze_drafts:')) continue;
    const username = k.slice('blaze_drafts:'.length);
    if (read(username).some((d) => d.id === id)) return username;
  }
  return null;
}

/** Drafts for `username`, most recently edited first */
export async function fetchDrafts(username: string): Promise<Draft[]> {
  return read(username).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export async function createDraft(data: {
  username: string;
  title?: string;
  body?: string;
  tags?: string[];
}): Promise<Draft> {
  const now = new Date().toISOString();
  const draft: Draft = {
    id: crypto.randomUUID(),
    username: data.username,
    title: data.title ?? '',
    body: data.body ?? '',
    tags: data.tags ?? [],
    created_at: now,
    updated_at: now,
  };
  write(data.username, [draft, ...read(data.username)]);
  return draft;
}

export async function updateDraft(
  id: string,
  data: { title?: string; body?: string; tags?: string[] },
): Promise<Draft> {
  const username = ownerOf(id);
  if (!username) throw new Error('Draft not found');
  const drafts = read(username);
  const i = drafts.findIndex((d) => d.id === id);
  drafts[i] = { ...drafts[i], ...data, updated_at: new Date().toISOString() };
  write(username, drafts);
  return drafts[i];
}

export async function deleteDraft(id: string): Promise<void> {
  const username = ownerOf(id);
  if (username) write(username, read(username).filter((d) => d.id !== id));
}
