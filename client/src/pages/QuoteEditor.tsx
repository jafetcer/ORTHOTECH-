import { ErrorBlock, LoadingBlock, PageHeader } from "@/components/common";
import { addDaysDmy, isValidDmy, n, qMoney, todayDmy } from "@/components/quote";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useDebounced } from "@/hooks/useDebounce";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, Plus, Save, Search, Trash2, UserPlus, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

type Line = {
  key: string;
  productId: number | null;
  code: string;
  nameEs: string;
  nameEn: string;
  system: string;
  size: string;
  unit: string;
  imageKey: string;
  description: string | null;
  quantity: number;
  unitPrice: string; // texto para permitir edición libre
};

const emptyClient = { name: "", contactName: "", email: "", phone: "", address: "", city: "", rfc: "", notes: "" };

export default function QuoteEditor({ params }: { params?: { id?: string } }) {
  const id = params?.id ? Number(params.id) : null;
  const editing = !!id;
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const settings = trpc.settings.get.useQuery();
  const existing = trpc.quotes.get.useQuery({ id: id ?? 0 }, { enabled: editing });
  const nextNumber = trpc.quotes.nextNumber.useQuery(undefined, { enabled: !editing });

  const [clientId, setClientId] = useState<number | null>(null);
  const [clientQ, setClientQ] = useState("");
  const cq = useDebounced(clientQ, 250);
  const clients = trpc.clients.list.useQuery({ q: cq, pageSize: 50 }, { enabled: !clientId });
  const selectedClient = trpc.clients.get.useQuery({ id: clientId ?? 0 }, { enabled: !!clientId });

  const [quoteDate, setQuoteDate] = useState(todayDmy());
  const [validUntil, setValidUntil] = useState("");
  const [currency, setCurrency] = useState("MXN");
  const [taxPct, setTaxPct] = useState("16");
  const [depositPct, setDepositPct] = useState("50");
  const [requisition, setRequisition] = useState("");
  const [terms, setTerms] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [fx, setFx] = useState("1");
  const [ready, setReady] = useState(false);
  // ?cliente=ID (viene del detalle de cliente)
  useEffect(() => {
    if (editing) return;
    const c = new URLSearchParams(window.location.search).get("cliente");
    if (c && Number(c) > 0) setClientId(Number(c));
  }, [editing]);

  // prefill desde configuración
  useEffect(() => {
    const s = settings.data;
    if (!s || editing || ready) return;
    setCurrency(s.quoteCurrency || "MXN");
    setTaxPct(String(n(s.quoteTaxPct)));
    setFx(String(n(s.quoteUsdMxnRate) || 19.9));
    setDepositPct(String(n(s.quoteDepositPct)));
    setTerms(s.quoteTerms || "");
    setValidUntil(addDaysDmy(todayDmy(), Number(s.quoteValidityDays) || 15));
    setReady(true);
  }, [settings.data, editing, ready]);

  // prefill desde cotización existente
  useEffect(() => {
    const d = existing.data;
    if (!d || ready) return;
    setClientId(d.quote.clientId);
    setQuoteDate(d.quote.quoteDate);
    setValidUntil(d.quote.validUntil);
    setCurrency(d.quote.currency);
    setTaxPct(String(n(d.quote.taxPct)));
    setDepositPct(String(n(d.quote.depositPct)));
    setRequisition(d.quote.requisition);
    setTerms(d.quote.terms || "");
    setNotes(d.quote.notes || "");
    setLines(
      d.items.map(it => ({
        key: String(it.id),
        productId: it.productId,
        code: it.code,
        nameEs: it.nameEs,
        nameEn: it.nameEn,
        system: it.system,
        size: it.size,
        unit: it.unit,
        imageKey: it.imageKey,
        description: it.description ?? null,
        quantity: it.quantity,
        unitPrice: String(n(it.unitPrice)),
      }))
    );
    setReady(true);
  }, [existing.data, ready]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    for (const l of lines) {
      const sub = Math.round(Math.max(0, l.quantity) * Math.max(0, n(l.unitPrice)) * 100) / 100;
      const tx = Math.round(sub * Math.max(0, n(taxPct)) ) / 100;
      subtotal = Math.round((subtotal + sub) * 100) / 100;
      tax = Math.round((tax + tx) * 100) / 100;
    }
    const total = Math.round((subtotal + tax) * 100) / 100;
    return { subtotal, tax, total, deposit: Math.round(total * Math.max(0, Math.min(100, n(depositPct))) ) / 100 };
  }, [lines, taxPct, depositPct]);

  /* --- cliente --- */
  const [clientDialog, setClientDialog] = useState(false);
  const [nc, setNc] = useState(emptyClient);
  const createClient = trpc.clients.create.useMutation({
    onSuccess: c => {
      utils.clients.list.invalidate();
      setClientId(c.id);
      setClientDialog(false);
      setNc(emptyClient);
      toast.success(`Cliente ${c.name} creado (ID ${c.clientNumber})`);
    },
    onError: e => toast.error(e.message),
  });

  /* --- búsqueda de productos --- */
  const [prodQ, setProdQ] = useState("");
  const pq = useDebounced(prodQ, 250);
  const products = trpc.catalog.list.useQuery({ q: pq, pageSize: 10 }, { enabled: pq.trim().length > 0 });
  const [showResults, setShowResults] = useState(false);
  // Precio de lista del catálogo está en USD: en MXN se convierte con el tipo de cambio; en USD pasa tal cual.
  const factor = currency === "USD" ? 1 : Math.max(1, n(fx) || 1);

  const addProduct = (p: { id: number; code: string; nameEs: string; nameEn: string; system: string; size: string; unit: string; imageKey: string; priceList: string; description?: string | null }) => {
    const price = Math.round(n(p.priceList) * factor * 100) / 100;
    setLines(ls => [
      ...ls,
      { key: `n${Date.now()}${Math.random()}`, productId: p.id, code: p.code, nameEs: p.nameEs, nameEn: p.nameEn, system: p.system, size: p.size, unit: p.unit, imageKey: p.imageKey, description: p.description ?? null, quantity: 1, unitPrice: String(price) },
    ]);
    setProdQ("");
    setShowResults(false);
  };
  const addFree = () =>
    setLines(ls => [...ls, { key: `f${Date.now()}`, productId: null, code: "", nameEs: "", nameEn: "", system: "", size: "", unit: "pcs", imageKey: "", description: null, quantity: 1, unitPrice: "0" }]);
  const update = (key: string, patch: Partial<Line>) => setLines(ls => ls.map(l => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: string) => setLines(ls => ls.filter(l => l.key !== key));

  /* --- guardar --- */
  const create = trpc.quotes.create.useMutation({
    onSuccess: q => {
      utils.quotes.invalidate();
      toast.success(`Cotización #${q.quote.quoteNumber} guardada como borrador`);
      navigate(`/cotizaciones/${q.quote.id}`);
    },
    onError: e => toast.error(e.message),
  });
  const save = trpc.quotes.update.useMutation({
    onSuccess: () => {
      utils.quotes.invalidate();
      toast.success("Cotización actualizada");
      navigate(`/cotizaciones/${id}`);
    },
    onError: e => toast.error(e.message),
  });

  const submit = () => {
    if (!clientId) return toast.error("Selecciona o crea un cliente");
    if (!isValidDmy(quoteDate)) return toast.error("La fecha de cotización debe ser dd/mm/aaaa");
    if (validUntil && !isValidDmy(validUntil)) return toast.error("La fecha 'Válido hasta' debe ser dd/mm/aaaa");
    if (!lines.length) return toast.error("Agrega al menos un producto");
    if (lines.some(l => !l.nameEs.trim())) return toast.error("Hay una línea sin descripción");
    if (lines.some(l => n(l.unitPrice) < 0)) return toast.error("Hay una línea con precio inválido");
    const payload = {
      clientId,
      quoteDate,
      validUntil,
      currency,
      taxPct: n(taxPct),
      depositPct: n(depositPct),
      requisition,
      terms: terms.trim() ? terms : null,
      notes: notes.trim() ? notes : null,
      items: lines.map(l => ({
        productId: l.productId,
        code: l.code,
        nameEs: l.nameEs,
        nameEn: l.nameEn,
        system: l.system,
        size: l.size,
        unit: l.unit,
        imageKey: l.imageKey,
        description: l.description,
        quantity: Math.max(1, Math.round(l.quantity)),
        unitPrice: n(l.unitPrice),
      })),
    };
    if (editing) save.mutate({ id: id!, data: payload });
    else create.mutate(payload);
  };

  if (settings.isLoading || (editing && (existing.isLoading || !ready)) || (!editing && !ready)) return <LoadingBlock />;
  if (existing.error) return <ErrorBlock message={existing.error.message} onRetry={() => existing.refetch()} />;
  const locked = editing && existing.data ? existing.data.payments.length > 0 : false;

  return (
    <>
      <Link href={editing ? `/cotizaciones/${id}` : "/cotizaciones"} className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-navy">
        <ArrowLeft className="h-3.5 w-3.5" /> {editing ? `Cotización #${existing.data?.quote.quoteNumber}` : "Cotizaciones"}
      </Link>
      <PageHeader
        eyebrow={editing ? `Editar cotización #${existing.data?.quote.quoteNumber}` : `Nueva cotización · se asignará el número #${nextNumber.data ?? "—"}`}
        title={editing ? "Editar cotización" : "Nueva cotización"}
        description="Selecciona al cliente, agrega productos del catálogo y ajusta precios y cantidades. Los totales e impuestos se calculan solos."
        actions={
          <Button onClick={submit} disabled={create.isPending || save.isPending}>
            <Save className="mr-1.5 h-4 w-4" /> {editing ? "Guardar cambios" : "Guardar borrador"}
          </Button>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-5">
          {/* Cliente */}
          <section className="panel p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-navy">Cliente</h2>
              <Button variant="outline" size="sm" onClick={() => setClientDialog(true)}>
                <UserPlus className="mr-1.5 h-4 w-4" /> Nuevo cliente
              </Button>
            </div>
            {clientId && selectedClient.data ? (
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-muted/40 p-4">
                <div className="text-[13px]">
                  <div className="font-bold text-navy">
                    <span className="code mr-2 text-[11px] text-muted-foreground">ID {selectedClient.data.clientNumber}</span>
                    {selectedClient.data.name}
                  </div>
                  <div className="mt-1 grid gap-x-6 gap-y-0.5 text-muted-foreground sm:grid-cols-2">
                    <span>{selectedClient.data.email || "Sin email"}</span>
                    <span>{selectedClient.data.phone || "Sin teléfono"}</span>
                    <span>{selectedClient.data.address || "Sin dirección"}</span>
                    <span>{selectedClient.data.city || "Sin ciudad"}</span>
                  </div>
                </div>
                {!locked && (
                  <Button variant="ghost" size="sm" onClick={() => setClientId(null)} className="text-muted-foreground">
                    <X className="mr-1 h-4 w-4" /> Cambiar
                  </Button>
                )}
              </div>
            ) : (
              <div>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input autoFocus value={clientQ} onChange={e => setClientQ(e.target.value)} placeholder="Buscar cliente por nombre, email, ciudad o ID…" className="h-10 bg-white pl-9" />
                </div>
                <ul className="mt-2 max-h-60 divide-y divide-border overflow-auto rounded-lg border border-border bg-white">
                  {(clients.data?.items ?? []).map(c => (
                    <li key={c.id}>
                      <button onClick={() => setClientId(c.id)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[13px] hover:bg-[#fafbfc]">
                        <span>
                          <span className="code mr-2 text-[11px] text-muted-foreground">ID {c.clientNumber}</span>
                          <span className="font-semibold text-navy">{c.name}</span>
                          <span className="ml-2 text-muted-foreground">{c.city}</span>
                        </span>
                        <span className="num text-[12px] text-muted-foreground">Saldo {qMoney(c.balance)}</span>
                      </button>
                    </li>
                  ))}
                  {clients.data && clients.data.items.length === 0 && (
                    <li className="px-4 py-3 text-[12.5px] text-muted-foreground">No hay clientes. Usa "Nuevo cliente" para registrar el primero.</li>
                  )}
                </ul>
              </div>
            )}
          </section>

          {/* Renglones */}
          <section className="panel p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-navy">Productos</h2>
              <span className="text-[12px] text-muted-foreground">{lines.length} renglón{lines.length === 1 ? "" : "es"}</span>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={prodQ}
                  onChange={e => { setProdQ(e.target.value); setShowResults(true); }}
                  onFocus={() => setShowResults(true)}
                  onBlur={() => setTimeout(() => setShowResults(false), 150)}
                  placeholder="Buscar por código o nombre (p. ej. placa radio distal)…"
                  className="h-10 bg-white pl-9"
                />
                {showResults && prodQ.trim() && products.data && (
                  <ul className="absolute left-0 right-0 top-11 z-40 max-h-80 overflow-auto rounded-lg border border-border bg-white shadow-lg">
                    {products.data.items.map(p => (
                      <li key={p.id}>
                        <button onMouseDown={e => e.preventDefault()} onClick={() => addProduct(p)} className="flex w-full items-center justify-between gap-3 border-b border-border/60 px-4 py-2.5 text-left text-[13px] last:border-0 hover:bg-steel-soft">
                          <span className="min-w-0">
                            <span className="code mr-2 text-[11px] font-bold text-steel">{p.code}</span>
                            <span className="font-medium text-navy">{p.nameEs}{p.size ? ` · ${p.size}` : ""}</span>
                            <span className="ml-2 text-[11.5px] text-muted-foreground">{p.system}</span>
                          </span>
                          <span className="num shrink-0 text-[12px] text-muted-foreground">Lista: US${n(p.priceList).toFixed(2)}{currency !== "USD" ? ` ≈ $${(n(p.priceList) * factor).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MXN` : ""}</span>
                        </button>
                      </li>
                    ))}
                    {products.data.items.length === 0 && <li className="px-4 py-3 text-[12.5px] text-muted-foreground">Sin resultados</li>}
                  </ul>
                )}
              </div>
              <Button variant="outline" onClick={addFree}>
                <Plus className="mr-1.5 h-4 w-4" /> Línea libre
              </Button>
            </div>

            {lines.length > 0 ? (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-left text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                      <th className="py-2 pr-2">Código</th>
                      <th className="py-2 pr-2">Descripción</th>
                      <th className="w-20 py-2 pr-2 text-center">Cant.</th>
                      <th className="w-32 py-2 pr-2 text-right">Precio</th>
                      <th className="w-32 py-2 pr-2 text-right">Subtotal</th>
                      <th className="w-28 py-2 pr-2 text-right">Impuesto</th>
                      <th className="w-32 py-2 pr-2 text-right">Total</th>
                      <th className="w-8" />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map(l => {
                      const sub = Math.round(Math.max(0, l.quantity) * Math.max(0, n(l.unitPrice)) * 100) / 100;
                      const tx = Math.round(sub * Math.max(0, n(taxPct))) / 100;
                      return (
                        <tr key={l.key} className="border-b border-border/60 align-top">
                          <td className="py-2 pr-2"><Input value={l.code} onChange={e => update(l.key, { code: e.target.value })} className="code h-9 bg-white text-[12px]" /></td>
                          <td className="py-2 pr-2">
                            <Input value={l.nameEs} onChange={e => update(l.key, { nameEs: e.target.value })} className="h-9 bg-white" placeholder="Descripción" />
                            <Input value={l.size} onChange={e => update(l.key, { size: e.target.value })} className="mt-1 h-8 bg-white text-[12px]" placeholder="Talla / medida (opcional)" />
                          </td>
                          <td className="py-2 pr-2 text-center">
                            <Input type="number" min={1} value={l.quantity} onChange={e => update(l.key, { quantity: Math.max(1, Math.round(Number(e.target.value) || 1)) })} className="num h-9 bg-white text-center" />
                          </td>
                          <td className="py-2 pr-2 text-right">
                            <Input inputMode="decimal" value={l.unitPrice} onChange={e => update(l.key, { unitPrice: e.target.value.replace(/[^0-9.]/g, "") })} className="num h-9 bg-white text-right" />
                          </td>
                          <td className="num py-4 pr-2 text-right">{qMoney(sub, currency)}</td>
                          <td className="num py-4 pr-2 text-right">{qMoney(tx, currency)}</td>
                          <td className="num py-4 pr-2 text-right font-bold text-navy">{qMoney(sub + tx, currency)}</td>
                          <td className="py-2">
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={() => remove(l.key)} aria-label="Eliminar renglón">
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="mt-2 text-[11.5px] text-muted-foreground">
                  El precio de lista del catálogo está en USD. {currency === "MXN" ? `En cotizaciones MXN se convierte a pesos con el tipo de cambio ${factor.toFixed(2)} (editable abajo o en Configuración).` : "En cotizaciones USD se usa tal cual."} Ajusta el precio unitario si tu lista de venta difiere.
                </p>
              </div>
            ) : (
              <p className="mt-4 rounded-lg border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground">Busca un producto del catálogo o usa "Línea libre" para capturar un concepto manual.</p>
            )}
          </section>
        </div>

        {/* Columna derecha */}
        <div className="flex flex-col gap-5">
          <section className="panel p-5">
            <h2 className="mb-3 text-[15px] font-bold text-navy">Datos de la cotización</h2>
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="text-[11.5px]">Fecha (dd/mm/aaaa)</Label><Input value={quoteDate} onChange={e => setQuoteDate(e.target.value)} className="num mt-1 h-9 bg-white" /></div>
                <div><Label className="text-[11.5px]">Válido hasta</Label><Input value={validUntil} onChange={e => setValidUntil(e.target.value)} className="num mt-1 h-9 bg-white" placeholder="dd/mm/aaaa" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-[11.5px]">Moneda</Label>
                  <Select value={currency} onValueChange={setCurrency}>
                    <SelectTrigger className="mt-1 h-9 bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MXN">MXN — Peso</SelectItem>
                      <SelectItem value="USD">USD — Dólar</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div><Label className="text-[11.5px]">IVA %</Label><Input inputMode="decimal" value={taxPct} onChange={e => setTaxPct(e.target.value.replace(/[^0-9.]/g, ""))} className="num mt-1 h-9 bg-white" /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="text-[11.5px]">Pago inicial %</Label><Input inputMode="decimal" value={depositPct} onChange={e => setDepositPct(e.target.value.replace(/[^0-9.]/g, ""))} className="num mt-1 h-9 bg-white" /></div>
                <div><Label className="text-[11.5px]">Requi / requisición</Label><Input value={requisition} onChange={e => setRequisition(e.target.value)} className="mt-1 h-9 bg-white" placeholder="Opcional" /></div>
              </div>
              <div>
                <Label className="text-[11.5px]">Tipo de cambio USD → MXN para prellenar precios</Label>
                <Input inputMode="decimal" value={currency === "USD" ? "1" : fx} disabled={currency === "USD"} onChange={e => setFx(e.target.value.replace(/[^0-9.]/g, ""))} className="num mt-1 h-9 bg-white" />
                <p className="mt-1 text-[11px] text-muted-foreground">{currency === "USD" ? "En cotizaciones USD el precio de lista se usa tal cual." : "Precio en pesos = lista USD × tipo de cambio. Aplica solo a productos que agregues después; el valor por defecto viene de Configuración."}</p>
              </div>
            </div>
          </section>

          <section className="panel p-5">
            <h2 className="mb-3 text-[15px] font-bold text-navy">Resumen</h2>
            <dl className="space-y-2 text-[13px]">
              <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="num font-semibold">{qMoney(totals.subtotal, currency)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Impuesto ({n(taxPct)} %)</dt><dd className="num font-semibold">{qMoney(totals.tax, currency)}</dd></div>
              <div className="flex justify-between border-t border-border pt-2 text-[15px]"><dt className="font-bold text-navy">TOTAL</dt><dd className="num font-extrabold text-navy">{qMoney(totals.total, currency)}</dd></div>
              <div className="flex justify-between text-[12px] text-muted-foreground"><dt>Pago inicial ({n(depositPct)} %)</dt><dd className="num">{qMoney(totals.deposit, currency)}</dd></div>
            </dl>
          </section>

          <section className="panel p-5">
            <h2 className="mb-3 text-[15px] font-bold text-navy">Términos</h2>
            <Label className="text-[11.5px]">Términos y condiciones (una línea por término)</Label>
            <Textarea value={terms} onChange={e => setTerms(e.target.value)} rows={5} className="mt-1 bg-white text-[12.5px]" placeholder="Vacío = términos por defecto (50 % antes de la entrega, firmar y enviar…)" />
            <Label className="mt-3 block text-[11.5px]">Notas internas</Label>
            <Textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} className="mt-1 bg-white text-[12.5px]" placeholder="No aparecen en el PDF" />
          </section>

          <Button size="lg" onClick={submit} disabled={create.isPending || save.isPending} className="w-full">
            <Save className="mr-1.5 h-4 w-4" /> {editing ? "Guardar cambios" : "Guardar borrador"}
          </Button>
        </div>
      </div>

      <Dialog open={clientDialog} onOpenChange={setClientDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Nuevo cliente</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            {([
              ["name", "Nombre / razón social *"],
              ["contactName", "Contacto"],
              ["email", "Email"],
              ["phone", "Teléfono"],
              ["address", "Dirección"],
              ["city", "Ciudad"],
              ["rfc", "RFC (opcional)"],
            ] as const).map(([k, label]) => (
              <div key={k}>
                <Label className="text-[12px]">{label}</Label>
                <Input value={nc[k]} onChange={e => setNc({ ...nc, [k]: e.target.value })} className="mt-1 bg-white" />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClientDialog(false)}>Cancelar</Button>
            <Button disabled={!nc.name.trim() || createClient.isPending} onClick={() => createClient.mutate(nc)}>Crear cliente</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
