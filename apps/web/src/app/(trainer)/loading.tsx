export default function TrainerLoading() {
  return (
    <div className="flex-1 space-y-6 bg-[#F5F5F7] p-6">
      <div className="h-16 animate-pulse border border-[#E4E4E7] bg-white" />
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse border border-[#E4E4E7] bg-white" />
        ))}
      </div>
      <div className="h-72 animate-pulse border border-[#E4E4E7] bg-white" />
    </div>
  );
}
