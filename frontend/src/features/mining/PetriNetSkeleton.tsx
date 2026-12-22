import { Skeleton } from '../../components/ui/skeleton'

/** Bentuk kasar petri net dan langkahnya selama miner menghitung. */
export function PetriNetSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-4">
      <div className="card canvas-dots relative flex h-[55vh] min-h-80 items-center justify-center gap-6 overflow-hidden">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="flex items-center gap-6">
            <Skeleton className="size-10 rounded-full" />
            <Skeleton className="h-24 w-24 rounded-xl" />
          </div>
        ))}
        <Skeleton className="size-10 rounded-full" />
        <p role="status" className="absolute bottom-4 left-4 text-sm font-semibold text-muted">
          {label}
        </p>
      </div>
      <div className="card grid gap-4 p-4 md:grid-cols-[16rem_1fr]">
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((index) => (
            <Skeleton key={index} className="h-8" />
          ))}
        </div>
        <div className="space-y-3">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-32" />
        </div>
      </div>
    </div>
  )
}
