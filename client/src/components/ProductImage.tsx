import { cn } from "@/lib/utils";
import { ImageOff } from "lucide-react";
import { useEffect, useState } from "react";

/** Miniatura del producto: foto del catálogo de precios o el marcador "Sin foto" si no hay imagen. */
export function ProductImage({
  imageKey,
  category,
  name,
  className,
}: {
  imageKey?: string | null;
  category?: string;
  name?: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [imageKey]);
  if (!imageKey || failed) {
    return (
      <div
        className={cn(
          "flex shrink-0 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md border border-dashed border-border bg-muted/30 text-muted-foreground",
          className
        )}
        role="img"
        aria-label="Sin foto"
      >
        <ImageOff className="h-4 w-4 opacity-60" strokeWidth={1.5} />
        <span className="text-[9px] font-semibold uppercase tracking-wide leading-none">Sin foto</span>
      </div>
    );
  }
  return (
    <div className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-white", className)}>
      <img
        src={`/img/webp/${imageKey}.webp`}
        alt={name ?? "Producto"}
        loading="lazy"
        decoding="async"
        className="h-full w-full object-contain p-0.5"
        onError={() => setFailed(true)}
      />
    </div>
  );
}
