import { EmptyState, ErrorBlock, LoadingBlock, PageHeader, Pagination, StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDebounced } from "@/hooks/useDebounce";
import { fmtDate, fmtMoney } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { PackageSearch, Search } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "wouter";

const TABS = [
  { key: "all", label: "Todos" },
  { key: "abierto", label: "En curso" },
  { key: "cerrado", label: "Cerrados" },
  { key: "enviado", label: "Enviados" },
  { key: "recibido", label: "Recibidos" },
];

export default function Orders() {
  const [, navigate] = useLocation();
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const settings = trpc.settings.get.useQuery();
  const discount = Number(settings.data?.discountPct ?? 0);
  const list = trpc.orders.list.useQuery({ status, q: dq, page, pageSize: 20 });

  return (
    <>
      <PageHeader
        eyebrow="Control semanal"
        title="Historial de pedidos"
        description="Consulta, duplica o exporta pedidos anteriores. Al marcar un pedido como recibido, sus cantidades se cargan automáticamente al inventario."
      />
      <div className="panel mb-5 flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {TABS.map(t => (
            <button
              key={t.key}
              onClick={() => {
                setStatus(t.key);
                setPage(1);
              }}
              className={cn(
                "rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors",
                status === t.key ? "border-navy bg-navy text-white" : "border-border bg-white text-secondary-foreground hover:border-steel hover:text-steel"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={e => { setQ(e.target.value); setPage(1); }} placeholder="Buscar por número OT-…" className="h-9 bg-white pl-9" />
        </div>
      </div>

      {list.isLoading ? (
        <LoadingBlock />
      ) : list.error ? (
        <ErrorBlock message={list.error.message} onRetry={() => list.refetch()} />
      ) : !list.data || list.data.items.length === 0 ? (
        <EmptyState icon={<PackageSearch className="h-5 w-5" />} title="Sin pedidos en este filtro" description="Los pedidos cerrados aparecen aquí con su número y estado." />
      ) : (
        <div className="panel overflow-hidden">
          <div className="hidden grid-cols-[130px_1fr_90px_90px_130px_130px_80px] gap-4 border-b border-border bg-muted/50 px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground md:grid">
            <div>Número</div>
            <div>Semana</div>
            <div className="text-right">Renglones</div>
            <div className="text-right">Unidades</div>
            <div className="text-right">Total neto</div>
            <div>Fecha</div>
            <div>Estado</div>
          </div>
          <ul className="divide-y divide-border">
            {list.data.items.map(o => (
              <li key={o.id}>
                <button
                  onClick={() => navigate(`/pedidos/${o.id}`)}
                  className="grid w-full grid-cols-2 gap-x-4 gap-y-1.5 px-5 py-3.5 text-left transition-colors hover:bg-[#fafbfc] md:grid-cols-[130px_1fr_90px_90px_130px_130px_80px] md:items-center"
                >
                  <div className="code text-[13px] font-bold text-navy">{o.orderNumber}</div>
                  <div className="text-[13px] text-secondary-foreground">{o.weekLabel || "—"}</div>
                  <div className="num text-[13px] md:text-right">{o.lineCount}</div>
                  <div className="num text-[13px] md:text-right">{o.units}</div>
                  <div className="num text-[13px] font-bold text-navy md:text-right">{fmtMoney(Number(o.total) * (1 - discount / 100))}</div>
                  <div className="text-[12.5px] text-muted-foreground">{fmtDate(o.closedAt ?? o.createdAt)}</div>
                  <div>
                    <StatusBadge status={o.status} />
                  </div>
                </button>
              </li>
            ))}
          </ul>
          <div className="px-5 pb-4">
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
          </div>
        </div>
      )}
    </>
  );
}
