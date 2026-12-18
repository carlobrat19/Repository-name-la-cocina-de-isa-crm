import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fechaIso = /^\d{4}-\d{2}-\d{2}$/;
const respuesta = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
  const bearer = request.headers.get("authorization");
  if (!bearer?.startsWith("Bearer ")) return respuesta("Inicia sesión para registrar devoluciones", 401);
  const token = bearer.slice(7).trim();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !publishableKey) return respuesta("La conexión de Isa no está configurada", 503);

  let datos: { pagoId?: unknown; fecha?: unknown; referencia?: unknown };
  try {
    const cuerpo: unknown = await request.json();
    if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return respuesta("Solicitud inválida", 400);
    datos = cuerpo as typeof datos;
  } catch { return respuesta("Solicitud inválida", 400); }
  const pagoId = typeof datos.pagoId === "string" ? datos.pagoId : "";
  const fecha = typeof datos.fecha === "string" ? datos.fecha : "";
  const referencia = typeof datos.referencia === "string" ? datos.referencia.trim() : "";
  const hoyGuatemala = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Guatemala", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  if (!uuid.test(pagoId) || !fechaIso.test(fecha) || fecha > hoyGuatemala || !referencia || referencia.length > 180) return respuesta("Pago, fecha o referencia inválidos", 400);

  const db = createClient(url, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: auth, error: authError } = await db.auth.getUser(token);
  if (authError || !auth.user) return respuesta("Sesión inválida", 401);

  const { data: pago, error: errorPago } = await db.from("pagos")
    .select("id,pedido_id,monto,metodo,fecha").eq("id", pagoId).maybeSingle();
  if (errorPago || !pago?.pedido_id) return respuesta("No se pudo verificar el pago original", 403);
  const monto = Number(pago.monto);
  if (!Number.isFinite(monto) || monto <= 0 || fecha < pago.fecha) return respuesta("Fecha o monto de devolución inválidos", 400);

  const [pedidoRespuesta, facturaRespuesta, cobroRespuesta, devolucionRespuesta] = await Promise.all([
    db.from("pedidos").select("id,codigo,estado").eq("id", pago.pedido_id).maybeSingle(),
    db.from("facturas").select("estado").eq("pedido_id", pago.pedido_id),
    db.from("movimientos_caja").select("id,cuenta,cuenta_id,metodo_pago,monto").eq("origen", "pago").eq("origen_id", pagoId).maybeSingle(),
    db.from("movimientos_caja").select("id").eq("origen", "devolucion_pago").eq("origen_id", pagoId).maybeSingle(),
  ]);
  if (pedidoRespuesta.error || facturaRespuesta.error || cobroRespuesta.error || devolucionRespuesta.error) return respuesta("No se pudo conciliar pago, pedido y caja", 403);
  const pedido = pedidoRespuesta.data;
  const cobro = cobroRespuesta.data;
  if (!pedido || pedido.estado !== "Cancelado") return respuesta("Solo se devuelve un pago de un pedido cancelado", 409);
  if (facturaRespuesta.data?.some((factura) => /emitid/i.test(factura.estado || ""))) return respuesta("El pedido tiene factura emitida; revisa primero su ajuste documental", 409);
  if (!cobro?.cuenta || Number(cobro.monto) !== monto) return respuesta("El cobro original no está conciliado en caja", 409);
  if (devolucionRespuesta.data) return NextResponse.json({ id: devolucionRespuesta.data.id, duplicated: true });

  const { data: devolucion, error } = await db.from("movimientos_caja").insert({
    tipo: "Gasto",
    categoria: "Devolución de pedido",
    descripcion: `${pedido.codigo || "Pedido"} · devolución del pago ${pagoId} · ${referencia}`,
    monto,
    fecha,
    cuenta: cobro.cuenta,
    cuenta_id: cobro.cuenta_id,
    metodo_pago: cobro.metodo_pago || pago.metodo,
    pedido_id: pedido.id,
    origen: "devolucion_pago",
    origen_id: pagoId,
    creado_por: auth.user.id,
  }).select("id").single();
  if (error?.code === "23505") return NextResponse.json({ duplicated: true });
  if (error || !devolucion) return respuesta("No se pudo registrar la devolución; revisa tus permisos de Caja", 403);
  return NextResponse.json({ id: devolucion.id, duplicated: false }, { status: 201 });
}
