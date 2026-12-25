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
      <h1 className="mb-5 text-[34px] font-[550] tracking-[-0.055em] sm:text-[38px]">{title}</h1>
      <div className={filters.length === 5 ? "mb-4 grid grid-cols-5 gap-1 sm:gap-2 lg:gap-3.5 contract-filters" : "mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3.5"}>
        {filters.map(({ label, shortLabel, count }, index) => (
          <button key={label} type="button" aria-pressed={active === index} onClick={() => onFilter(index)}
            className="desk-filter">
            <span className="text-sm font-medium sm:text-base">
              {shortLabel ? <>
                <span className="max-[900px]:sr-only">{label}</span>
                <span className="min-[900px]:hidden" aria-hidden="true">{shortLabel}</span>
              </> : label}
            </span>
            <span className="text-[32px] leading-none font-medium tracking-tight tabular-nums">
              {count}
            </span>
          </button>
        ))}
      </div>
      <label className="mb-4 flex items-center gap-2 rounded-lg border border-ink/10 bg-white px-4 focus-within:border-ink/50">
        <Search size={17} className="text-ink/55" />
        <input type="search" aria-label={"Search " + title} placeholder="Search name, firm, email or phone" className="h-12 min-w-0 flex-1 text-base outline-none sm:text-sm"
          value={query} onChange={e => onSearch(e.target.value)} />
      </label>
    </>
  );
}
