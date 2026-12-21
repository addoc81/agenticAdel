export function Section({ title, children, empty, count }: { title: string; children?: React.ReactNode; empty?: string; count?: number }) {
  return (
    <section className="card">
      <h2 className="h2 mb-3">{title}{count !== undefined && count > 0 && <span className="ml-2 rounded-full bg-[#e8eef6] px-2 text-sm text-[#1d3557]">{count}</span>}</h2>
      {count === 0 && empty ? <p className="muted">{empty}</p> : children}
    </section>
  );
}
