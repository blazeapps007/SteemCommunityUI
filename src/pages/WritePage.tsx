import { useState, useMemo, useEffect } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { useAppStore } from '@/store/useAppStore';
import { siteConfig, isOwner } from '@/config/site';
import { useCommunities } from '@/hooks/useOwner';
import { CommunityPicker } from '@/components/CommunityPicker';
import { BeneficiariesEditor } from '@/components/BeneficiariesEditor';
import { resolveBeneficiaries } from '@/services/beneficiaries';
import type { BeneficiaryInput } from '@/lib/beneficiaries';
import {
  broadcastCommentWithKey,
  broadcastCommentWithKeychain,
  generatePermlink,
  getStoredPostingKey,
} from '@/services/steem.broadcast';
import { createDraft, updateDraft, fetchDrafts, deleteDraft, type Draft } from '@/services/drafts.service';
import { ArrowLeft, Send, Save, Tag, X, Settings, Eye, Columns2, Pencil, LogIn, FolderOpen, Trash2, ChevronDown, ChevronUp, Clock, Lock } from 'lucide-react';
import { MarkdownEditor } from '@/components/MarkdownEditor';
import MarkdownPreview from '@uiw/react-markdown-preview';
import { normalizeSteemMarkdown } from '@/lib/steemMarkdown';
import { toast } from 'sonner';
import { withFooter } from '@/lib/postFooter';
import { useSeo } from '@/hooks/useSeo';
import { firstImage } from '@/lib/postText';
import { buildEdit, postPlacement, type EditableContent } from '@/lib/postEdit';
import { fetchEditable, broadcastEdit } from '@/services/steem.edit';
import { useQueryClient } from '@tanstack/react-query';

type EditorMode = 'write' | 'split' | 'preview';

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/** Tell IndexNow search engines (Bing, Yandex, …) about a new or changed post; best effort */
function pingIndexNow(permlink: string) {
  fetch('/api/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ permlink }),
    keepalive: true,
  }).catch(() => {});
}

export default function WritePage() {
  const [searchParams] = useSearchParams();
  /** "author/permlink" of a published post to edit (/write?edit=…) */
  const editRef = searchParams.get('edit');
  useSeo({ title: editRef ? 'Edit post' : 'Write', noindex: true });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const currentUser = useAppStore((s) => s.currentUser);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [beneficiaryRows, setBeneficiaryRows] = useState<BeneficiaryInput[]>([]);
  const [publishing, setPublishing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [mode, setMode] = useState<EditorMode>('write');
  /** '' = the author's own blog; otherwise a community id (hive-123456) */
  const [destination, setDestination] = useState('');
  const { data: communities = [], isLoading: communitiesLoading } = useCommunities(
    isOwner(currentUser?.username) ? currentUser!.username : null,
  );
  const destinationTitle = communities.find(c => c.id === destination)?.title;

  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Editing a published post: the chain's copy, and the form as it was loaded (to tell what changed)
  const [editing, setEditing] = useState<EditableContent | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ title: string; body: string; tags: string[] } | null>(null);
  const placement = useMemo(() => (editing ? postPlacement(editing) : null), [editing]);

  useEffect(() => {
    if (!editRef) {
      // Left edit mode (e.g. Write in the navbar): start a new post
      if (editing) {
        setEditing(null);
        setSaved(null);
        setTitle('');
        setBody('');
        setTags([]);
        setDestination('');
      }
      setEditError(null);
      return;
    }
    if (!currentUser) return;
    const slash = editRef.indexOf('/');
    const author = editRef.slice(0, slash);
    const permlinkToEdit = editRef.slice(slash + 1);
    let cancelled = false;
    setEditLoading(true);
    setEditError(null);
    fetchEditable(author, permlinkToEdit)
      .then((content) => {
        if (cancelled) return;
        if (content.author !== currentUser.username) throw new Error('You can only edit your own posts.');
        if (content.depth > 0) throw new Error('That is a comment: edit it from its thread.');
        const place = postPlacement(content);
        setEditing(content);
        setTitle(content.title);
        setBody(content.body);
        setTags(place.tags);
        setDestination(place.community ?? '');
        setDraftId(null);
        setSaved({ title: content.title, body: content.body, tags: place.tags });
      })
      .catch((err) => !cancelled && setEditError(err instanceof Error ? err.message : String(err)))
      .finally(() => !cancelled && setEditLoading(false));
    return () => {
      cancelled = true;
    };
    // Load once per post (and user); `editing` is only read to reset when leaving edit mode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editRef, currentUser?.username]);

  const unchanged = !!saved && saved.title === title && saved.body === body && saved.tags.join() === tags.join();

  const saveEdit = async () => {
    if (!currentUser || !editing || !title.trim() || !body.trim() || unchanged) return;
    setPublishing(true);
    try {
      const fields = buildEdit(editing, { title, body, tags }, { siteName: siteConfig.name, siteUrl: siteConfig.siteUrl });
      await broadcastEdit(currentUser, fields);
      toast.success('Post updated');
      pingIndexNow(editing.permlink);
      // Lists and search hold the old title and excerpt until they reload
      queryClient.invalidateQueries();
      navigate(`/post/${editing.author}/${editing.permlink}`, { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update the post');
    } finally {
      setPublishing(false);
    }
  };

  const charCount = body.length;

  useEffect(() => {
    if (!currentUser) return;
    fetchDrafts(currentUser.username)
      .then(setDrafts)
      .catch(() => {});
  }, [currentUser]);

  const refreshDrafts = async () => {
    if (!currentUser) return;
    try {
      const rows = await fetchDrafts(currentUser.username);
      setDrafts(rows);
    } catch {}
  };

  const addTag = () => {
    const tag = tagInput.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (tag && !tags.includes(tag) && tags.length < 5) {
      setTags([...tags, tag]);
      setTagInput('');
    }
  };

  const removeTag = (t: string) => setTags(tags.filter(x => x !== t));

  const permlink = useMemo(() => generatePermlink(title), [title]);

  const publish = async () => {
    if (!currentUser || !title.trim() || !body.trim()) return;
    setPublishing(true);

    // Steem's category is the parent_permlink: the community id when posting into a
    // community (also listed first in tags, as condenser does), else the first tag.
    const allTags = destination ? [destination, ...tags.filter(t => t !== destination)] : [...tags];
    const parentPermlink = destination || tags[0];
    if (!parentPermlink) {
      toast.error('Add at least one tag — the first tag is the category for blog posts.');
      setPublishing(false);
      return;
    }

    const image = firstImage(body);
    const jsonMetadata = JSON.stringify({
      tags: allTags,
      app: 'blazeui/1.0',
      format: 'markdown',
      // Thumbnail for Steem front ends and link previews
      ...(image ? { image: [image] } : {}),
      // Steemit (and other front ends) point their <link rel="canonical"> here, so search engines treat
      // this site as the original. The chain id isn't known before broadcasting, so this is the long
      // URL, which redirects to /p/<id>/<slug>.
      ...(siteConfig.siteUrl ? { canonical_url: `${siteConfig.siteUrl}/post/${currentUser.username}/${permlink}` } : {}),
    });

    const broadcastParams = {
      parentAuthor: '',
      parentPermlink,
      author: currentUser.username,
      permlink,
      title: title.trim(),
      // Hidden "originally created on" note and a "View on Blaze Blogs" link to this post
      body: withFooter(body, { siteName: siteConfig.name, siteUrl: siteConfig.siteUrl, author: currentUser.username, permlink }),
      jsonMetadata,
    };

    try {
      // Checked (accounts looked up) before anything is signed
      const beneficiaries = await resolveBeneficiaries(beneficiaryRows, currentUser.username);
      if (currentUser.loginMethod === 'keychain') {
        await broadcastCommentWithKeychain({ ...broadcastParams, beneficiaries });
      } else {
        const wif = getStoredPostingKey();
        if (!wif) throw new Error('Posting key not found. Please log in again.');
        await broadcastCommentWithKey({ ...broadcastParams, beneficiaries, wif });
      }
      toast.success('Post published successfully!');
      pingIndexNow(permlink);
      navigate(`/post/${currentUser.username}/${permlink}`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to publish post');
    } finally {
      setPublishing(false);
    }
  };

  const saveDraft = async () => {
    if (!currentUser) return;
    setSaving(true);
    try {
      const allTags = [...tags];

      if (draftId) {
        await updateDraft(draftId, { title, body, tags: allTags });
        toast.success('Draft updated');
      } else {
        const draft = await createDraft({ username: currentUser.username, title, body, tags: allTags });
        setDraftId(draft.id);
        toast.success('Draft saved');
      }
      await refreshDrafts();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save draft');
    } finally {
      setSaving(false);
    }
  };

  const loadDraft = (draft: Draft) => {
    setTitle(draft.title);
    setBody(draft.body);
    setTags(draft.tags ?? []);
    setDraftId(draft.id);
    setDraftsOpen(false);
    setMode('write');
    toast.success(`Loaded: "${draft.title || 'Untitled draft'}"`);
  };

  const handleDeleteDraft = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeletingId(id);
    try {
      await deleteDraft(id);
      if (draftId === id) {
        setDraftId(null);
        setTitle('');
        setBody('');
        setTags([]);
      }
      await refreshDrafts();
      toast.success('Draft deleted');
    } catch {
      toast.error('Failed to delete draft');
    } finally {
      setDeletingId(null);
    }
  };

  // Login wall
  if (!currentUser) {
    return (
      <Layout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 px-4">
          <div className="rounded-2xl border border-border bg-card p-8 md:p-12 text-center max-w-md w-full space-y-4">
            <Pencil className="h-12 w-12 text-muted-foreground mx-auto" />
            <h1 className="font-heading text-2xl font-bold text-foreground">Sign in to Write</h1>
            <p className="text-muted-foreground text-sm">
              Only @{siteConfig.ownerAccount} can publish on this site.
            </p>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-primary text-primary-foreground font-medium hover:opacity-90 transition-opacity"
            >
              <LogIn className="h-4 w-4" />
              Sign In
            </Link>
          </div>
        </div>
      </Layout>
    );
  }

  // Visitors can sign in to vote and comment, but only the owner publishes here
  if (!isOwner(currentUser.username)) {
    return (
      <Layout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-6 px-4">
          <div className="rounded-2xl border border-border bg-card p-8 md:p-12 text-center max-w-md w-full space-y-4">
            <Lock className="h-12 w-12 text-muted-foreground mx-auto" />
            <h1 className="font-heading text-2xl font-bold text-foreground">This is a personal blog</h1>
            <p className="text-muted-foreground text-sm">
              Only @{siteConfig.ownerAccount} can publish here. You're signed in as @{currentUser.username} —
              you can still vote, comment and save posts.
            </p>
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-primary text-primary-foreground font-medium hover:opacity-90 transition-opacity"
            >
              Back to the blog
            </Link>
          </div>
        </div>
      </Layout>
    );
  }

  if (editRef && (editLoading || editError || !editing)) {
    return (
      <Layout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 px-4 text-center">
          {editError ? (
            <>
              <p className="text-foreground font-medium">Couldn't open the post for editing</p>
              <p className="text-sm text-muted-foreground">{editError}</p>
              <button onClick={() => navigate(-1)} className="text-sm text-primary hover:underline">Go back</button>
            </>
          ) : (
            <p className="text-sm text-muted-foreground animate-pulse">Loading the post…</p>
          )}
        </div>
      </Layout>
    );
  }

  const needsTag = !destination && tags.length === 0;
  /** A blog post's category (its first tag) is fixed once published */
  const lockedTag = editing && placement && !placement.community ? placement.category : null;

  return (
    <Layout wide>
      <div className="py-2 space-y-4">
        {/* Header */}
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-heading text-xl font-bold text-foreground">{editing ? 'Edit Post' : 'Post Editor'}</h1>
          {editing && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-primary/15 text-primary font-medium">
              Editing published post
            </span>
          )}
          {draftId && (
            <span className="text-xs px-2 py-0.5 rounded-full bg-accent/30 text-accent-foreground font-medium">
              Editing draft
            </span>
          )}

          {/* Mode tabs - desktop */}
          <div className="hidden md:flex items-center gap-1 ml-auto bg-muted/50 rounded-lg p-1">
            {([
              { key: 'write' as const, icon: Pencil, label: 'Write' },
              { key: 'split' as const, icon: Columns2, label: 'Split' },
              { key: 'preview' as const, icon: Eye, label: 'Preview' },
            ]).map(({ key, icon: Icon, label }) => (
              <button
                key={key}
                onClick={() => setMode(key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  mode === key
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Title */}
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Give your post a title..."
          className="w-full text-2xl md:text-3xl font-heading font-bold bg-transparent text-foreground placeholder:text-muted-foreground/50 focus:outline-none border-b border-border/40 pb-3"
        />

        {/* Mode tabs - mobile */}
        <div className="flex md:hidden items-center gap-1 bg-muted/50 rounded-lg p-1 w-fit">
          {([
            { key: 'write' as const, icon: Pencil, label: 'Write' },
            { key: 'preview' as const, icon: Eye, label: 'Preview' },
          ]).map(({ key, icon: Icon, label }) => (
            <button
              key={key}
              onClick={() => setMode(key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                mode === key
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Main content: editor + sidebar */}
        <div className="flex flex-col lg:flex-row gap-6">
          {/* Editor area */}
          <div className="flex-1 min-w-0">
            {mode === 'write' && (
              <MarkdownEditor value={body} onChange={setBody} height={680} />
            )}

            {mode === 'split' && (
              <div className="grid grid-cols-2 gap-4">
                <div className="min-w-0">
                  <MarkdownEditor value={body} onChange={setBody} height={680} preview="edit" />
                </div>
                <div className="rounded-xl border border-border bg-card p-6 overflow-auto" style={{ maxHeight: 740 }}>
                  <div data-color-mode="auto">
                    <MarkdownPreview
                      source={body ? normalizeSteemMarkdown(body) : '*Start writing to see a preview…*'}
                      className="md-preview-themed"
                      style={{ backgroundColor: 'transparent', color: 'inherit' }}
                    />
                  </div>
                </div>
              </div>
            )}

            {mode === 'preview' && (
              <div className="rounded-xl border border-border bg-card p-6 md:p-8 overflow-auto min-h-[400px]">
                <h2 className="font-heading text-2xl font-bold text-foreground italic mb-4">
                  {title || 'Untitled Post'}
                </h2>
                <div className="flex items-center gap-3 mb-4 pb-4 border-b border-border/40">
                  <img
                    src={currentUser.avatar}
                    alt={currentUser.username}
                    className="h-10 w-10 rounded-full bg-muted"
                  />
                  <div>
                    <p className="text-sm font-semibold text-foreground">{currentUser.username}</p>
                    <p className="text-xs text-muted-foreground">Just now · {destinationTitle || (tags[0] ? `#${tags[0]}` : 'My blog')}</p>
                  </div>
                </div>
                <div data-color-mode="auto">
                  <MarkdownPreview
                    source={body ? normalizeSteemMarkdown(body) : '*Start writing to see a preview…*'}
                    className="md-preview-themed"
                    style={{ backgroundColor: 'transparent', color: 'inherit' }}
                  />
                </div>
              </div>
            )}

            <p className="text-xs text-muted-foreground mt-2">
              {charCount} characters · Markdown supported
            </p>
          </div>

          {/* Sidebar */}
          <div className="w-full lg:w-64 xl:w-72 shrink-0 space-y-4">

            {/* Drafts panel */}
            {!editing && (
            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <button
                onClick={() => setDraftsOpen(o => !o)}
                className="w-full flex items-center gap-2 px-4 py-3 text-sm font-semibold text-foreground hover:bg-muted/30 transition-colors"
              >
                <FolderOpen className="h-4 w-4 text-primary" />
                Your Drafts
                {drafts.length > 0 && (
                  <span className="ml-1 text-xs px-1.5 py-0.5 rounded-full bg-primary/20 text-primary font-medium">
                    {drafts.length}
                  </span>
                )}
                {draftsOpen ? <ChevronUp className="h-4 w-4 ml-auto text-muted-foreground" /> : <ChevronDown className="h-4 w-4 ml-auto text-muted-foreground" />}
              </button>

              {draftsOpen && (
                <div className="border-t border-border divide-y divide-border/50 max-h-64 overflow-y-auto">
                  {drafts.length === 0 ? (
                    <p className="px-4 py-4 text-xs text-muted-foreground text-center">No drafts yet.</p>
                  ) : (
                    drafts.map((draft) => (
                      <button
                        key={draft.id}
                        onClick={() => loadDraft(draft)}
                        className={`w-full text-left px-4 py-3 hover:bg-muted/30 transition-colors group ${draftId === draft.id ? 'bg-primary/5' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-foreground truncate">
                              {draft.title || <span className="italic text-muted-foreground">Untitled</span>}
                            </p>
                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                              {draft.body ? draft.body.slice(0, 60) + (draft.body.length > 60 ? '…' : '') : 'Empty'}
                            </p>
                            <p className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                              <Clock className="h-3 w-3" />
                              {timeAgo(draft.updated_at)}
                            </p>
                          </div>
                          <button
                            onClick={(e) => handleDeleteDraft(draft.id, e)}
                            disabled={deletingId === draft.id}
                            className="shrink-0 opacity-0 group-hover:opacity-100 p-1 rounded text-muted-foreground hover:text-red-500 transition-all"
                            title="Delete draft"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            )}

            {/* Post Settings */}
            <div className="rounded-xl border border-border bg-card p-4 space-y-4">
              <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
                <Settings className="h-4 w-4 text-primary" />
                Post Settings
              </h3>

              {/* Destination: own blog or one of the owner's communities */}
              <div className="space-y-1.5">
                <label htmlFor="post-destination" className="text-xs font-medium text-foreground">{editing ? 'Posted in' : 'Post to'}</label>
                {editing ? (
                  <p id="post-destination" className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-foreground truncate">
                    {placement?.community ? (destinationTitle || placement.community) : 'My blog'}
                  </p>
                ) : (
                <CommunityPicker
                  id="post-destination"
                  value={destination}
                  onChange={setDestination}
                  communities={communities}
                  loading={communitiesLoading}
                />
                )}
                <p className="text-[11px] text-muted-foreground">
                  {editing
                    ? 'A published post can’t move to another community or category.'
                    : communitiesLoading
                    ? 'Loading your communities…'
                    : destination
                      ? <>Posting into <span className="font-mono">{destination}</span>.</>
                      : 'Posts to your own blog. The first tag becomes the category.'}
                </p>
              </div>

              {/* Tags */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Tags (max 5)</label>
                <div className="flex gap-2">
                  <input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTag())}
                    placeholder="Add tag..."
                    className="flex-1 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    disabled={tags.length >= 5}
                  />
                  <button
                    onClick={addTag}
                    disabled={!tagInput.trim() || tags.length >= 5}
                    className="px-3 py-2 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted/50 disabled:opacity-40 transition-colors"
                  >
                    Add
                  </button>
                </div>
                {tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-accent/30 text-accent-foreground"
                      >
                        <Tag className="h-3 w-3" />
                        {tag}
                        {tag === lockedTag ? (
                          <span title="The category of a published post can’t change"><Lock className="h-3 w-3 opacity-60" /></span>
                        ) : (
                          <button onClick={() => removeTag(tag)}>
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Beneficiaries: accounts that get a share of this post's author rewards */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Beneficiaries</label>
                {editing ? (
                  <p className="text-[11px] text-muted-foreground">Set when the post was published; the chain doesn’t allow changing them.</p>
                ) : (
                  <>
                    <BeneficiariesEditor
                      value={beneficiaryRows}
                      onChange={setBeneficiaryRows}
                      author={currentUser?.username}
                    />
                    <p className="text-[11px] text-muted-foreground">Optional. Share of the author rewards, set when the post is published.</p>
                  </>
                )}
              </div>
            </div>

            {/* Publishing */}
            <div className="rounded-xl border border-border bg-card p-4 space-y-3">
              <h3 className="font-semibold text-sm text-foreground">Publishing</h3>
              {editing ? (
                <>
                  <button
                    onClick={saveEdit}
                    disabled={publishing || !title.trim() || !body.trim() || unchanged}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
                  >
                    <Send className="h-4 w-4" />
                    {publishing ? 'Saving...' : 'Save Changes'}
                  </button>
                  <button
                    onClick={() => navigate(-1)}
                    disabled={publishing}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-border text-foreground font-medium hover:bg-muted/50 disabled:opacity-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <p className="text-xs text-muted-foreground text-center">
                    {unchanged ? 'No changes yet.' : 'Updates the post on the Steem blockchain. Votes and rewards stay.'}
                  </p>
                </>
              ) : (
              <>
              <button
                onClick={publish}
                disabled={publishing || !title.trim() || !body.trim() || needsTag}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                <Send className="h-4 w-4" />
                {publishing ? 'Publishing...' : 'Publish Now'}
              </button>
              <button
                onClick={saveDraft}
                disabled={saving || publishing}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-border text-foreground font-medium hover:bg-muted/50 disabled:opacity-50 transition-colors"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : draftId ? 'Update Draft' : 'Save as Draft'}
              </button>
              <p className="text-xs text-muted-foreground text-center">
                {needsTag
                  ? 'Add at least one tag to publish to your blog.'
                  : destinationTitle
                    ? `Publishes to @${currentUser.username}'s blog and the ${destinationTitle} community.`
                    : `Publishes to @${currentUser.username}'s blog.`}
              </p>
              </>
              )}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
