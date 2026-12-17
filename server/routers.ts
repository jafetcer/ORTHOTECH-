import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  burnTime,
  clearSessionCookie,
  clientIp,
  createSessionToken,
  getUserByEmail,
  hashPassword,
  isRole,
  loginRateCheck,
  loginRateFail,
  loginRateReset,
  setSessionCookie,
  touchUser,
  verifyPassword,
  type SessionUser,
} from "./auth";
import { setUserPassword } from "./db";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import * as svc from "./services";
import * as qsvc from "./quotes";
import * as usvc from "./users";

const money = z.string().regex(/^\d+(\.\d{1,2})?$/, "Precio inválido");

const quoteItemInput = z.object({
  productId: z.number().int().nullable().optional(),
  code: z.string().max(64).optional(),
  nameEs: z.string().min(1).max(255),
  nameEn: z.string().max(255).optional(),
  system: z.string().max(160).optional(),
  size: z.string().max(160).optional(),
  unit: z.string().max(16).optional(),
  imageKey: z.string().max(32).optional(),
  description: z.string().max(8000).nullable().optional(),
  quantity: z.number().int().min(1).max(100000),
  unitPrice: z.union([z.number().min(0).max(99999999), money]),
});

const quoteInput = z.object({
  clientId: z.number().int(),
  quoteDate: z.string().max(10),
  validUntil: z.string().max(10).optional(),
  currency: z.string().max(8).optional(),
  taxPct: z.union([z.number().min(0).max(100), money]).optional(),
  depositPct: z.union([z.number().min(0).max(100), money]).optional(),
  requisition: z.string().max(120).optional(),
  terms: z.string().max(4000).nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  items: z.array(quoteItemInput).max(200),
});

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),

    login: publicProcedure
      .input(
        z.object({
          email: z.string().trim().email("Correo inválido").max(320),
          password: z.string().min(1, "Escribe tu contraseña").max(200),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const email = input.email.toLowerCase();
        const rl = loginRateCheck(`${clientIp(ctx.req)}|${email}`);
        if (!rl.ok) {
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message: `Demasiados intentos. Intenta de nuevo en ${rl.mins} min.`,
          });
        }
        const user = await getUserByEmail(email);
        const ok = user?.passwordHash
          ? await verifyPassword(input.password, user.passwordHash)
          : await burnTime(input.password).then(() => false);
        // Mensaje genérico en todos los casos (no revela si el correo existe o está bloqueado).
        if (!user || !ok || !user.active || !isRole(user.role)) {
          loginRateFail(`${clientIp(ctx.req)}|${email}`);
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Correo o contraseña incorrectos" });
        }
        loginRateReset(`${clientIp(ctx.req)}|${email}`);
        await touchUser(user.id);
        setSessionCookie(ctx.res, await createSessionToken(user));
        const out: SessionUser = {
          id: user.id,
          openId: user.openId,
          name: user.name,
          email: user.email,
          role: user.role,
          loginMethod: user.loginMethod,
          teamRole: user.teamRole,
          lastSignedIn: new Date(),
          mustChangePassword: user.mustChangePassword,
        };
        return out;
      }),

    changePassword: protectedProcedure
      .input(
        z.object({
          current: z.string().min(1).max(200),
          next: z.string().max(200),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const user = await getUserByEmail(ctx.user.email ?? "");
        if (!user?.passwordHash || !(await verifyPassword(input.current, user.passwordHash))) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "La contraseña actual no es correcta" });
        }
        if (await verifyPassword(input.next, user.passwordHash)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "La nueva contraseña debe ser distinta a la actual" });
        }
        usvc.validatePassword(input.next);
        await setUserPassword(user.id, await hashPassword(input.next), { mustChange: false });
        // Renueva la sesión actual con la nueva versión (las demás sesiones quedan cerradas).
        const fresh = await getUserByEmail(user.email ?? "");
        if (fresh) setSessionCookie(ctx.res, await createSessionToken(fresh));
        return { success: true } as const;
      }),

    logout: publicProcedure.mutation(({ ctx }) => {
      clearSessionCookie(ctx.res);
      return { success: true } as const;
    }),
  }),

  users: router({
    list: adminProcedure.query(() => usvc.listUsers()),
    create: adminProcedure
      .input(
        z.object({
          name: z.string().trim().min(2, "Escribe el nombre").max(160),
          email: z.string().trim().email("Correo inválido").max(320),
          role: usvc.userSchemas.role,
          password: z.string().min(1).max(200),
        })
      )
      .mutation(({ input, ctx }) => usvc.createUser(input, ctx.user)),
    update: adminProcedure
      .input(
        z.object({
          id: z.number().int(),
          name: z.string().trim().min(2).max(160).optional(),
          role: usvc.userSchemas.role.optional(),
          active: z.boolean().optional(),
        })
      )
      .mutation(({ input, ctx }) => usvc.updateUser(input, ctx.user)),
    resetPassword: adminProcedure
      .input(z.object({ id: z.number().int(), password: z.string().min(1).max(200) }))
      .mutation(({ input, ctx }) => usvc.resetUserPassword(input, ctx.user)),
    delete: adminProcedure
      .input(z.object({ id: z.number().int() }))
      .mutation(({ input, ctx }) => usvc.deleteUser(input, ctx.user)),
  }),

  settings: router({
    get: protectedProcedure.query(() => svc.getSettings()),
    update: adminProcedure
      .input(
        z.object({
          companyName: z.string().max(160).optional(),
          tagline: z.string().max(200).optional(),
          address: z.string().max(255).optional(),
          phone: z.string().max(80).optional(),
          email: z.string().max(160).optional(),
          supplierName: z.string().max(200).optional(),
          supplierContact: z.string().max(255).optional(),
          discountPct: money.optional(),
          defaultShowPrices: z.boolean().optional(),
          logoDataUrl: z.string().max(2_500_000).nullable().optional(),
          /* --- Cotizaciones (agregado 2026-12) --- */
          salesAdvisor: z.string().max(160).optional(),
          website: z.string().max(160).optional(),
          quoteEmail: z.string().max(160).optional(),
          quoteTaxPct: money.optional(),
          quoteCurrency: z.enum(["MXN", "USD"]).optional(),
          quoteDepositPct: money.optional(),
          quoteUsdMxnRate: money.optional(),
          quoteValidityDays: z.number().int().min(1).max(365).optional(),
          quoteTerms: z.string().max(4000).nullable().optional(),
          quoteNextNumber: z.number().int().min(1).max(10_000_000).optional(),
          clientNextNumber: z.number().int().min(1).max(10_000_000).optional(),
        })
      )
      .mutation(({ input }) => {
        const patch: Record<string, unknown> = { ...input };
        if (patch.discountPct !== undefined) {
          const v = Number(patch.discountPct);
          if (v < 0 || v > 90) throw new Error("El descuento debe estar entre 0 y 90 %");
        }
        if (patch.quoteTaxPct !== undefined && (Number(patch.quoteTaxPct) < 0 || Number(patch.quoteTaxPct) > 100))
          throw new Error("El IVA debe estar entre 0 y 100 %");
        if (patch.quoteDepositPct !== undefined && (Number(patch.quoteDepositPct) < 0 || Number(patch.quoteDepositPct) > 100))
          throw new Error("El % de pago inicial debe estar entre 0 y 100");
        if (patch.quoteUsdMxnRate !== undefined && (Number(patch.quoteUsdMxnRate) < 1 || Number(patch.quoteUsdMxnRate) > 100))
          throw new Error("El tipo de cambio USD → MXN debe estar entre 1 y 100");
        if (patch.quoteEmail !== undefined && patch.quoteEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(patch.quoteEmail)))
          throw new Error("El correo de cotización no es válido");
        return svc.updateSettings(patch);
      }),
  }),

  catalog: router({
    list: protectedProcedure
      .input(
        z.object({
          q: z.string().max(100).optional(),
          category: z.string().max(40).optional(),
          system: z.string().max(160).optional(),
          page: z.number().int().min(1).optional(),
          pageSize: z.number().int().min(10).max(200).optional(),
        })
      )
      .query(({ input }) => svc.listProducts(input)),
    facets: protectedProcedure.query(() => svc.productFacets()),
    get: protectedProcedure.input(z.object({ id: z.number().int() })).query(({ input }) => svc.getProduct(input.id)),
    create: protectedProcedure
      .input(
        z.object({
          code: z.string().min(1).max(64),
          nameEn: z.string().max(255),
          nameEs: z.string().max(255),
          system: z.string().max(160),
          category: z.string().max(40),
          size: z.string().max(160).optional(),
          unit: z.string().max(16).optional(),
          priceList: money.optional(),
        })
      )
      .mutation(({ input }) => svc.createProduct(input)),
    update: protectedProcedure
      .input(
        z.object({
          id: z.number().int(),
          nameEn: z.string().max(255).optional(),
          nameEs: z.string().max(255).optional(),
          system: z.string().max(160).optional(),
          category: z.string().max(40).optional(),
          size: z.string().max(160).optional(),
          unit: z.string().max(16).optional(),
          priceList: money.optional(),
          active: z.boolean().optional(),
        })
      )
      .mutation(({ input }) => {
        const { id, ...patch } = input;
        return svc.updateProduct(id, patch);
      }),
  }),

  cart: router({
    current: protectedProcedure.query(async () => svc.getOrderWithItems((await svc.getOpenOrder()).id)),
    add: protectedProcedure
      .input(
        z.object({
          productId: z.number().int().optional().nullable(),
          code: z.string().max(64).optional(),
          nameEs: z.string().max(255).optional(),
          system: z.string().max(160).optional(),
          size: z.string().max(160).optional(),
          unit: z.string().max(16).optional(),
          quantity: z.number().int().min(1).max(100000),
          reference: z.string().max(160).optional(),
          notes: z.string().max(255).optional(),
        })
      )
      .mutation(({ input }) => svc.addOrderItem(input)),
    addMany: protectedProcedure
      .input(
        z.object({
          items: z
            .array(
              z.object({
                productId: z.number().int().optional().nullable(),
                code: z.string().max(64).optional(),
                nameEs: z.string().max(255).optional(),
                system: z.string().max(160).optional(),
                size: z.string().max(160).optional(),
                unit: z.string().max(16).optional(),
                quantity: z.number().int().min(1).max(100000),
                reference: z.string().max(160).optional(),
                notes: z.string().max(255).optional(),
              })
            )
            .min(1)
            .max(500),
        })
      )
      .mutation(async ({ input }) => {
        for (const it of input.items) await svc.addOrderItem(it);
        return svc.getOrderWithItems((await svc.getOpenOrder()).id);
      }),
    updateItem: protectedProcedure
      .input(
        z.object({
          id: z.number().int(),
          quantity: z.number().int().min(1).max(100000).optional(),
          reference: z.string().max(160).optional(),
          notes: z.string().max(255).optional(),
          unitPrice: money.optional(),
        })
      )
      .mutation(({ input }) => {
        const { id, ...patch } = input;
        return svc.updateOrderItem(id, patch);
      }),
    removeItem: protectedProcedure.input(z.object({ id: z.number().int() })).mutation(({ input }) => svc.removeOrderItem(input.id)),
    clear: protectedProcedure.input(z.object({ orderId: z.number().int() })).mutation(({ input }) => svc.clearOrder(input.orderId)),
    updateMeta: protectedProcedure
      .input(
        z.object({
          orderId: z.number().int(),
          notes: z.string().max(2000).optional(),
          showPrices: z.boolean().optional(),
          showImages: z.boolean().optional(),
          weekLabel: z.string().max(32).optional(),
        })
      )
      .mutation(({ input }) => {
        const { orderId, ...patch } = input;
        return svc.updateOrderMeta(orderId, patch);
      }),
    close: protectedProcedure.input(z.object({ orderId: z.number().int() })).mutation(({ input }) => svc.closeOrder(input.orderId)),
  }),

  orders: router({
    list: protectedProcedure
      .input(
        z.object({
          status: z.string().max(20).optional(),
          q: z.string().max(32).optional(),
          page: z.number().int().min(1).optional(),
          pageSize: z.number().int().min(10).max(100).optional(),
        })
      )
      .query(({ input }) => svc.listOrders(input)),
    get: protectedProcedure.input(z.object({ id: z.number().int() })).query(({ input }) => svc.getOrderWithItems(input.id)),
    duplicate: protectedProcedure.input(z.object({ id: z.number().int() })).mutation(({ input }) => svc.duplicateOrder(input.id)),
    setStatus: protectedProcedure
      .input(z.object({ id: z.number().int(), status: z.enum(["abierto", "cerrado", "enviado", "recibido"]) }))
      .mutation(({ input }) => svc.setOrderStatus(input.id, input.status)),
  }),

  inventory: router({
    list: protectedProcedure
      .input(
        z.object({
          q: z.string().max(100).optional(),
          filter: z.enum(["all", "low", "out", "tracked"]).optional(),
          category: z.string().max(40).optional(),
          page: z.number().int().min(1).optional(),
          pageSize: z.number().int().min(10).max(200).optional(),
        })
      )
      .query(({ input }) => svc.listInventory(input)),
    summary: protectedProcedure.query(() => svc.inventorySummary()),
    low: protectedProcedure.input(z.object({ limit: z.number().int().min(1).max(100).optional() }).optional()).query(({ input }) =>
      svc.inventoryLow(input?.limit ?? 8)
    ),
    entry: protectedProcedure
      .input(z.object({ productId: z.number().int(), quantity: z.number().int().min(1).max(100000), reason: z.string().max(255).optional(), reference: z.string().max(160).optional() }))
      .mutation(({ input }) => svc.inventoryEntry(input)),
    exit: protectedProcedure
      .input(z.object({ productId: z.number().int(), quantity: z.number().int().min(1).max(100000), reason: z.string().max(255).optional(), reference: z.string().max(160).optional() }))
      .mutation(({ input }) => svc.inventoryExit(input)),
    adjust: protectedProcedure
      .input(z.object({ productId: z.number().int(), quantity: z.number().int().min(0).max(1000000), reason: z.string().max(255).optional() }))
      .mutation(({ input }) => svc.inventoryAdjust(input)),
    setMinStock: protectedProcedure
      .input(z.object({ productId: z.number().int(), minStock: z.number().int().min(0).max(1000000), location: z.string().max(120).optional() }))
      .mutation(({ input }) => svc.setMinStock(input.productId, input.minStock, input.location)),
    movements: protectedProcedure
      .input(z.object({ productId: z.number().int().optional(), limit: z.number().int().min(1).max(500).optional() }).optional())
      .query(({ input }) => svc.listMovements(input ?? {})),
    suggestions: protectedProcedure.query(() => svc.restockSuggestions()),
  }),

  dashboard: router({
    summary: protectedProcedure.query(() => svc.dashboardSummary()),
  }),

  /* ---------------- Cotizaciones y clientes (agregado 2026-12) ---------------- */
  clients: router({
    list: protectedProcedure
      .input(z.object({ q: z.string().max(100).optional(), page: z.number().int().min(1).optional(), pageSize: z.number().int().min(5).max(200).optional() }).optional())
      .query(({ input }) => qsvc.listClients(input ?? {})),
    get: protectedProcedure.input(z.object({ id: z.number().int() })).query(({ input }) => qsvc.getClient(input.id)),
    create: protectedProcedure
      .input(
        z.object({
          name: z.string().min(1).max(200),
          contactName: z.string().max(160).optional(),
          email: z.string().max(160).optional(),
          phone: z.string().max(80).optional(),
          address: z.string().max(255).optional(),
          city: z.string().max(120).optional(),
          rfc: z.string().max(20).optional(),
          notes: z.string().max(4000).nullable().optional(),
        })
      )
      .mutation(({ input }) => qsvc.createClient(input)),
    update: protectedProcedure
      .input(
        z.object({
          id: z.number().int(),
          name: z.string().min(1).max(200).optional(),
          contactName: z.string().max(160).optional(),
          email: z.string().max(160).optional(),
          phone: z.string().max(80).optional(),
          address: z.string().max(255).optional(),
          city: z.string().max(120).optional(),
          rfc: z.string().max(20).optional(),
          notes: z.string().max(4000).nullable().optional(),
          active: z.boolean().optional(),
        })
      )
      .mutation(({ input }) => {
        const { id, ...rest } = input;
        return qsvc.updateClient(id, rest);
      }),
    delete: protectedProcedure.input(z.object({ id: z.number().int() })).mutation(({ input }) => qsvc.deleteClient(input.id)),
    statement: protectedProcedure.input(z.object({ clientId: z.number().int() })).query(({ input }) => qsvc.accountStatement(input.clientId)),
  }),

  quotes: router({
    list: protectedProcedure
      .input(
        z.object({
          q: z.string().max(100).optional(),
          status: z.string().max(20).optional(),
          clientId: z.number().int().optional(),
          page: z.number().int().min(1).optional(),
          pageSize: z.number().int().min(10).max(200).optional(),
        })
      )
      .query(({ input }) => qsvc.listQuotes(input)),
    get: protectedProcedure.input(z.object({ id: z.number().int() })).query(({ input }) => qsvc.getQuote(input.id)),
    nextNumber: protectedProcedure.query(() => qsvc.nextQuotePreview()),
    pdfData: protectedProcedure.input(z.object({ id: z.number().int() })).query(({ input }) => qsvc.quotePdfData(input.id)),
    create: protectedProcedure.input(quoteInput).mutation(({ input }) => qsvc.createQuote(input)),
    update: protectedProcedure.input(z.object({ id: z.number().int(), data: quoteInput })).mutation(({ input }) => qsvc.updateQuote(input.id, input.data)),
    duplicate: protectedProcedure.input(z.object({ id: z.number().int() })).mutation(({ input }) => qsvc.duplicateQuote(input.id)),
    setStatus: protectedProcedure
      .input(z.object({ id: z.number().int(), status: z.enum(["borrador", "enviada", "autorizada", "rechazada", "cancelada"]) }))
      .mutation(({ input }) => qsvc.setQuoteStatus(input.id, input.status)),
    delete: protectedProcedure.input(z.object({ id: z.number().int() })).mutation(({ input }) => qsvc.deleteQuote(input.id)),
    addPayment: protectedProcedure
      .input(
        z.object({
          quoteId: z.number().int(),
          paymentDate: z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/, "Formato dd/mm/aaaa"),
          amount: z.union([z.number(), money]),
          method: z.string().max(40).optional(),
          reference: z.string().max(120).optional(),
          notes: z.string().max(255).optional(),
        })
      )
      .mutation(({ input }) => qsvc.addPayment(input)),
    deletePayment: protectedProcedure.input(z.object({ id: z.number().int() })).mutation(({ input }) => qsvc.deletePayment(input.id)),
  }),
});

export type AppRouter = typeof appRouter;
