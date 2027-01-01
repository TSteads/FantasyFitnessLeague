export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="grid gap-5">
      <div className="skeleton h-11 w-56" />
      <div className="skeleton h-56 rounded-card" />
      <div className="grid gap-5 lg:grid-cols-2"><div className="skeleton h-64 rounded-card" /><div className="skeleton h-64 rounded-card" /></div>
    </div>
  );
}
