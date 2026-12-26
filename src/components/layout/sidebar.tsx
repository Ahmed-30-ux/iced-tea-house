"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Boxes,
  ChevronDown,
  ClipboardList,
  LayoutDashboard,
  Receipt,
  ReceiptText,
  Settings,
  ShoppingCart,
  Truck,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/lib/auth";
import { logoutAction } from "@/actions/auth";

const primaryNav = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Orders", href: "/orders", icon: ReceiptText },
  { label: "Menu", href: "/products", icon: BookOpen },
  { label: "Events", href: "/reports", icon: ClipboardList },
  { label: "Reports", href: "/reports", icon: BarChart3 },
  { label: "Settings", href: "/settings", icon: Settings },
];

const secondaryNav = [
  { label: "Inventory", href: "/inventory", icon: Boxes },
  { label: "Purchases", href: "/purchases", icon: Truck },
  { label: "Expenses", href: "/expenses", icon: Receipt },
  { label: "Finance", href: "/finance", icon: Wallet },
  { label: "Submissions", href: "/submissions", icon: ClipboardList },
];

export function Sidebar({
  session,
  open,
  onClose,
}: {
  session: SessionUser;
  open: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const isStaff = session.role === "STAFF";

  const staffNav = [
    { label: "New Order", href: "/orders/new", icon: ShoppingCart },
    { label: "Recent Orders", href: "/orders", icon: ReceiptText },
    { label: "Menu", href: "/products", icon: BookOpen },
  ];

  const active = (href: string) =>
    href === "/orders"
      ? pathname === "/orders" || (pathname.startsWith("/orders/") && !pathname.startsWith("/orders/new"))
      : pathname === href || (href !== "/dashboard" && href !== "/orders/new" && pathname.startsWith(href));

  const linkClass = (href: string) =>
    cn(
      "flex min-h-[44px] w-full items-center gap-3 rounded-[8px] px-3 text-sm font-medium transition-colors",
      active(href) ? "bg-[#f0c2aa] font-semibold text-[#31211a] shadow-[inset_0_0_0_1.5px_#82361f]" : "text-[#70584c] hover:bg-[#fbe7d8] hover:text-[#31211a]"
    );

  return (
    <aside
      className={cn(
        "fixed inset-y-0 left-0 z-40 flex w-[196px] flex-col border-r border-[#e6cfc0] bg-[#fdf2e7] transition-transform duration-200 lg:translate-x-0",
        open ? "translate-x-0 shadow-2xl" : "-translate-x-full"
      )}
    >
      <Link href={isStaff ? "/orders/new" : "/dashboard"} onClick={onClose} className="mx-2 mb-4 mt-4 flex h-[54px] flex-col justify-center">
        <span className="text-[37px] font-bold leading-none tracking-[-0.055em] text-[#ba5535]">iced.</span>
        <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.17em] text-[#70584c]">TEA HOUSE</span>
      </Link>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {isStaff ? (
          staffNav.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} onClick={onClose} className={linkClass(item.href)}>
                <Icon className="h-[18px] w-[18px]" /> {item.label}
              </Link>
            );
          })
        ) : (
          <>
            {primaryNav.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.label + item.href} href={item.href} onClick={onClose} className={linkClass(item.href)}>
                  <Icon className="h-[18px] w-[18px]" /> {item.label}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-[8px] px-3 text-sm font-medium text-[#70584c] hover:bg-[#fbe7d8]"
            >
              <ArrowRight className={cn("h-[18px] w-[18px] transition-transform", moreOpen && "rotate-90")} /> More
              <ChevronDown className="ml-auto h-3.5 w-3.5" />
            </button>
            {moreOpen && (
              <div className="space-y-0.5 pl-2">
                {secondaryNav.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link key={item.href} href={item.href} onClick={onClose} className={linkClass(item.href)}>
                      <Icon className="h-[18px] w-[18px]" /> {item.label}
                    </Link>
                  );
                })}
              </div>
            )}
          </>
        )}
      </nav>

      <div className="shrink-0 border-t border-[#e6cfc0] px-3 py-3">
        <div className="rounded-[8px] bg-[#fdf2e7] px-2.5 py-2">
          <p className="truncate text-sm font-semibold text-[#31211a]">{session.name}</p>
          <p className="text-xs text-[#70584c]">{session.role}</p>
        </div>
        <form action={logoutAction} className="mt-2">
          <button type="submit" className={cn(linkClass("/login"))}>Sign out</button>
        </form>
      </div>
    </aside>
  );
}
