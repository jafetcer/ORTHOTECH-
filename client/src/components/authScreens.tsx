import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PASSWORD_RULE, PASSWORD_RULE_MSG } from "@/lib/password";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Check, KeyRound, X } from "lucide-react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";

function Rule({ ok, children }: { ok: boolean; children: string }) {
  return (
    <li className={cn("flex items-center gap-1.5 text-[12px]", ok ? "text-emerald-600" : "text-muted-foreground")}>
      {ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
      {children}
    </li>
  );
}

/** Formulario reutilizable: contraseña actual + nueva + confirmación. */
export function PasswordForm({ onDone, submitLabel }: { onDone: () => void; submitLabel: string }) {
  const utils = trpc.useUtils();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const change = trpc.auth.changePassword.useMutation({
    onSuccess: async () => {
      await utils.auth.me.invalidate();
      onDone();
    },
    onError: e => setError(e.message),
  });
  const okLen = next.length >= 10;
  const okMix = PASSWORD_RULE.test(next);
  const okSame = next.length > 0 && next !== current;
  const okMatch = next === confirm;
  const canSubmit = current.length > 0 && okLen && okMix && okSame && okMatch;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!canSubmit) return;
    change.mutate({ current, next });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="pw-current">Contraseña actual {submitLabel !== "Guardar contraseña" ? "(la temporal que te dieron)" : ""}</Label>
        <Input id="pw-current" type="password" autoComplete="current-password" required value={current} onChange={e => setCurrent(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pw-next">Nueva contraseña</Label>
        <Input id="pw-next" type="password" autoComplete="new-password" required value={next} onChange={e => setNext(e.target.value)} />
      </div>
      <ul className="space-y-1">
        <Rule ok={okLen}>Al menos 10 caracteres</Rule>
        <Rule ok={okMix}>Letras y números</Rule>
        <Rule ok={okSame}>Distinta a la actual</Rule>
      </ul>
      <div className="space-y-1.5">
        <Label htmlFor="pw-confirm">Confirmar nueva contraseña</Label>
        <Input id="pw-confirm" type="password" autoComplete="new-password" required value={confirm} onChange={e => setConfirm(e.target.value)} />
        {confirm && !okMatch && <p className="text-[12px] font-medium text-destructive">Las contraseñas no coinciden</p>}
      </div>
      {error && <p className="text-[13px] font-medium text-destructive">{error}</p>}
      <Button type="submit" disabled={!canSubmit || change.isPending} className="w-full bg-navy text-white hover:bg-navy-soft">
        {change.isPending ? "Guardando…" : submitLabel}
      </Button>
    </form>
  );
}

/** Pantalla bloqueante tras el primer acceso: la persona crea su propia contraseña. */
export function SetPasswordScreen() {
  const { user, logout } = useAuth();
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-navy px-4">
      <div className="pointer-events-none absolute -right-40 -top-40 h-[520px] w-[520px] rounded-full border border-white/10" />
      <div className="pointer-events-none absolute -bottom-56 -left-32 h-[620px] w-[620px] rounded-full border border-white/10" />
      <div className="relative w-full max-w-[440px] rounded-2xl bg-white p-9 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-steel-soft text-navy">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <div className="eyebrow text-steel">Primer acceso</div>
            <h1 className="text-[19px] font-extrabold text-navy">Crea tu contraseña</h1>
          </div>
        </div>
        <p className="mt-3 text-[13px] text-muted-foreground">
          Hola {user?.name || ""}. Por seguridad, tu acceso se abrió con una contraseña temporal ({user?.email}). Cámbiala por una tuya para continuar. {PASSWORD_RULE_MSG}.
        </p>
        <div className="mt-5">
          <PasswordForm submitLabel="Guardar contraseña" onDone={() => toast.success("Contraseña creada. Bienvenido a Orthotech.")} />
        </div>
        <button type="button" onClick={() => logout()} className="mt-4 w-full text-center text-[12px] text-muted-foreground underline-offset-2 hover:underline">
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}

/** Diálogo para cambiar la propia contraseña en cualquier momento. */
export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Cambiar mi contraseña</DialogTitle>
          <DialogDescription>Al cambiarla, se cierran las demás sesiones abiertas con tu cuenta.</DialogDescription>
        </DialogHeader>
        <PasswordForm
          submitLabel="Cambiar contraseña"
          onDone={() => {
            onOpenChange(false);
            toast.success("Contraseña actualizada");
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
