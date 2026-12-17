import { ErrorBlock, LoadingBlock, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import { ImageUp, Loader2, Save, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

type Form = {
  companyName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  supplierName: string;
  supplierContact: string;
  discountPct: string;
  defaultShowPrices: boolean;
  /* Cotizaciones (agregado 2026-12) */
  salesAdvisor: string;
  website: string;
  quoteEmail: string;
  quoteCurrency: "MXN" | "USD";
  quoteTaxPct: string;
  quoteDepositPct: string;
  quoteUsdMxnRate: string;
  quoteValidityDays: string;
  quoteNextNumber: string;
  clientNextNumber: string;
  quoteTerms: string;
};

async function fileToLogoDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const max = 480;
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function Settings() {
  const utils = trpc.useUtils();
  const q = trpc.settings.get.useQuery();
  const facets = trpc.catalog.facets.useQuery();
  const [form, setForm] = useState<Form | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [logoChanged, setLogoChanged] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (q.data && !form) {
      setForm({
        companyName: q.data.companyName,
        tagline: q.data.tagline,
        address: q.data.address,
        phone: q.data.phone,
        email: q.data.email,
        supplierName: q.data.supplierName,
        supplierContact: q.data.supplierContact,
        discountPct: String(Number(q.data.discountPct)),
        defaultShowPrices: q.data.defaultShowPrices,
        salesAdvisor: q.data.salesAdvisor,
        website: q.data.website,
        quoteEmail: q.data.quoteEmail,
        quoteCurrency: q.data.quoteCurrency as "MXN" | "USD",
        quoteTaxPct: String(Number(q.data.quoteTaxPct)),
        quoteDepositPct: String(Number(q.data.quoteDepositPct)),
        quoteUsdMxnRate: String(Number(q.data.quoteUsdMxnRate)),
        quoteValidityDays: String(q.data.quoteValidityDays),
        quoteNextNumber: String(q.data.quoteNextNumber),
        clientNextNumber: String(q.data.clientNextNumber),
        quoteTerms: q.data.quoteTerms ?? "",
      });
      setLogo(q.data.logoDataUrl ?? null);
    }
  }, [q.data, form]);

  const save = trpc.settings.update.useMutation({
    onSuccess: () => {
      utils.settings.get.invalidate();
      utils.catalog.list.invalidate();
      utils.cart.current.invalidate();
      setLogoChanged(false);
      toast.success("Configuración guardada");
    },
    onError: e => toast.error(e.message),
  });

  if (q.isLoading || !form) return <LoadingBlock />;
  if (q.error) return <ErrorBlock message={q.error.message} onRetry={() => q.refetch()} />;

  const set = (k: keyof Form) => (v: string | boolean) => setForm(f => (f ? { ...f, [k]: v } : f));
  const d = Number(form.discountPct || 0);
  const productCount = facets.data?.categories.reduce((s, c) => s + c.count, 0) ?? 0;

  return (
    <>
      <PageHeader
        eyebrow="Identidad y parámetros"
        title="Configuración"
        description="Estos datos aparecen en el encabezado de los PDF de solicitud. El logo y los datos de contacto se aplican de inmediato en todos los pedidos."
        actions={
          <Button
            className="gap-2 bg-navy hover:bg-navy-soft"
            disabled={save.isPending}
            onClick={() =>
              save.mutate({
                ...form,
                discountPct: form.discountPct || "0",
                quoteUsdMxnRate: String(Math.min(100, Math.max(1, Number(form.quoteUsdMxnRate) || 19.9))),
                quoteValidityDays: Math.max(1, Math.round(Number(form.quoteValidityDays) || 15)),
                quoteNextNumber: Math.max(1, Math.round(Number(form.quoteNextNumber) || 1)),
                clientNextNumber: Math.max(1, Math.round(Number(form.clientNextNumber) || 1)),
                ...(logoChanged ? { logoDataUrl: logo } : {}),
              })
            }
          >
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Guardar cambios
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <section className="panel p-6">
          <div className="eyebrow text-steel">Marca</div>
          <h2 className="mb-5 text-[17px] font-bold text-navy">Identidad corporativa</h2>

          <div className="flex flex-col gap-5 sm:flex-row">
            <div className="flex h-[150px] w-[150px] shrink-0 items-center justify-center rounded-xl border border-border bg-[#f8f9fb] p-3">
              <img src={logo || "/orthotech-logo-sm.png"} alt="Logo" className="max-h-full max-w-full object-contain" />
            </div>
            <div className="flex-1">
              <Label className="eyebrow mb-1.5 block">Logotipo para PDF y aplicación</Label>
              <p className="mb-3 text-[12.5px] text-muted-foreground">PNG con fondo transparente recomendado. Se optimiza automáticamente a 480 px.</p>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={async e => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      setLogo(await fileToLogoDataUrl(f));
                      setLogoChanged(true);
                    } catch {
                      toast.error("No se pudo leer la imagen");
                    } finally {
                      e.target.value = "";
                    }
                  }}
                />
                <Button variant="outline" onClick={() => fileRef.current?.click()}>
                  <ImageUp className="mr-1.5 h-4 w-4" /> Subir logo
                </Button>
                {logo && (
                  <Button
                    variant="ghost"
                    className="text-muted-foreground"
                    onClick={() => {
                      setLogo(null);
                      setLogoChanged(true);
                    }}
                  >
                    <Trash2 className="mr-1.5 h-4 w-4" /> Usar logo original
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="st-companyName" className="eyebrow mb-1.5 block">Nombre de la empresa</Label>
              <Input id="st-companyName" value={form.companyName} onChange={e => set("companyName")(e.target.value)} maxLength={160} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="st-tagline" className="eyebrow mb-1.5 block">Lema / subtítulo</Label>
              <Input id="st-tagline" value={form.tagline} onChange={e => set("tagline")(e.target.value)} maxLength={200} placeholder="Ej. Soluciones en osteosíntesis" />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="st-address" className="eyebrow mb-1.5 block">Dirección</Label>
              <Input id="st-address" value={form.address} onChange={e => set("address")(e.target.value)} maxLength={255} />
            </div>
            <div>
              <Label htmlFor="st-phone" className="eyebrow mb-1.5 block">Teléfono</Label>
              <Input id="st-phone" value={form.phone} onChange={e => set("phone")(e.target.value)} maxLength={80} />
            </div>
            <div>
              <Label htmlFor="st-email" className="eyebrow mb-1.5 block">Correo</Label>
              <Input id="st-email" value={form.email} onChange={e => set("email")(e.target.value)} maxLength={160} type="email" />
            </div>
          </div>
        </section>

        <div className="flex flex-col gap-6">
          <section className="panel p-6">
            <div className="eyebrow text-steel">Proveedor</div>
            <h2 className="mb-5 text-[17px] font-bold text-navy">Datos para la solicitud</h2>
            <div className="grid gap-4">
              <div>
                <Label htmlFor="st-supplierName" className="eyebrow mb-1.5 block">Nombre / razón social</Label>
                <Input id="st-supplierName" value={form.supplierName} onChange={e => set("supplierName")(e.target.value)} maxLength={200} placeholder="Ej. Changzhou XC Medico Technology Co., Ltd." />
              </div>
              <div>
                <Label htmlFor="st-supplierContact" className="eyebrow mb-1.5 block">Contacto</Label>
                <Input id="st-supplierContact" value={form.supplierContact} onChange={e => set("supplierContact")(e.target.value)} maxLength={255} placeholder="Ej. Sr. Wang · ventas@proveedor.com" />
              </div>
            </div>
          </section>

          <section className="panel p-6">
            <div className="eyebrow text-steel">Comercial</div>
            <h2 className="mb-5 text-[17px] font-bold text-navy">Precios y moneda</h2>
            <div className="grid gap-5">
              <div>
                <Label htmlFor="st-discountPct" className="eyebrow mb-1.5 block">Descuento del proveedor sobre precio de lista (%)</Label>
                <Input id="st-discountPct" value={form.discountPct} onChange={e => set("discountPct")(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="num w-32" />
                <p className="mt-1.5 text-[12px] text-muted-foreground">
                  {d > 0 ? `Los precios se muestran ya con −${d}% aplicado; el PDF con precios incluye el desglose lista / descuento / neto.` : "Sin descuento: se usa el precio de lista tal cual aparece en los PDFs del proveedor."}
                </p>
              </div>
              <div className="flex items-start justify-between gap-3 rounded-lg bg-muted/60 p-3">
                <div>
                  <div className="text-[13px] font-semibold text-navy">Mostrar precios en PDF por defecto</div>
                  <div className="text-[11.5px] text-muted-foreground">Cada pedido puede cambiarlo al exportar.</div>
                </div>
                <Switch checked={form.defaultShowPrices} onCheckedChange={v => set("defaultShowPrices")(v)} />
              </div>
              <div className="text-[12.5px] text-muted-foreground">
                Moneda: <span className="font-semibold text-navy">USD</span> (como en las listas de precios del proveedor).
              </div>
            </div>
          </section>

          <section className="panel p-6">
            <div className="eyebrow text-steel">Catálogo</div>
            <h2 className="mb-1 text-[17px] font-bold text-navy">{productCount.toLocaleString("es-MX")} productos cargados</h2>
            <p className="text-[12.5px] text-muted-foreground">
              Extraídos de las listas de precios del proveedor (placas, tornillos, clavos, instrumental, cajas de esterilización y cadera). Puedes agregar o editar productos desde el catálogo.
            </p>
          </section>
        </div>
      </div>

      <section className="panel mt-6 p-6">
        <div className="eyebrow text-steel">Cotizaciones y contacto</div>
        <h2 className="mb-1 text-[17px] font-bold text-navy">Datos para cotizaciones</h2>
        <p className="mb-5 max-w-3xl text-[12.5px] text-muted-foreground">
          Estos datos aparecen en el PDF de cotización y en el estado de cuenta del cliente. El correo de cotización y contacto es independiente del correo que aparece en la solicitud de pedido al proveedor.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="lg:col-span-1">
            <Label htmlFor="st-quoteEmail" className="eyebrow mb-1.5 block">Correo de cotización y contacto</Label>
            <Input id="st-quoteEmail" value={form.quoteEmail} onChange={e => set("quoteEmail")(e.target.value)} type="email" maxLength={160} placeholder="admin.orthotech@gmail.com" />
          </div>
          <div>
            <Label htmlFor="st-salesAdvisor" className="eyebrow mb-1.5 block">Asesor de venta</Label>
            <Input id="st-salesAdvisor" value={form.salesAdvisor} onChange={e => set("salesAdvisor")(e.target.value)} maxLength={160} />
          </div>
          <div>
            <Label htmlFor="st-website" className="eyebrow mb-1.5 block">Sitio web</Label>
            <Input id="st-website" value={form.website} onChange={e => set("website")(e.target.value)} maxLength={160} placeholder="Opcional" />
          </div>
          <div>
            <Label htmlFor="st-quoteCurrency" className="eyebrow mb-1.5 block">Moneda de cotización</Label>
            <Select value={form.quoteCurrency} onValueChange={v => set("quoteCurrency")(v as "MXN" | "USD")}>
              <SelectTrigger id="st-quoteCurrency" className="mt-0"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="MXN">MXN — Peso mexicano</SelectItem>
                <SelectItem value="USD">USD — Dólar</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="st-quoteTaxPct" className="eyebrow mb-1.5 block">IVA por defecto (%)</Label>
            <Input id="st-quoteTaxPct" value={form.quoteTaxPct} onChange={e => set("quoteTaxPct")(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="num w-32" />
          </div>
          <div>
            <Label htmlFor="st-quoteUsdMxnRate" className="eyebrow mb-1.5 block">Tipo de cambio USD → MXN</Label>
            <Input id="st-quoteUsdMxnRate" value={form.quoteUsdMxnRate} onChange={e => set("quoteUsdMxnRate")(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="num w-32" />
            <p className="mt-1 text-[11px] text-muted-foreground">Convierte el precio de lista (USD) a MXN al agregar productos a una cotización.</p>
          </div>
          <div>
            <Label htmlFor="st-quoteDepositPct" className="eyebrow mb-1.5 block">Pago inicial por defecto (%)</Label>
            <Input id="st-quoteDepositPct" value={form.quoteDepositPct} onChange={e => set("quoteDepositPct")(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="num w-32" />
          </div>
          <div>
            <Label htmlFor="st-quoteValidityDays" className="eyebrow mb-1.5 block">Días de vigencia</Label>
            <Input id="st-quoteValidityDays" value={form.quoteValidityDays} onChange={e => set("quoteValidityDays")(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className="num w-32" />
          </div>
          <div>
            <Label htmlFor="st-quoteNextNumber" className="eyebrow mb-1.5 block">Siguiente número de cotización</Label>
            <Input id="st-quoteNextNumber" value={form.quoteNextNumber} onChange={e => set("quoteNextNumber")(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className="num w-32" />
            <p className="mt-1 text-[11px] text-muted-foreground">Ajusta la secuencia (p. ej. continúa tu numeración de Excel).</p>
          </div>
          <div>
            <Label htmlFor="st-clientNextNumber" className="eyebrow mb-1.5 block">Siguiente ID de cliente</Label>
            <Input id="st-clientNextNumber" value={form.clientNextNumber} onChange={e => set("clientNextNumber")(e.target.value.replace(/\D/g, ""))} inputMode="numeric" className="num w-32" />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <Label htmlFor="st-quoteTerms" className="eyebrow mb-1.5 block">Términos por defecto (vacío = los estándar de 50 % antes de la entrega)</Label>
            <textarea id="st-quoteTerms" value={form.quoteTerms} onChange={e => set("quoteTerms")(e.target.value)} rows={4} maxLength={4000} className="w-full rounded-md border border-input bg-white px-3 py-2 text-[13px] shadow-xs outline-none focus-visible:border-ring" />
            <p className="mt-1 text-[11px] text-muted-foreground">Una línea por término. Puedes usar {"{deposit}"} y {"{depositAmount}"} para insertar el porcentaje y el monto del pago inicial.</p>
          </div>
        </div>
      </section>
    </>
  );
}
