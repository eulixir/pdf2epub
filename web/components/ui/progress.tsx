"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Progress as ProgressPrimitive } from "radix-ui"

function Progress({
  className,
  value,
  max = 100,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root>) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={value}
      max={max}
      className={cn(
        "relative flex h-1 w-full items-center overflow-x-hidden rounded-full bg-muted",
        className
      )}
      {...props}
    >
      <ProgressPrimitive.Indicator asChild>
        <svg aria-hidden="true" className="size-full fill-primary" viewBox="0 0 100 1" preserveAspectRatio="none">
          <rect
            width={max > 0 ? Math.max(0, Math.min(100, (value ?? 0) / max * 100)) : 0}
            height="1"
            className="transition-[width] duration-200 ease-out motion-reduce:transition-none"
          />
        </svg>
      </ProgressPrimitive.Indicator>
    </ProgressPrimitive.Root>
  )
}

export { Progress }
