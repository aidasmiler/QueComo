import { ChevronDown } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

interface DisclosureProps {
  title: ReactNode;
  /** Short text shown next to the title, also while closed (e.g. what the section holds). */
  summary?: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Small marker before the title (e.g. a dot when the section has data). */
  badge?: ReactNode;
  headingLevel?: 2 | 3;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}

/**
 * Accessible collapsible section. The content stays mounted while closed (`hidden`), so form
 * fields inside keep their values and registrations.
 */
export function Disclosure({
  title,
  summary,
  open,
  onOpenChange,
  badge,
  headingLevel = 3,
  className,
  contentClassName,
  children,
}: DisclosureProps) {
  const id = useId();
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div className={className}>
      <Heading className="font-sans text-base">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-content`}
          onClick={() => onOpenChange(!open)}
          className="hover:bg-surface-muted flex min-h-12 w-full items-center gap-3 rounded-md px-2 py-2 text-left"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-center gap-2 font-semibold">
              {badge}
              {title}
            </span>
            {summary && (
              <span className="text-fg-muted line-clamp-2 text-sm font-normal">{summary}</span>
            )}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn('size-5 shrink-0 transition-transform', open && 'rotate-180')}
          />
        </button>
      </Heading>
      <div id={`${id}-content`} hidden={!open} className={cn('px-2 pt-2 pb-4', contentClassName)}>
        {children}
      </div>
    </div>
  );
}
