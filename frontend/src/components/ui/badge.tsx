import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium transition-colors [&_svg]:size-3.5",
  {
    variants: {
      variant: {
        default: "bg-secondary text-foreground",
        lime: "bg-lime text-lime-ink",
        ink: "bg-ink text-white",
        orange: "bg-orange text-ink",
        violet: "bg-violet text-white",
        lilac: "bg-lilac text-foreground",
        destructive: "bg-destructive text-white",
        outline: "border border-border bg-transparent",
        glass: "bg-black/70 text-white backdrop-blur",
        muted: "bg-white/10 text-white/85",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
