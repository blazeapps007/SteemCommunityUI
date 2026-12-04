import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { ArticleCard } from '@/components/ArticleCard';
import { FollowListDialog } from '@/components/FollowListDialog';
import { siteConfig, frontendProfileUrl, frontendCommunityUrl } from '@/config/site';
import { getAvatarUrl } from '@/services/avatar';
import { useOwnerProfile, useOwnerFollowCount, useBlogArchive, useCommunityActivity, useAdjustOwnerFollowers, type CommunityActivity } from '@/hooks/useOwner';
import { FollowButton } from '@/components/FollowButton';
import { topTags } from '@/services/steem.posts';
import {
  Calendar, MapPin, Globe, Users, Zap, FileText, Hash, Shield, ChevronRight, ExternalLink, UserRound,
} from 'lucide-react';

/** Comment-only communities shown before "Show all" */
const COMMENTED_SHOWN = 12;

const ROLE_STYLE: Record<string, string> = {
  owner: 'bg-primary/15 text-primary border-primary/30',
  admin: 'bg-primary/15 text-primary border-primary/30',
  mod: 'bg-secondary/15 text-secondary border-secondary/30',
};

export default function AboutPage() {
  const owner = siteConfig.ownerAccount;
  const { data: profile, isLoading, isError } = useOwnerProfile();
  const { data: followCount } = useOwnerFollowCount();
  const adjustFollowers = useAdjustOwnerFollowers();
  const { data: archive } = useBlogArchive();
  const activity = useCommunityActivity();
  const [followDialog, setFollowDialog] = useState<'followers' | 'following' | null>(null);
  const [allCommented, setAllCommented] = useState(false);

  const ownPosts = useMemo(() => (archive ?? []).filter((p) => !p.rebloggedBy), [archive]);
  const tags = useMemo(() => topTags(archive ?? [], 16), [archive]);
  const recent = ownPosts.slice(0, 3);

  if (isLoading) {
    return (
      <Layout>
        <div className="animate-pulse space-y-6 py-4">
          <div className="h-40 rounded-xl bg-muted" />
          <div className="h-6 w-48 bg-muted rounded" />
          <div className="h-4 w-72 bg-muted rounded" />
        </div>
      </Layout>
    );
  }

  if (isError || !profile) {
    return (
      <Layout>
        <div className="py-16 text-center text-muted-foreground">
          Couldn't load @{owner}'s profile from the Steem blockchain.
        </div>
      </Layout>
    );
  }

  const website = profile.website
    ? (profile.website.startsWith('http') ? profile.website : `https://${profile.website}`)
    : '';
  const joined = new Date(profile.created + 'Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <Layout>
      <div className="space-y-8">
        {/* Header */}
        <section className="-mx-3 sm:mx-0 overflow-hidden sm:rounded-xl border-b sm:border border-border bg-card shadow-soft">
          {profile.coverImage ? (
            <img src={profile.coverImage} alt="" className="h-40 sm:h-52 w-full object-cover" />
          ) : (
            <div className="h-40 sm:h-52 w-full bg-gradient-to-br from-primary/30 via-primary/10 to-transparent" />
          )}
          <div className="px-5 sm:px-8 pb-6 -mt-12 space-y-4">
            <img
              src={getAvatarUrl(owner)}
              alt={profile.name}
              className="h-24 w-24 rounded-full object-cover border-4 border-card bg-muted shadow-soft"
            />
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-primary flex items-center gap-1.5">
                <UserRound className="h-3.5 w-3.5" /> About me
              </p>
              <h1 className="font-heading text-3xl font-bold text-foreground mt-1">{profile.name}</h1>
              <p className="text-muted-foreground font-mono text-sm">@{owner}</p>
            </div>

            {profile.about && (
              <p className="text-foreground/85 text-base leading-relaxed whitespace-pre-line max-w-2xl">{profile.about}</p>
            )}

            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
              {profile.location && (
                <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" /> {profile.location}</span>
              )}
              {website && (
                <a href={website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 hover:text-primary transition-colors">
                  <Globe className="h-4 w-4" /> {website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                </a>
              )}
              <span className="flex items-center gap-1.5">
                <Calendar className="h-4 w-4" /> On Steem since {joined} ({profile.accountAge})
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <Stat icon={Zap} label="Reputation" value={profile.reputation} />
              <Stat
                icon={Users}
                label="Followers"
                value={followCount?.follower_count}
                onClick={() => setFollowDialog('followers')}
              />
              <Stat
                icon={Users}
                label="Following"
                value={followCount?.following_count}
                onClick={() => setFollowDialog('following')}
              />
              <Stat icon={FileText} label="Posts & comments" value={profile.postCount} />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <FollowButton account={owner} onChange={adjustFollowers} />
              <a
                href={frontendProfileUrl(owner)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                View on Blazedit <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </section>

        <FollowListDialog
          open={followDialog !== null}
          onOpenChange={(open) => !open && setFollowDialog(null)}
          username={owner}
          type={followDialog || 'followers'}
        />

        {/* Topics */}
        {tags.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-heading text-xl font-bold text-foreground flex items-center gap-2">
              <Hash className="h-5 w-5 text-primary" /> What I write about
            </h2>
            <div className="flex flex-wrap gap-2">
              {tags.map(({ tag, count }) => (
                <Link
                  key={tag}
                  to={`/tag/${tag}`}
                  className="inline-flex items-center gap-1.5 text-sm font-mono px-3 py-1.5 rounded-lg border border-border bg-card text-foreground hover:border-primary/50 hover:text-primary transition-colors"
                >
                  #{tag}
                  <span className="text-xs text-muted-foreground">{count}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Communities */}
        {(activity.run.length > 0 || activity.publish.length > 0 || activity.comment.length > 0 || activity.subscribed.length > 0) && (
          <section className="space-y-5">
            <h2 className="font-heading text-xl font-bold text-foreground flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" /> Communities
            </h2>
            {activity.run.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Communities I run</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activity.run.map((c) => (
                    <CommunityCard key={c.id} community={c} countsLoading={activity.commentsLoading} />
                  ))}
                </div>
              </div>
            )}
            {activity.publish.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Where I publish</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activity.publish.map((c) => (
                    <CommunityCard key={c.id} community={c} countsLoading={activity.commentsLoading} />
                  ))}
                </div>
              </div>
            )}
            {activity.comment.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Where I comment</h3>
                <div className="flex flex-wrap gap-2">
                  {(allCommented ? activity.comment : activity.comment.slice(0, COMMENTED_SHOWN)).map((c) => (
                    <CommunityChip key={c.id} community={c} count={c.comments} />
                  ))}
                  {activity.comment.length > COMMENTED_SHOWN && (
                    <button
                      onClick={() => setAllCommented((v) => !v)}
                      className="text-sm px-3 py-1.5 rounded-lg text-primary hover:underline"
                    >
                      {allCommented ? 'Show fewer' : `Show all ${activity.comment.length}`}
                    </button>
                  )}
                </div>
              </div>
            )}
            {activity.subscribed.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Also subscribed</h3>
                <div className="flex flex-wrap gap-2">
                  {activity.subscribed.map((c) => (
                    <CommunityChip key={c.id} community={c} />
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Recent writing */}
        {recent.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-xl font-bold text-foreground flex items-center gap-2">
                <FileText className="h-5 w-5 text-primary" /> Recent writing
              </h2>
              <Link to="/?tab=posts" className="flex items-center gap-1 text-sm text-primary hover:underline">
                All posts <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="space-y-0 sm:space-y-3">
              {recent.map((post, i) => (
                <ArticleCard key={post.id} post={post} index={i} fromLabel="About" />
              ))}
            </div>
          </section>
        )}
      </div>
    </Layout>
  );
}

function Stat({
  icon: Icon, label, value, onClick,
}: { icon: React.ElementType; label: string; value?: number; onClick?: () => void }) {
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      onClick={onClick}
      className={`rounded-lg bg-muted/50 px-3 py-2.5 text-left ${onClick ? 'hover:bg-muted transition-colors cursor-pointer' : ''}`}
    >
      <p className="font-heading text-lg font-bold text-foreground flex items-center gap-1.5">
        <Icon className="h-4 w-4 text-secondary" />
        {value === undefined ? '—' : value.toLocaleString()}
      </p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </Wrapper>
  );
}

function CommunityCard({ community: c, countsLoading }: { community: CommunityActivity; countsLoading: boolean }) {
  const counts = [
    c.posts > 0 && `${c.posts} post${c.posts === 1 ? '' : 's'}`,
    countsLoading ? '…' : c.comments > 0 && `${c.comments} comment${c.comments === 1 ? '' : 's'}`,
  ].filter(Boolean);
  return (
    <a
      href={frontendCommunityUrl(c.id)}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 hover:border-primary/40 transition-colors"
      title={c.roleTitle || undefined}
    >
      <img src={getAvatarUrl(c.id)} alt="" className="h-10 w-10 rounded-lg object-cover bg-muted shrink-0" loading="lazy" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground truncate">{c.title}</p>
        <p className="text-xs text-muted-foreground truncate">
          {counts.length ? counts.join(' · ') : c.roleTitle || c.id}
          {c.lastActive && <> · last {new Date(c.lastActive).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</>}
        </p>
      </div>
      {c.role && ROLE_STYLE[c.role] && (
        <span className={`shrink-0 text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full border ${ROLE_STYLE[c.role]}`}>
          {c.role}
        </span>
      )}
    </a>
  );
}

function CommunityChip({ community: c, count }: { community: CommunityActivity; count?: number }) {
  return (
    <a
      href={frontendCommunityUrl(c.id)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-muted text-muted-foreground hover:text-foreground transition-colors"
      title={c.roleTitle || undefined}
    >
      {c.title}
      {count !== undefined && <span className="text-xs text-muted-foreground/70">{count}</span>}
    </a>
  );
}
