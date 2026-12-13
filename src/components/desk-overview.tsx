import { ArrowUpRight, Search } from "lucide-react";

type Filter = { label: string; count: number };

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
      <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3.5">
        {filters.map(({ label, count }, index) => (
          <button key={label} type="button" aria-pressed={active === index} onClick={() => onFilter(index)}
            className="group flex cursor-pointer flex-col justify-between gap-3 rounded-[22px] bg-white p-4 text-left tracking-tight transition hover:brightness-95 nth-2:bg-[#eff1e0] nth-3:bg-[#ebe9fc] nth-4:bg-[#fbeae6] aria-pressed:!bg-ink aria-pressed:text-white sm:gap-7 sm:rounded-[25px] sm:p-6">
            <span className="text-sm font-medium sm:text-base">{label}</span>
            <span className="flex w-full items-end justify-between text-[36px] leading-none font-[450] tracking-[-0.065em] sm:text-[54px]">
              {count}<ArrowUpRight className="mb-1 size-5 transition-transform group-hover:-translate-y-1" />
            </span>
          </button>
        ))}
      </div>
      <label className="mb-4 flex items-center gap-2 rounded-full border border-ink/10 bg-white px-4 focus-within:border-ink/50">
        <Search size={17} className="text-ink/55" />
        <input type="search" aria-label={"Search " + title} placeholder="Search name, firm, email or phone" className="h-12 min-w-0 flex-1 text-base outline-none sm:text-sm"
          value={query} onChange={e => onSearch(e.target.value)} />
      </label>
    </>
  );
}
