"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { moneda } from "@/lib/crm";
import { supabase } from "@/lib/supabase";
import { cargarTodasLasPaginas } from "@/lib/cargar-paginas";
import { type DetalleParaTendencia } from "./tendencia-productos";

type PedidoTendencia = { id: string; fecha_creacion: string | null; fecha_entrega: string | null; estado: string | null; pago_estado: string | null; total: number | string | null };
type MovimientoTendencia = { id: string; fecha: string | null; tipo: string | null; categoria: string | null; monto: number | string | null };
type Mes = { mes: string; generados: number; cancelados: number; entregados: number; pagados: number; montoGenerado: number; montoCancelado: number; montoEntregado: number; montoPagado: number; ingresos: number; gastos: number; neto: number };
type PedidoProductoAnual = { id: string; fecha_pedido: string | null; fecha_creacion: string | null; fecha_entrega: string | null; fecha_pago_completo: string | null; estado: string | null; pago_estado: string | null; saldo_pendiente: number | string | null };
type PagoAnual = { pedido_id: string | null; fecha: string | null; monto: number | string | null };
type MesComercial = { mes: string; vendido: number; cobrado: number; ganancia: number; unidades: number; unidadesPagadas: number; unidadesLiquidadas: number; pedidos: number; pedidosPagados: number; porcentajePedidosPagados: number; margen: number; gananciaCerrada: number; porcentajeCobrado: number; porcentajeUnidadesPagadas: number; participacionVentas: number; faltantes: number; faltantesCerrados: number };

const nombresMes = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const normalizar = (valor: string | null) => (valor || "").trim().toLowerCase();
const esCancelado = (estado: string | null) => ["cancelado", "anulado"].includes(normalizar(estado));
const numero = (valor: number | string | null) => Number(valor || 0);
const formatoEje = (valor: number) => valor >= 1000 ? `${(valor / 1000).toFixed(0)} mil` : String(valor);

export default function TendenciasReportes({ pedidosProductos, detallesProductos, pagosPedidos, entregaDesde, entregaHasta, onActualizar, cargandoDatos }: { pedidosProductos: PedidoProductoAnual[]; detallesProductos: DetalleParaTendencia[]; pagosPedidos: PagoAnual[]; entregaDesde: string; entregaHasta: string; onActualizar: () => Promise<void>; cargandoDatos: boolean }) {
  const [anio, setAnio] = useState(() => new Date().getFullYear());
  const [mesDetalle, setMesDetalle] = useState(() => new Date().getMonth());
  const [medidaComercial, setMedidaComercial] = useState<"capital" | "unidades" | "porcentaje">("capital");
  const [pedidos, setPedidos] = useState<PedidoTendencia[]>([]);
  const [movimientos, setMovimientos] = useState<MovimientoTendencia[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    setCargando(true); setError("");
    const inicio = `${anio}-01-01`;
    const fin = `${anio + 1}-01-01`;
    const [pedidosRes, movimientosRes] = await Promise.all([
      cargarTodasLasPaginas((desde, hasta) => supabase.from("pedidos").select("id,fecha_creacion,fecha_entrega,estado,pago_estado,total").gte("fecha_creacion", inicio).lt("fecha_creacion", fin).order("fecha_creacion").order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("movimientos_caja").select("id,fecha,tipo,categoria,monto").gte("fecha", inicio).lt("fecha", fin).order("fecha").order("id").range(desde, hasta)),
    ]);
    if (pedidosRes.error || movimientosRes.error) setError(`No se pudieron cargar las tendencias: ${(pedidosRes.error || movimientosRes.error)?.message}`);
    setPedidos((pedidosRes.data || []) as PedidoTendencia[]);
    setMovimientos((movimientosRes.data || []) as MovimientoTendencia[]);
    setCargando(false);
  }, [anio]);

  useEffect(() => { const timer = window.setTimeout(() => void cargar(), 0); return () => window.clearTimeout(timer); }, [cargar]);

  const meses = useMemo(() => {
    const resultado: Mes[] = nombresMes.map((mes) => ({ mes, generados: 0, cancelados: 0, entregados: 0, pagados: 0, montoGenerado: 0, montoCancelado: 0, montoEntregado: 0, montoPagado: 0, ingresos: 0, gastos: 0, neto: 0 }));
    for (const pedido of pedidos) {
      const entrega = (pedido.fecha_entrega || "").slice(0, 10);
      if ((entregaDesde || entregaHasta) && (!entrega || (entregaDesde && entrega < entregaDesde) || (entregaHasta && entrega > entregaHasta))) continue;
      const indice = Number(pedido.fecha_creacion?.slice(5, 7)) - 1;
      if (!resultado[indice]) continue;
      const mes = resultado[indice]; const monto = numero(pedido.total);
      mes.generados++; mes.montoGenerado += monto;
      if (esCancelado(pedido.estado)) { mes.cancelados++; mes.montoCancelado += monto; continue; }
      if (normalizar(pedido.estado) === "entregado") { mes.entregados++; mes.montoEntregado += monto; }
      if (normalizar(pedido.pago_estado) === "pagado") { mes.pagados++; mes.montoPagado += monto; }
    }
    for (const movimiento of movimientos) {
      const indice = Number(movimiento.fecha?.slice(5, 7)) - 1;
      if (!resultado[indice]) continue;
      if (normalizar(movimiento.tipo) === "ingreso") resultado[indice].ingresos += numero(movimiento.monto);
      if (["gasto", "egreso"].includes(normalizar(movimiento.tipo))) resultado[indice].gastos += numero(movimiento.monto);
    }
    resultado.forEach((mes) => { mes.neto = mes.ingresos - mes.gastos; });
    return resultado;
  }, [pedidos, movimientos, entregaDesde, entregaHasta]);

  const pedidosComerciales = useMemo(() => pedidosProductos.filter((pedido) => !esCancelado(pedido.estado)), [pedidosProductos]);
  const mesesComerciales = useMemo(() => {
    const resultado: MesComercial[] = nombresMes.map((mes) => ({ mes, vendido: 0, cobrado: 0, ganancia: 0, unidades: 0, unidadesPagadas: 0, unidadesLiquidadas: 0, pedidos: 0, pedidosPagados: 0, porcentajePedidosPagados: 0, margen: 0, gananciaCerrada: 0, porcentajeCobrado: 0, porcentajeUnidadesPagadas: 0, participacionVentas: 0, faltantes: 0, faltantesCerrados: 0 }));
    const validos = new Map(pedidosComerciales.map((pedido) => [pedido.id, pedido]));
    for (const pedido of pedidosComerciales) {
      const fechaPedido = (pedido.fecha_pedido || pedido.fecha_creacion || "").slice(0, 10);
      if (fechaPedido.slice(0, 4) !== String(anio)) continue;
      const mes = resultado[Number(fechaPedido.slice(5, 7)) - 1];
      if (!mes) continue;
      mes.pedidos++;
      if (normalizar(pedido.pago_estado) === "pagado" && numero(pedido.saldo_pendiente) <= 0) mes.pedidosPagados++;
    }
    for (const detalle of detallesProductos) {
      const pedido = validos.get(detalle.pedido_id);
      if (!pedido) continue;
      const fechaPedido = (pedido.fecha_pedido || pedido.fecha_creacion || "").slice(0, 10);
      const venta = numero(detalle.cantidad) * numero(detalle.precio);
      const ganancia = venta - numero(detalle.cantidad) * numero(detalle.costo);
      const sinCosto = numero(detalle.precio) > 0 && (detalle.costo == null || numero(detalle.costo) <= 0);
      const fechaPagoCompleto = (pedido.fecha_pago_completo || "").slice(0, 10);
      if (fechaPagoCompleto.slice(0, 4) === String(anio)) {
        const mesPago = resultado[Number(fechaPagoCompleto.slice(5, 7)) - 1];
        if (mesPago) mesPago.unidadesLiquidadas += numero(detalle.cantidad);
      }
      if (fechaPedido.slice(0, 4) === String(anio)) {
        const mes = resultado[Number(fechaPedido.slice(5, 7)) - 1];
        if (mes) { mes.vendido += venta; if (sinCosto) mes.faltantes++; else mes.ganancia += ganancia; mes.unidades += numero(detalle.cantidad); if (normalizar(pedido.pago_estado) === "pagado" && numero(pedido.saldo_pendiente) <= 0) mes.unidadesPagadas += numero(detalle.cantidad); }
      }
      // Es un estimado de pedidos cerrados, ubicado por la fecha de entrega programada.
      const fechaEntrega = (pedido.fecha_entrega || "").slice(0, 10);
      if (fechaEntrega.slice(0, 4) === String(anio) && normalizar(pedido.estado) === "entregado" && normalizar(pedido.pago_estado) === "pagado" && numero(pedido.saldo_pendiente) <= 0) {
        const mes = resultado[Number(fechaEntrega.slice(5, 7)) - 1];
        if (mes) { if (sinCosto) mes.faltantesCerrados++; else mes.gananciaCerrada += ganancia; }
      }
    }
    for (const pago of pagosPedidos) {
      if (!pago.pedido_id || !validos.has(pago.pedido_id) || pago.fecha?.slice(0, 4) !== String(anio)) continue;
      const mes = resultado[Number(pago.fecha.slice(5, 7)) - 1];
      if (mes) mes.cobrado += numero(pago.monto);
    }
    const ventaAnual = resultado.reduce((suma, mes) => suma + mes.vendido, 0);
    resultado.forEach((mes) => { mes.margen = mes.vendido ? mes.ganancia / mes.vendido * 100 : 0; mes.porcentajeCobrado = mes.vendido ? mes.cobrado / mes.vendido * 100 : 0; mes.porcentajeUnidadesPagadas = mes.unidades ? mes.unidadesPagadas / mes.unidades * 100 : 0; mes.porcentajePedidosPagados = mes.pedidos ? mes.pedidosPagados / mes.pedidos * 100 : 0; mes.participacionVentas = ventaAnual ? mes.vendido / ventaAnual * 100 : 0; });
    return resultado;
  }, [anio, pedidosComerciales, detallesProductos, pagosPedidos]);
  const totalComercial = mesesComerciales.reduce((total, mes) => ({ vendido: total.vendido + mes.vendido, cobrado: total.cobrado + mes.cobrado, ganancia: total.ganancia + mes.ganancia, unidades: total.unidades + mes.unidades, unidadesPagadas: total.unidadesPagadas + mes.unidadesPagadas, gananciaCerrada: total.gananciaCerrada + mes.gananciaCerrada, faltantes: total.faltantes + mes.faltantes }), { vendido: 0, cobrado: 0, ganancia: 0, unidades: 0, unidadesPagadas: 0, gananciaCerrada: 0, faltantes: 0 });

  const categorias = useMemo(() => {
    const agrupar = (tipo: "ingreso" | "gasto") => {
      const totales = new Map<string, { categoria: string; monto: number; movimientos: number }>();
      movimientos.filter((movimiento) => Number(movimiento.fecha?.slice(5, 7)) === mesDetalle + 1 && normalizar(movimiento.tipo) === tipo).forEach((movimiento) => {
        const categoria = movimiento.categoria?.trim() || "Sin categoría";
        const actual = totales.get(categoria) || { categoria, monto: 0, movimientos: 0 };
        actual.monto += numero(movimiento.monto); actual.movimientos++;
        totales.set(categoria, actual);
      });
      return [...totales.values()].sort((a, b) => b.monto - a.monto);
    };
    return { ingresos: agrupar("ingreso"), gastos: agrupar("gasto") };
  }, [movimientos, mesDetalle]);

  const total = meses.reduce((actual, mes) => ({ generados: actual.generados + mes.generados, cancelados: actual.cancelados + mes.cancelados, entregados: actual.entregados + mes.entregados, pagados: actual.pagados + mes.pagados, montoGenerado: actual.montoGenerado + mes.montoGenerado, montoCancelado: actual.montoCancelado + mes.montoCancelado, montoEntregado: actual.montoEntregado + mes.montoEntregado, montoPagado: actual.montoPagado + mes.montoPagado }), { generados: 0, cancelados: 0, entregados: 0, pagados: 0, montoGenerado: 0, montoCancelado: 0, montoEntregado: 0, montoPagado: 0 });

  return <div className="space-y-6">
    <section className="flex flex-wrap items-end justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><div><h2 className="text-xl font-black text-slate-950">Tendencias anuales</h2><p className="mt-1 text-sm text-slate-600">Los 12 meses se muestran aunque todavía no haya movimientos. El filtro de entrega aplica a pedidos y productos; ingresos y gastos conservan la fecha del movimiento.</p></div><div className="flex items-center gap-2"><label htmlFor="anio-tendencias" className="text-sm font-bold text-slate-700">Año</label><input id="anio-tendencias" type="number" min="2020" max="2100" value={anio} onChange={(event) => { const valor = Number(event.target.value); if (valor >= 2020 && valor <= 2100) setAnio(valor); }} className="w-28 rounded-xl border border-slate-200 px-3 py-2 text-sm"/><button type="button" onClick={() => void Promise.all([cargar(), onActualizar()])} disabled={cargando || cargandoDatos} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{cargando || cargandoDatos ? "Cargando…" : "Actualizar"}</button></div></section>
    {cargandoDatos && <p role="status" className="rounded-xl bg-blue-50 p-3 text-sm text-blue-800">Cargando ventas, cobros y productos…</p>}
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[["Pedidos generados", total.generados, total.montoGenerado], ["Cancelados", total.cancelados, total.montoCancelado], ["Entregados", total.entregados, total.montoEntregado], ["Pagados", total.pagados, total.montoPagado]].map(([titulo, cantidad, monto]) => <article key={String(titulo)} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">{titulo}</p><p className="mt-2 text-2xl font-black text-slate-950">{cantidad} pedidos</p><p className="mt-1 text-sm font-semibold text-slate-700">{moneda(Number(monto))} en pedidos</p></article>)}</section>
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="text-lg font-black text-slate-950">Ventas, cobros y ganancia por mes</h3><p className="mt-1 text-sm text-slate-600">Vendido = productos registrados según fecha del pedido; cobrado = pagos según fecha del pago. Ganancia bruta = venta de productos menos costo guardado, antes de IVA, comisiones y gastos. Los envíos no se incluyen en lo vendido.</p>
<div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[["Vendido", moneda(totalComercial.vendido)], ["Cobrado", moneda(totalComercial.cobrado)], ["Ganancia bruta", totalComercial.faltantes ? "Por confirmar" : moneda(totalComercial.ganancia)], ["Margen bruto", totalComercial.faltantes ? "Por confirmar" : totalComercial.vendido ? `${(totalComercial.ganancia / totalComercial.vendido * 100).toFixed(1)}%` : "—"], ["Unidades", totalComercial.unidades.toLocaleString("es-GT")]].map(([etiqueta, valor]) => <div key={etiqueta} className="rounded-xl bg-slate-50 p-3"><p className="text-xs font-bold uppercase text-slate-500">{etiqueta}</p><p className="mt-1 text-xl font-black text-slate-900">{valor}</p></div>)}</div>
      <div className="mt-4 flex flex-wrap gap-2" aria-label="Medida comercial">{([["capital", "Capital (Q)"], ["unidades", "Unidades"], ["porcentaje", "Porcentaje"]] as const).map(([clave, titulo]) => <button key={clave} type="button" onClick={() => setMedidaComercial(clave)} aria-pressed={medidaComercial === clave} className={`rounded-xl border px-3 py-2 text-sm font-bold ${medidaComercial === clave ? "border-slate-950 bg-slate-950 text-white" : "border-slate-200 text-slate-700"}`}>{titulo}</button>)}</div>
      <p className="mt-2 text-xs text-slate-500">{medidaComercial === "porcentaje" ? "Cobrado / vendido compara movimientos de caja del mes con ventas registradas ese mes; puede superar 100% por anticipos, envíos cobrados o pagos de pedidos anteriores. Pedidos pagados = pedidos vendidos ese mes que hoy están pagados completamente / todos los pedidos vendidos ese mes. Participación = ventas del mes / ventas del año." : medidaComercial === "unidades" ? "Unidades liquidadas se ubican en la fecha del pago que completó el pedido. Para pedidos anteriores, esa fecha se reconstruyó desde los pagos registrados; puede variar si el total del pedido se modificó después." : "Cobrado se agrupa por fecha real del pago; vendido y ganancia por fecha del pedido."}</p>
<div className="mt-5 h-80"><ResponsiveContainer width="100%" height="100%"><LineChart data={mesesComerciales.map((mes) => ({ ...mes, ganancia: mes.faltantes ? null : mes.ganancia, margen: mes.faltantes ? null : mes.margen }))} margin={{ top: 8, right: 14, left: 5, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="mes"/><YAxis allowDecimals={medidaComercial !== "unidades"} tickFormatter={(valor: number) => medidaComercial === "capital" ? formatoEje(valor) : medidaComercial === "porcentaje" ? `${valor}%` : String(valor)}/><Tooltip formatter={(valor) => medidaComercial === "capital" ? moneda(Number(valor || 0)) : medidaComercial === "porcentaje" ? `${Number(valor || 0).toFixed(1)}%` : `${Number(valor || 0).toLocaleString("es-GT")} unidades`}/><Legend/>{medidaComercial === "capital" ? <><Line type="monotone" dataKey="vendido" name="Vendido" stroke="#f97316" strokeWidth={3}/><Line type="monotone" dataKey="cobrado" name="Cobrado" stroke="#2563eb" strokeWidth={3}/><Line type="monotone" dataKey="ganancia" name="Ganancia bruta" stroke="#059669" strokeWidth={3}/></> : medidaComercial === "unidades" ? <><Line type="monotone" dataKey="unidades" name="Vendidas" stroke="#7c3aed" strokeWidth={3}/><Line type="monotone" dataKey="unidadesLiquidadas" name="Liquidadas en el mes" stroke="#059669" strokeWidth={3}/></> : <><Line type="monotone" dataKey="porcentajeCobrado" name="Cobrado / vendido" stroke="#2563eb" strokeWidth={3}/><Line type="monotone" dataKey="porcentajePedidosPagados" name="Pedidos pagados / pedidos" stroke="#0f766e" strokeWidth={3}/><Line type="monotone" dataKey="porcentajeUnidadesPagadas" name="Unidades de pedidos pagados" stroke="#059669" strokeWidth={3}/><Line type="monotone" dataKey="participacionVentas" name="Participación en ventas anuales" stroke="#f97316" strokeWidth={3}/><Line type="monotone" dataKey="margen" name="Margen bruto" stroke="#7c3aed" strokeWidth={3}/></>}</LineChart></ResponsiveContainer></div>
<div className="mt-4 overflow-x-auto"><table className="w-full min-w-[800px] text-sm"><thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Mes</th><th className="text-right">Vendido</th><th className="text-right">Cobrado</th><th className="text-right">Ganancia bruta</th><th className="text-right">Margen</th><th className="text-right">Unidades</th><th className="text-right">U. de pedidos hoy pagados</th><th className="text-right">U. liquidadas en mes</th><th className="text-right">% pedidos pagados</th><th className="text-right">% cobrado / vendido</th><th className="text-right">% ventas del año</th><th className="text-right">Ganancia de pedidos cerrados*</th></tr></thead><tbody>{mesesComerciales.map((mes) => <tr key={mes.mes} className="border-b border-slate-100"><td className="py-2 font-bold">{mes.mes}</td><td className="text-right">{moneda(mes.vendido)}</td><td className="text-right">{moneda(mes.cobrado)}</td><td className="text-right">{mes.faltantes ? `Por confirmar · ${mes.faltantes} sin costo` : moneda(mes.ganancia)}</td><td className="text-right">{mes.faltantes ? "Por confirmar" : mes.vendido ? `${mes.margen.toFixed(1)}%` : "—"}</td><td className="text-right">{mes.unidades.toLocaleString("es-GT")}</td><td className="text-right">{mes.unidadesPagadas.toLocaleString("es-GT")}</td><td className="text-right">{mes.unidadesLiquidadas.toLocaleString("es-GT")}</td><td className="text-right">{mes.pedidos ? `${mes.porcentajePedidosPagados.toFixed(1)}%` : "—"}</td><td className="text-right">{mes.vendido ? `${mes.porcentajeCobrado.toFixed(1)}%` : "—"}</td><td className="text-right">{totalComercial.vendido ? `${mes.participacionVentas.toFixed(1)}%` : "—"}</td><td className="text-right font-semibold text-emerald-700">{mes.faltantesCerrados ? "Por confirmar" : moneda(mes.gananciaCerrada)}</td></tr>)}</tbody></table></div><p className="mt-3 text-xs text-slate-500">* Solo pedidos que hoy figuran entregados y pagados por completo, agrupados por su fecha de entrega programada. El CRM aún no conserva aquí la fecha real del cambio a «Entregado»; por eso es una estimación histórica, no utilidad contable. Los anticipos de pedidos pendientes no entran en esta columna.</p>
    </section>
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="text-lg font-black text-slate-950">Pedidos por mes de creación</h3><p className="mt-1 text-sm text-slate-600">Generados, cancelados, entregados y pagados según su estado actual. No representa la fecha en que cambiaron de estado.</p><div className="mt-5 h-72 w-full"><ResponsiveContainer width="100%" height="100%"><BarChart data={meses} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="mes"/><YAxis allowDecimals={false}/><Tooltip/><Legend/><Bar dataKey="generados" name="Generados" fill="#2563eb" radius={[4, 4, 0, 0]}/><Bar dataKey="cancelados" name="Cancelados" fill="#e11d48" radius={[4, 4, 0, 0]}/><Bar dataKey="entregados" name="Entregados" fill="#059669" radius={[4, 4, 0, 0]}/><Bar dataKey="pagados" name="Pagados" fill="#7c3aed" radius={[4, 4, 0, 0]}/></BarChart></ResponsiveContainer></div><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[1080px] text-sm"><thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Mes</th><th>Generados</th><th className="text-right">Monto</th><th>Cancelados</th><th className="text-right">Monto</th><th>Entregados</th><th className="text-right">Monto</th><th>Pagados</th><th className="text-right">Monto</th></tr></thead><tbody>{meses.map((mes) => <tr key={mes.mes} className="border-b border-slate-100 last:border-0"><td className="py-2 font-bold">{mes.mes}</td><td>{mes.generados}</td><td className="text-right">{moneda(mes.montoGenerado)}</td><td>{mes.cancelados}</td><td className="text-right">{moneda(mes.montoCancelado)}</td><td>{mes.entregados}</td><td className="text-right">{moneda(mes.montoEntregado)}</td><td>{mes.pagados}</td><td className="text-right font-semibold">{moneda(mes.montoPagado)}</td></tr>)}</tbody></table></div></section>
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="text-lg font-black text-slate-950">Flujo de caja por mes</h3><p className="mt-1 text-sm text-slate-600">Ingresos y gastos registrados por fecha del movimiento. Las transferencias entre cuentas no se cuentan como ingreso ni gasto.</p><div className="mt-5 h-72 w-full"><ResponsiveContainer width="100%" height="100%"><BarChart data={meses} margin={{ top: 8, right: 8, left: -5, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="mes"/><YAxis tickFormatter={formatoEje}/><Tooltip formatter={(value) => moneda(Number(value || 0))}/><Legend/><Bar dataKey="ingresos" name="Ingresos" fill="#059669" radius={[4, 4, 0, 0]}/><Bar dataKey="gastos" name="Gastos" fill="#f97316" radius={[4, 4, 0, 0]}/></BarChart></ResponsiveContainer></div><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[700px] text-sm"><thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Mes</th><th className="text-right">Ingresos</th><th className="text-right">Gastos</th><th className="text-right">Flujo neto</th><th className="text-right">Cambio neto vs. mes anterior</th></tr></thead><tbody>{meses.map((mes, indice) => <tr key={mes.mes} className="border-b border-slate-100 last:border-0"><td className="py-2 font-bold">{mes.mes}</td><td className="text-right">{moneda(mes.ingresos)}</td><td className="text-right">{moneda(mes.gastos)}</td><td className="text-right font-bold">{moneda(mes.neto)}</td><td className="text-right">{indice ? moneda(mes.neto - meses[indice - 1].neto) : "—"}</td></tr>)}</tbody></table></div><p className="mt-3 text-xs text-slate-500">El cambio neto compara el resultado de caja de dos meses, no la utilidad. El flujo neto puede incluir aportes de capital y otros ingresos no provenientes de ventas.</p></section>
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-lg font-black text-slate-950">¿En qué se gastó y de dónde ingresó?</h3><p className="mt-1 text-sm text-slate-600">Desglose por categorías registradas en el flujo de caja.</p></div><label className="text-sm font-semibold text-slate-700">Mes <select value={mesDetalle} onChange={(event) => setMesDetalle(Number(event.target.value))} className="ml-2 rounded-xl border border-slate-200 px-3 py-2">{nombresMes.map((nombre, indice) => <option key={nombre} value={indice}>{nombre}</option>)}</select></label></div><div className="mt-5 grid gap-5 lg:grid-cols-2">{([["Gastos", categorias.gastos, "bg-orange-500"], ["Ingresos", categorias.ingresos, "bg-emerald-500"]] as const).map(([titulo, lista, color]) => { const maximo = Math.max(1, ...lista.map((fila) => fila.monto)); return <div key={titulo} className="rounded-2xl border border-slate-100 p-4"><h4 className="font-black text-slate-900">{titulo} · {moneda(lista.reduce((suma, fila) => suma + fila.monto, 0))}</h4><div className="mt-4 space-y-4">{lista.map((fila) => <div key={fila.categoria}><div className="flex justify-between gap-3 text-sm"><span className="font-semibold text-slate-700">{fila.categoria} <span className="text-xs font-normal text-slate-500">({fila.movimientos})</span></span><span className="font-bold">{moneda(fila.monto)}</span></div><div className="mt-1 h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${color}`} style={{ width: `${fila.monto / maximo * 100}%` }}/></div></div>)}{!lista.length && <p className="text-sm text-slate-500">Sin movimientos de este tipo en el mes.</p>}</div></div>; })}</div></section>
  </div>;
}
