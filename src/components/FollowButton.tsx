import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, UserCheck, UserPlus } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useToast } from '@/hooks/use-toast';
import { isFollowing } from '@/services/steem.accounts';
import { broadcastFollow } from '@/services/steem.broadcast';

interface FollowButtonProps {
  /** Account to follow */
  account: string;
  className?: string;
  /** Called after a successful follow (+1) or unfollow (-1), e.g. to adjust a follower count */
  onChange?: (delta: 1 | -1) => void;
}

/**
 * Follow / unfollow a Steem account from the site itself (custom_json "follow").
 * Signed-out visitors get a link to the login page; on your own profile it renders nothing.
 */
export function FollowButton({ account, className = '', onChange }: FollowButtonProps) {
  const currentUser = useAppStore((s) => s.currentUser);
  const location = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const me = currentUser?.username;
  const queryKey = ['is-following', me, account];

  const { data: following = false, isLoading } = useQuery({
    queryKey,
    queryFn: () => isFollowing(me!, account),
    enabled: !!me && me !== account,
    staleTime: 5 * 60 * 1000,
  });

  const base = `inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg text-sm font-medium transition-all disabled:opacity-60 ${className}`;
  const primary = 'bg-primary text-primary-foreground hover:opacity-90';

  if (!currentUser) {
    return (
      <Link to="/login" state={{ from: location.pathname }} className={`${base} ${primary}`}>
        <UserPlus className="h-4 w-4" /> Follow
      </Link>
    );
  }
  if (me === account) return null;

  const toggle = async () => {
    const next = !following;
    setBusy(true);
    try {
      await broadcastFollow(currentUser.username, account, next, currentUser.loginMethod);
      // The follow index can lag the chain by a few seconds, so trust the broadcast result
      queryClient.setQueryData(queryKey, next);
      onChange?.(next ? 1 : -1);
      toast({ title: next ? `Following @${account}` : `Unfollowed @${account}` });
    } catch (err) {
      toast({
        title: next ? 'Follow failed' : 'Unfollow failed',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      onClick={toggle}
      disabled={busy || isLoading}
      className={`group ${base} ${following ? 'border border-border bg-muted text-foreground hover:border-destructive/50 hover:text-destructive' : primary}`}
    >
      {busy || isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : following ? (
        <>
          <UserCheck className="h-4 w-4" />
          <span className="group-hover:hidden">Following</span>
          <span className="hidden group-hover:inline">Unfollow</span>
        </>
      ) : (
        <>
          <UserPlus className="h-4 w-4" /> Follow
        </>
      )}
    </button>
  );
}
