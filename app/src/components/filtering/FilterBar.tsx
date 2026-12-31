import { Filter, Plus, X } from "lucide-react";
import { Button } from "../ui/Button";
import { useCsvStore } from "../../store/csvStore";
import { FilterRow } from "./FilterRow";

/** 絞り込みの条件。条件があるときだけ表の上に出す */
export function FilterBar() {
  const filters = useCsvStore((s) => s.filters);
  const headers = useCsvStore((s) => s.data?.headers);
  const total = useCsvStore((s) => s.data?.rows.length ?? 0);
  const visible = useCsvStore((s) => s.getFilteredData()?.rows.length ?? 0);
  const { addFilter, updateFilter, removeFilter, clearFilters } = useCsvStore.getState();

  if (!headers || filters.length === 0) return null;

  return (
    <div className="flex shrink-0 items-start gap-3 border-b border-border bg-selection/5 px-3 py-2">
      <div className="flex h-8 shrink-0 items-center gap-1.5 text-xs font-medium">
        <Filter className="h-3.5 w-3.5 text-selection" />
        絞り込み
        <span className="font-normal text-muted-foreground">
          {visible.toLocaleString()} / {total.toLocaleString()}行
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 overflow-x-auto">
        {filters.map((filter) => (
          <FilterRow
            key={filter.id}
            filter={filter}
            headers={headers}
            onUpdate={(updates) => updateFilter(filter.id, updates)}
            onRemove={() => removeFilter(filter.id)}
          />
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="sm" className="px-2" onClick={() => addFilter()}>
          <Plus />
          条件を追加
        </Button>
        <Button variant="ghost" size="sm" className="px-2" onClick={clearFilters}>
          <X />
          解除
        </Button>
      </div>
    </div>
  );
}
