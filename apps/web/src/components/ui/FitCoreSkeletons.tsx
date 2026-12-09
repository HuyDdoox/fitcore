export function PublicShowcaseSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải nội dung FitCore"
      className="min-h-[calc(100vh-65px)] bg-[#0A0A0A] text-white"
    >
      <div className="h-[2px] w-full animate-pulse bg-[#FF5500]" />
      <div className="mx-auto grid max-w-7xl border-b border-[#262626] lg:min-h-[540px] lg:grid-cols-12">
        {/* Left Copy Column Skeleton */}
        <div className="flex flex-col justify-between border-b border-[#262626] px-6 py-10 lg:col-span-5 lg:border-b-0 lg:border-r lg:px-8 lg:py-12">
          <div className="space-y-4">
            <div className="h-3.5 w-44 animate-pulse bg-[#262626]" />
            <div className="h-9 w-5/6 animate-pulse bg-[#161616]" />
            <div className="h-9 w-2/3 animate-pulse bg-[#FF5500]/25" />
            <div className="space-y-2 pt-2">
              <div className="h-3.5 w-full animate-pulse bg-[#161616]" />
              <div className="h-3.5 w-4/5 animate-pulse bg-[#161616]" />
            </div>
            <div className="space-y-2.5 border-l-[3px] border-[#FF5500] pl-4 pt-3">
              <div className="h-3.5 w-3/4 animate-pulse bg-[#161616]" />
              <div className="h-3.5 w-2/3 animate-pulse bg-[#161616]" />
              <div className="h-3.5 w-4/5 animate-pulse bg-[#161616]" />
            </div>
          </div>
          <div className="mt-8 flex items-center gap-3">
            <div className="h-11 w-44 animate-pulse bg-[#FF5500]/30" />
            <div className="h-11 w-32 animate-pulse border border-[#262626] bg-[#161616]" />
          </div>
        </div>

        {/* Center / Right Architectural Studio Frame Skeleton */}
        <div className="relative min-h-[340px] border-b border-[#262626] bg-[#141414] p-6 lg:col-span-7 lg:border-b-0">
          <div className="flex h-full min-h-[320px] flex-col justify-between border border-[#262626] bg-[#161616] p-6">
            <div className="flex items-center justify-between">
              <div className="h-6 w-36 animate-pulse bg-[#262626]" />
              <div className="h-6 w-24 animate-pulse bg-[#FF5500]/30" />
            </div>
            <div className="flex items-end gap-3">
              <div className="h-14 w-20 animate-pulse bg-[#262626]" />
              <div className="h-7 w-40 animate-pulse bg-[#FF5500]/35" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PortalPageSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải dữ liệu cổng FitCore"
      className="flex flex-1 flex-col bg-[#E8ECF2]"
    >
      <div className="h-[2px] w-full animate-pulse bg-[#FF5500]" />
      {/* Header Bar Skeleton */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#0A0A0A] bg-white px-6 py-4">
        <div className="space-y-2">
          <div className="h-3 w-40 animate-pulse bg-[#FF5500]/25" />
          <div className="h-7 w-64 animate-pulse bg-zinc-200" />
        </div>
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-36 animate-pulse border border-slate-300 bg-[#F8FAFC]" />
          <div className="h-9 w-9 animate-pulse bg-[#0A0A0A]/80" />
        </div>
      </div>

      {/* Main Content Skeleton */}
      <div className="space-y-5 p-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="border border-[#CBD5E1] border-t-[3px] border-t-[#0A0A0A] bg-white p-5"
            >
              <div className="h-3 w-24 animate-pulse bg-zinc-200" />
              <div className="mt-3 h-7 w-32 animate-pulse bg-zinc-300" />
              <div className="mt-3 h-2 w-full animate-pulse bg-[#E4E4E7]" />
            </div>
          ))}
        </div>

        <div className="border border-[#CBD5E1] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] pb-4">
            <div className="flex gap-2">
              <div className="h-8 w-24 animate-pulse bg-[#0A0A0A]/80" />
              <div className="h-8 w-24 animate-pulse bg-zinc-200" />
              <div className="h-8 w-24 animate-pulse bg-zinc-200" />
            </div>
            <div className="h-4 w-32 animate-pulse bg-zinc-200" />
          </div>
          <div className="divide-y divide-[#E4E4E7]">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-4 py-4">
                <div className="flex items-center gap-4">
                  <div className="h-14 w-24 animate-pulse bg-[#161616]/80" />
                  <div className="space-y-2">
                    <div className="h-4 w-56 animate-pulse bg-zinc-300" />
                    <div className="h-3 w-40 animate-pulse bg-zinc-200" />
                  </div>
                </div>
                <div className="h-9 w-32 animate-pulse bg-[#FF5500]/30" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PortalShellSkeleton() {
  return (
    <div className="flex min-h-screen bg-[#E8ECF2] text-[#0A0A0A]">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#262626] bg-[#0A0A0A] text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:max-h-screen lg:self-start">
        <div className="border-b border-[#262626] px-6 py-5">
          <div className="h-6 w-28 animate-pulse bg-[#262626]" />
        </div>
        <div className="border-b border-[#262626] px-4 py-4">
          <div className="flex items-center gap-2.5 border border-[#262626] bg-[#161616] p-2.5">
            <div className="h-8 w-8 animate-pulse bg-[#262626]" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3 w-28 animate-pulse bg-[#262626]" />
              <div className="h-2.5 w-20 animate-pulse bg-[#FF5500]/35" />
            </div>
          </div>
        </div>
        <div className="flex-1 space-y-2 px-3 py-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className={`h-10 animate-pulse border-l-[3px] px-3 ${
                i === 0 ? 'border-[#FF5500] bg-[#161616]' : 'border-transparent bg-[#161616]/50'
              }`}
            />
          ))}
        </div>
        <div className="border-t border-[#262626] p-4">
          <div className="h-8 w-28 animate-pulse bg-[#161616]" />
        </div>
      </aside>
      <PortalPageSkeleton />
    </div>
  );
}

export function ClassRowSkeletonList({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Đang tải danh sách lớp học" className="divide-y divide-[#E4E4E7]">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <div className="h-20 w-32 shrink-0 animate-pulse border border-[#0A0A0A] bg-[#161616]" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-64 max-w-full animate-pulse bg-zinc-300" />
              <div className="h-3.5 w-52 max-w-full animate-pulse bg-zinc-200" />
              <div className="h-3 w-72 max-w-full animate-pulse bg-zinc-200" />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="h-10 w-32 animate-pulse border border-[#0A0A0A]/30 bg-[#F5F5F7]" />
            <div className="h-10 w-36 animate-pulse bg-[#FF5500]/30" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TrainerGridSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải danh sách huấn luyện viên"
      className="grid gap-5 md:grid-cols-3"
    >
      {Array.from({ length: cards }).map((_, idx) => (
        <div key={idx} className="border border-[#CBD5E1] bg-white">
          <div className="h-52 animate-pulse bg-[#161616]" />
          <div className="space-y-3 p-5">
            <div className="h-5 w-44 animate-pulse bg-zinc-300" />
            <div className="h-3.5 w-36 animate-pulse bg-zinc-200" />
            <div className="h-10 w-full animate-pulse bg-[#F5F5F7]" />
            <div className="grid grid-cols-2 gap-2 pt-2">
              <div className="h-9 animate-pulse border border-[#0A0A0A]/30 bg-white" />
              <div className="h-9 animate-pulse bg-[#FF5500]/30" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
