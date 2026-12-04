export default function AdminLoading() {
  return (
    <div className="flex-1 space-y-6 bg-[#F5F5F7] p-6">
      <div className="h-16 animate-pulse border border-[#E4E4E7] bg-white" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse border border-[#E4E4E7] bg-white" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="h-72 animate-pulse border border-[#E4E4E7] bg-white lg:col-span-8" />
        <div className="h-72 animate-pulse border border-[#E4E4E7] bg-white lg:col-span-4" />
      </div>
    </div>
  );
}
