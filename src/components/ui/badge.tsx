import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors", {
  variants: {
    variant: {
      default: "border-transparent bg-[#fbe7d8] text-[#7a2f1e]",
      primary: "border-transparent bg-[#a83f21] text-white",
      secondary: "border-transparent bg-[#f7ede3] text-[#5a4339]",
      outline: "border-[#dcc3b2] text-[#5a4339] bg-transparent",
      success: "border-transparent bg-[#e5f3df] text-[#205d3a]",
      warning: "border-transparent bg-[#ffe2ad] text-[#704000]",
      danger: "border-transparent bg-[#fde8e3] text-[#992f27]",
      info: "border-transparent bg-[#fbe7d8] text-[#8a3a23]",
      violet: "border-transparent bg-[#f3e6dd] text-[#6b4a3d]",
      neutral: "border-transparent bg-[#f3ebe3] text-[#70584c]",
    },
  },
  defaultVariants: { variant: "default" },
});
export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}
function Badge({ className, variant, ...props }: BadgeProps) { return <div className={cn(badgeVariants({ variant }), className)} {...props} />; }
export { Badge, badgeVariants };
