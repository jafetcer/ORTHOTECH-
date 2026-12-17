import { ErrorBlock, LoadingBlock, PageHeader, StatusBadge } from "@/components/common";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { effectivePrice, fmtDate, fmtMoney, unitLabel } from "@/lib/format";
import { exportOrderPdf, previewOrderPdf } from "@/lib/pdf";
import { trpc } from "@/lib/trpc";
import { ProductImage } from "@/components/ProductImage";
import { SetBadge, SetPiecesList } from "@/components/SetPieces";
import { ArrowLeft, CheckCheck, Copy, Download, Eye, Loader2, PackageCheck, Pencil, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

export default function OrderDetail({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const order = trpc.orders.get.useQuery({ id }, { enabled: Number.isFinite(id) });
  const settings = trpc.settings.get.useQuery();
  const [showPrices, setShowPrices] = useState(false);
  const [showImages, setShowImages] = useState(true);
  useEffect(() => {
    if (order.data) setShowImages(order.data.showImages);
  }, [order.data?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState<"preview" | "download" | null>(null);
  const discount = Number(settings.data?.discountPct ?? 0);

  const setStatus = trpc.orders.setStatus.useMutation({
    onSuccess: o => {
      utils.orders.invalidate();
      utils.cart.current.invalidate();
      utils.inventory.invalidate();
      utils.dashboard.summary.invalidate();
      toast.success(`Pedido ${o.orderNumber}: estado actualizado`);
    },
    onError: e => toast.error(e.message),
  });
  const duplicate = trpc.orders.duplicate.useMutation({
    onSuccess: o => {
      utils.cart.current.invalidate();
      utils.dashboard.summary.invalidate();
      toast.success(`Pedido duplicado en el pedido en curso ${o.orderNumber}`, { description: "Puedes ajustar cantidades ahí." });
      navigate("/pedido");
    },
    onError: e => toast.error(e.message),
  });

  const totals = useMemo(() => {
    const items = order.data?.items ?? [];
    const gross = items.reduce((s, i) => s + Number(i.unitPrice) * i.quantity, 0);
    const net = items.reduce((s, i) => s + effectivePrice(i.unitPrice, discount) * i.quantity, 0);
    return { gross, net, units: items.reduce((s, i) => s + i.quantity, 0) };
  }, [order.data?.items, discount]);

  if (!Number.isFinite(id)) return <ErrorBlock message="Pedido no válido" />;
  if (order.isLoading || settings.isLoading) return <LoadingBlock />;
  if (order.error) return <ErrorBlock message={order.error.message} onRetry={() => order.refetch()} />;
  const o = order.data!;
  const s = settings.data!;
  const isOpen = o.status === "abierto";

  const doPdf = async (mode: "preview" | "download") => {
    setBusy(mode);
    try {
      const opts = { showPrices, applyDiscount: true, showImages };
      if (mode === "preview") await previewOrderPdf(o, s, opts);
      else toast.success("PDF generado", { description: await exportOrderPdf(o, s, opts) });
    } catch {
      toast.error("No se pudo generar el PDF");
    } finally {
      setBusy(null);
    }
  };

  const groups = o.items.reduce<Record<string, typeof o.items>>((acc, it) => {
    const k = it.system || "Sin sistema";
    (acc[k] ??= []).push(it);
    return acc;
  }, {});

  return (
    <>
      <Link href="/pedidos" className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-navy">
        <ArrowLeft className="h-3.5 w-3.5" /> Historial de pedidos
      </Link>
      <PageHeader
        eyebrow={`${o.orderNumber} · ${o.weekLabel}`}
        title={isOpen ? "Pedido en curso" : `Pedido ${o.orderNumber}`}
        description={`Creado el ${fmtDate(o.createdAt)}${o.closedAt ? ` · Cerrado el ${fmtDate(o.closedAt)}` : ""}${o.receivedAt ? ` · Recibido el ${fmtDate(o.receivedAt)}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={o.status} className="mr-1" />
            {isOpen && (
              <Button variant="outline" onClick={() => navigate("/pedido")}>
                <Pencil className="mr-1.5 h-4 w-4" /> Editar pedido
              </Button>
            )}
            {!isOpen && (
              <Button variant="outline" disabled={duplicate.isPending} onClick={() => duplicate.mutate({ id: o.id })}>
                <Copy className="mr-1.5 h-4 w-4" /> Duplicar al pedido actual
              </Button>
            )}
            {o.status === "cerrado" && (
              <Button variant="outline" onClick={() => setStatus.mutate({ id: o.id, status: "enviado" })}>
                <Send className="mr-1.5 h-4 w-4" /> Marcar enviado
              </Button>
            )}
            {(o.status === "cerrado" || o.status === "enviado") && !o.receivedAt && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" className="border-[#bfe0c9] text-[#22643a] hover:bg-[#e5f2e8]">
                    <PackageCheck className="mr-1.5 h-4 w-4" /> Marcar recibido
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Cargar pedido al inventario</AlertDialogTitle>
                    <AlertDialogDescription>
                      Las cantidades de este pedido se sumarán al stock físico del almacén ({o.items.length} productos) y quedarán registradas como entradas en el historial de movimientos.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction className="bg-[#22643a] hover:bg-[#1b5030]" onClick={() => setStatus.mutate({ id: o.id, status: "recibido" })}>
                      Cargar al inventario
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
            {!isOpen && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" size="sm" className="text-muted-foreground">
                    Reabrir
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>¿Reabrir este pedido?</AlertDialogTitle>
                    <AlertDialogDescription>
                      El pedido volverá a ser el pedido en curso para editarlo. Solo es posible si no existe otro pedido en curso.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={() => setStatus.mutate({ id: o.id, status: "abierto" })}>Reabrir</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="flex flex-col gap-5">
          {Object.entries(groups).map(([system, items]) => (
            <section key={system} className="panel overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-muted/40 px-5 py-2.5">
                <div className="text-[12px] font-bold uppercase tracking-[0.1em] text-secondary-foreground">{system}</div>
                <div className="num text-[12px] text-muted-foreground">{items.reduce((s, i) => s + i.quantity, 0)} uds</div>
              </div>
              <table className="w-full text-[13px]">
                <tbody className="divide-y divide-border">
                  {items.map(it => (
                    <tr key={it.id}>
                      <td className="w-[64px] pl-5 pt-2">
                        <ProductImage imageKey={it.imageKey} name={it.nameEs} className="h-11 w-14" />
                      </td>
                      <td className="code py-3 pl-3 text-[11.5px] font-semibold text-steel">{it.code || "—"}</td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-navy">{it.nameEs}</span>
                          <SetBadge description={it.description} />
                        </div>
                        <div className="text-[12px] text-muted-foreground">
                          {[it.size, it.reference, it.notes].filter(Boolean).join(" · ") || "—"}
                        </div>
                        <SetPiecesList description={it.description} className="mt-2 max-w-[520px]" maxHeight={180} />
                      </td>
                      <td className="num whitespace-nowrap py-3 pr-3 text-center font-bold">
                        {it.quantity} <span className="text-[11px] font-normal text-muted-foreground">{unitLabel(it.unit)}</span>
                      </td>
                      <td className="num hidden whitespace-nowrap py-3 pr-5 text-right text-[12.5px] text-muted-foreground sm:table-cell">
                        {fmtMoney(effectivePrice(it.unitPrice, discount) * it.quantity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
          {o.notes && (
            <div className="panel p-5">
              <div className="eyebrow mb-1.5">Notas del pedido</div>
              <p className="whitespace-pre-line text-[13.5px] text-secondary-foreground">{o.notes}</p>
            </div>
          )}
        </div>

        <aside className="panel sticky top-6 p-5">
          <div className="eyebrow text-steel">Documento</div>
          <h2 className="text-[17px] font-bold text-navy">Exportar solicitud</h2>
          <dl className="mt-4 space-y-2.5 text-[13px]">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Renglones</dt>
              <dd className="num font-semibold">{o.items.length}</dd>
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
              <div className="text-[11.5px] text-muted-foreground">{showPrices ? "Con precios y totales." : "Solo códigos, cantidades y referencias."}</div>
            </div>
            <Switch checked={showPrices} onCheckedChange={setShowPrices} />
          </div>
          <div className="mt-2 flex items-start justify-between gap-3 rounded-lg bg-muted/60 p-3">
            <div>
              <div className="text-[13px] font-semibold text-navy">Incluir fotos en PDF</div>
              <div className="text-[11.5px] text-muted-foreground">{showImages ? "Cada renglón lleva la foto del producto." : "Solo texto: códigos, medidas y cantidades."}</div>
            </div>
            <Switch checked={showImages} onCheckedChange={setShowImages} />
          </div>
          <div className="mt-5 grid gap-2">
            <Button className="h-11 gap-2 bg-navy hover:bg-navy-soft" disabled={busy !== null} onClick={() => doPdf("download")}>
              {busy === "download" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Descargar PDF
            </Button>
            <Button variant="outline" className="gap-2" disabled={busy !== null} onClick={() => doPdf("preview")}>
              <Eye className="h-4 w-4" /> Vista previa
            </Button>
          </div>
          {o.receivedAt && (
            <div className="mt-4 flex items-center gap-2 rounded-lg bg-[#e5f2e8] p-3 text-[12px] text-[#22643a]">
              <CheckCheck className="h-4 w-4" /> Este pedido ya fue cargado al inventario.
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
