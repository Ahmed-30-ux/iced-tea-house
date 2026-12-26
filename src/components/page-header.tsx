export function PageHeader({ title, description, children }: { title: React.ReactNode; description?: string; children?: React.ReactNode; }) {
  return (
    <div className="mb-3 flex min-h-[48px] flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.034em] text-[#31211a]">{title}</h1>
        {description && <p className="text-xs text-[#70584c]">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
