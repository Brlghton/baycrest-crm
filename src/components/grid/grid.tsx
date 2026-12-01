"use client";

import { ArrowDown, ArrowUp, ChevronDown, ListFilter } from "lucide-react";
import { memo, type Ref, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Popover } from "./popover";

export const BLANK = "(Blanks)";
const VIRTUALIZE_AFTER = 80;
const CARD_PAGE = 40;
/** Below Tailwind's sm breakpoint (phones held upright) the sheet becomes cards. Wider screens keep the sheet. */
const PHONE_QUERY = "(max-width: 639px)";

function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function usePhone() {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

export type Column<T> = {
  id: string;
  label: string;
  /** Column width in px. The table uses fixed layout so widths never jump while scrolling. */
  width?: number;
  /** enum: filter by checking values. text: filter by "contains". */
  kind: "enum" | "text";
  /** Value used for filtering and (by default) sorting. */
  value: (row: T) => string;
  sortValue?: (row: T) => string | number;
  /** Fixed option order for enum filters. Values not listed are appended. */
  options?: string[];
  cell: (row: T) => ReactNode;
  /** Classes for the td and th (width etc). */
  className?: string;
  cellClassName?: string;
  sticky?: boolean;
  menuExtra?: ReactNode;
};

type Filter = { values?: string[]; text?: string };
type Sort = { id: string; dir: "asc" | "desc" } | null;

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export type Selection = {
  selected: Set<string>;
  /** Must be stable (useCallback) so rows can skip re-rendering. */
  toggle: (key: string) => void;
  setMany: (keys: string[], on: boolean) => void;
};

export function Grid<T>({
  rows,
  columns,
  rowKey,
  selection,
  toolbar,
  empty = "No rows.",
  maxHeight,
  cardFields,
}: {
  /** Phone cards: column ids shown under the name, in order. The rest sit behind More details. */
  cardFields?: string[];
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  selection?: Selection;
  toolbar?: (state: { visible: T[]; filtered: boolean; clear: () => void }) => ReactNode;
  empty?: string;
  /** When set, the sheet uses this max-height class instead of filling the remaining viewport. */
  maxHeight?: string;
}) {
  const fillViewport = maxHeight == null;
  const heightClass = maxHeight ?? "max-h-[calc(100dvh-18rem)]";
  const [filters, setFilters] = useState<Record<string, Filter>>({});
  const [sort, setSort] = useState<Sort>(null);
  const [menu, setMenu] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const phone = usePhone();
  const [cardLimit, setCardLimit] = useState(CARD_PAGE);

  const visible = useMemo(() => {
    const active = Object.entries(filters);
    const byId = new Map(columns.map((c) => [c.id, c]));
    let out = rows;
    if (active.length) {
      out = rows.filter((row) =>
        active.every(([id, f]) => {
          const col = byId.get(id);
          if (!col) return true;
          const raw = col.value(row);
          if (f.values) {
            const v = raw === "" ? BLANK : raw;
            if (!f.values.includes(v)) return false;
          }
          if (f.text && !raw.toLowerCase().includes(f.text.toLowerCase())) return false;
          return true;
        }),
      );
    }
    if (sort) {
      const col = byId.get(sort.id);
      if (col) {
        const get = col.sortValue ?? col.value;
        const factor = sort.dir === "asc" ? 1 : -1;
        out = [...out].sort((a, b) => {
          const x = get(a);
          const y = get(b);
          const xe = x === "" || x == null;
          const ye = y === "" || y == null;
          if (xe !== ye) return xe ? 1 : -1;
          if (typeof x === "number" && typeof y === "number") return (x - y) * factor;
          return collator.compare(String(x), String(y)) * factor;
        });
      }
    }
    return out;
  }, [rows, columns, filters, sort]);

  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 800 });
  const [rowH, setRowH] = useState(33);
  const firstRow = useRef<HTMLTableRowElement | null>(null);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setView({ top: el.scrollTop, height: el.clientHeight }));
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [phone]);

  useLayoutEffect(() => {
    const h = firstRow.current?.getBoundingClientRect().height;
    if (h && Math.abs(h - rowH) > 0.5) setRowH(h);
  }, [rowH, visible]);

  // Pin the horizontal scrollbar to the bottom of the window on the people sheets.
  // A guessed max-height left the slider just below the fold, so it is measured
  // from the sheet's top to the main padding at the bottom of the viewport.
  useLayoutEffect(() => {
    if (phone || !fillViewport) return;
    const el = scroller.current;
    if (!el) return;
    let last = 0;
    const update = () => {
      const top = el.getBoundingClientRect().top;
      const main = el.closest("main");
      const pad = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 16;
      const available = Math.max(180, Math.floor(window.innerHeight - top - pad));
      if (available === last) return;
      last = available;
      el.style.height = `${available}px`;
      el.style.maxHeight = `${available}px`;
    };
    update();
    const frame = () => requestAnimationFrame(update);
    const observer = new ResizeObserver(frame);
    if (el.parentElement) observer.observe(el.parentElement);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      el.style.height = "";
      el.style.maxHeight = "";
    };
  }, [phone, fillViewport, visible.length]);

  const virtual = visible.length > VIRTUALIZE_AFTER;
  const overscan = 15;
  const start = virtual ? Math.max(0, Math.floor(view.top / rowH) - overscan) : 0;
  const end = virtual
    ? Math.min(visible.length, Math.ceil((view.top + Math.max(view.height, 400)) / rowH) + overscan)
    : visible.length;
  const slice = virtual ? visible.slice(start, end) : visible;
  const colCount = columns.length + (selection ? 1 : 0);
  const totalWidth = columns.reduce((sum, c) => sum + (c.width ?? 160), 0) + (selection ? 36 : 0);

  const filtered = Object.keys(filters).length > 0;
  const clear = useCallback(() => {
    setFilters({});
    setSort(null);
  }, []);
  const closeMenu = useCallback(() => setMenu(null), []);

  const menuColumn = menu ? columns.find((c) => c.id === menu.id) : null;
  const visibleKeys = useMemo(() => visible.map(rowKey), [visible, rowKey]);
  const allSelected =
    selection && visibleKeys.length > 0 && visibleKeys.every((key) => selection.selected.has(key));

  const card = useMemo(() => {
    const title = columns.find((c) => c.sticky) ?? columns[0];
    const rest = columns.filter((c) => c !== title);
    const shown = cardFields
      ? rest.filter((c) => cardFields.includes(c.id)).sort((a, b) => cardFields.indexOf(a.id) - cardFields.indexOf(b.id))
      : rest.slice(0, 4);
    return { title, shown, extra: rest.filter((c) => !shown.includes(c)) };
  }, [columns, cardFields]);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const hasMore = phone && visible.length > cardLimit;
  useEffect(() => {
    const el = moreRef.current;
    if (!hasMore || !el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setCardLimit((n) => n + CARD_PAGE);
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, cardLimit]);

  const menuPopover = menu && menuColumn ? (
        <Popover anchor={menu.anchor} onClose={closeMenu} width={260}>
          <ColumnMenu
            column={menuColumn}
            rows={rows}
            filter={filters[menuColumn.id]}
            sort={sort?.id === menuColumn.id ? sort.dir : null}
            onSort={(dir) => {
              setSort(dir ? { id: menuColumn.id, dir } : null);
            }}
            onFilter={(f) =>
              setFilters((current) => {
                const next = { ...current };
                if (!f) delete next[menuColumn.id];
                else next[menuColumn.id] = f;
                return next;
              })
            }
          />
        </Popover>
      ) : null;

  if (phone) {
    return (
      <div className="grid gap-2">
        {toolbar ? toolbar({ visible, filtered: filtered || sort !== null, clear }) : null}
        <div
          role="toolbar"
          aria-label="Sort and filter"
          className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]"
        >
          <ListFilter className="size-4 shrink-0 text-black/35" aria-hidden />
          {selection ? (
            <label className="flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[#c7c9cc] bg-white pr-3 pl-2.5 text-[13px] font-medium text-black">
              <input
                type="checkbox"
                className="size-4"
                checked={Boolean(allSelected)}
                aria-label="Select all"
                onChange={() => selection.setMany(visibleKeys, !allSelected)}
              />
              All
            </label>
          ) : null}
          {columns.map((col) => {
            const isFiltered = Boolean(filters[col.id]);
            const sorted = sort?.id === col.id ? sort.dir : null;
            return (
              <button
                key={col.id}
                type="button"
                aria-haspopup="dialog"
                aria-label={col.label + " sort and filter"}
                onClick={(event) => {
                  const anchor = event.currentTarget;
                  setMenu((m) => (m?.id === col.id ? null : { id: col.id, anchor }));
                }}
                className={cn(
                  "flex h-8 shrink-0 items-center gap-1 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap text-black",
                  isFiltered ? "border-[#188038]/40 bg-[#e6f4ea]" : "border-[#c7c9cc] bg-white",
                )}
              >
                {col.label}
                {sorted === "asc" ? <ArrowUp className="size-3.5" /> : null}
                {sorted === "desc" ? <ArrowDown className="size-3.5" /> : null}
                {isFiltered ? <ListFilter className="size-3.5 text-[#188038]" aria-label="Filtered" /> : null}
              </button>
            );
          })}
        </div>
        {visible.length === 0 ? (
          <p className="rounded-2xl border border-[#e2e3e5] bg-white px-3 py-4 text-ink/60">{rows.length ? "No rows match." : empty}</p>
        ) : (
          <ul className="grid gap-2">
            {visible.slice(0, cardLimit).map((row) => {
              const key = rowKey(row);
              return (
                <GridCard
                  key={key}
                  rowId={key}
                  row={row}
                  title={card.title}
                  shown={card.shown}
                  extra={card.extra}
                  selected={selection ? selection.selected.has(key) : undefined}
                  onToggle={selection?.toggle}
                />
              );
            })}
          </ul>
        )}
        {hasMore ? (
          <button
            ref={moreRef}
            type="button"
            onClick={() => setCardLimit((n) => n + CARD_PAGE)}
            className="h-11 rounded-2xl border border-[#e2e3e5] bg-white text-sm font-medium text-ink/70"
          >
            Show more ({visible.length - cardLimit} left)
          </button>
        ) : null}
        {menuPopover}
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      {toolbar ? toolbar({ visible, filtered: filtered || sort !== null, clear }) : null}
      <div
        ref={scroller}
        className={cn(
          "sheet-scroller -mx-4 overflow-auto overscroll-x-contain border-y border-[#c7c9cc] bg-white max-sm:invisible sm:mx-0 sm:border",
          heightClass,
        )}
      >
        <table
          className="min-w-full table-fixed border-separate border-spacing-0 text-sm"
          style={{ width: totalWidth }}
        >
          <colgroup>
            {selection ? <col style={{ width: 36 }} /> : null}
            {columns.map((col) => (
              <col key={col.id} style={{ width: col.width ?? 160 }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {selection ? (
                <th className="sticky top-0 left-0 z-40 w-9 min-w-9 border-r border-b border-[#c7c9cc] bg-[#f1f3f4] px-2">
                  <input
                    type="checkbox"
                    className="size-4 align-middle"
                    checked={Boolean(allSelected)}
                    aria-label="Select all"
                    onChange={() => selection.setMany(visibleKeys, !allSelected)}
                  />
                </th>
              ) : null}
              {columns.map((col) => {
                const isFiltered = Boolean(filters[col.id]);
                const sorted = sort?.id === col.id ? sort.dir : null;
                return (
                  <th
                    key={col.id}
                    className={cn(
                      "sticky top-0 z-20 border-r border-b border-[#c7c9cc] bg-[#f1f3f4] p-0 text-left",
                      col.sticky && cn("z-40", selection ? "left-9" : "left-0", "shadow-[2px_0_0_0_#c7c9cc]"),
                      col.className,
                    )}
                  >
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      aria-label={`${col.label} column menu`}
                      onClick={(event) => {
                        const anchor = event.currentTarget;
                        setMenu((m) => (m?.id === col.id ? null : { id: col.id, anchor }));
                      }}
                      className={cn(
                        "flex min-h-9 w-full items-start gap-1.5 overflow-hidden px-2 py-1.5 text-[13px] font-bold text-black hover:bg-[#e3e5e8]",
                        isFiltered && "bg-[#e6f4ea] hover:bg-[#d7efdf]",
                      )}
                    >
                      <span className="min-w-0 flex-1 text-left leading-tight break-words whitespace-normal" title={col.label}>
                        {col.label}
                      </span>
                      {sorted === "asc" ? <ArrowUp className="size-3.5" /> : null}
                      {sorted === "desc" ? <ArrowDown className="size-3.5" /> : null}
                      <ListFilter
                        className={cn("ml-auto size-3.5 shrink-0", isFiltered ? "text-[#188038]" : "text-black/30")}
                        aria-label={isFiltered ? "Filtered" : undefined}
                      />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {virtual && start > 0 ? (
              <tr aria-hidden style={{ height: start * rowH }}>
                <td colSpan={colCount} />
              </tr>
            ) : null}
            {slice.map((row, index) => {
              const key = rowKey(row);
              return (
                <GridRow
                  rowRef={index === 0 && start === 0 ? firstRow : undefined}
                  key={key}
                  rowId={key}
                  row={row}
                  columns={columns}
                  selected={selection ? selection.selected.has(key) : undefined}
                  onToggle={selection?.toggle}
                />
              );
            })}
            {virtual && end < visible.length ? (
              <tr aria-hidden style={{ height: (visible.length - end) * rowH }}>
                <td colSpan={colCount} />
              </tr>
            ) : null}
          </tbody>
        </table>
        {visible.length === 0 ? <p className="px-3 py-4 text-ink/60">{rows.length ? "No rows match." : empty}</p> : null}
      </div>
      {menuPopover}
    </div>
  );
}

type RowProps<T> = {
  rowRef?: Ref<HTMLTableRowElement>;
  rowId: string;
  row: T;
  columns: Column<T>[];
  selected?: boolean;
  onToggle?: (key: string) => void;
};

const GridRow = memo(function GridRow<T>({ rowRef, rowId, row, columns, selected, onToggle }: RowProps<T>) {
  return (
    <tr ref={rowRef} className={selected ? "[&>td]:bg-[#e8f0fe]" : undefined}>
      {onToggle ? (
        <td className="sticky left-0 z-10 w-9 min-w-9 border-r border-b border-[#e2e3e5] bg-white px-2 text-center">
          <input type="checkbox" className="size-4 align-middle" checked={Boolean(selected)} onChange={() => onToggle(rowId)} aria-label="Select row" />
        </td>
      ) : null}
      {columns.map((col) => (
        <td
          key={col.id}
          className={cn(
            "h-8 overflow-hidden border-r border-b border-[#e2e3e5] bg-white p-0 align-middle",
            col.sticky && cn("sticky z-10", onToggle ? "left-9" : "left-0", "shadow-[2px_0_0_0_#c7c9cc]"),
            col.className,
            col.cellClassName,
          )}
        >
          {col.cell(row)}
        </td>
      ))}
    </tr>
  );
}) as <T>(props: RowProps<T>) => ReactNode;

type CardProps<T> = {
  rowId: string;
  row: T;
  title: Column<T>;
  shown: Column<T>[];
  extra: Column<T>[];
  selected?: boolean;
  onToggle?: (key: string) => void;
};

/** Phone layout: one card per row, name on top, chosen fields under it, the rest behind More details. */
const GridCard = memo(function GridCard<T>({ rowId, row, title, shown, extra, selected, onToggle }: CardProps<T>) {
  const [more, setMore] = useState(false);
  const fields = more ? [...shown, ...extra] : shown;
  return (
    <li
      className={cn(
        "rounded-2xl border px-1.5 pt-1 pb-1.5",
        selected ? "border-[#8ab4f8] bg-[#e8f0fe]" : "border-[#e2e3e5] bg-white",
      )}
    >
      <div className="flex min-h-10 items-center">
        {onToggle ? (
          <input
            type="checkbox"
            className="ml-2 size-4 shrink-0"
            checked={Boolean(selected)}
            onChange={() => onToggle(rowId)}
            aria-label="Select row"
          />
        ) : null}
        <div className="min-w-0 flex-1 [&_button]:text-[15px]">{title.cell(row)}</div>
      </div>
      {fields.length ? (
        <dl className="grid">
          {fields.map((col) => (
            <div key={col.id} className="grid min-h-8 grid-cols-[6.25rem_minmax(0,1fr)] items-center">
              <dt className="truncate px-2 text-xs text-ink/55">{col.label}</dt>
              <dd className="min-w-0 overflow-hidden text-sm">{col.cell(row)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {extra.length ? (
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore((value) => !value)}
          className="flex h-8 items-center gap-1 px-2 text-[13px] font-medium text-ink/55"
        >
          {more ? "Fewer details" : "More details"}
          <ChevronDown className={cn("size-3.5 transition-transform", more && "rotate-180")} />
        </button>
      ) : null}
    </li>
  );
}) as <T>(props: CardProps<T>) => ReactNode;

function ColumnMenu<T>({
  column,
  rows,
  filter,
  sort,
  onSort,
  onFilter,
}: {
  column: Column<T>;
  rows: T[];
  filter?: Filter;
  sort: "asc" | "desc" | null;
  onSort: (dir: "asc" | "desc" | null) => void;
  onFilter: (filter: Filter | null) => void;
}) {
  const [search, setSearch] = useState("");
  const textRef = useRef<HTMLInputElement>(null);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    if (column.kind !== "enum") return map;
    for (const opt of column.options ?? []) map.set(opt, 0);
    for (const row of rows) {
      const v = column.value(row) || BLANK;
      map.set(v, (map.get(v) ?? 0) + 1);
    }
    return map;
  }, [column, rows]);
  const all = [...counts.keys()];
  const checked = new Set(filter?.values ?? all);
  const shown = all.filter((v) => v.toLowerCase().includes(search.toLowerCase()));

  function setValues(next: Set<string>) {
    if (next.size === all.length) onFilter(filter?.text ? { text: filter.text } : null);
    else onFilter({ ...(filter?.text ? { text: filter.text } : {}), values: all.filter((v) => next.has(v)) });
  }

  return (
    <div className="grid gap-1">
      <button
        type="button"
        className={cn("flex h-8 items-center gap-2 rounded-lg px-2 text-left hover:bg-deep", sort === "asc" && "bg-deep")}
        onClick={() => onSort(sort === "asc" ? null : "asc")}
      >
        <ArrowUp className="size-3.5" /> Sort A to Z
      </button>
      <button
        type="button"
        className={cn("flex h-8 items-center gap-2 rounded-lg px-2 text-left hover:bg-deep", sort === "desc" && "bg-deep")}
        onClick={() => onSort(sort === "desc" ? null : "desc")}
      >
        <ArrowDown className="size-3.5" /> Sort Z to A
      </button>
      <div className="my-1 border-t border-ink/10" />
      {column.kind === "text" ? (
        <label className="grid gap-1 px-1 pb-1">
          <span className="text-xs font-semibold">Contains</span>
          <input
            ref={textRef}
            autoFocus
            defaultValue={filter?.text ?? ""}
            onChange={(event) => {
              const text = event.target.value;
              onFilter(text ? { ...(filter?.values ? { values: filter.values } : {}), text } : filter?.values ? { values: filter.values } : null);
            }}
            className="h-9 rounded-lg border border-ink/20 px-2 text-sm outline-none focus:border-[#1a73e8]"
          />
        </label>
      ) : (
        <div className="grid gap-1">
          {all.length > 8 ? (
            <input
              autoFocus
              placeholder="Search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="mx-1 h-8 rounded-lg border border-ink/20 px-2 text-sm outline-none focus:border-[#1a73e8]"
            />
          ) : null}
          <div className="flex gap-3 px-2 text-xs font-medium">
            <button type="button" className="text-[#1a73e8] hover:underline" onClick={() => setValues(new Set(all))}>
              Select all
            </button>
            <button type="button" className="text-[#1a73e8] hover:underline" onClick={() => setValues(new Set())}>
              Clear
            </button>
          </div>
          <ul className="grid max-h-64 gap-0.5 overflow-y-auto">
            {shown.map((value) => (
              <li key={value}>
                <label className="flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2 hover:bg-deep">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={checked.has(value)}
                    onChange={() => {
                      const next = new Set(checked);
                      if (next.has(value)) next.delete(value);
                      else next.add(value);
                      setValues(next);
                    }}
                  />
                  <span className={cn("flex-1 truncate", value === BLANK && "text-ink/50")}>{value}</span>
                  <span className="text-xs text-ink/40">{counts.get(value)}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      {filter ? (
        <button
          type="button"
          className="mt-1 h-8 rounded-lg px-2 text-left text-sm font-medium text-[#a50e0e] hover:bg-deep"
          onClick={() => {
            if (textRef.current) textRef.current.value = "";
            onFilter(null);
          }}
        >
          Clear filter
        </button>
      ) : null}
      {column.menuExtra ? (
        <>
          <div className="my-1 border-t border-ink/10" />
          {column.menuExtra}
        </>
      ) : null}
    </div>
  );
}
