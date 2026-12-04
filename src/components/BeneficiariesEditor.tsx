import { useState } from 'react';
import { Plus, Users, X } from 'lucide-react';
import { MAX_BENEFICIARIES, toBeneficiaries, type BeneficiaryInput } from '@/lib/beneficiaries';
import { cn } from '@/lib/utils';

const EMPTY_ROW: BeneficiaryInput = { account: '', percent: '' };

interface EditorProps {
  value: BeneficiaryInput[];
  onChange: (rows: BeneficiaryInput[]) => void;
  /** The author: can't be their own beneficiary */
  author?: string;
  /** Smaller inputs, for comment forms */
  compact?: boolean;
}

/**
 * Rows of account + share for a post's or comment's beneficiaries, with the running total, what the
 * author keeps, and the first problem found. The list is checked again (and accounts looked up) on submit.
 */
export function BeneficiariesEditor({ value, onChange, author, compact }: EditorProps) {
  const rows = value.length ? value : [EMPTY_ROW];
  const update = (i: number, patch: Partial<BeneficiaryInput>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const remove = (i: number) => onChange(rows.filter((_, j) => j !== i));

  const checked = toBeneficiaries(rows, author);
  const total = checked.beneficiaries ? checked.beneficiaries.reduce((s, b) => s + b.weight, 0) / 100 : null;
  // Don't nag about a row that's still being typed: only show errors once something is filled in
  const touched = rows.some((r) => r.account.trim() || String(r.percent).trim());

  const field = cn(
    'rounded-lg border border-border bg-muted/30 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary',
    compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm',
  );

  return (
    <div className="space-y-2">
      {rows.map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <span className={cn('absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground', compact ? 'text-xs' : 'text-sm')}>@</span>
            <input
              value={row.account}
              onChange={(e) => update(i, { account: e.target.value })}
              placeholder="account"
              aria-label={`Beneficiary ${i + 1} account`}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className={cn(field, 'w-full pl-6')}
            />
          </div>
          <div className="relative w-20 shrink-0">
            <input
              value={row.percent}
              onChange={(e) => update(i, { percent: e.target.value })}
              placeholder="0"
              inputMode="decimal"
              aria-label={`Beneficiary ${i + 1} share in percent`}
              className={cn(field, 'w-full pr-6 text-right')}
            />
            <span className={cn('absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground', compact ? 'text-xs' : 'text-sm')}>%</span>
          </div>
          <button
            type="button"
            onClick={() => remove(i)}
            aria-label="Remove beneficiary"
            title="Remove"
            className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onChange([...rows, EMPTY_ROW])}
          disabled={rows.length >= MAX_BENEFICIARIES}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-40 disabled:no-underline"
        >
          <Plus className="h-3.5 w-3.5" /> Add beneficiary
        </button>
        {touched && total !== null && (
          <span className="text-[11px] text-muted-foreground">
            {total}% to beneficiaries · you keep {Math.round((100 - total) * 100) / 100}%
          </span>
        )}
      </div>
      {touched && checked.error && <p className="text-[11px] text-destructive">{checked.error}</p>}
    </div>
  );
}

/**
 * A "Beneficiaries" link under a comment box that opens the editor; shows how many are set while closed.
 */
export function BeneficiariesToggle(props: Omit<EditorProps, 'compact'>) {
  const [open, setOpen] = useState(props.value.some((r) => r.account.trim()));
  const count = props.value.filter((r) => r.account.trim()).length;
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn(
          'inline-flex items-center gap-1 text-xs transition-colors',
          open || count ? 'text-primary' : 'text-muted-foreground hover:text-primary',
        )}
      >
        <Users className="h-3.5 w-3.5" />
        Beneficiaries{count ? ` (${count})` : ''}
      </button>
      {open && <BeneficiariesEditor {...props} compact />}
    </div>
  );
}
