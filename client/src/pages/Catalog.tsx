import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Pagination } from "@/components/common";
import { AddToCartDialog, NewProductDialog, type ProductLike } from "@/components/ProductDialogs";
import { ProductImage } from "@/components/ProductImage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDebounced } from "@/hooks/useDebounce";
import { CATEGORY_LABELS, effectivePrice, fmtMoney, priceLabel, unitLabel } from "@/lib/format";
import { SetBadge, SetPiecesList } from "@/components/SetPieces";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Library, Plus, Search, ShoppingCart, X } from "lucide-react";
import { useState } from "react";

export default function Catalog() {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("all");
  const [system, setSystem] = useState("all");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const facets = trpc.catalog.facets.useQuery();
  const settings = trpc.settings.get.useQuery();
  const discount = Number(settings.data?.discountPct ?? 0);
  const list = trpc.catalog.list.useQuery({ q: dq, category, system, page, pageSize: 50 });
  const [selected, setSelected] = useState<ProductLike | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const utils = trpc.useUtils();
  const add = trpc.cart.add.useMutation({
    onSuccess: () => {
      utils.cart.current.invalidate();
      utils.dashboard.summary.invalidate();
    },
  });

  const resetPage = <T,>(setter: (v: T) => void) => (v: T) => {
    setPage(1);
    setter(v);
  };
  const hasFilters = q || category !== "all" || system !== "all";

  return (
    <>
      <PageHeader
        eyebrow="Listas de precios del proveedor"
        title="Catálogo de productos"
        description="Busca por código, descripción, sistema o medida. Cada variante (lado, huecos, longitud) es un artículo con su código exacto."
        actions={
          <Button variant="outline" onClick={() => setNewOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> Nuevo producto
          </Button>
        }
      />

      <div className="panel mb-5 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={e => resetPage(setQ)(e.target.value)}
              placeholder="Buscar: C1.5-0201, placa en T, tornillo cortical 3.5, KSZ20300…"
              className="h-11 bg-white pl-9 text-[14px]"
            />
            {q && (
              <button className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-navy" onClick={() => setQ("")} aria-label="Limpiar">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Select value={system} onValueChange={resetPage(setSystem)}>
            <SelectTrigger className="h-11 w-full bg-white lg:w-[280px]">
              <SelectValue placeholder="Sistema" />
            </SelectTrigger>
            <SelectContent className="max-h-[340px]">
              <SelectItem value="all">Todos los sistemas</SelectItem>
              {facets.data?.systems.map(s => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {[{ key: "all", label: "Todos", count: undefined as number | undefined }, ...(facets.data?.categories ?? [])].map(c => (
            <button
              key={c.key}
              onClick={() => resetPage(setCategory)(c.key)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors",
                category === c.key ? "border-navy bg-navy text-white" : "border-border bg-white text-secondary-foreground hover:border-steel hover:text-steel"
              )}
            >
              {c.key === "all" ? "Todos" : (CATEGORY_LABELS[c.key] ?? c.key)}
              {c.count !== undefined && <span className="num ml-1.5 opacity-60">{c.count}</span>}
            </button>
          ))}
        </div>
      </div>

      {list.isLoading ? (
        <LoadingBlock label="Buscando en el catálogo…" />
      ) : list.error ? (
        <ErrorBlock message={list.error.message} onRetry={() => list.refetch()} />
      ) : list.data && list.data.items.length === 0 && list.data.suggestions.length > 0 ? (
        <div className="space-y-3">
          <div className="rounded-lg border border-steel bg-steel-soft p-4">
            <p className="font-medium text-navy">No existe esa medida en el catálogo.</p>
            <p className="text-sm text-muted-foreground">Estas son medidas cercanas de la misma familia de producto. Selecciona una para buscarla.</p>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {list.data.suggestions.map(sg => (
              <button
                key={sg.id}
                type="button"
                onClick={() => resetPage(setQ)(`${sg.nameEs} ${sg.size}`)}
                className="flex items-center justify-between rounded-lg border bg-card p-3 text-left transition hover:border-steel hover:shadow-sm"
              >
                <span>
                  <span className="block text-sm font-medium">{sg.nameEs}</span>
                  <span className="block text-xs text-muted-foreground">{sg.code}</span>
                </span>
                <span className="font-mono text-sm">{sg.size || "-"}</span>
              </button>
            ))}
          </div>
          <Button variant="outline" onClick={() => resetPage(setQ)("")}>Limpiar búsqueda</Button>
        </div>
      ) : !list.data || list.data.items.length === 0 ? (
        <EmptyState
          icon={<Library className="h-5 w-5" />}
          title={hasFilters ? "Sin resultados con estos filtros" : "El catálogo está vacío"}
          description={hasFilters ? "Prueba con otro término: código, nombre del sistema o medida." : "Aún no se han cargado productos. Importa las listas de precios o agrega productos manualmente."}
          action={
            hasFilters ? (
              <Button
                variant="outline"
                onClick={() => {
                  setQ("");
                  setCategory("all");
                  setSystem("all");
                  setPage(1);
                }}
              >
                Limpiar filtros
              </Button>
            ) : (
              <Button onClick={() => setNewOpen(true)}>Agregar producto</Button>
            )
          }
        />
      ) : (
        <div className="panel overflow-hidden">
          <div className="hidden grid-cols-[64px_1.6fr_1fr_110px_130px_96px] items-center gap-4 border-b border-border bg-muted/50 px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground md:grid">
            <div className="sr-only">Imagen</div>
            <div>Producto</div>
            <div>Sistema</div>
            <div>Tamaño</div>
            <div className="text-right">Precio unit.</div>
            <div className="text-right">Pedido</div>
          </div>
          <ul className="divide-y divide-border">
            {list.data.items.map(p => (
              <li key={p.id} className="grid grid-cols-1 gap-2 px-5 py-3.5 transition-colors hover:bg-[#fafbfc] md:grid-cols-[64px_1.6fr_1fr_110px_130px_96px] md:items-center md:gap-4">
                <ProductImage imageKey={p.imageKey} category={p.category} name={p.nameEs} className="hidden h-12 w-16 md:flex" />
                <div className="min-w-0">
                  <div className="code text-[11.5px] font-semibold text-steel">{p.code}</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[14px] font-semibold text-navy">{p.nameEs}</span>
                    <SetBadge description={p.description} />
                  </div>
                  <div className="truncate text-[12px] text-muted-foreground">{p.nameEn}</div>
                  <SetPiecesList description={p.description} className="mt-2 max-w-[520px]" maxHeight={200} />
                </div>
                <div className="truncate text-[12.5px] text-secondary-foreground">{p.system}</div>
                <div className="num text-[13px] font-medium">{p.size || "—"}</div>
                <div className="num text-right text-[13px]">
                  {discount > 0 ? (
                    <>
                      <div className="font-bold text-navy">{fmtMoney(effectivePrice(p.priceList, discount))}</div>
                      <div className="text-[11px] text-muted-foreground line-through">{fmtMoney(p.priceList)}</div>
                    </>
                  ) : (
                    <div className="font-bold text-navy">{priceLabel(p.priceList)}</div>
                  )}
                  {Number(p.priceList) > 0 && <div className="text-[10.5px] text-muted-foreground">/ {unitLabel(p.unit)}</div>}
                </div>
                <div className="flex justify-start gap-1.5 md:justify-end">
                  <Button size="sm" variant="outline" className="h-8 px-2.5" onClick={() => add.mutate({ productId: p.id, quantity: 1 })} title="Agregar 1 al pedido">
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" className="h-8 gap-1.5 bg-navy px-3 hover:bg-navy-soft" onClick={() => setSelected(p)}>
                    <ShoppingCart className="h-3.5 w-3.5" /> Pedir
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <div className="px-5 pb-4">
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
          </div>
        </div>
      )}

      <AddToCartDialog product={selected} open={!!selected} onOpenChange={o => !o && setSelected(null)} />
      <NewProductDialog open={newOpen} onOpenChange={setNewOpen} defaultSystem={system !== "all" ? system : undefined} />
    </>
  );
}
