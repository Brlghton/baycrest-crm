import { Search } from "lucide-react";

type Filter = { label: string; shortLabel?: string; count: number };

export function DeskOverview({ title, filters, active, onFilter, query, onSearch }: {
  title: string;
  filters: Filter[];
  active: number;
  onFilter: (index: number) => void;
  query: string;
  onSearch: (value: string) => void;
}) {
  return (
    <>
      <h1 className="desk-title">{title}</h1>
      <div className={filters.length === 5 ? "desk-cards contract-filters" : "desk-cards"}>
        {filters.map(({ label, shortLabel, count }, index) => (
          <button key={label} type="button" aria-pressed={active === index} onClick={() => onFilter(index)}
            className="desk-filter">
            <span className="metric-label">
              {shortLabel ? <>
                <span className="max-[900px]:sr-only">{label}</span>
                <span className="min-[900px]:hidden" aria-hidden="true">{shortLabel}</span>
              </> : label}
            </span>
            <strong>{count}</strong>
          </button>
        ))}
      </div>
      <label className="desk-search">
        <Search size={17} className="text-ink/55" />
        <input type="search" aria-label={"Search " + title} placeholder="Search name, firm, email or phone" className="h-10 min-w-0 flex-1 text-base outline-none sm:text-sm"
          value={query} onChange={e => onSearch(e.target.value)} />
      </label>
    </>
  );
}
