import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[8px] text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#82361f] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-55 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-[#a83f21] text-white hover:bg-[#90361d] active:bg-[#772b18]",
        secondary: "bg-[#fffbf7] text-[#31211a] border border-[#b28c79] hover:bg-[#fbe7d8]",
        outline: "border border-[#b28c79] bg-[#fffbf7] text-[#31211a] shadow-none hover:bg-[#fbe7d8]",
        ghost: "text-[#70584c] hover:bg-[#fbe7d8] hover:text-[#31211a]",
        destructive: "bg-[#fde8e3] text-[#992f27] hover:bg-[#f8d8d2]",
        link: "text-[#a83f21] underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-[8px] px-3 text-xs",
        lg: "h-11 rounded-[8px] px-6",
        icon: "h-10 w-10",
        iconSm: "h-9 w-9 rounded-[8px]",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> { asChild?: boolean; }
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, ...props }, ref) => (
  <button ref={ref} className={cn(buttonVariants({ variant, size, className }))} {...props} />
));
Button.displayName = "Button";
export { Button, buttonVariants };
