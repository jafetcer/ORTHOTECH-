import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Pagination, StatCard } from "@/components/common";
import { PaymentBadge, qMoney, QuoteStatusBadge } from "@/components/quote";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDebounced } from "@/hooks/useDebounce";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { FileText, Plus, Search } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "wouter";

const FILTERS = [
  { key: "all", label: "Todas" },
  { key: "abiertas", label: "Por autorizar" },
  { key: "autorizada", label: "Autorizadas" },
  { key: "rechazada", label: "Rechazadas" },
  { key: "cancelada", label: "Canceladas" },
];

export default function Quotes() {
  const [, navigate] = useLocation();
  const [status, setStatus] = useState("all");
  const [pay, setPay] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const list = trpc.quotes.list.useQuery({ status: pay !== "all" ? `pago:${pay}` : status === "all" ? undefined : status, q: dq, page, pageSize: 20 });
  const s = list.data?.summary;

  return (
    <>
      <PageHeader
        eyebrow="Cotizaciones"
        title="Cotizaciones"
        description="Genera cotizaciones desde el catálogo, da seguimiento a autorización y pagos, y emite el estado de cuenta del cliente."
        actions={
          <Button onClick={() => navigate("/cotizaciones/nueva")}>
            <Plus className="mr-1.5 h-4 w-4" /> Nueva cotización
          </Button>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Autorizado" value={qMoney(s?.quoted ?? 0)} hint="Cotizaciones autorizadas" tone="navy" />
        <StatCard label="Pagado" value={qMoney(s?.paid ?? 0)} hint="Cobrado (incluye parciales)" tone="steel" />
        <StatCard label="Saldo por cobrar" value={qMoney(s?.balance ?? 0)} hint="Pendiente de autorizadas" tone="amber" />
        <StatCard label="Por autorizar" value={s?.openCount ?? 0} hint={`Borradores y enviadas · ${s?.authorizedCount ?? 0} autorizadas`} />
      </div>

      <div className="panel mb-5 flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(t => (
            <button
              key={t.key}
              onClick={() => {
                setStatus(t.key);
                setPay("all");
                setPage(1);
              }}
              className={cn(
                "rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors",
                status === t.key && pay === "all" ? "border-navy bg-navy text-white" : "border-border bg-white text-secondary-foreground hover:border-steel hover:text-steel"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={pay} onValueChange={v => { setPay(v); setPage(1); }}>
            <SelectTrigger className="h-9 w-full bg-white sm:w-44">
              <SelectValue placeholder="Estado de cobro" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Cobro: todos</SelectItem>
              <SelectItem value="sin_pago">Sin pago</SelectItem>
              <SelectItem value="parcial">Pago parcial</SelectItem>
              <SelectItem value="pagada">Pagada</SelectItem>
            </SelectContent>
          </Select>
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={e => { setQ(e.target.value); setPage(1); }} placeholder="Buscar número, cliente, requi…" className="h-9 bg-white pl-9" />
          </div>
        </div>
      </div>

      {list.isLoading ? (
        <LoadingBlock />
      ) : list.error ? (
        <ErrorBlock message={list.error.message} onRetry={() => list.refetch()} />
      ) : !list.data || list.data.items.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="Sin cotizaciones en este filtro"
          description="Crea la primera cotización: agrega productos del catálogo, define el cliente y registra su seguimiento."
        />
      ) : (
        <div className="panel overflow-hidden">
          <div className="hidden grid-cols-[80px_100px_1fr_120px_130px_120px_120px_110px] gap-3 border-b border-border bg-muted/50 px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground md:grid">
            <div>No.</div>
            <div>Fecha</div>
            <div>Cliente</div>
            <div>Estado</div>
            <div className="text-right">Total</div>
            <div className="text-right">Pagado</div>
            <div className="text-right">Saldo</div>
            <div>Cobro</div>
          </div>
          <ul className="divide-y divide-border">
            {list.data.items.map(qt => (
              <li key={qt.id}>
                <button
                  onClick={() => navigate(`/cotizaciones/${qt.id}`)}
                  className="grid w-full grid-cols-2 gap-x-4 gap-y-1.5 px-5 py-3.5 text-left transition-colors hover:bg-[#fafbfc] md:grid-cols-[80px_100px_1fr_120px_130px_120px_120px_110px] md:items-center"
                >
                  <div className="num text-[13px] font-bold text-navy">#{qt.quoteNumber}</div>
                  <div className="num text-[12.5px] text-muted-foreground">{qt.quoteDate}</div>
                  <div className="truncate text-[13px] text-secondary-foreground">
                    <span className="code mr-1.5 text-[11px] text-muted-foreground">ID {qt.clientNumber}</span>
                    {qt.clientName || "—"}
                  </div>
                  <div><QuoteStatusBadge status={qt.status} /></div>
                  <div className="num text-[13px] font-bold text-navy md:text-right">{qMoney(qt.total, qt.currency)}</div>
                  <div className="num text-[13px] md:text-right">{qMoney(qt.paid, qt.currency)}</div>
                  <div className="num text-[13px] md:text-right">{qMoney(qt.balance, qt.currency)}</div>
                  <div><PaymentBadge status={qt.paymentStatus} paid={qt.paid} /></div>
                </button>
              </li>
            ))}
          </ul>
          <div className="px-5 pb-4">
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
          </div>
        </div>
      )}
      <p className="mt-3 text-[11.5px] text-muted-foreground">
        <Link href="/clientes" className="font-semibold text-steel hover:underline">Clientes y estado de cuenta →</Link>
      </p>
    </>
  );
}
