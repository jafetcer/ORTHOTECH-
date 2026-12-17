import { ErrorBlock, LoadingBlock, PageHeader, StatCard } from "@/components/common";
import { PaymentBadge, qMoney, QuoteStatusBadge } from "@/components/quote";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildStatementPdf } from "@/lib/quotePdf";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, Download, FileText, Loader2, Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

const FIELDS = [
  ["name", "Nombre / razón social"],
  ["contactName", "Contacto"],
  ["email", "Email"],
  ["phone", "Teléfono"],
  ["address", "Dirección"],
  ["city", "Ciudad"],
  ["rfc", "RFC"],
] as const;

export default function ClientDetail({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const st = trpc.clients.statement.useQuery({ clientId: id }, { enabled: Number.isFinite(id) });
  const settings = trpc.settings.get.useQuery();
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<null | Record<string, string>>(null);
  const update = trpc.clients.update.useMutation({
    onSuccess: () => { utils.clients.invalidate(); setEdit(null); toast.success("Cliente actualizado"); },
    onError: e => toast.error(e.message),
  });

  if (!Number.isFinite(id)) return <ErrorBlock message="Cliente no válido" />;
  if (st.isLoading || settings.isLoading) return <LoadingBlock />;
  if (st.error) return <ErrorBlock message={st.error.message} onRetry={() => st.refetch()} />;
  const d = st.data!;
  const s = settings.data!;
  const t = d.totals;
  const cur = d.quotes[0]?.currency ?? s.quoteCurrency ?? "MXN";

  const pdf = async () => {
    setBusy(true);
    try {
      await buildStatementPdf(
        d as never,
        {
          companyName: s.companyName,
          address: s.address,
          city: "Mérida",
          phone: s.phone,
          email: s.quoteEmail || s.email,
          website: s.website,
          salesAdvisor: s.salesAdvisor,
          logoDataUrl: s.logoDataUrl,
        },
        cur
      );
    } catch {
      toast.error("No se pudo generar el PDF");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Link href="/clientes" className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-navy">
        <ArrowLeft className="h-3.5 w-3.5" /> Clientes
      </Link>
      <PageHeader
        eyebrow={`Cliente ID ${d.client.clientNumber}`}
        title={d.client.name}
        description={[d.client.contactName, d.client.email, d.client.phone, d.client.city].filter(Boolean).join(" · ")}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setEdit(Object.fromEntries(FIELDS.map(([k]) => [k, String((d.client as Record<string, unknown>)[k] ?? "")])))}>
              <Pencil className="mr-1.5 h-4 w-4" /> Editar datos
            </Button>
            <Button onClick={pdf} disabled={busy}>
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />} Estado de cuenta PDF
            </Button>
          </div>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Autorizado" value={qMoney(t.quoted, cur)} hint={t.authorizedCount === 1 ? "1 cotización autorizada" : `${t.authorizedCount} cotizaciones autorizadas`} tone="navy" />
        <StatCard label="Pagado" value={qMoney(t.paid, cur)} hint={t.paidCount === 1 ? "1 liquidada" : `${t.paidCount} liquidadas`} tone="steel" />
        <StatCard label="Saldo por cobrar" value={qMoney(t.balance, cur)} hint="Pendiente de pago" tone="amber" />
        <StatCard label="Por autorizar" value={qMoney(t.pendingAuthorization, cur)} hint={t.openCount === 1 ? "1 borrador / enviada" : `${t.openCount} borradores / enviadas`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
        <section className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <div className="text-[15px] font-bold text-navy">Cotizaciones del cliente</div>
            <Button size="sm" onClick={() => navigate(`/cotizaciones/nueva?cliente=${id}`)}>
              <FileText className="mr-1.5 h-4 w-4" /> Cotizar
            </Button>
          </div>
          {d.quotes.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">Este cliente aún no tiene cotizaciones.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-[13px]">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    <th className="px-5 py-2">No.</th><th className="py-2">Fecha</th><th className="py-2">Estado</th>
                    <th className="py-2 pr-2 text-right">Total</th><th className="py-2 pr-2 text-right">Pagado</th><th className="py-2 pr-2 text-right">Saldo</th><th className="px-5 py-2">Cobro</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {[...d.quotes].reverse().map(r => (
                    <tr key={r.id} className="cursor-pointer hover:bg-[#fafbfc]" onClick={() => navigate(`/cotizaciones/${r.id}`)}>
                      <td className="code px-5 py-2.5 font-bold text-navy">#{r.quoteNumber}</td>
                      <td className="num py-2.5">{r.quoteDate}</td>
                      <td className="py-2.5"><QuoteStatusBadge status={r.status} /></td>
                      <td className="num py-2.5 pr-2 text-right">{qMoney(r.total, r.currency)}</td>
                      <td className="num py-2.5 pr-2 text-right">{qMoney(r.paid, r.currency)}</td>
                      <td className="num py-2.5 pr-2 text-right font-bold text-navy">{qMoney(r.balance, r.currency)}</td>
                      <td className="px-5 py-2.5">{r.status === "autorizada" ? <PaymentBadge status={r.paymentStatus} paid={r.paid} /> : <span className="text-[11.5px] text-muted-foreground">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel overflow-hidden self-start">
          <div className="border-b border-border px-5 py-3 text-[15px] font-bold text-navy">Pagos recibidos</div>
          {d.payments.length === 0 ? (
            <p className="px-5 py-6 text-center text-[13px] text-muted-foreground">Sin pagos registrados.</p>
          ) : (
            <ul className="divide-y divide-border text-[13px]">
              {d.payments.map(p => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                  <div>
                    <div className="num font-semibold text-navy">{qMoney(p.amount, cur)}</div>
                    <div className="num text-[11.5px] text-muted-foreground">{p.paymentDate} · {p.method} · #{p.quoteNumber ?? "—"}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-border bg-muted/40 px-5 py-3 text-[12.5px]">
            <div className="flex justify-between"><span className="text-muted-foreground">Rechazadas</span><span className="num">{qMoney(t.rejected, cur)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Canceladas</span><span className="num">{qMoney(t.cancelled, cur)}</span></div>
          </div>
        </section>
      </div>

      <Dialog open={!!edit} onOpenChange={o => !o && setEdit(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Editar cliente</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            {FIELDS.map(([k, label]) => (
              <div key={k}>
                <Label className="text-[12px]">{label}</Label>
                <Input value={edit?.[k] ?? ""} onChange={e => setEdit({ ...(edit ?? {}), [k]: e.target.value })} className="mt-1 bg-white" />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
            <Button disabled={!edit?.name?.trim() || update.isPending} onClick={() => update.mutate({ id, ...edit } as never)}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
