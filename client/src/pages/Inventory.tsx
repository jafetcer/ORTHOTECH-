import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Pagination, StatCard, StockBadge } from "@/components/common";
import { QtyStepper } from "@/components/ProductDialogs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDebounced } from "@/hooks/useDebounce";
import { CATEGORY_LABELS, fmtDate, fmtMoney, effectivePrice, unitLabel } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { ProductImage } from "@/components/ProductImage";
import { cn } from "@/lib/utils";
import { ArrowDownLeft, ArrowUpRight, Boxes, History, PackagePlus, Search, Settings2, SlidersHorizontal, Sparkles, AlertTriangle } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

type InvRow = {
  productId: number;
  code: string;
  nameEs: string;
  imageKey?: string;
  nameEn: string;
  system: string;
  category: string;
  size: string;
  unit: string;
  priceList: string;
  quantity: number;
  minStock: number;
  location: string;
};

type MoveMode = "entrada" | "salida" | "ajuste" | "minimo";

function MovementDialog({ row, mode, onClose }: { row: InvRow | null; mode: MoveMode | null; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [location, setLocation] = useState("");
  const [minStock, setMinStock] = useState(0);

  // reset when a new row/mode opens
  const key = `${row?.productId}-${mode}`;
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setQty(mode === "ajuste" ? (row?.quantity ?? 0) : 1);
    setReason("");
    setReference("");
    setLocation(row?.location ?? "");
    setMinStock(row?.minStock ?? 0);
  }

  const done = () => {
    utils.inventory.invalidate();
    utils.dashboard.summary.invalidate();
    onClose();
  };
  const onErr = (e: { message: string }) => toast.error(e.message);
  const entry = trpc.inventory.entry.useMutation({ onSuccess: r => { toast.success(`Stock actualizado: ${r.balance} ${r.balance === 1 ? "unidad" : "unidades"}`); done(); }, onError: onErr });
  const exit = trpc.inventory.exit.useMutation({ onSuccess: r => { toast.success(`Salida registrada: ${r.balance === 1 ? "queda 1 unidad" : `quedan ${r.balance} unidades`}`); done(); }, onError: onErr });
  const adjust = trpc.inventory.adjust.useMutation({ onSuccess: r => { toast.success(`Inventario ajustado: ${r.balance} ${r.balance === 1 ? "unidad" : "unidades"}`); done(); }, onError: onErr });
  const min = trpc.inventory.setMinStock.useMutation({ onSuccess: () => { toast.success("Nivel mínimo guardado"); done(); }, onError: onErr });

  const titles: Record<MoveMode, string> = {
    entrada: "Registrar entrada",
    salida: "Registrar salida (consumo)",
    ajuste: "Ajustar inventario físico",
    minimo: "Nivel mínimo y ubicación",
  };
  const pending = entry.isPending || exit.isPending || adjust.isPending || min.isPending;
  if (!row || !mode) return null;

  const submit = () => {
    if (mode === "entrada") entry.mutate({ productId: row.productId, quantity: qty, reason, reference });
    if (mode === "salida") exit.mutate({ productId: row.productId, quantity: qty, reason, reference });
    if (mode === "ajuste") adjust.mutate({ productId: row.productId, quantity: qty, reason });
    if (mode === "minimo") min.mutate({ productId: row.productId, minStock, location });
  };

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <div className="code text-[12px] font-semibold text-steel">{row.code}</div>
          <DialogTitle className="text-left text-navy">{titles[mode]}</DialogTitle>
          <ProductImage imageKey={row.imageKey} name={row.nameEs} className="h-28 w-full" />
          <DialogDescription className="text-left">
            {row.nameEs}
            {row.size ? ` · ${row.size}` : ""} — stock actual: <span className="num font-semibold text-navy">{row.quantity}</span>
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {mode !== "minimo" && (
            <div>
              <Label htmlFor="mv-qty" className="eyebrow mb-1.5 block">{mode === "ajuste" ? "Cantidad física real" : "Cantidad"}</Label>
              <QtyStepper label="Cantidad" value={qty} onChange={setQty} min={mode === "ajuste" ? 0 : 1} />
              {mode === "ajuste" && <div className="mt-1.5 text-[12px] text-muted-foreground">La diferencia ({qty - row.quantity >= 0 ? "+" : ""}{qty - row.quantity}) se registra como ajuste.</div>}
            </div>
          )}
          {mode === "minimo" ? (
            <>
              <div>
                <Label htmlFor="mv-min" className="eyebrow mb-1.5 block">Stock mínimo (alerta de reposición)</Label>
                <QtyStepper label="Stock mínimo (alerta de reposición)" value={minStock} onChange={setMinStock} min={0} />
                <div className="mt-1.5 text-[12px] text-muted-foreground">Con 0 el producto no genera alertas.</div>
              </div>
              <div>
                <Label htmlFor="mv-loc" className="eyebrow mb-1.5 block">Ubicación en almacén</Label>
                <Input id="mv-loc" value={location} onChange={e => setLocation(e.target.value)} placeholder="Ej. Estante A · caja 3" maxLength={120} />
              </div>
            </>
          ) : (
            <>
              <div>
                <Label htmlFor="mv-reason" className="eyebrow mb-1.5 block">Motivo</Label>
                <Input id="mv-reason" value={reason} onChange={e => setReason(e.target.value)} placeholder={mode === "salida" ? "Ej. Consumo en cirugía" : mode === "entrada" ? "Ej. Recepción de mercancía" : "Ej. Conteo físico semanal"} maxLength={255} />
              </div>
              {mode !== "ajuste" && (
                <div>
                  <Label htmlFor="mv-ref" className="eyebrow mb-1.5 block">Referencia</Label>
                  <Input id="mv-ref" value={reference} onChange={e => setReference(e.target.value)} placeholder="Hospital · médico · caso" maxLength={160} />
                </div>
              )}
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button className="bg-navy hover:bg-navy-soft" disabled={pending} onClick={submit}>
            {mode === "minimo" ? "Guardar" : "Registrar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SuggestionsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const sugg = trpc.inventory.suggestions.useQuery(undefined, { enabled: open });
  const settings = trpc.settings.get.useQuery();
  const utils = trpc.useUtils();
  const [qtys, setQtys] = useState<Record<number, number>>({});
  const discount = Number(settings.data?.discountPct ?? 0);
  const items = sugg.data ?? [];
  const addMany = trpc.cart.addMany.useMutation({
    onSuccess: () => {
      utils.cart.current.invalidate();
      utils.dashboard.summary.invalidate();
      toast.success("Reposición agregada al pedido en curso");
      onOpenChange(false);
      setQtys({});
    },
    onError: e => toast.error(e.message),
  });
  const chosen = items.filter(i => (qtys[i.productId] ?? i.deficit) > 0);
  const total = chosen.reduce((s, i) => s + effectivePrice(i.priceList ?? "0", discount) * (qtys[i.productId] ?? i.deficit), 0);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle className="text-navy">Sugerencia de reposición</DialogTitle>
          <DialogDescription>
            Productos por debajo de su nivel mínimo. La cantidad sugerida es la diferencia entre el mínimo y el stock actual; puedes ajustarla antes de agregarla al pedido.
          </DialogDescription>
        </DialogHeader>
        {sugg.isLoading ? (
          <LoadingBlock />
        ) : items.length === 0 ? (
          <div className="rounded-lg bg-muted/60 p-6 text-center text-[13px] text-muted-foreground">
            No hay productos por debajo del mínimo. Define niveles mínimos en el inventario para que la app calcule los faltantes.
          </div>
        ) : (
          <div className="max-h-[360px] divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {items.map(i => {
              const q = qtys[i.productId] ?? i.deficit;
              return (
                <div key={i.productId} className="flex items-center gap-3 px-3 py-2.5">
                  <ProductImage imageKey={i.imageKey} name={i.nameEs} className="h-10 w-12" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold text-navy">{i.nameEs}</div>
                    <div className="code text-[11.5px] text-muted-foreground">
                      {i.code} · {i.size || "—"} · stock {i.quantity} / mín {i.minStock}
                    </div>
                  </div>
                  <QtyStepper value={q} onChange={v => setQtys(s => ({ ...s, [i.productId]: v }))} min={0} />
                </div>
              );
            })}
          </div>
        )}
        <DialogFooter className="sm:justify-between">
          <div className="text-[13px] text-muted-foreground">
            Estimado neto: <span className="num font-bold text-navy">{fmtMoney(total)}</span>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cerrar
            </Button>
            <Button
              className="bg-steel hover:bg-[#236e7b]"
              disabled={chosen.length === 0 || addMany.isPending}
              onClick={() =>
                addMany.mutate({
                  items: chosen.map(i => ({
                    productId: i.productId,
                    quantity: qtys[i.productId] ?? i.deficit,
                    reference: "Reposición de almacén",
                    notes: "Sugerido por nivel mínimo",
                  })),
                })
              }
            >
              Agregar {chosen.length} al pedido
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MovementsTab() {
  const moves = trpc.inventory.movements.useQuery({ limit: 300 });
  if (moves.isLoading) return <LoadingBlock />;
  if (moves.error) return <ErrorBlock message={moves.error.message} onRetry={() => moves.refetch()} />;
  if (!moves.data || moves.data.length === 0)
    return <EmptyState icon={<History className="h-5 w-5" />} title="Sin movimientos" description="Cada entrada, salida o ajuste del almacén queda registrado aquí." />;
  return (
    <div className="panel overflow-hidden">
      <div className="hidden grid-cols-[90px_1fr_80px_80px_1fr_150px] gap-4 border-b border-border bg-muted/50 px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground md:grid">
        <div>Tipo</div>
        <div>Producto</div>
        <div className="text-right">Cambio</div>
        <div className="text-right">Saldo</div>
        <div>Motivo / referencia</div>
        <div>Fecha</div>
      </div>
      <ul className="divide-y divide-border">
        {moves.data.map(m => (
          <li key={m.id} className="grid grid-cols-2 gap-x-4 gap-y-1 px-5 py-3 text-[13px] md:grid-cols-[90px_1fr_80px_80px_1fr_150px] md:items-center">
            <span
              className={cn(
                "w-fit rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase",
                m.type === "entrada" ? "bg-[#e5f2e8] text-[#22643a]" : m.type === "salida" ? "bg-[#fbeae8] text-[#9b2c1f]" : "bg-muted text-muted-foreground"
              )}
            >
              {m.type}
            </span>
            <ProductImage imageKey={(m.imageKey || undefined) as string | undefined} name={m.nameEs} className="hidden h-9 w-12 md:flex" />
            <div className="min-w-0 md:order-none">
              <div className="truncate font-semibold text-navy">{m.nameEs}</div>
              <div className="code text-[11px] text-muted-foreground">{m.code}</div>
            </div>
            <div className={cn("num font-bold md:text-right", m.quantity >= 0 ? "text-[#22643a]" : "text-[#9b2c1f]")}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</div>
            <div className="num text-right text-muted-foreground">{m.balanceAfter}</div>
            <div className="col-span-2 truncate text-[12px] text-muted-foreground md:col-span-1">{[m.reason, m.reference].filter(Boolean).join(" · ")}</div>
            <div className="col-span-2 text-[12px] text-muted-foreground md:col-span-1">{fmtDate(m.createdAt, true)}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Inventory() {
  const params = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
  const [, navigate] = useLocation();
  const [tab, setTab] = useState(params.get("tab") === "movimientos" ? "movimientos" : "existencias");
  const [filter, setFilter] = useState<"all" | "tracked" | "low" | "out">((params.get("filter") as never) ?? "tracked");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("all");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const summary = trpc.inventory.summary.useQuery();
  const facets = trpc.catalog.facets.useQuery();
  const settings = trpc.settings.get.useQuery();
  const discount = Number(settings.data?.discountPct ?? 0);
  const list = trpc.inventory.list.useQuery({ q: dq, filter, category, page, pageSize: 50 }, { enabled: tab === "existencias" });
  const [dlg, setDlg] = useState<{ row: InvRow; mode: MoveMode } | null>(null);
  const [suggOpen, setSuggOpen] = useState(false);

  const totals = useMemo(() => {
    const rows = list.data?.items ?? [];
    return { value: rows.reduce((s, r) => s + effectivePrice(r.priceList, discount) * r.quantity, 0) };
  }, [list.data?.items, discount]);

  const FILTERS = [
    { key: "tracked", label: "Con control" },
    { key: "low", label: "Stock bajo" },
    { key: "out", label: "Agotados" },
    { key: "all", label: "Todo el catálogo" },
  ] as const;

  return (
    <>
      <PageHeader
        eyebrow="Almacén"
        title="Inventario físico"
        description="Registra lo que tienes en el almacén. Define niveles mínimos y la app te avisará qué reponer; los pedidos recibidos se suman automáticamente."
        actions={
          <Button className="gap-2 bg-steel hover:bg-[#236e7b]" onClick={() => setSuggOpen(true)}>
            <Sparkles className="h-4 w-4" /> Sugerir reposición
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Productos con control" value={summary.data?.tracked ?? "—"} hint="Con stock o nivel mínimo" icon={<Boxes className="h-5 w-5" />} />
        <StatCard label="Unidades en almacén" value={summary.data?.units ?? "—"} hint="Suma de existencias" />
        <StatCard label="Stock bajo" tone="amber" value={summary.data?.low ?? "—"} hint="Por debajo del mínimo" icon={<AlertTriangle className="h-5 w-5" />} />
        <StatCard label="Agotados" tone="red" value={summary.data?.out ?? "—"} hint="Mínimo definido y stock en 0" />
      </div>

      <Tabs value={tab} onValueChange={v => { setTab(v); navigate(v === "movimientos" ? "/inventario?tab=movimientos" : "/inventario", { replace: true }); }} className="mt-6">
        <TabsList className="bg-white">
          <TabsTrigger value="existencias">Existencias</TabsTrigger>
          <TabsTrigger value="movimientos">Movimientos</TabsTrigger>
        </TabsList>

        <TabsContent value="existencias" className="mt-5">
          <div className="panel mb-4 flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={e => { setQ(e.target.value); setPage(1); }} placeholder="Buscar por código, producto, medida o sistema…" className="h-10 bg-white pl-9" />
            </div>
            <Select value={category} onValueChange={v => { setCategory(v); setPage(1); }}>
              <SelectTrigger className="h-10 w-full bg-white lg:w-[240px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las categorías</SelectItem>
                {facets.data?.categories.map(c => (
                  <SelectItem key={c.key} value={c.key}>
                    {CATEGORY_LABELS[c.key] ?? c.key}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map(f => (
                <button
                  key={f.key}
                  onClick={() => { setFilter(f.key); setPage(1); }}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors",
                    filter === f.key ? "border-navy bg-navy text-white" : "border-border bg-white text-secondary-foreground hover:border-steel hover:text-steel"
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {list.isLoading ? (
            <LoadingBlock />
          ) : list.error ? (
            <ErrorBlock message={list.error.message} onRetry={() => list.refetch()} />
          ) : !list.data || list.data.items.length === 0 ? (
            <EmptyState
              icon={<Boxes className="h-5 w-5" />}
              title={filter === "tracked" ? "Aún no hay productos con control" : "Sin resultados"}
              description={
                filter === "tracked"
                  ? "Cambia a «Todo el catálogo» y usa «Entrada» para registrar lo que tienes físicamente, o define un mínimo para que el producto aparezca en las alertas."
                  : "Ajusta la búsqueda o los filtros."
              }
              action={
                filter !== "all" && (
                  <Button variant="outline" onClick={() => setFilter("all")}>
                    Ver todo el catálogo
                  </Button>
                )
              }
            />
          ) : (
            <div className="panel overflow-hidden">
              <div className="hidden grid-cols-[1.7fr_120px_100px_130px_1fr_270px] items-center gap-4 border-b border-border bg-muted/50 px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground md:grid">
                <div>Producto</div>
                <div>Categoría</div>
                <div className="text-center">Stock</div>
                <div>Mínimo</div>
                <div>Ubicación</div>
                <div className="text-right">Acciones</div>
              </div>
              <ul className="divide-y divide-border">
                {list.data.items.map(r => (
                  <li key={r.productId} className="grid grid-cols-1 gap-2 px-5 py-3.5 md:grid-cols-[64px_1.7fr_120px_100px_130px_1fr_270px] md:items-center md:gap-4">
                    <ProductImage imageKey={r.imageKey} category={r.category} name={r.nameEs} className="hidden h-12 w-16 md:flex" />
                    <div className="min-w-0">
                      <div className="code text-[11.5px] font-semibold text-steel">{r.code}</div>
                      <div className="truncate text-[14px] font-semibold text-navy">{r.nameEs}</div>
                      <div className="truncate text-[12px] text-muted-foreground">
                        {r.size ? `${r.size} · ` : ""}
                        {r.system}
                      </div>
                    </div>
                    <div className="text-[12.5px] text-secondary-foreground">{CATEGORY_LABELS[r.category] ?? r.category}</div>
                    <div className="flex items-center gap-2">
                      <span className={cn("num text-[18px] font-extrabold", r.minStock > 0 && r.quantity === 0 ? "text-[#9b2c1f]" : r.minStock > 0 && r.quantity < r.minStock ? "text-[#8a5a12]" : "text-navy")}>{r.quantity}</span>
                      <span className="text-[11px] text-muted-foreground">{unitLabel(r.unit)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="num text-[13px] text-muted-foreground">{r.minStock > 0 ? r.minStock : "—"}</span>
                      <StockBadge qty={r.quantity} min={r.minStock} />
                    </div>
                    <div className="truncate text-[12.5px] text-muted-foreground">{r.location || "—"}</div>
                    <div className="flex flex-nowrap justify-start gap-1.5 md:justify-end">
                      <Button size="sm" variant="outline" className="h-8 gap-1 border-[#bfe0c9] px-2 text-[12px] text-[#22643a] hover:bg-[#e5f2e8]" onClick={() => setDlg({ row: r, mode: "entrada" })}>
                        <ArrowDownLeft className="h-3.5 w-3.5" /> Entrada
                      </Button>
                      <Button size="sm" variant="outline" className="h-8 gap-1 border-[#f0c2bc] px-2 text-[12px] text-[#9b2c1f] hover:bg-[#fbeae8]" onClick={() => setDlg({ row: r, mode: "salida" })}>
                        <ArrowUpRight className="h-3.5 w-3.5" /> Salida
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 w-8 p-0" title="Ajuste" onClick={() => setDlg({ row: r, mode: "ajuste" })}>
                        <SlidersHorizontal className="h-4 w-4" />
                      </Button>
                      <Button size="sm" variant="ghost" className="h-8 w-8 p-0" title="Mínimo y ubicación" onClick={() => setDlg({ row: r, mode: "minimo" })}>
                        <Settings2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="flex items-center justify-between border-t border-border px-5 py-3 text-[12.5px] text-muted-foreground">
                <span>
                  Valor estimado en página: <span className="num font-semibold text-navy">{fmtMoney(totals.value)}</span>
                </span>
              </div>
              <div className="px-5 pb-4">
                <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
              </div>
            </div>
          )}
        </TabsContent>
        <TabsContent value="movimientos" className="mt-5">
          <MovementsTab />
        </TabsContent>
      </Tabs>

      <MovementDialog row={dlg?.row ?? null} mode={dlg?.mode ?? null} onClose={() => setDlg(null)} />
      <SuggestionsDialog open={suggOpen} onOpenChange={setSuggOpen} />
    </>
  );
}
