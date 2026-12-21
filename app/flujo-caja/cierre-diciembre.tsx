"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { cargarTodasLasPaginas } from "@/lib/cargar-paginas";
import { calcularCierreCajaPedidos, type MovimientoCierre, type PedidoCierre } from "@/lib/cierre-caja-pedidos";

const inicio = "2026-12-01";
const fin = "2026-12-31";
const dinero = (valor: number) => `Q ${valor.toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CierreDiciembre({ movimientos, cargandoMovimientos, errorMovimientos }: { movimientos: MovimientoCierre[]; cargandoMovimientos: boolean; errorMovimientos: boolean }) {
  const [pedidos, setPedidos] = useState<PedidoCierre[]>([]);
  const [cargandoPedidos, setCargandoPedidos] = useState(true);
  const [errorPedidos, setErrorPedidos] = useState("");
  const cargarPedidos = useCallback(async () => {
    setCargandoPedidos(true);
    const [respuesta, historial] = await Promise.all([
      cargarTodasLasPaginas((desde, hasta) => supabase.from("pedidos")
        .select("id,total,estado,fecha_entrega,fecha_pedido,fecha_creacion")
        .order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("historial_estados_pedido")
        .select("id,pedido_id,estado_nuevo,created_at,creado_por")
        .eq("estado_nuevo", "Entregado").order("created_at").order("id").range(desde, hasta)),
    ]);
    setErrorPedidos(respuesta.error || historial.error ? "No se pudieron verificar pedidos o entregas reales; cierre incompleto." : "");
    const entregas = new Map<string, string>();
    for (const evento of historial.data || []) {
      if (evento.pedido_id && evento.created_at && evento.creado_por && !entregas.has(evento.pedido_id)) entregas.set(evento.pedido_id, evento.created_at);
    }
    setPedidos(((respuesta.data || []) as PedidoCierre[]).map((pedido) => ({ ...pedido, entregado_en: entregas.get(pedido.id) || null })));
    setCargandoPedidos(false);
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void cargarPedidos(), 0); return () => window.clearTimeout(timer); }, [cargarPedidos]);

  const resumen = useMemo(() => calcularCierreCajaPedidos(movimientos, pedidos, inicio, fin), [movimientos, pedidos]);
  const cargando = cargandoMovimientos || cargandoPedidos;
  const errorDatos = Boolean(errorPedidos) || errorMovimientos;
  const textoMonto = (valor: number) => errorDatos ? "Por confirmar" : cargando ? "Cargando…" : dinero(valor);

  return <section className="mt-6 rounded-3xl border border-orange-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-600">Cierre de caja · P0</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Diciembre 2026</h2>
        <p className="mt-1 text-sm text-slate-600">Cobros y gastos por fecha de movimiento; pedidos registrados por separado. No es una liquidación fiscal.</p></div>
      <button type="button" onClick={() => void cargarPedidos()} disabled={cargandoPedidos} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold disabled:opacity-50">Actualizar pedidos</button>
    </div>
    {errorPedidos && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{errorPedidos}</p>}
    {errorMovimientos && <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">No se pudieron verificar los movimientos de caja; cierre incompleto.</p>}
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
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <div><h3 className="font-black">Presupuesto frente a gastos registrados</h3><p className="mt-1 text-xs text-slate-500">Todavía no hay presupuesto aprobado ni conciliación bancaria por movimiento. Los gastos siguientes son salidas registradas, no necesariamente el costo consumido en diciembre.</p>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[400px] text-sm"><thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Concepto</th><th className="py-2 text-right">Presupuesto</th><th className="py-2 text-right">Registrado</th></tr></thead><tbody>
          {["Ingredientes", "Empaque", "Entrega", "Comisiones", "Gastos fijos", "Impuestos pagados", "Pago por trabajo", "Retiro de utilidades", "Devoluciones", "Otros sin clasificar"].map((grupo) => <tr key={grupo} className="border-b border-slate-100"><td className="py-2">{grupo}</td><td className="py-2 text-right text-amber-800">Por confirmar</td><td className="py-2 text-right font-bold">{textoMonto(resumen.porGrupo.get(grupo) || 0)}</td></tr>)}
        </tbody></table></div><p className="mt-2 text-xs text-slate-500">Q0 significa que no hay un movimiento clasificado; no confirma que el costo real sea cero. “Impuestos pagados” no es lo mismo que la reserva fiscal.</p></div>
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
        <h3 className="font-black">Reservas y retiros</h3>
        <div className="mt-3 space-y-2"><p>Merma y costo de preparación presupuestados: <b>Por confirmar</b></p><p>Reserva fiscal interna (IVA supuesto, no impuesto liquidado): <b>Por confirmar</b></p><p>Reposición para próxima tanda: <b>Por confirmar</b></p><p>Colchón operativo: <b>Por confirmar</b></p><p>Margen y ganancia estimada: <b>ver Rentabilidad; no son efectivo disponible</b></p><p>Pago a socios por trabajo aún posible: <b>Por confirmar</b></p><p>Utilidad repartible: <b>Por confirmar</b></p></div>
        <p className="mt-3 text-xs">El movimiento neto no es saldo disponible: puede incluir aportes, pagos con tarjeta y anticipos de pedidos sin cumplir. Ingresos sin vínculo a pago de pedido: {textoMonto(resumen.ingresosSinVinculo)}; requieren conciliación.</p>
      </div>
    </div>
    {resumen.pedidosSinTotal > 0 && !cargando && !errorDatos && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Hay {resumen.pedidosSinTotal} pedido(s) de diciembre sin total válido. Ventas y pendiente quedan por confirmar.</p>}
  </section>;
}
