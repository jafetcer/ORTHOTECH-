import { useAuth } from "@/_core/hooks/useAuth";
import { AppShell } from "@/components/AppShell";
import { SetPasswordScreen } from "@/components/authScreens";
import { LoadingBlock, LoginScreen } from "@/components/common";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { lazy, Suspense } from "react";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Catalog = lazy(() => import("./pages/Catalog"));
const Cart = lazy(() => import("./pages/Cart"));
const Orders = lazy(() => import("./pages/Orders"));
const OrderDetail = lazy(() => import("./pages/OrderDetail"));
const Inventory = lazy(() => import("./pages/Inventory"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const Quotes = lazy(() => import("./pages/Quotes"));
const QuoteEditor = lazy(() => import("./pages/QuoteEditor"));
const QuoteDetail = lazy(() => import("./pages/QuoteDetail"));
const Clients = lazy(() => import("./pages/Clients"));
const ClientDetail = lazy(() => import("./pages/ClientDetail"));
const UsersPage = lazy(() => import("./pages/Users"));

function Router() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/catalogo" component={Catalog} />
        <Route path="/pedido" component={Cart} />
        <Route path="/pedidos" component={Orders} />
        <Route path="/pedidos/:id" component={OrderDetail} />
        <Route path="/inventario" component={Inventory} />
        <Route path="/configuracion" component={SettingsPage} />
        <Route path="/usuarios" component={UsersPage} />
        <Route path="/cotizaciones" component={Quotes} />
        <Route path="/cotizaciones/nueva" component={QuoteEditor} />
        <Route path="/cotizaciones/:id/editar" component={QuoteEditor} />
        <Route path="/cotizaciones/:id" component={QuoteDetail} />
        <Route path="/clientes" component={Clients} />
        <Route path="/clientes/:id" component={ClientDetail} />
        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function Gate() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingBlock label="Verificando sesión…" />;
  if (!user) return <LoginScreen />;
  // Primer acceso o contraseña restablecida: la persona debe crear la suya antes de entrar.
  if (user.mustChangePassword) return <SetPasswordScreen />;
  return (
    <AppShell>
      <Router />
    </AppShell>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster position="top-right" richColors />
          <Gate />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
