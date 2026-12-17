import { PageHeader, StatCard, LoadingBlock, ErrorBlock, EmptyState } from "@/components/common";
import { Button } from "@/components/ui/button";
import { fmtMoney } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { AlertTriangle, ArrowRight, Boxes, ClipboardList, Library, PackageCheck } from "lucide-react";
import { Link } from "wouter";

export default function Dashboard() {
  const summary = trpc.dashboard.summary.useQuery();
  const low = trpc.inventory.low.useQuery({ limit: 8 });
  const settings = trpc.settings.get.useQuery();
  const movements = trpc.inventory.movements.useQuery({ limit: 6 });
  const discount = Number(settings.data?.discountPct ?? 0);

  if (summary.isLoading) return <LoadingBlock />;
  if (summary.error) return <ErrorBlock message={summary.error.message} onRetry={() => summary.refetch()} />;
  const s = summary.data!;
  const net = Math.round(s.openOrder.total * (1 - discount / 100) * 100) / 100;

  return (
    <>
      <PageHeader
        eyebrow={s.openOrder.weekLabel}
        title="Panel de operación"
        description="Resumen del pedido en curso, el inventario del almacén y lo que requiere reposición."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/catalogo">
                <Library className="mr-1.5 h-4 w-4" /> Abrir catálogo
              </Link>
            </Button>
            <Button className="bg-navy hover:bg-navy-soft" asChild>
              <Link href="/pedido">
                Ver pedido en curso <ArrowRight className="ml-1.5 h-4 w-4" />
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Pedido en curso"
          tone="navy"
          icon={<ClipboardList className="h-5 w-5" />}
          value={s.openOrder.units}
          hint={`${s.openOrder.lineCount} renglones · ${fmtMoney(net)}${discount > 0 ? ` (con −${discount}% proveedor)` : ""}`}
        />
        <StatCard label="Productos en catálogo" tone="steel" icon={<Library className="h-5 w-5" />} value={s.products.toLocaleString("es-MX")} hint="Implantes, instrumental y cajas" />
        <StatCard
          label="Stock bajo"
          tone="amber"
          icon={<AlertTriangle className="h-5 w-5" />}
          value={s.inventory.low}
          hint={`${s.inventory.out} agotados por debajo del mínimo`}
        />
        <StatCard label="Unidades en almacén" icon={<Boxes className="h-5 w-5" />} value={s.inventory.units} hint={`${s.inventory.tracked} productos con control`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <section className="panel lg:col-span-3">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div>
              <div className="eyebrow text-steel">Pedido {s.openOrder.orderNumber}</div>
              <h2 className="text-[16px] font-bold text-navy">Semana actual</h2>
            </div>
            <Button size="sm" asChild className="bg-steel hover:bg-[#236e7b]">
              <Link href="/pedido">Continuar pedido</Link>
            </Button>
          </div>
          <div className="grid grid-cols-3 divide-x divide-border">
            <div className="px-5 py-5">
              <div className="eyebrow">Renglones</div>
              <div className="num mt-1 text-[24px] font-extrabold text-navy">{s.openOrder.lineCount}</div>
            </div>
            <div className="px-5 py-5">
              <div className="eyebrow">Unidades</div>
              <div className="num mt-1 text-[24px] font-extrabold text-navy">{s.openOrder.units}</div>
            </div>
            <div className="px-5 py-5">
              <div className="eyebrow">Presupuesto neto</div>
              <div className="num mt-1 text-[24px] font-extrabold text-navy">{fmtMoney(net)}</div>
            </div>
          </div>
          <div className="px-5 pb-5 text-[12.5px] text-muted-foreground">
            Cuando termines de cargar consumos de la semana, cierra el pedido para generar la solicitud en PDF con tu logo (con o sin precios).
          </div>
        </section>

        <section className="panel lg:col-span-2">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div>
              <div className="eyebrow text-[#8a5a12]">Alerta de reposición</div>
              <h2 className="text-[16px] font-bold text-navy">Productos bajo el mínimo</h2>
            </div>
            <Button size="sm" variant="outline" asChild>
              <Link href="/inventario?filter=low">Ver todo</Link>
            </Button>
          </div>
          {low.isLoading ? (
            <LoadingBlock label="Cargando inventario…" />
          ) : !low.data || low.data.length === 0 ? (
            <div className="px-5 py-8 text-center text-[13px] text-muted-foreground">
              Sin alertas. Configura niveles mínimos en el inventario para que la app te avise.
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {low.data.map(l => (
                <li key={l.productId} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-semibold text-navy">{l.nameEs}</div>
                    <div className="code text-[11.5px] text-muted-foreground">
                      {l.code} {l.size ? `· ${l.size}` : ""}
                    </div>
                  </div>
                  <div className="num text-right text-[12.5px]">
                    <div className={l.quantity === 0 ? "font-bold text-[#9b2c1f]" : "font-bold text-[#8a5a12]"}>
                      {l.quantity} / {l.minStock}
                    </div>
                    <div className="text-[10.5px] text-muted-foreground">actual / mínimo</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="panel mt-6">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <div className="eyebrow text-steel">Trazabilidad</div>
            <h2 className="text-[16px] font-bold text-navy">Últimos movimientos de almacén</h2>
          </div>
          <Button size="sm" variant="outline" asChild>
            <Link href="/inventario?tab=movimientos">Ver historial</Link>
          </Button>
        </div>
        {movements.data && movements.data.length > 0 ? (
          <div className="divide-y divide-border">
            {movements.data.map(m => (
              <div key={m.id} className="flex items-center gap-4 px-5 py-3 text-[13px]">
                <span
                  className={
                    m.type === "entrada"
                      ? "w-[64px] rounded-full bg-[#e5f2e8] px-2 py-0.5 text-center text-[10.5px] font-bold uppercase text-[#22643a]"
                      : m.type === "salida"
                        ? "w-[64px] rounded-full bg-[#fbeae8] px-2 py-0.5 text-center text-[10.5px] font-bold uppercase text-[#9b2c1f]"
                        : "w-[64px] rounded-full bg-muted px-2 py-0.5 text-center text-[10.5px] font-bold uppercase text-muted-foreground"
                  }
                >
                  {m.type}
                </span>
                <div className="min-w-0 flex-1 truncate">
                  <span className="font-semibold text-navy">{m.nameEs}</span>{" "}
                  <span className="code text-muted-foreground">
                    {m.code} {m.size ? `· ${m.size}` : ""}
                  </span>
                </div>
                <div className="num font-semibold">{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</div>
                <div className="num hidden w-24 text-right text-[12px] text-muted-foreground sm:block">saldo {m.balanceAfter}</div>
                <div className="hidden w-36 text-right text-[12px] text-muted-foreground md:block">
                  {new Date(m.createdAt).toLocaleDateString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={<PackageCheck className="h-5 w-5" />} title="Aún no hay movimientos" description="Registra entradas, salidas o ajustes desde el módulo de Inventario." />
        )}
      </section>
    </>
  );
}
