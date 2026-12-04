export default function PublicLoading() {
  return (
    <div className="min-h-[calc(100vh-65px)] bg-[#0A0A0A] px-6 py-12 text-white">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="h-4 w-44 animate-pulse bg-[#262626]" />
        <div className="h-10 w-80 animate-pulse bg-[#161616]" />
        <div className="grid gap-5 pt-4 md:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-64 animate-pulse border border-[#262626] bg-[#161616]" />
          ))}
        </div>
      </div>
    </div>
  );
}
