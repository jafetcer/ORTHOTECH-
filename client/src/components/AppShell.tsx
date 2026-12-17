import { useAuth } from "@/_core/hooks/useAuth";
import { ChangePasswordDialog } from "@/components/authScreens";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Boxes, ClipboardList, FileText, KeyRound, LayoutDashboard, Library, LogOut, Menu, PackageSearch, Settings, ShieldCheck, Users } from "lucide-react";
import { ReactNode, useState } from "react";
import { Link, useLocation } from "wouter";

const NAV = [
  { href: "/", label: "Panel", icon: LayoutDashboard },
  { href: "/catalogo", label: "Catálogo", icon: Library },
  { href: "/pedido", label: "Pedido en curso", icon: ClipboardList, badge: true },
  { href: "/pedidos", label: "Historial de pedidos", icon: PackageSearch },
  { href: "/inventario", label: "Inventario", icon: Boxes },
  { href: "/cotizaciones", label: "Cotizaciones", icon: FileText },
  { href: "/clientes", label: "Clientes", icon: Users },
  { href: "/configuracion", label: "Configuración", icon: Settings, adminOnly: true },
  { href: "/usuarios", label: "Usuarios y accesos", icon: ShieldCheck, adminOnly: true },
];

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const [location] = useLocation();
  const { user } = useAuth();
  const items = NAV.filter(i => !i.adminOnly || user?.role === "admin");
  const cart = trpc.cart.current.useQuery(undefined, { staleTime: 10_000 });
  const units = cart.data?.items.reduce((s, i) => s + i.quantity, 0) ?? 0;
  return (
    <nav className="flex flex-col gap-1">
      {items.map(item => {
        const active = item.href === "/" ? location === "/" : location.startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition-colors",
              active ? "bg-sidebar-accent text-white" : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-white"
            )}
          >
            <Icon className={cn("h-4 w-4 shrink-0", active ? "text-[#6cc3d1]" : "opacity-70 group-hover:opacity-100")} />
            <span className="flex-1">{item.label}</span>
            {item.badge && units > 0 && (
              <span className="num rounded-full bg-steel px-2 py-0.5 text-[11px] font-semibold text-white">{units}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white">
        <img src="/orthotech-mark.png" alt="Orthotech" className="h-7 w-7 object-contain" />
      </div>
      <div className="leading-tight">
        <div className="text-[15px] font-extrabold tracking-[0.08em] text-white">ORTHOTECH</div>
        <div className="text-[9.5px] font-semibold uppercase tracking-[0.22em] text-sidebar-foreground/60">Medical Solutions</div>
      </div>
    </div>
  );
}

function UserFooter({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const [pwOpen, setPwOpen] = useState(false);
  return (
    <div className="border-t border-sidebar-border pt-4">
      <div className="px-3 text-[13px] font-semibold text-white">{user?.name || "Usuario"}</div>
      <div className="truncate px-3 text-[11px] text-sidebar-foreground/50">{user?.email || ""}</div>
      <div className="px-3 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#6cc3d1]/80">
        {user?.role === "admin" ? "Administrador" : "Operador"}
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setPwOpen(true)}
        className="mt-2 w-full justify-start gap-2 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-white"
      >
        <KeyRound className="h-4 w-4" /> Cambiar mi contraseña
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => logout()}
        className="w-full justify-start gap-2 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-white"
      >
        <LogOut className="h-4 w-4" /> Cerrar sesión
      </Button>
      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen bg-background lg:pl-[252px]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[252px] flex-col bg-sidebar px-4 py-5 lg:flex">
        <Brand />
        <div className="mt-8 flex-1">
          <div className="eyebrow mb-3 px-3 !text-sidebar-foreground/40">Operación</div>
          <NavList />
        </div>
        <UserFooter />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-sidebar px-4 py-3 lg:hidden">
        <Brand />
        <Button variant="ghost" size="icon" className="text-white hover:bg-sidebar-accent" onClick={() => setOpen(true)} aria-label="Abrir menú">
          <Menu className="h-5 w-5" />
        </Button>
      </header>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-[270px] border-none bg-sidebar p-4">
          <SheetTitle className="sr-only">Menú</SheetTitle>
          <Brand />
          <div className="mt-8">
            <NavList onNavigate={() => setOpen(false)} />
          </div>
          <div className="absolute bottom-6 left-4 right-4">
            <UserFooter />
          </div>
        </SheetContent>
      </Sheet>

      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-10 lg:py-9">{children}</main>
    </div>
  );
}
