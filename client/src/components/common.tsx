import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { STATUS_LABELS, STATUS_STYLES } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { FormEvent, ReactNode, useState } from "react";

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <div className="eyebrow mb-1.5 text-steel">{eyebrow}</div>}
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-navy sm:text-[30px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[13.5px] text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
        STATUS_STYLES[status] ?? "bg-muted text-muted-foreground",
        className
      )}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

export function StockBadge({ qty, min }: { qty: number; min: number }) {
  if (min > 0 && qty === 0) return <span className="rounded-full border border-[#f0c2bc] bg-[#fbeae8] px-2 py-0.5 text-[11px] font-semibold text-[#9b2c1f]">Agotado</span>;
  if (min > 0 && qty < min) return <span className="rounded-full border border-[#ecd6a9] bg-[#f6ecd9] px-2 py-0.5 text-[11px] font-semibold text-[#8a5a12]">Stock bajo</span>;
  if (qty > 0) return <span className="rounded-full border border-[#bfe0c9] bg-[#e5f2e8] px-2 py-0.5 text-[11px] font-semibold text-[#22643a]">Disponible</span>;
  return <span className="rounded-full border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Sin registro</span>;
}

export function StatCard({ label, value, hint, tone, icon }: { label: string; value: ReactNode; hint?: string; tone?: "navy" | "steel" | "amber" | "red"; icon?: ReactNode }) {
  const tones = {
    navy: "bg-navy text-white",
    steel: "bg-steel text-white",
    amber: "bg-[#c98a2b] text-white",
    red: "bg-[#b4442f] text-white",
    none: "bg-card text-foreground",
  } as const;
  const t = tone ? tones[tone] : tones.none;
  return (
    <div className={cn("panel relative overflow-hidden p-5", t)}>
      <div className={cn("eyebrow", tone ? "!text-white/65" : "")}>{label}</div>
      <div className="num mt-2 text-[28px] font-extrabold leading-none">{value}</div>
      {hint && <div className={cn("mt-2 text-[12px]", tone ? "text-white/70" : "text-muted-foreground")}>{hint}</div>}
      {icon && <div className={cn("absolute right-4 top-4 opacity-30", tone ? "text-white" : "text-navy")}>{icon}</div>}
    </div>
  );
}

export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-3 pt-4 text-[12.5px] text-muted-foreground">
      <span className="num">
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} de {total}
      </span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)} className="h-8 gap-1">
          <ChevronLeft className="h-4 w-4" /> Anterior
        </Button>
        <span className="num px-1">
          {page} / {pages}
        </span>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)} className="h-8 gap-1">
          Siguiente <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 px-6 py-14 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-steel-soft text-steel">{icon}</div>
      <div className="text-[15px] font-bold text-navy">{title}</div>
      {description && <p className="mt-1 max-w-md text-[13px] text-muted-foreground">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function LoadingBlock({ label = "Cargando…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-[13px] text-muted-foreground">
      <div className="h-4 w-4 animate-spin rounded-full border-2 border-steel border-t-transparent" />
      {label}
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-[#f0c2bc] bg-[#fbeae8] p-5 text-[13px] text-[#9b2c1f]">
      <div className="font-semibold">No se pudo cargar la información</div>
      <div className="mt-1">{message}</div>
      {onRetry && (
        <Button size="sm" variant="outline" className="mt-3" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </div>
  );
}

export function LoginScreen() {
  const utils = trpc.useUtils();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const login = trpc.auth.login.useMutation({
    onSuccess: user => {
      utils.auth.me.setData(undefined, user);
      utils.invalidate();
    },
    onError: err => setError(err.message.includes("Too many") || err.message.includes("Demasiados") ? err.message : "Correo o contraseña incorrectos"),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    login.mutate({ email: email.trim(), password });
  };
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-navy px-4">
      <div className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full border border-white/10" />
      <div className="pointer-events-none absolute -bottom-56 -left-32 h-[620px] w-[620px] rounded-full border border-white/10" />
      <div className="pointer-events-none absolute right-24 top-24 h-[220px] w-[220px] rounded-full border border-white/[0.07]" />
      <form onSubmit={submit} className="relative w-full max-w-[420px] rounded-2xl bg-white p-10 shadow-2xl">
        <img src="/orthotech-logo-sm.png" alt="Orthotech Medical Solutions" className="mx-auto h-[150px] object-contain" />
        <div className="mt-6 text-center">
          <div className="eyebrow text-steel">Pedidos, inventario y cotizaciones</div>
          <h1 className="mt-2 text-[20px] font-extrabold text-navy">Acceso privado</h1>
          <p className="mt-2 text-[13px] text-muted-foreground">
            Ingresa con tu correo y contraseña de Orthotech.
          </p>
        </div>
        <div className="mt-7 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="login-email">Correo</Label>
            <Input id="login-email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} placeholder="correo@orthotech.com" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="login-password">Contraseña</Label>
            <Input id="login-password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
          </div>
          {error && <p className="text-[13px] font-medium text-destructive">{error}</p>}
          <Button size="lg" type="submit" disabled={login.isPending} className="w-full bg-navy text-white hover:bg-navy-soft">
            {login.isPending ? "Ingresando…" : "Iniciar sesión"}
          </Button>
        </div>
      </form>
    </div>
  );
}
