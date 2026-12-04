import { useMemo, useState } from 'react';
import { Check, ChevronsUpDown, Home } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from '@/components/ui/command';
import { useCommunityActivity } from '@/hooks/useOwner';
import type { SubscribedCommunity } from '@/services/steem.community';
import { getAvatarUrl } from '@/services/avatar';
import { cn } from '@/lib/utils';

const RUN_ROLES = ['owner', 'admin', 'mod'];

/** Rows highlight in the app's primary tint rather than the bright accent of the stock Command item */
const ITEM = 'gap-2.5 py-2 rounded-lg cursor-pointer data-[selected=true]:bg-primary/10 data-[selected=true]:text-foreground';

interface CommunityPickerProps {
  id?: string;
  /** '' = the author's own blog, otherwise a community id (hive-123456) */
  value: string;
  onChange: (value: string) => void;
  /** Communities the author is subscribed to (the ones they can post into) */
  communities: SubscribedCommunity[];
  loading?: boolean;
}

/**
 * Where a post goes: the author's own blog or one of their communities. Communities are grouped like
 * on the About page (run / publish / other subscriptions) and ordered by how much the owner posts and
 * comments there, with a search box.
 */
export function CommunityPicker({ id, value, onChange, communities, loading }: CommunityPickerProps) {
  const [open, setOpen] = useState(false);
  const activity = useCommunityActivity();

  const groups = useMemo(() => {
    // Activity order (posts, then comments, then latest), limited to subscriptions; until activity
    // has loaded, subscriptions keep their own order (highest role first)
    const order = new Map(
      [...activity.run, ...activity.publish, ...activity.comment, ...activity.subscribed].map((c, i) => [c.id, i]),
    );
    const posts = new Map(activity.publish.map((c) => [c.id, c.posts]));
    const sorted = [...communities].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));
    return {
      run: sorted.filter((c) => RUN_ROLES.includes(c.role)),
      publish: sorted.filter((c) => !RUN_ROLES.includes(c.role) && posts.has(c.id)),
      other: sorted.filter((c) => !RUN_ROLES.includes(c.role) && !posts.has(c.id)),
    };
  }, [communities, activity.run, activity.publish, activity.comment, activity.subscribed]);

  const selected = communities.find((c) => c.id === value);
  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  const item = (c: SubscribedCommunity) => (
    <CommandItem
      key={c.id}
      // Searchable by title and id
      value={`${c.title} ${c.id}`}
      onSelect={() => pick(c.id)}
      className={ITEM}
    >
      <img src={getAvatarUrl(c.id)} alt="" className="h-6 w-6 rounded-md object-cover bg-muted shrink-0" />
      <span className="flex-1 min-w-0 truncate">{c.title}</span>
      {RUN_ROLES.includes(c.role) && (
        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded-full border bg-primary/15 text-primary border-primary/30">
          {c.role}
        </span>
      )}
      <Check className={cn('h-4 w-4 shrink-0 text-primary', value === c.id ? 'opacity-100' : 'opacity-0')} />
    </CommandItem>
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          className="w-full flex items-center gap-2.5 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-foreground hover:border-primary/40 focus:outline-none focus:ring-1 focus:ring-primary transition-colors"
        >
          {selected ? (
            <img src={getAvatarUrl(selected.id)} alt="" className="h-5 w-5 rounded-md object-cover bg-muted shrink-0" />
          ) : (
            <Home className="h-4 w-4 text-primary shrink-0" />
          )}
          <span className="flex-1 min-w-0 truncate text-left">{selected ? selected.title : 'My blog (no community)'}</span>
          <ChevronsUpDown className="h-4 w-4 text-muted-foreground shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="p-0 w-[min(22rem,calc(100vw-2rem))] rounded-xl border-border bg-card shadow-soft"
      >
        <Command className="bg-transparent [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider">
          <CommandInput placeholder="Search communities…" />
          <CommandList className="max-h-72">
            <CommandEmpty>{loading ? 'Loading your communities…' : 'No community found.'}</CommandEmpty>
            <CommandGroup>
              <CommandItem value="my blog own no community" onSelect={() => pick('')} className={ITEM}>
                <Home className="h-4 w-4 text-primary shrink-0" />
                <span className="flex-1">My blog (no community)</span>
                <Check className={cn('h-4 w-4 shrink-0 text-primary', value === '' ? 'opacity-100' : 'opacity-0')} />
              </CommandItem>
            </CommandGroup>
            {groups.run.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Communities I run">{groups.run.map(item)}</CommandGroup>
              </>
            )}
            {groups.publish.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Where I publish">{groups.publish.map(item)}</CommandGroup>
              </>
            )}
            {groups.other.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Subscribed">{groups.other.map(item)}</CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
