import { ChefHat } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils/cn';
import { usePhotoUrl } from './hooks';

/**
 * Recipe cover: a file from the private bucket (signed URL) or an external HTTPS image shown from
 * its own address (`url`). Missing or no longer loading → the usual warm placeholder.
 */
export function RecipePhoto({
  path,
  url = null,
  alt,
  className,
  onBroken,
}: {
  path: string | null;
  url?: string | null;
  alt: string;
  className?: string;
  /** Called when the external image fails to load (deleted, expired, blocked by its server). */
  onBroken?: () => void;
}) {
  const signed = usePhotoUrl(path);
  const [broken, setBroken] = useState<string | null>(null);
  const src = path ? (signed.data ?? null) : url;
  if (src && broken !== src) {
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        // External covers: many image servers refuse requests that name another site.
        referrerPolicy="no-referrer"
        onError={() => {
          if (path) return;
          setBroken(src);
          onBroken?.();
        }}
        className={cn('bg-surface-muted object-cover', className)}
      />
    );
  }
  return (
    <div
      role="img"
      aria-label={alt}
      className={cn(
        'to-terracotta-100 grid place-items-center bg-gradient-to-br from-olive-100 text-olive-600',
        path && signed.isPending && 'animate-pulse',
        className,
      )}
    >
      <ChefHat aria-hidden="true" className="size-1/4 max-h-16 max-w-16 opacity-60" />
    </div>
  );
}
