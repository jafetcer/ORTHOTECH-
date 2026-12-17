import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { effectivePrice, fmtMoney, priceLabel, unitLabel, CATEGORY_LABELS } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { ProductImage } from "@/components/ProductImage";
import { SetBadge, SetPiecesList } from "@/components/SetPieces";
import { Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export type ProductLike = {
  id: number;
  code: string;
  nameEn: string;
  nameEs: string;
  system: string;
  category: string;
  size: string;
  unit: string;
  priceList: string;
  imageKey?: string;
  description?: string | null;
};

export function QtyStepper({ value, onChange, min = 1, className, label }: { value: number; onChange: (v: number) => void; min?: number; className?: string; label?: string }) {
  return (
    <div role="group" aria-label={label} className={`inline-flex h-9 items-center rounded-lg border border-input bg-white ${className ?? ""}`}>
      <button type="button" className="flex h-full w-8 items-center justify-center text-muted-foreground hover:text-navy" onClick={() => onChange(Math.max(min, value - 1))} aria-label="Disminuir">
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        className="num w-11 border-none bg-transparent text-center text-[13px] font-semibold outline-none"
        value={value}
        inputMode="numeric"
        onChange={e => {
          const n = parseInt(e.target.value.replace(/\D/g, ""), 10);
          onChange(Number.isFinite(n) ? Math.max(min, Math.min(100000, n)) : min);
        }}
      />
      <button type="button" className="flex h-full w-8 items-center justify-center text-muted-foreground hover:text-navy" onClick={() => onChange(Math.min(100000, value + 1))} aria-label="Aumentar">
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function AddToCartDialog({
  product,
  open,
  onOpenChange,
  defaultQty = 1,
}: {
  product: ProductLike | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  defaultQty?: number;
}) {
  const [qty, setQty] = useState(defaultQty);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const utils = trpc.useUtils();
  const settings = trpc.settings.get.useQuery();
  const discount = Number(settings.data?.discountPct ?? 0);

  useEffect(() => {
    if (open) {
      setQty(defaultQty);
      setReference("");
      setNotes("");
    }
  }, [open, defaultQty]);

  const add = trpc.cart.add.useMutation({
    onSuccess: () => {
      utils.cart.current.invalidate();
      utils.dashboard.summary.invalidate();
      toast.success("Agregado al pedido en curso", { description: product ? `${product.nameEs}${product.size ? ` · ${product.size}` : ""} × ${qty}` : undefined });
      onOpenChange(false);
    },
    onError: e => toast.error(e.message),
  });

  if (!product) return null;
  const unit = effectivePrice(product.priceList, discount);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <div className="code text-[12px] font-semibold text-steel">{product.code}</div>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="text-left text-[17px] leading-snug text-navy">{product.nameEs}</DialogTitle>
            <SetBadge description={product.description} />
          </div>
          <DialogDescription className="text-left">
            {product.nameEn} · {product.system}
          </DialogDescription>
        </DialogHeader>
        <ProductImage imageKey={product.imageKey} category={product.category} name={product.nameEs} className="h-36 w-full" />
        <SetPiecesList description={product.description} maxHeight={200} />
        <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/60 p-3 text-[13px]">
          <div>
            <div className="eyebrow">Tamaño / medida</div>
            <div className="font-semibold text-navy">{product.size || "—"}</div>
          </div>
          <div>
            <div className="eyebrow">Precio unitario</div>
            <div className="num font-semibold text-navy">
              {discount > 0 ? (
                <>
                  {fmtMoney(unit)} <span className="text-[11px] font-normal text-muted-foreground line-through">{priceLabel(product.priceList)}</span>
                </>
              ) : (
                fmtMoney(product.priceList)
              )}
              <span className="ml-1 text-[11px] font-normal text-muted-foreground">/ {unitLabel(product.unit)}</span>
            </div>
          </div>
        </div>
        <div className="grid gap-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <Label className="eyebrow mb-1.5 block">Cantidad</Label>
              <QtyStepper value={qty} onChange={setQty} />
            </div>
            <div className="num text-right">
              <div className="eyebrow">Subtotal</div>
              <div className="text-[18px] font-extrabold text-navy">{fmtMoney(unit * qty)}</div>
            </div>
          </div>
          <div>
            <Label htmlFor="ref" className="eyebrow mb-1.5 block">
              Referencia (hospital · médico · caso)
            </Label>
            <Input id="ref" value={reference} onChange={e => setReference(e.target.value)} placeholder="Ej. IMSS Toluca · Dr. Pérez · caso 214" maxLength={160} />
          </div>
          <div>
            <Label htmlFor="notes" className="eyebrow mb-1.5 block">
              Notas
            </Label>
            <Input id="notes" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Lado, lote, urgencia…" maxLength={255} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            className="bg-navy hover:bg-navy-soft"
            disabled={add.isPending}
            onClick={() => add.mutate({ productId: product.id, quantity: qty, reference, notes })}
          >
            Agregar al pedido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NewProductDialog({ open, onOpenChange, defaultSystem }: { open: boolean; onOpenChange: (o: boolean) => void; defaultSystem?: string }) {
  const utils = trpc.useUtils();
  const facets = trpc.catalog.facets.useQuery();
  const [form, setForm] = useState({ code: "", nameEs: "", nameEn: "", system: "", category: "implant_other", size: "", unit: "pcs", priceList: "0" });
  useEffect(() => {
    if (open) setForm({ code: "", nameEs: "", nameEn: "", system: defaultSystem ?? "", category: "implant_other", size: "", unit: "pcs", priceList: "0" });
  }, [open, defaultSystem]);
  const create = trpc.catalog.create.useMutation({
    onSuccess: () => {
      utils.catalog.list.invalidate();
      utils.catalog.facets.invalidate();
      toast.success("Producto creado en el catálogo");
      onOpenChange(false);
    },
    onError: e => toast.error(e.message),
  });
  const set = (k: keyof typeof form) => (v: string) => setForm(f => ({ ...f, [k]: v }));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="text-navy">Nuevo producto en catálogo</DialogTitle>
          <DialogDescription>Úsalo para artículos que no vienen en las listas de precios del proveedor.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-1">
            <Label className="eyebrow mb-1.5 block">Código *</Label>
            <Input value={form.code} onChange={e => set("code")(e.target.value)} maxLength={64} className="code" />
          </div>
          <div className="col-span-1">
            <Label className="eyebrow mb-1.5 block">Categoría</Label>
            <Select value={form.category} onValueChange={set("category")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <Label className="eyebrow mb-1.5 block">Descripción (español) *</Label>
            <Input value={form.nameEs} onChange={e => set("nameEs")(e.target.value)} maxLength={255} />
          </div>
          <div className="col-span-2">
            <Label className="eyebrow mb-1.5 block">Descripción (inglés)</Label>
            <Input value={form.nameEn} onChange={e => set("nameEn")(e.target.value)} maxLength={255} />
          </div>
          <div className="col-span-2">
            <Label className="eyebrow mb-1.5 block">Sistema</Label>
            <Input value={form.system} onChange={e => set("system")(e.target.value)} list="systems-list" maxLength={160} placeholder="Ej. Placas de Bloqueo 3.5 mm" />
            <datalist id="systems-list">
              {facets.data?.systems.map(s => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
          <div>
            <Label className="eyebrow mb-1.5 block">Tamaño / medida</Label>
            <Input value={form.size} onChange={e => set("size")(e.target.value)} maxLength={160} />
          </div>
          <div>
            <Label className="eyebrow mb-1.5 block">Unidad</Label>
            <Select value={form.unit} onValueChange={set("unit")}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pcs">Pieza</SelectItem>
                <SelectItem value="set">Juego / set</SelectItem>
                <SelectItem value="box">Caja</SelectItem>
                <SelectItem value="kit">Kit</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="col-span-2">
            <Label className="eyebrow mb-1.5 block">Precio de lista (USD)</Label>
            <Input value={form.priceList} onChange={e => set("priceList")(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            className="bg-navy hover:bg-navy-soft"
            disabled={create.isPending || !form.code.trim() || (!form.nameEs.trim() && !form.nameEn.trim())}
            onClick={() => create.mutate({ ...form, nameEs: form.nameEs || form.nameEn, nameEn: form.nameEn || form.nameEs })}
          >
            Guardar producto
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
