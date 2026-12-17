import { cn } from "@/lib/utils";
import { ChevronDown, Package } from "lucide-react";
import { useState } from "react";

export type SetPiece = { qty: number; name: string; code: string };

/** Lee la descripción consolidada del instrumental ("1 × Nombre (CÓDIGO)" por línea). */
export function parsePieces(description?: string | null): SetPiece[] {
  if (!description) return [];
  return description
    .split("\n")
    .map(l => l.trim())
    .filter(Boolean)
    .map(line => {
      const m = line.match(/^(\d+)\s*×\s*(.*?)(?:\s*\(([^()]+)\))?$/);
      if (!m) return { qty: 1, name: line, code: "" };
      return { qty: Number(m[1]) || 1, name: m[2].trim(), code: (m[3] ?? "").trim() };
    });
}

export function piecesSummary(description?: string | null) {
  const p = parsePieces(description);
  return { pieces: p, total: p.reduce((s, x) => s + x.qty, 0), lines: p.length };
}

/** Insignia "SET · N piezas": identifica instrumentales consolidados (un precio por instrumental). */
export function SetBadge({ description, className }: { description?: string | null; className?: string }) {
  const { total } = piecesSummary(description);
  if (!description) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md border border-steel/60 bg-steel-soft px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1b5f6b]", className)}>
      <Package className="h-3 w-3" strokeWidth={2} />
      Set · {total} pza
    </span>
  );
}

/** Lista de piezas del instrumental (colapsable). */
export function SetPiecesList({
  description,
  className,
  defaultOpen = false,
  maxHeight = 240,
}: {
  description?: string | null;
  className?: string;
  defaultOpen?: boolean;
  maxHeight?: number;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const { pieces, total, lines } = piecesSummary(description);
  if (!pieces.length) return null;
  return (
    <div className={cn("rounded-lg border border-border bg-white", className)}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[12px] font-semibold text-navy hover:bg-muted/40"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2">
          <Package className="h-3.5 w-3.5 text-steel" />
          Instrumental completo · {total} piezas ({lines} referencias)
        </span>
        <span className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
          {open ? "Ocultar" : "Ver piezas"}
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        </span>
      </button>
      {open && (
        <div className="border-t border-border" style={{ maxHeight, overflowY: "auto" }}>
          <table className="w-full text-[12px]">
            <thead className="sticky top-0 bg-muted/60 text-[10px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="w-12 px-3 py-1.5 text-right font-semibold">Cant.</th>
                <th className="px-2 py-1.5 text-left font-semibold">Pieza</th>
                <th className="w-28 px-3 py-1.5 text-left font-semibold">Código</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pieces.map((p, i) => (
                <tr key={`${p.code}-${i}`}>
                  <td className="num px-3 py-1 text-right font-semibold">{p.qty}</td>
                  <td className="px-2 py-1 text-navy">{p.name}</td>
                  <td className="code px-3 py-1 text-[11px] text-muted-foreground">{p.code || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
