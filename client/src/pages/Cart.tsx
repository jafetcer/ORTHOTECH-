import { EmptyState, ErrorBlock, LoadingBlock, PageHeader } from "@/components/common";
import { QtyStepper } from "@/components/ProductDialogs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { effectivePrice, fmtMoney, unitLabel } from "@/lib/format";
import { exportOrderPdf, previewOrderPdf } from "@/lib/pdf";
import { trpc } from "@/lib/trpc";
import { ProductImage } from "@/components/ProductImage";
import { SetBadge, SetPiecesList } from "@/components/SetPieces";
import { ClipboardList, Download, Eye, Loader2, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

type Item = {
  id: number;
  code: string;
  nameEs: string;
  imageKey?: string;
  description?: string | null;
  nameEn: string;
  system: string;
  size: string;
  unit: string;
  quantity: number;
  unitPrice: string;
  reference: string;
  notes: string;
};

function CartRow({ item, discount, onRemove }: { item: Item; discount: number; onRemove: () => void }) {
  const utils = trpc.useUtils();
  const [qty, setQty] = useState(item.quantity);
  const [reference, setReference] = useState(item.reference);
  const [notes, setNotes] = useState(item.notes);
  useEffect(() => {
    setQty(item.quantity);
    setReference(item.reference);
    setNotes(item.notes);
  }, [item.quantity, item.reference, item.notes]);
  const update = trpc.cart.updateItem.useMutation({
    onSuccess: () => {
      utils.cart.current.invalidate();
      utils.dashboard.summary.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const price = effectivePrice(item.unitPrice, discount);
  return (
    <li className="grid grid-cols-1 gap-3 px-5 py-4 md:grid-cols-[72px_1fr_220px_118px_32px] md:items-center md:gap-4">
      <ProductImage imageKey={item.imageKey} name={item.nameEs} className="h-12 w-16" />
      <div className="min-w-0">
        <div className="code text-[11.5px] font-semibold text-steel">{item.code || "SIN CÓDIGO"}</div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-semibold text-navy">{item.nameEs}</span>
          <SetBadge description={item.description} />
        </div>
        <div className="text-[12px] text-muted-foreground">
          {item.size ? `${item.size} · ` : ""}
          {fmtMoney(price)} / {unitLabel(item.unit)}
        </div>
        <SetPiecesList description={item.description} className="mt-2" maxHeight={180} />
      </div>
      <div className="grid grid-cols-1 gap-2">
        <Input
          value={reference}
          placeholder="Referencia (hospital · médico · caso)"
          className="h-8 bg-white text-[12.5px]"
          onChange={e => setReference(e.target.value)}
          onBlur={() => reference !== item.reference && update.mutate({ id: item.id, reference })}
          maxLength={160}
        />
        <Input
          value={notes}
          placeholder="Notas"
          className="h-8 bg-white text-[12.5px]"
          onChange={e => setNotes(e.target.value)}
          onBlur={() => notes !== item.notes && update.mutate({ id: item.id, notes })}
          maxLength={255}
        />
      </div>
      <div className="flex items-center justify-between gap-3 md:flex-col md:items-end md:gap-1.5">
        <QtyStepper label="Cantidad" value={qty} onChange={v => { setQty(v); update.mutate({ id: item.id, quantity: v }); }} />
        <div className="num text-[14px] font-bold text-navy">{fmtMoney(price * qty)}</div>
      </div>
      <button onClick={onRemove} className="justify-self-end text-muted-foreground transition-colors hover:text-destructive" aria-label="Quitar renglón">
        <X className="h-4 w-4" />
      </button>
    </li>
  );
}

export default function Cart() {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const cart = trpc.cart.current.useQuery();
  const settings = trpc.settings.get.useQuery();
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<"preview" | "download" | null>(null);
  const discount = Number(settings.data?.discountPct ?? 0);

  const removeItem = trpc.cart.removeItem.useMutation({
    onSuccess: () => {
      utils.cart.current.invalidate();
      utils.dashboard.summary.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const clear = trpc.cart.clear.useMutation({
    onSuccess: () => {
      utils.cart.current.invalidate();
      utils.dashboard.summary.invalidate();
      toast.success("Pedido vaciado");
    },
    onError: e => toast.error(e.message),
  });
  const meta = trpc.cart.updateMeta.useMutation({
    onSuccess: () => utils.cart.current.invalidate(),
    onError: e => toast.error(e.message),
  });
  const close = trpc.cart.close.useMutation({
    onSuccess: o => {
      utils.cart.current.invalidate();
      utils.orders.invalidate();
      utils.dashboard.summary.invalidate();
      toast.success(`Pedido ${o.orderNumber} cerrado`);
      navigate(`/pedidos/${o.id}`);
    },
    onError: e => toast.error(e.message),
  });

  useEffect(() => {
    if (cart.data) setNotes(cart.data.notes ?? "");
  }, [cart.data?.id, cart.data?.notes]);

  const groups = useMemo(() => {
    const m = new Map<string, Item[]>();
    (cart.data?.items ?? []).forEach(i => {
      const k = i.system || "Sin sistema";
      m.set(k, [...(m.get(k) ?? []), i]);
    });
    return Array.from(m.entries());
  }, [cart.data?.items]);

  const totals = useMemo(() => {
    const items = cart.data?.items ?? [];
    const gross = items.reduce((s, i) => s + Number(i.unitPrice) * i.quantity, 0);
    const net = items.reduce((s, i) => s + effectivePrice(i.unitPrice, discount) * i.quantity, 0);
    return { gross, net, units: items.reduce((s, i) => s + i.quantity, 0), lines: items.length };
  }, [cart.data?.items, discount]);

  if (cart.isLoading || settings.isLoading) return <LoadingBlock />;
  if (cart.error) return <ErrorBlock message={cart.error.message} onRetry={() => cart.refetch()} />;
  const order = cart.data!;
  const s = settings.data!;

  const doPdf = async (mode: "preview" | "download") => {
    setBusy(mode);
    try {
      const opts = { showPrices: order.showPrices, applyDiscount: true, showImages: order.showImages };
      if (mode === "preview") await previewOrderPdf(order, s, opts);
      else {
        const n = await exportOrderPdf(order, s, opts);
        toast.success("PDF generado", { description: n });
      }
    } catch (e) {
      toast.error("No se pudo generar el PDF");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow={`Pedido ${order.orderNumber} · ${order.weekLabel}`}
        title="Pedido en curso"
        description="Ve acumulando todo lo que necesitas durante la semana. Al cerrarlo se genera la solicitud formal para tu proveedor."
        actions={
          order.items.length > 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="text-destructive hover:text-destructive">
                  <Trash2 className="mr-1.5 h-4 w-4" /> Vaciar
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>¿Vaciar el pedido en curso?</AlertDialogTitle>
                  <AlertDialogDescription>Se quitarán los {totals.lines} renglones cargados. Esta acción no se puede deshacer.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction className="bg-destructive hover:bg-destructive/90" onClick={() => clear.mutate({ orderId: order.id })}>
                    Vaciar pedido
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )
        }
      />

      {order.items.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title="Tu pedido de esta semana está vacío"
          description="Busca productos en el catálogo y agrégalos con la cantidad, la referencia del caso y notas. También puedes sugerir reposición desde el inventario."
          action={
            <div className="flex gap-2">
              <Button className="bg-navy hover:bg-navy-soft" onClick={() => navigate("/catalogo")}>
                Ir al catálogo
              </Button>
              <Button variant="outline" onClick={() => navigate("/inventario")}>
                Revisar inventario
              </Button>
            </div>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_340px] lg:items-start">
          <div className="flex flex-col gap-5">
            {groups.map(([system, items]) => (
              <section key={system} className="panel overflow-hidden">
                <div className="flex items-center justify-between border-b border-border bg-muted/40 px-5 py-2.5">
                  <div className="text-[12px] font-bold uppercase tracking-[0.1em] text-secondary-foreground">{system}</div>
                  <div className="num text-[12px] text-muted-foreground">
                    {items.reduce((s, i) => s + i.quantity, 0)} uds · {items.length} renglón{items.length > 1 ? "es" : ""}
                  </div>
                </div>
                <ul className="divide-y divide-border">
                  {items.map(it => (
                    <CartRow key={it.id} item={it} discount={discount} onRemove={() => removeItem.mutate({ id: it.id })} />
                  ))}
                </ul>
              </section>
            ))}
            <div className="panel p-5">
              <Label htmlFor="order-notes" className="eyebrow mb-2 block">Notas generales del pedido</Label>
              <Textarea id="order-notes"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                onBlur={() => notes !== (order.notes ?? "") && meta.mutate({ orderId: order.id, notes })}
                rows={3}
                placeholder="Condiciones de entrega, facturación, prioridad…"
                className="bg-white"
                maxLength={2000}
              />
            </div>
          </div>

          <aside className="panel sticky top-6 p-5">
            <div className="eyebrow text-steel">Previsualización</div>
            <h2 className="text-[17px] font-bold text-navy">Resumen del pedido</h2>
            <dl className="mt-4 space-y-2.5 text-[13px]">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Renglones</dt>
                <dd className="num font-semibold">{totals.lines}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Unidades</dt>
                <dd className="num font-semibold">{totals.units}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal (lista)</dt>
                <dd className="num font-semibold">{fmtMoney(totals.gross)}</dd>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-[#22643a]">
                  <dt>Descuento proveedor (−{discount}%)</dt>
                  <dd className="num font-semibold">−{fmtMoney(totals.gross - totals.net)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between border-t border-border pt-3">
                <dt className="font-bold text-navy">Total neto</dt>
                <dd className="num text-[22px] font-extrabold text-navy">{fmtMoney(totals.net)}</dd>
              </div>
            </dl>

            <div className="mt-5 flex items-start justify-between gap-3 rounded-lg bg-muted/60 p-3">
              <div>
                <div className="text-[13px] font-semibold text-navy">Mostrar precios en PDF</div>
                <div className="text-[11.5px] text-muted-foreground">{order.showPrices ? "El PDF incluirá precios y totales." : "Solo códigos, cantidades y referencias."}</div>
              </div>
              <Switch checked={order.showPrices} onCheckedChange={v => meta.mutate({ orderId: order.id, showPrices: v })} />
            </div>
            <div className="mt-2 flex items-start justify-between gap-3 rounded-lg bg-muted/60 p-3">
              <div>
                <div className="text-[13px] font-semibold text-navy">Incluir fotos en PDF</div>
                <div className="text-[11.5px] text-muted-foreground">{order.showImages ? "Cada renglón lleva la foto del producto." : "Solo texto: códigos, medidas y cantidades."}</div>
              </div>
              <Switch checked={order.showImages} onCheckedChange={v => meta.mutate({ orderId: order.id, showImages: v })} />
            </div>

            <div className="mt-5 grid gap-2">
              <Button className="h-11 gap-2 bg-navy hover:bg-navy-soft" disabled={busy !== null} onClick={() => doPdf("download")}>
                {busy === "download" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Descargar PDF
              </Button>
              <Button variant="outline" className="gap-2" disabled={busy !== null} onClick={() => doPdf("preview")}>
                <Eye className="h-4 w-4" /> Vista previa
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button className="mt-2 h-11 gap-2 bg-steel hover:bg-[#236e7b]">
                    Cerrar pedido de la semana
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Cerrar el pedido {order.orderNumber}</AlertDialogTitle>
                    <AlertDialogDescription>
                      Se guardará en el historial con {totals.lines} renglones y {totals.units} unidades ({fmtMoney(totals.net)}). Después podrás exportar el PDF, marcarlo como enviado y registrarlo como recibido para cargarlo al inventario.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Revisar de nuevo</AlertDialogCancel>
                    <AlertDialogAction className="bg-steel hover:bg-[#236e7b]" onClick={() => close.mutate({ orderId: order.id })}>
                      Cerrar pedido
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
