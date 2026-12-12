import { Card } from '../ui/Card';

export function EventCardSkeleton() {
  return (
    <Card className="overflow-hidden">
      <div className="h-1.5 w-full animate-pulse bg-neutral-200" />
      <div className="space-y-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="h-5 w-24 animate-pulse rounded-full bg-neutral-200" />
          <div className="h-5 w-20 animate-pulse rounded-full bg-neutral-200" />
        </div>
        <div className="space-y-2">
          <div className="h-6 w-4/5 animate-pulse rounded bg-neutral-200" />
          <div className="h-4 w-3/5 animate-pulse rounded bg-neutral-100" />
        </div>
        <div className="space-y-2 pt-1">
          <div className="h-4 w-2/3 animate-pulse rounded bg-neutral-100" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-neutral-100" />
        </div>
        <div className="flex items-center justify-between border-t border-neutral-100 pt-4">
          <div className="h-7 w-20 animate-pulse rounded bg-neutral-200" />
          <div className="h-10 w-32 animate-pulse rounded-[var(--radius-control)] bg-neutral-200" />
        </div>
      </div>
    </Card>
  );
}
