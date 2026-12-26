"use client";

import { Search, Loader2 } from "lucide-react";

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      {icon && (
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f7ede3] text-[#a3897b]">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-semibold text-[#3d2b23]">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-[#806a5f]">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <Loader2 className="mb-3 h-6 w-6 animate-spin text-[#a83f21]" />
      <p className="text-sm text-[#806a5f]">{label}</p>
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search...",
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className ?? ""}`}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a3897b]" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-9 w-full rounded-lg border border-[#e6cfc0] bg-white pl-8 pr-3 text-sm shadow-sm transition-colors placeholder:text-[#a3897b] focus:border-[#a83f21] focus:outline-none focus:ring-1 focus:ring-[#a83f21]"
      />
    </div>
  );
}