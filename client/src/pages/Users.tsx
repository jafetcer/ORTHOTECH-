import { useAuth } from "@/_core/hooks/useAuth";
import { ErrorBlock, LoadingBlock, PageHeader, StatCard } from "@/components/common";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { generatePassword, PASSWORD_RULE } from "@/lib/password";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Copy, Eye, EyeOff, KeyRound, Mail, MoreHorizontal, Pencil, RefreshCw, ShieldCheck, Trash2, UserPlus, UserX } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

const APP_URL = "https://orthotech-nine.vercel.app";

type Role = "admin" | "operador";
const ROLE_LABEL: Record<Role, string> = { admin: "Administrador", operador: "Operador" };
const ROLE_DESC: Record<Role, string> = {
  admin: "Acceso total: operación, configuración y gestión de usuarios.",
  operador: "Pedidos, catálogo, inventario, cotizaciones y clientes. Sin configuración ni usuarios.",
};

function fmtDate(d: Date | string | null | undefined) {
  if (!d) return "Nunca";
  const dt = typeof d === "string" ? new Date(d) : d;
  return dt.toLocaleString("es-MX", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function PasswordField({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  const [show, setShow] = useState(true);
  return (
    <div className="flex gap-2">
      <div className="relative flex-1">
        <Input id={id} type={show ? "text" : "password"} value={value} onChange={e => onChange(e.target.value)} className="code pr-9" autoComplete="off" />
        <button type="button" onClick={() => setShow(s => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-navy" aria-label={show ? "Ocultar" : "Mostrar"}>
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      <Button type="button" variant="outline" size="icon" onClick={() => onChange(generatePassword())} aria-label="Generar contraseña">
        <RefreshCw className="h-4 w-4" />
      </Button>
    </div>
  );
}

/** Diálogo que muestra el acceso temporal y permite enviarlo desde el correo personal del administrador. */
function ShareAccessDialog({
  open,
  onOpenChange,
  name,
  email,
  password,
  isReset,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  name: string;
  email: string;
  password: string;
  isReset: boolean;
}) {
  const subject = "Tu acceso a Orthotech Medical Solutions";
  const body = [
    `Hola ${name},`,
    "",
    `Te comparto tu acceso a la aplicación interna de Orthotech:`,
    `Enlace: ${APP_URL}`,
    `Correo: ${email}`,
    `Contraseña temporal: ${password}`,
    "",
    "Al entrar, la app te pedirá crear tu propia contraseña (mínimo 10 caracteres, con letras y números).",
    "",
    "Saludos.",
  ].join("\n");
  const mailto = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const copy = async () => {
    await navigator.clipboard.writeText(`${subject}\n\n${body}`);
    toast.success("Mensaje copiado al portapapeles");
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{isReset ? "Contraseña restablecida" : "Acceso creado"}</DialogTitle>
          <DialogDescription>
            Comparte estas credenciales de forma segura. Esta contraseña es temporal y solo se muestra ahora; la persona deberá cambiarla al entrar.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-xl border border-border bg-steel-soft/60 p-4">
          <dl className="grid grid-cols-[90px_1fr] gap-y-2 text-[13px]">
            <dt className="text-muted-foreground">Enlace</dt>
            <dd className="code font-semibold text-navy">{APP_URL.replace("https://", "")}</dd>
            <dt className="text-muted-foreground">Correo</dt>
            <dd className="font-semibold text-navy">{email}</dd>
            <dt className="text-muted-foreground">Contraseña</dt>
            <dd className="code text-[14px] font-bold tracking-wide text-navy">{password}</dd>
          </dl>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" className="gap-2" onClick={copy}>
            <Copy className="h-4 w-4" /> Copiar mensaje
          </Button>
          <Button asChild className="gap-2 bg-navy text-white hover:bg-navy-soft">
            <a href={mailto}>
              <Mail className="h-4 w-4" /> Enviar desde mi correo
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Created = { name: string; email: string; password: string; isReset: boolean };

function NewUserDialog({ onCreated }: { onCreated: (c: Created) => void }) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("operador");
  const [password, setPassword] = useState(() => generatePassword());
  const [error, setError] = useState<string | null>(null);
  const create = trpc.users.create.useMutation({
    onSuccess: (_u, vars) => {
      utils.users.list.invalidate();
      onCreated({ name: vars.name, email: vars.email.trim().toLowerCase(), password: vars.password, isReset: false });
      setOpen(false);
      setName("");
      setEmail("");
      setRole("operador");
      setPassword(generatePassword());
    },
    onError: e => setError(e.message),
  });
  const valid = name.trim().length >= 2 && /\S+@\S+\.\S+/.test(email) && PASSWORD_RULE.test(password);
  return (
    <>
      <Button className="gap-2 bg-navy text-white hover:bg-navy-soft" onClick={() => setOpen(true)}>
        <UserPlus className="h-4 w-4" /> Nuevo usuario
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Nuevo usuario</DialogTitle>
            <DialogDescription>Crea un acceso con una contraseña temporal; la persona define la suya al primer ingreso.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="nu-name">Nombre completo</Label>
              <Input id="nu-name" value={name} onChange={e => setName(e.target.value)} placeholder="Nombre y apellidos" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nu-email">Correo (será su usuario)</Label>
              <Input id="nu-email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="nombre@correo.com" autoComplete="off" />
            </div>
            <div className="space-y-1.5">
              <Label>Rol</Label>
              <Select value={role} onValueChange={v => setRole(v as Role)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="operador">{ROLE_LABEL.operador}</SelectItem>
                  <SelectItem value="admin">{ROLE_LABEL.admin}</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[12px] text-muted-foreground">{ROLE_DESC[role]}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nu-pass">Contraseña temporal</Label>
              <PasswordField id="nu-pass" value={password} onChange={setPassword} />
              {!PASSWORD_RULE.test(password) && <p className="text-[12px] font-medium text-destructive">Mínimo 10 caracteres, con letras y números</p>}
            </div>
            {error && <p className="text-[13px] font-medium text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button
              disabled={!valid || create.isPending}
              className="bg-navy text-white hover:bg-navy-soft"
              onClick={() => {
                setError(null);
                create.mutate({ name: name.trim(), email: email.trim(), role, password });
              }}
            >
              {create.isPending ? "Creando…" : "Crear acceso"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function UsersPage() {
  const { user: me } = useAuth();
  const utils = trpc.useUtils();
  const q = trpc.users.list.useQuery(undefined, { enabled: me?.role === "admin" });
  const update = trpc.users.update.useMutation({
    onSuccess: () => {
      utils.users.list.invalidate();
      toast.success("Usuario actualizado");
    },
    onError: e => toast.error(e.message),
  });
  const del = trpc.users.delete.useMutation({
    onSuccess: () => {
      utils.users.list.invalidate();
      toast.success("Usuario eliminado");
    },
    onError: e => toast.error(e.message),
  });
  const reset = trpc.users.resetPassword.useMutation({
    onSuccess: () => utils.users.list.invalidate(),
    onError: e => toast.error(e.message),
  });

  const [created, setCreated] = useState<Created | null>(null);
  const [editing, setEditing] = useState<{ id: number; name: string; role: Role; active: boolean } | null>(null);
  const [toDelete, setToDelete] = useState<{ id: number; name: string } | null>(null);

  const stats = useMemo(() => {
    const list = q.data ?? [];
    return {
      total: list.length,
      admins: list.filter(u => u.role === "admin" && u.active).length,
      ops: list.filter(u => u.role === "operador" && u.active).length,
      pending: list.filter(u => u.mustChangePassword).length,
    };
  }, [q.data]);

  if (me?.role !== "admin")
    return <ErrorBlock message="Solo un administrador puede gestionar usuarios." />;
  if (q.isLoading) return <LoadingBlock />;
  if (q.error) return <ErrorBlock message={q.error.message} onRetry={() => q.refetch()} />;

  const resetFor = (u: { id: number; name: string | null; email: string | null }) => {
    const password = generatePassword();
    reset.mutate(
      { id: u.id, password },
      { onSuccess: () => setCreated({ name: u.name ?? "", email: u.email ?? "", password, isReset: true }) }
    );
  };

  return (
    <>
      <PageHeader
        eyebrow="Seguridad"
        title="Usuarios y accesos"
        description="Da acceso a tu equipo con su correo. Cada persona crea su propia contraseña al primer ingreso; tú puedes bloquear o restablecer el acceso en cualquier momento."
        actions={<NewUserDialog onCreated={setCreated} />}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Usuarios" value={stats.total} hint="Con acceso a la app" tone="navy" />
        <StatCard label="Administradores" value={stats.admins} hint="Acceso total" tone="steel" />
        <StatCard label="Operadores" value={stats.ops} hint="Operación diaria" tone="amber" />
        <StatCard label="Contraseña pendiente" value={stats.pending} hint="Aún no crean la suya" tone={stats.pending ? "red" : "navy"} />
      </div>

      <section className="panel overflow-hidden">
        <table className="w-full text-[13px]">
          <thead className="border-b border-border bg-muted/40">
            <tr className="eyebrow text-left text-muted-foreground">
              <th className="px-5 py-3 font-semibold">Usuario</th>
              <th className="px-3 py-3 font-semibold">Rol</th>
              <th className="px-3 py-3 font-semibold">Estado</th>
              <th className="px-3 py-3 font-semibold">Último acceso</th>
              <th className="px-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {q.data?.map(u => {
              const self = u.id === me?.id;
              return (
                <tr key={u.id} className="border-b border-border/60 last:border-0">
                  <td className="px-5 py-3.5">
                    <div className="font-semibold text-navy">{u.name || "Sin nombre"}{self && <span className="ml-2 rounded bg-steel-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-steel">Tú</span>}</div>
                    <div className="text-[12px] text-muted-foreground">{u.email}</div>
                  </td>
                  <td className="px-3 py-3.5">
                    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", u.role === "admin" ? "border-navy/20 bg-navy/5 text-navy" : "border-border bg-muted text-muted-foreground")}>
                      {u.role === "admin" && <ShieldCheck className="h-3 w-3" />}
                      {ROLE_LABEL[u.role as Role] ?? u.role}
                    </span>
                  </td>
                  <td className="px-3 py-3.5">
                    {!u.active ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700"><UserX className="h-3 w-3" /> Bloqueado</span>
                    ) : u.mustChangePassword ? (
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">Contraseña pendiente</span>
                    ) : (
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">Activo</span>
                    )}
                  </td>
                  <td className="num px-3 py-3.5 text-muted-foreground">{fmtDate(u.lastSignedIn)}</td>
                  <td className="px-3 py-3.5 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label="Acciones"><MoreHorizontal className="h-4 w-4" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem className="gap-2" onClick={() => setEditing({ id: u.id, name: u.name ?? "", role: (u.role as Role) ?? "operador", active: u.active })}>
                          <Pencil className="h-4 w-4" /> Editar
                        </DropdownMenuItem>
                        {!self && (
                          <>
                            <DropdownMenuItem className="gap-2" disabled={reset.isPending} onClick={() => resetFor(u)}>
                              <KeyRound className="h-4 w-4" /> Restablecer contraseña
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="gap-2"
                              disabled={self}
                              onClick={() => update.mutate({ id: u.id, active: !u.active })}
                            >
                              <UserX className="h-4 w-4" /> {u.active ? "Bloquear acceso" : "Reactivar acceso"}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="gap-2 text-destructive" onClick={() => setToDelete({ id: u.id, name: u.name ?? "" })}>
                              <Trash2 className="h-4 w-4" /> Eliminar
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {created && <ShareAccessDialog open={!!created} onOpenChange={v => !v && setCreated(null)} {...created} />}

      <Dialog open={!!editing} onOpenChange={v => !v && setEditing(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Editar usuario</DialogTitle>
            <DialogDescription>Cambia el nombre, el rol o el estado del acceso.</DialogDescription>
          </DialogHeader>
          {editing && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="eu-name">Nombre</Label>
                <Input id="eu-name" value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Rol</Label>
                <Select value={editing.role} onValueChange={v => setEditing({ ...editing, role: v as Role })} disabled={editing.id === me?.id}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="operador">{ROLE_LABEL.operador}</SelectItem>
                    <SelectItem value="admin">{ROLE_LABEL.admin}</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[12px] text-muted-foreground">{ROLE_DESC[editing.role]}</p>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                <div>
                  <div className="text-[13px] font-semibold text-navy">Acceso activo</div>
                  <div className="text-[12px] text-muted-foreground">Si lo desactivas, no podrá entrar y se cerrarán sus sesiones.</div>
                </div>
                <Switch checked={editing.active} disabled={editing.id === me?.id} onCheckedChange={v => setEditing({ ...editing, active: v })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button
              className="bg-navy text-white hover:bg-navy-soft"
              disabled={update.isPending || !editing || editing.name.trim().length < 2}
              onClick={() => {
                if (!editing) return;
                const patch: { id: number; name: string; role?: Role; active?: boolean } = { id: editing.id, name: editing.name.trim() };
                const orig = q.data?.find(u => u.id === editing.id);
                if (orig && orig.role !== editing.role) patch.role = editing.role;
                if (orig && orig.active !== editing.active) patch.active = editing.active;
                update.mutate(patch, { onSuccess: () => setEditing(null) });
              }}
            >
              {update.isPending ? "Guardando…" : "Guardar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={v => !v && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar a {toDelete?.name || "este usuario"}?</AlertDialogTitle>
            <AlertDialogDescription>Perderá el acceso de forma permanente. Si solo quiere suspenderlo, usa “Bloquear acceso”.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={() => toDelete && del.mutate({ id: toDelete.id })}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
