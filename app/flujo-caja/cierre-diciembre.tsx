"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { cargarTodasLasPaginas } from "@/lib/cargar-paginas";
import { calcularCierreCajaPedidos, type MovimientoCierre, type PedidoCierre } from "@/lib/cierre-caja-pedidos";
import { calcularCostosCierre, perfilesActuales, type LineaCierre, type ProductoCosto, type RecetaCosto, type ComponenteCosto, type InsumoCosto, type IngredienteCosto } from "@/lib/cierre-caja-costos";

const dinero = (valor: number) => `Q ${valor.toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const nombreMes = (mes: string) => new Intl.DateTimeFormat("es-GT", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${mes}-01T12:00:00Z`));

export default function CierreDiciembre({ movimientos, cargandoMovimientos, errorMovimientos }: { movimientos: MovimientoCierre[]; cargandoMovimientos: boolean; errorMovimientos: boolean }) {
  const [mes, setMes] = useState("2026-12");
  const inicio = `${mes}-01`;
  const fin = useMemo(() => {
    const [anio, numeroMes] = mes.split("-").map(Number);
    return `${mes}-${String(new Date(anio, numeroMes, 0).getDate()).padStart(2, "0")}`;
  }, [mes]);
  const [pedidos, setPedidos] = useState<PedidoCierre[]>([]);
  const [cargandoPedidos, setCargandoPedidos] = useState(true);
  const [errorPedidos, setErrorPedidos] = useState("");
  const [lineas, setLineas] = useState<LineaCierre[]>([]);
  const [perfiles, setPerfiles] = useState<ReturnType<typeof perfilesActuales>>(new Map());
  const [errorCostos, setErrorCostos] = useState("");
  const cargarPedidos = useCallback(async () => {
    setCargandoPedidos(true);
    const [respuesta, historial, detalle, catalogo, recetas, componentes, insumos, ingredientes] = await Promise.all([
      cargarTodasLasPaginas((desde, hasta) => supabase.from("pedidos")
        .select("id,total,estado,fecha_entrega,fecha_pedido,fecha_creacion")
        .order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("historial_estados_pedido")
        .select("id,pedido_id,estado_nuevo,created_at,creado_por")
        .eq("estado_nuevo", "Entregado").order("created_at").order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("pedido_detalle").select("pedido_id,producto_id,cantidad,precio,costo,desglose_costo").order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("productos").select("id,tipo_producto,costo,combo_merma_pct,combo_indirectos_pct,combo_comision_pct,combo_iva_pct,costo_adicional_combo").order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("recetas_estandar").select("producto_id,rendimiento,merma_pct,margen_pct,iva_pct,comision_canal_pct,costos_adicionales,receta_ingredientes(cantidad,ingredientes(costo_referencia))").eq("activa", true).order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("combo_componentes").select("combo_id,producto_id,cantidad").order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("combo_ingredientes").select("combo_id,ingrediente_id,cantidad").order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("ingredientes").select("id,costo_referencia").order("id").range(desde, hasta)),
    ]);
    setErrorPedidos(respuesta.error || historial.error ? "No se pudieron verificar pedidos o entregas reales; cierre incompleto." : "");
    const entregas = new Map<string, string>();
    for (const evento of historial.data || []) {
      if (evento.pedido_id && evento.created_at && evento.creado_por && !entregas.has(evento.pedido_id)) entregas.set(evento.pedido_id, evento.created_at);
    }
    setPedidos(((respuesta.data || []) as PedidoCierre[]).map((pedido) => ({ ...pedido, entregado_en: entregas.get(pedido.id) || null })));
    setErrorCostos([detalle, catalogo, recetas, componentes, insumos, ingredientes].some((r) => r.error) ? "No se pudo verificar el desglose de costos; importes por confirmar." : "");
    setLineas((detalle.data || []) as LineaCierre[]);
    setPerfiles(perfilesActuales((catalogo.data || []) as ProductoCosto[], (recetas.data || []) as unknown as RecetaCosto[], (componentes.data || []) as ComponenteCosto[], (insumos.data || []) as InsumoCosto[], (ingredientes.data || []) as IngredienteCosto[]));
    setCargandoPedidos(false);
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void cargarPedidos(), 0); return () => window.clearTimeout(timer); }, [cargarPedidos]);

  const resumen = useMemo(() => calcularCierreCajaPedidos(movimientos, pedidos, inicio, fin), [movimientos, pedidos, inicio, fin]);
  const costos = useMemo(() => calcularCostosCierre(lineas, new Set(pedidos.filter((p) => (p.fecha_pedido || p.fecha_creacion || "").slice(0, 10) >= inicio && (p.fecha_pedido || p.fecha_creacion || "").slice(0, 10) <= fin && !/cancelado|anulado/i.test(p.estado || "")).map((p) => p.id)), perfiles), [lineas, pedidos, perfiles, inicio, fin]);
  const cargando = cargandoMovimientos || cargandoPedidos;
  const errorDatos = Boolean(errorPedidos) || errorMovimientos;
  const textoMonto = (valor: number) => errorDatos ? "Por confirmar" : cargando ? "Cargando…" : dinero(valor);

  return <section className="mt-6 rounded-3xl border border-orange-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-600">Cierre de caja mensual</p>
        <h2 className="mt-1 text-2xl font-black capitalize text-slate-950">{nombreMes(mes)}</h2>
        <p className="mt-1 text-sm text-slate-600">Cobros y gastos por fecha de movimiento; pedidos registrados por separado. No es una liquidación fiscal.</p></div>
      <div className="flex flex-wrap items-end gap-2"><label className="text-xs font-bold text-slate-700">Mes del cierre<input type="month" value={mes} onChange={(event) => { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) setMes(event.target.value); }} className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm" /></label><button type="button" onClick={() => void cargarPedidos()} disabled={cargandoPedidos} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold disabled:opacity-50">Actualizar datos</button></div>
    </div>
    <details className="mt-4 group"><summary className="cursor-pointer rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-bold text-orange-950">Ver u ocultar el cierre completo <span className="float-right group-open:rotate-180">⌄</span></summary>
    {errorPedidos && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{errorPedidos}</p>}
    {errorMovimientos && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">No se pudieron verificar los movimientos de caja; cierre incompleto.</p>}
    {errorCostos && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{errorCostos}</p>}
    <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[
        ["Pedidos anotados · no son cobros", errorDatos || resumen.pedidosSinTotal ? "Por confirmar" : cargando ? "Cargando…" : `${resumen.cantidad} · ${dinero(resumen.ventas)}`],
        ["Cobros confirmados en caja", textoMonto(resumen.cobrado)],
        ["Pendiente de pedidos del mes", resumen.pedidosSinTotal ? "Por confirmar" : textoMonto(resumen.pendiente)],
        ["Devoluciones registradas", textoMonto(resumen.devuelto)],
        ["Cobros menos devoluciones del mes", textoMonto(resumen.cobrado - resumen.devuelto)],
        ["Gastos registrados · sin devoluciones", textoMonto(resumen.gastosSinDevoluciones)],
        ["Movimiento neto registrado", textoMonto(resumen.ingresosTotales - resumen.gastos)],
        ["Anticipos no retirables", textoMonto(resumen.anticipos)],
      ].map(([titulo, valor]) => <article key={titulo} className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase text-slate-600">{titulo}</p><p className="mt-2 text-xl font-black text-slate-950">{valor}</p></article>)}
    </div>
    <details className="mt-5 rounded-2xl border border-sky-200 bg-sky-50 p-4"><summary className="cursor-pointer font-black text-slate-950">Desglose de costos de pedidos tomados en <span className="capitalize">{nombreMes(mes)}</span> · ver/ocultar</summary>
      <p className="mt-1 text-xs text-slate-600">Desglose económico de líneas, no salidas de caja. {costos.fotos} con foto al vender · {costos.estimadas} estimadas con receta y precios actuales · {costos.sinDesglose} sin costo verificable. El IVA es un supuesto del precio, no impuesto liquidado.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{[
        ["Base directa · ingredientes/componentes/compra", costos.base], ["Merma estimada", costos.merma], ["Otros directos de receta", costos.otros], ["Preparación estimada", costos.preparacion],
        ["Costo completo estimado", costos.costoCompleto], ["IVA incluido supuesto", costos.iva], ["Comisión estimada", costos.comision], ["Ganancia económica estimada", costos.gananciaEstimada],
      ].map(([etiqueta, valor]) => <div key={etiqueta} className="rounded-xl bg-white p-3"><p className="text-xs font-bold text-slate-600">{etiqueta}</p><p className="mt-1 font-black text-slate-950">{cargando ? "Cargando…" : errorDatos || errorCostos || costos.sinDesglose ? "Por confirmar" : dinero(Number(valor))}</p></div>)}</div>
      {!cargando && !errorCostos && costos.sinDesglose > 0 && <p className="mt-2 text-xs text-amber-800">La suma de las líneas cubiertas es parcial; no se presenta como total del mes.</p>}
      <p className="mt-2 text-xs text-slate-600">Preparación no equivale a nómina pagada. Merma no equivale a compra ni gasto real. La ganancia estimada no autoriza retiros.</p>
    </details>
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <div><h3 className="font-black">Presupuesto frente a gastos registrados</h3><p className="mt-1 text-xs text-slate-500">Todavía no hay presupuesto aprobado ni conciliación bancaria por movimiento. Los gastos siguientes son salidas registradas, no necesariamente el costo consumido en este mes. El presupuesto mensual se confirmará aquí, separado del flujo real.</p>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[400px] text-sm"><thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Concepto</th><th className="py-2 text-right">Presupuesto</th><th className="py-2 text-right">Registrado</th></tr></thead><tbody>
          {["Ingredientes", "Empaque", "Entrega", "Comisiones", "Gastos fijos", "Impuestos pagados", "Pago por trabajo", "Retiro de utilidades", "Devoluciones", "Otros sin clasificar"].map((grupo) => <tr key={grupo} className="border-b border-slate-100"><td className="py-2">{grupo}</td><td className="py-2 text-right text-amber-800">Por confirmar</td><td className="py-2 text-right font-bold">{textoMonto(resumen.porGrupo.get(grupo) || 0)}</td></tr>)}
        </tbody></table></div><p className="mt-2 text-xs text-slate-500">Q0 significa que no hay un movimiento clasificado; no confirma que el costo real sea cero. “Impuestos pagados” no es lo mismo que la reserva fiscal.</p></div>
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <h3 className="font-black">Reservas y retiros</h3>
        <div className="mt-3 space-y-2"><p>Merma estimada en pedidos tomados: <b>{cargando ? "Cargando…" : errorDatos || errorCostos || costos.sinDesglose ? "Por confirmar" : dinero(costos.merma)}</b></p><p>Preparación estimada, no nómina pagada: <b>{cargando ? "Cargando…" : errorDatos || errorCostos || costos.sinDesglose ? "Por confirmar" : dinero(costos.preparacion)}</b></p><p>IVA incluido supuesto en esos precios, no impuesto liquidado: <b>{cargando ? "Cargando…" : errorDatos || errorCostos || costos.sinDesglose ? "Por confirmar" : dinero(costos.iva)}</b></p><p>Reserva fiscal real: <b>Por confirmar</b></p><p>Reposición para próxima tanda: <b>Por confirmar</b></p><p>Colchón operativo: <b>Por confirmar</b></p><p>Margen y ganancia estimada: <b>no son efectivo disponible</b></p><p>Pago a socios por trabajo aún posible: <b>Por confirmar</b></p><p>Utilidad repartible: <b>Por confirmar</b></p></div>
        <p className="mt-3 text-xs">El movimiento neto no es saldo disponible: puede incluir aportes, pagos con tarjeta y anticipos de pedidos sin cumplir. Ingresos sin vínculo a pago de pedido: {textoMonto(resumen.ingresosSinVinculo)}; requieren conciliación.</p>
      </div>
    </div>
    {resumen.pedidosSinTotal > 0 && !cargando && !errorDatos && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Hay {resumen.pedidosSinTotal} pedido(s) del mes sin total válido. Ventas y pendiente quedan por confirmar.</p>}
    </details>
  </section>;
}
