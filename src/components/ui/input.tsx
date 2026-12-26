import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;
const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, type, ...props }, ref) => (
  <input type={type} className={cn("flex h-10 w-full rounded-[8px] border border-[#ad8874] bg-white px-3 py-2 text-sm text-[#31211a] shadow-none transition-colors placeholder:text-[#806a5f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#82361f] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50", className)} ref={ref} {...props} />
));
Input.displayName = "Input";
export { Input };
