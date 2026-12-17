import { EmptyState, ErrorBlock, LoadingBlock, PageHeader } from "@/components/common";
import { qMoney } from "@/components/quote";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { useDebounced } from "@/hooks/useDebounce";
import { Search, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const FIELDS = [
  ["name", "Nombre / razón social *"],
  ["contactName", "Contacto"],
  ["email", "Email"],
  ["phone", "Teléfono"],
  ["address", "Dirección"],
  ["city", "Ciudad"],
  ["rfc", "RFC (opcional)"],
] as const;
const blank = { name: "", contactName: "", email: "", phone: "", address: "", city: "", rfc: "" };

export default function Clients() {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const [q, setQ] = useState("");
  const dq = useDebounced(q, 300);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const list = trpc.clients.list.useQuery({ q: dq, pageSize: 100 });
  const create = trpc.clients.create.useMutation({
    onSuccess: c => {
      utils.clients.list.invalidate();
      setOpen(false);
      setForm(blank);
      toast.success(`Cliente ${c.name} creado (ID ${c.clientNumber})`);
      navigate(`/clientes/${c.id}`);
    },
    onError: e => toast.error(e.message),
  });

  return (
    <>
      <PageHeader
        eyebrow="Clientes"
        title="Clientes y estado de cuenta"
        description="Registro de clientes con su historial de cotizaciones, cobrado y saldo pendiente. Desde el detalle puedes emitir su estado de cuenta en PDF."
        actions={
          <Button onClick={() => setOpen(true)}>
            <UserPlus className="mr-1.5 h-4 w-4" /> Nuevo cliente
          </Button>
        }
      />
      <div className="panel mb-5 flex items-center gap-3 p-4">
        <div className="relative w-full max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre, ID, email, ciudad…" className="h-9 bg-white pl-9" />
        </div>
      </div>

      {list.isLoading ? (
        <LoadingBlock />
      ) : list.error ? (
        <ErrorBlock message={list.error.message} onRetry={() => list.refetch()} />
      ) : !list.data || list.data.items.length === 0 ? (
        <EmptyState icon={<Users className="h-5 w-5" />} title="Sin clientes" description="Registra al primer cliente para poder cotizarle." />
      ) : (
        <div className="panel overflow-hidden">
          <div className="hidden grid-cols-[70px_1fr_90px_130px_130px_130px_130px] gap-3 border-b border-border bg-muted/50 px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground md:grid">
            <div>ID</div>
            <div>Cliente</div>
            <div className="text-right">Cotiz.</div>
            <div className="text-right">Autorizado</div>
            <div className="text-right">Pagado</div>
            <div className="text-right">Saldo</div>
            <div>Ciudad</div>
          </div>
          <ul className="divide-y divide-border">
            {list.data.items.map(c => (
              <li key={c.id}>
                <button onClick={() => navigate(`/clientes/${c.id}`)} className="grid w-full grid-cols-2 gap-x-4 gap-y-1.5 px-5 py-3.5 text-left transition-colors hover:bg-[#fafbfc] md:grid-cols-[70px_1fr_90px_130px_130px_130px_130px] md:items-center">
                  <div className="code text-[13px] font-bold text-navy">{c.clientNumber}</div>
                  <div className="truncate text-[13px] font-semibold text-secondary-foreground">{c.name}{!c.active && <span className="ml-2 text-[11px] font-normal text-muted-foreground">(inactivo)</span>}</div>
                  <div className="num text-[13px] md:text-right">{c.quoteCount}</div>
                  <div className="num text-[13px] md:text-right">{qMoney(c.quoted)}</div>
                  <div className="num text-[13px] md:text-right">{qMoney(c.paid)}</div>
                  <div className="num text-[13px] font-bold text-navy md:text-right">{qMoney(c.balance)}</div>
                  <div className="truncate text-[12.5px] text-muted-foreground">{c.city || "—"}</div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Nuevo cliente</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            {FIELDS.map(([k, label]) => (
              <div key={k}>
                <Label className="text-[12px]">{label}</Label>
                <Input value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} className="mt-1 bg-white" />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button disabled={!form.name.trim() || create.isPending} onClick={() => create.mutate(form)}>Crear cliente</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
