"use client";

import { Menu } from "lucide-react";
import { UserMenu } from "@/components/layout/user-menu";
import type { SessionUser } from "@/lib/auth";

export function Topbar({ session }: { session: SessionUser }) {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-[#e6cfc0] bg-[#faf5ed]/95 px-4 backdrop-blur-md">
      <button
        onClick={() => document.dispatchEvent(new CustomEvent("ith:toggle-sidebar"))}
        className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#d8b7a3] bg-[#fffbf7] text-[#70584c] hover:bg-[#fbe7d8] lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-4 w-4" />
      </button>
      <div className="ml-auto flex items-center gap-2">
        <UserMenu session={session} />
      </div>
    </header>
  );
}
