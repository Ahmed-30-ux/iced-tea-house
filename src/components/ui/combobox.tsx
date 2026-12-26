"use client";

import { useState, useRef } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type ComboboxOption = { value: string; label: string; sub?: string };

export function Combobox({
  options,
  value,
  onSelect,
  placeholder = "Select...",
  searchPlaceholder = "Search...",
}: {
  options: ComboboxOption[];
  value?: string | null;
  onSelect: (value: string | null) => void;
  placeholder?: string;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = options.find((o) => o.value === value);
  const filtered = query
    ? options.filter((o) => o.label.toLowerCase().includes(query.toLowerCase()))
    : options;

  return (
    <div className="relative">
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex h-9 w-full items-center justify-between rounded-lg border border-[#e6cfc0] bg-white px-3 py-1 text-sm shadow-sm transition-colors hover:bg-[#fbf5ee] focus-visible:border-[#a83f21] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#a83f21]"
        >
          <span className={cn("truncate", !selected && "text-[#a3897b]")}>
            {selected ? selected.label : placeholder}
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-[#a3897b]" />
        </button>
      )}
      {open && (
        <div className="absolute z-50 w-full overflow-hidden rounded-lg border border-[#e6cfc0] bg-white shadow-xl animate-in zoom-in-95 fade-in">
          <input
            ref={inputRef}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="h-9 w-full border-b border-[#f7ede3] px-3 text-sm focus:outline-none"
          />
          <div className="max-h-52 overflow-y-auto py-1">
            {filtered.length === 0 && (
              <div className="px-3 py-2 text-sm text-[#a3897b]">No results</div>
            )}
            {filtered.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onSelect(opt.value);
                  setOpen(false);
                  setQuery("");
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-sm text-[#5a4339] hover:bg-[#fbf5ee]"
              >
                <span className="flex flex-col">
                  <span>{opt.label}</span>
                  {opt.sub && <span className="text-xs text-[#a3897b]">{opt.sub}</span>}
                </span>
                {opt.value === value && <Check className="h-4 w-4 text-[#a83f21]" />}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              onSelect(null);
              setOpen(false);
              setQuery("");
            }}
            className="w-full border-t border-[#f7ede3] px-3 py-2 text-left text-xs text-[#806a5f] hover:bg-[#fbf5ee]"
          >
            Clear selection
          </button>
        </div>
      )}
    </div>
  );
}