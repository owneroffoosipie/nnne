import { cloneElement, isValidElement } from "react";
import { cn } from "@/lib/utils";

function getButtonClassName({ variant, size, className }) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
    variant === "primary" &&
      "bg-primary text-primary-foreground shadow hover:opacity-90 hover:shadow-md active:scale-[0.98]",
    variant === "secondary" &&
      "bg-secondary text-secondary-foreground hover:bg-secondary/80",
    variant === "outline" &&
      "border-2 border-primary bg-transparent text-primary hover:bg-primary-muted",
    variant === "ghost" && "text-foreground hover:bg-muted",
    variant === "link" && "text-primary underline-offset-4 hover:underline",
    size === "default" && "h-10 px-5 py-2 text-sm",
    size === "sm" && "h-9 rounded-md px-3 text-sm",
    size === "lg" && "h-12 rounded-xl px-8 text-base",
    size === "icon" && "size-10",
    className
  );
}

export function Button({
  className,
  variant = "primary",
  size = "default",
  asChild = false,
  as: _as,
  ...props
}) {
  const computedClassName = getButtonClassName({ variant, size, className });

  if (asChild && isValidElement(props.children)) {
    const child = props.children;
    const { children: _c, ...rest } = props;
    return cloneElement(child, {
      ...child.props,
      ...rest,
      className: cn(computedClassName, child.props?.className),
    });
  }

  const Component = _as || "button";
  return <Component className={computedClassName} {...props} />;
}
