import { ErrorBlock, LoadingBlock, PageHeader } from "@/components/common";
import { n, PaymentBadge, qMoney, QuoteStatusBadge, todayDmy } from "@/components/quote";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildQuotePdf } from "@/lib/quotePdf";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ArrowLeft, Ban, CheckCircle2, Copy, Download, Loader2, Pencil, Plus, Send, Trash2, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

const METHODS = [
  { v: "transferencia", l: "Transferencia" },
  { v: "efectivo", l: "Efectivo" },
  { v: "cheque", l: "Cheque" },
  { v: "tarjeta", l: "Tarjeta" },
  { v: "deposito", l: "Depósito" },
];

export default function QuoteDetail({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const q = trpc.quotes.get.useQuery({ id }, { enabled: Number.isFinite(id) });
  const [busy, setBusy] = useState(false);
  const [pay, setPay] = useState({ paymentDate: todayDmy(), amount: "", method: "transferencia", reference: "", notes: "" });
  const [showPay, setShowPay] = useState(false);

  const invalidate = () => {
    utils.quotes.invalidate();
    utils.clients.invalidate();
  };
  const setStatus = trpc.quotes.setStatus.useMutation({
    onSuccess: (_r, v) => {
      invalidate();
      toast.success(`Cotización marcada como ${v.status}`);
    },
    onError: e => toast.error(e.message),
  });
  const addPayment = trpc.quotes.addPayment.useMutation({
    onSuccess: () => {
      invalidate();
      setPay({ paymentDate: todayDmy(), amount: "", method: "transferencia", reference: "", notes: "" });
      setShowPay(false);
      toast.success("Pago registrado");
    },
    onError: e => toast.error(e.message),
  });
  const deletePayment = trpc.quotes.deletePayment.useMutation({ onSuccess: () => { invalidate(); toast.success("Pago eliminado"); }, onError: e => toast.error(e.message) });
  const duplicate = trpc.quotes.duplicate.useMutation({ onSuccess: r => { invalidate(); toast.success(`Duplicada como #${r.quote.quoteNumber}`); navigate(`/cotizaciones/${r.quote.id}`); }, onError: e => toast.error(e.message) });
  const remove = trpc.quotes.delete.useMutation({ onSuccess: () => { invalidate(); toast.success("Cotización eliminada"); navigate("/cotizaciones"); }, onError: e => toast.error(e.message) });

  const pdf = async () => {
    setBusy(true);
    try {
      const data = await utils.quotes.pdfData.fetch({ id });
      await buildQuotePdf(data as never);
    } catch {
      toast.error("No se pudo generar el PDF");
    } finally {
      setBusy(false);
    }
  };

  if (!Number.isFinite(id)) return <ErrorBlock message="Cotización no válida" />;
  if (q.isLoading) return <LoadingBlock />;
  if (!q.error && !q.data) return <ErrorBlock message="Cotización no encontrada." />;
  if (q.error) return <ErrorBlock message={q.error.message} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const qq = d.quote;
  const st = qq.status;
  const cur = qq.currency;
  const paidPct = d.total > 0 ? Math.min(100, (d.paid / d.total) * 100) : 0;
  const steps = [
    { key: "creada", label: "Creada", done: true },
    { key: "enviada", label: "Enviada", done: ["enviada", "autorizada"].includes(st) },
    { key: "autorizada", label: "Autorizada", done: st === "autorizada" },
    { key: "pagada", label: "Pagada", done: st === "autorizada" && d.paymentStatus === "pagada" },
  ];
  const terminal = st === "rechazada" || st === "cancelada";

  return (
    <>
      <Link href="/cotizaciones" className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-navy">
        <ArrowLeft className="h-3.5 w-3.5" /> Cotizaciones
      </Link>
      <PageHeader
        eyebrow={`Cotización #${qq.quoteNumber} · ${qq.quoteDate}`}
        title={d.client?.name ?? "Cotización"}
        description={`${d.client ? `Cliente ID ${d.client.clientNumber} · ` : ""}Válido hasta ${qq.validUntil || "—"}${qq.requisition ? ` · Requi: ${qq.requisition}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <QuoteStatusBadge status={st} />
            {st === "autorizada" && <PaymentBadge status={d.paymentStatus} paid={d.paid} />}
            {!terminal && (
              <Button variant="outline" onClick={() => navigate(`/cotizaciones/${id}/editar`)}>
                <Pencil className="mr-1.5 h-4 w-4" /> Editar
              </Button>
            )}
            <Button variant="outline" disabled={duplicate.isPending} onClick={() => duplicate.mutate({ id })}>
              <Copy className="mr-1.5 h-4 w-4" /> Duplicar
            </Button>
            <Button onClick={pdf} disabled={busy}>
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />} PDF
            </Button>
          </div>
        }
      />

      {/* Seguimiento */}
      <section className="panel mb-5 p-5">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 items-center gap-1 sm:gap-3">
            {steps.map((s, i) => (
              <div key={s.key} className="flex flex-1 items-center gap-1 sm:gap-3">
                <div className="flex flex-col items-center gap-1.5">
                  <div className={cn("flex h-8 w-8 items-center justify-center rounded-full border-2 text-[12px] font-bold", s.done ? "border-steel bg-steel text-white" : "border-border bg-white text-muted-foreground")}>
                    {s.done ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
                  </div>
                  <span className={cn("text-[11px] font-semibold", s.done ? "text-navy" : "text-muted-foreground")}>{s.label}</span>
                </div>
                {i < steps.length - 1 && <div className={cn("mb-4 h-0.5 flex-1 rounded", steps[i + 1].done ? "bg-steel" : "bg-border")} />}
              </div>
            ))}
          </div>
          {terminal && (
            <div className={cn("rounded-lg border px-4 py-2 text-[12.5px] font-semibold", st === "rechazada" ? "border-[#f0c2bc] bg-[#fbeae8] text-[#9b2c1f]" : "border-border bg-muted text-muted-foreground")}>
              Esta cotización fue {st}. Puedes reenviarla desde el botón "Reabrir".
            </div>
          )}
        </div>
        <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
          {st === "borrador" && (
            <Button variant="outline" onClick={() => setStatus.mutate({ id, status: "enviada" })} disabled={setStatus.isPending}>
              <Send className="mr-1.5 h-4 w-4" /> Marcar enviada
            </Button>
          )}
          {(st === "borrador" || st === "enviada" || st === "rechazada") && (
            <Button className="bg-[#22643a] hover:bg-[#1b5230]" onClick={() => setStatus.mutate({ id, status: "autorizada" })} disabled={setStatus.isPending}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" /> Autorizar
            </Button>
          )}
          {(st === "borrador" || st === "enviada") && (
            <Button variant="outline" className="border-[#f0c2bc] text-[#9b2c1f] hover:bg-[#fbeae8]" onClick={() => setStatus.mutate({ id, status: "rechazada" })} disabled={setStatus.isPending}>
              <XCircle className="mr-1.5 h-4 w-4" /> Rechazada
            </Button>
          )}
          {terminal && (
            <Button variant="outline" onClick={() => setStatus.mutate({ id, status: st === "rechazada" ? "enviada" : "borrador" })} disabled={setStatus.isPending}>
              Reabrir
            </Button>
          )}
          {st === "autorizada" && d.payments.length === 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="text-muted-foreground"><Ban className="mr-1.5 h-4 w-4" /> Cancelar cotización</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>¿Cancelar la cotización #{qq.quoteNumber}?</AlertDialogTitle>
                  <AlertDialogDescription>Se conserva en el histórico como cancelada y deja de contar en el saldo del cliente.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Volver</AlertDialogCancel>
                  <AlertDialogAction onClick={() => setStatus.mutate({ id, status: "cancelada" })}>Cancelar cotización</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
          {st === "borrador" && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" aria-label="Eliminar cotización" className="ml-auto text-muted-foreground hover:text-destructive"><Trash2 className="mr-1.5 h-4 w-4" /> Eliminar</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>¿Eliminar la cotización #{qq.quoteNumber}?</AlertDialogTitle>
                  <AlertDialogDescription>Es un borrador y aún no se ha enviado: se eliminará definitivamente.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Volver</AlertDialogCancel>
                  <AlertDialogAction onClick={() => remove.mutate({ id })}>Eliminar</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-5">
          {/* Renglones */}
          <section className="panel overflow-hidden">
            <div className="border-b border-border px-5 py-3 text-[15px] font-bold text-navy">Productos</div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-[13px]">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    <th className="px-5 py-2">Código</th>
                    <th className="py-2">Descripción</th>
                    <th className="py-2 text-center">Cant.</th>
                    <th className="py-2 pr-2 text-right">Precio</th>
                    <th className="py-2 pr-2 text-right">Subtotal</th>
                    <th className="py-2 pr-2 text-right">Impuesto</th>
                    <th className="px-5 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {d.items.map(it => (
                    <tr key={it.id}>
                      <td className="code px-5 py-2.5 font-bold text-steel">{it.code || "—"}</td>
                      <td className="py-2.5 pr-2">
                        <div className="font-medium text-navy">{it.nameEs}</div>
                        {it.size && <div className="text-[11.5px] text-muted-foreground">{it.size}</div>}
                      </td>
                      <td className="num py-2.5 text-center">{it.quantity}</td>
                      <td className="num py-2.5 pr-2 text-right">{qMoney(it.unitPrice, cur)}</td>
                      <td className="num py-2.5 pr-2 text-right">{qMoney(it.lineSubtotal, cur)}</td>
                      <td className="num py-2.5 pr-2 text-right">{qMoney(it.lineTax, cur)}</td>
                      <td className="num px-5 py-2.5 text-right font-bold text-navy">{qMoney(it.lineTotal, cur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Pagos */}
          <section className="panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <div className="text-[15px] font-bold text-navy">Pagos</div>
              {st === "autorizada" && d.balance > 0 && (
                <Button size="sm" onClick={() => { setPay(p => ({ ...p, amount: String(d.balance) })); setShowPay(true); }}>
                  <Plus className="mr-1.5 h-4 w-4" /> Registrar pago
                </Button>
              )}
            </div>
            {st === "autorizada" && d.balance > 0 && (
              <div className="border-b border-border bg-muted/40 px-5 py-3 text-[12.5px] text-muted-foreground">
                Pago inicial sugerido ({n(qq.depositPct)} %): <b className="num text-navy">{qMoney(d.deposit, cur)}</b>
                {d.paid > 0 && <> · Anticipos recibidos: <b className="num text-navy">{qMoney(d.paid, cur)}</b></>}
              </div>
            )}
            {showPay && (
              <div className="grid gap-3 border-b border-border bg-white p-5 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
                <div><Label className="text-[11.5px]">Fecha</Label><Input value={pay.paymentDate} onChange={e => setPay({ ...pay, paymentDate: e.target.value })} className="num mt-1 h-9 bg-white" placeholder="dd/mm/aaaa" /></div>
                <div><Label className="text-[11.5px]">Monto</Label><Input inputMode="decimal" value={pay.amount} onChange={e => setPay({ ...pay, amount: e.target.value.replace(/[^0-9.]/g, "") })} className="num mt-1 h-9 bg-white" /></div>
                <div>
                  <Label className="text-[11.5px]">Método</Label>
                  <Select value={pay.method} onValueChange={v => setPay({ ...pay, method: v })}>
                    <SelectTrigger className="mt-1 h-9 bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent>{METHODS.map(m => <SelectItem key={m.v} value={m.v}>{m.l}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label className="text-[11.5px]">Referencia</Label><Input value={pay.reference} onChange={e => setPay({ ...pay, reference: e.target.value })} className="mt-1 h-9 bg-white" placeholder="SPEI, folio…" /></div>
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={() => setShowPay(false)}>Cancelar</Button>
                  <Button
                    className="flex-1"
                    disabled={addPayment.isPending || !n(pay.amount)}
                    onClick={() => addPayment.mutate({ quoteId: id, paymentDate: pay.paymentDate, amount: n(pay.amount), method: pay.method, reference: pay.reference, notes: pay.notes })}
                  >
                    Guardar
                  </Button>
                </div>
              </div>
            )}
            {d.payments.length === 0 ? (
              <p className="px-5 py-6 text-center text-[13px] text-muted-foreground">
                {st === "autorizada" ? "Aún no se registran pagos." : "Los pagos se registran cuando la cotización está autorizada."}
              </p>
            ) : (
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-border text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    <th className="px-5 py-2">Fecha</th><th className="py-2">Método</th><th className="py-2">Referencia</th><th className="py-2 pr-2 text-right">Monto</th><th className="w-12" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {d.payments.map(p => (
                    <tr key={p.id}>
                      <td className="num px-5 py-2.5">{p.paymentDate}</td>
                      <td className="py-2.5 capitalize">{METHODS.find(m => m.v === p.method)?.l ?? p.method}</td>
                      <td className="py-2.5 text-muted-foreground">{p.reference || "—"}</td>
                      <td className="num py-2.5 pr-2 text-right font-bold text-navy">{qMoney(p.amount, cur)}</td>
                      <td className="py-1.5">
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" aria-label="Eliminar pago"><Trash2 className="h-4 w-4" /></Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>¿Eliminar este pago?</AlertDialogTitle>
                              <AlertDialogDescription>Se restará {qMoney(p.amount, cur)} del cobrado y se recalculará el saldo.</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Volver</AlertDialogCancel>
                              <AlertDialogAction onClick={() => deletePayment.mutate({ id: p.id })}>Eliminar</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {qq.notes && <section className="panel p-5"><div className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">Notas internas</div><p className="mt-1 whitespace-pre-wrap text-[13px]">{qq.notes}</p></section>}
        </div>

        {/* Columna derecha */}
        <div className="flex flex-col gap-5">
          <section className="panel p-5">
            <div className="mb-3 text-[15px] font-bold text-navy">Resumen</div>
            <dl className="space-y-2 text-[13px]">
              <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="num font-semibold">{qMoney(qq.subtotal, cur)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Impuesto ({n(qq.taxPct)} %)</dt><dd className="num font-semibold">{qMoney(qq.taxAmount, cur)}</dd></div>
              <div className="flex justify-between border-t border-border pt-2 text-[16px]"><dt className="font-bold text-navy">TOTAL</dt><dd className="num font-extrabold text-navy">{qMoney(d.total, cur)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Pago inicial ({n(qq.depositPct)} %)</dt><dd className="num">{qMoney(d.deposit, cur)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Pagado</dt><dd className="num font-semibold text-[#1b5f6b]">{qMoney(d.paid, cur)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Saldo</dt><dd className="num font-bold text-navy">{qMoney(d.balance, cur)}</dd></div>
            </dl>
            {st === "autorizada" && (
              <div className="mt-4">
                <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-steel transition-all" style={{ width: `${paidPct}%` }} /></div>
                <div className="num mt-1 text-right text-[11px] text-muted-foreground">{paidPct.toFixed(0)} % cobrado</div>
              </div>
            )}
          </section>
          {d.client && (
            <section className="panel p-5 text-[13px]">
              <div className="mb-2 text-[15px] font-bold text-navy">Cliente</div>
              <div className="font-semibold">{d.client.name}</div>
              <div className="mt-1 grid gap-0.5 text-muted-foreground">
                <span>{d.client.email || "Sin email"}</span>
                <span>{d.client.phone || "Sin teléfono"}</span>
                <span>{d.client.address || "Sin dirección"}</span>
                <span>{d.client.city || "Sin ciudad"}</span>
              </div>
              <Link href={`/clientes/${d.client.id}`} className="mt-3 inline-block text-[12.5px] font-semibold text-steel hover:underline">Ver estado de cuenta →</Link>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
