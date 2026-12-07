"use client";

import { useMemo, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { moneda } from "@/lib/crm";

export type PedidoParaTendencia = { id: string; fecha_pedido: string | null; fecha_creacion: string | null; estado: string | null; pago_estado?: string | null; saldo_pendiente?: number | string | null; fecha_pago_completo?: string | null };
export type DetalleParaTendencia = { pedido_id: string; producto_id: string | null; cantidad: number | string | null; precio: number | string | null; costo: number | string | null; desglose_costo?: Record<string, number | string> | null; productos: { nombre: string | null; categoria: string | null } | null };
type Granularidad = "dia" | "semana" | "mes" | "anio";

const granos: { valor: Granularidad; etiqueta: string; maximo: number }[] = [
  { valor: "dia", etiqueta: "Diaria", maximo: 45 },
  { valor: "semana", etiqueta: "Semanal", maximo: 52 },
  { valor: "mes", etiqueta: "Mensual", maximo: 24 },
  { valor: "anio", etiqueta: "Anual", maximo: 10 },
];
const numero = (valor: number | string | null | undefined) => Number(valor || 0);
const fecha = (valor: string | null) => valor?.slice(0, 10) || "";
const diaUtc = (valor: string) => new Date(`${valor}T12:00:00Z`);
const llavePeriodo = (valor: string, granularidad: Granularidad) => {
  if (granularidad === "dia") return valor;
  if (granularidad === "mes") return valor.slice(0, 7);
  if (granularidad === "anio") return valor.slice(0, 4);
  const lunes = diaUtc(valor);
  lunes.setUTCDate(lunes.getUTCDate() - (lunes.getUTCDay() + 6) % 7);
  return lunes.toISOString().slice(0, 10);
};
const siguientePeriodo = (llave: string, granularidad: Granularidad) => {
  const valor = granularidad === "anio" ? `${llave}-01-01` : granularidad === "mes" ? `${llave}-01` : llave;
  const siguiente = diaUtc(valor);
  if (granularidad === "dia") siguiente.setUTCDate(siguiente.getUTCDate() + 1);
  if (granularidad === "semana") siguiente.setUTCDate(siguiente.getUTCDate() + 7);
  if (granularidad === "mes") siguiente.setUTCMonth(siguiente.getUTCMonth() + 1);
  if (granularidad === "anio") siguiente.setUTCFullYear(siguiente.getUTCFullYear() + 1);
  return siguiente.toISOString().slice(0, granularidad === "anio" ? 4 : granularidad === "mes" ? 7 : 10);
};
const claveProducto = (detalle: DetalleParaTendencia) => detalle.producto_id || `${detalle.productos?.nombre || "Producto sin nombre"}::${detalle.productos?.categoria || "Sin categoría"}`;

export default function TendenciaProductos({ pedidos, detalles, desde, hasta }: { pedidos: PedidoParaTendencia[]; detalles: DetalleParaTendencia[]; desde: string; hasta: string }) {
  const [granularidad, setGranularidad] = useState<Granularidad>("mes");
  const [productoElegido, setProductoElegido] = useState("todos");
  const [medida, setMedida] = useState<"capital" | "unidades" | "porcentaje">("capital");
  const productos = useMemo(() => [...new Map(detalles.map((detalle) => [claveProducto(detalle), detalle.productos?.nombre || "Producto sin nombre"])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "es")), [detalles]);
  const datos = useMemo(() => {
    const pedidosPorId = new Map(pedidos.map((pedido) => [pedido.id, pedido]));
    const acumulado = new Map<string, { periodo: string; venta: number; ganancia: number; cantidad: number; pagadas: number; pagadasEnFecha: number; totalUnidades: number }>();
    const gananciaPorProducto = new Map<string, { nombre: string; ganancia: number; venta: number; cantidad: number }>();
    const gananciaPorPeriodo = new Map<string, Map<string, number>>();
    for (const detalle of detalles) {
      const pedido = pedidosPorId.get(detalle.pedido_id);
      if (!pedido) continue;
      const dia = fecha(pedido.fecha_pedido || pedido.fecha_creacion);
      const diaPago = fecha(pedido.fecha_pago_completo || null);
      const enVenta = Boolean(dia && (!desde || dia >= desde) && (!hasta || dia <= hasta));
      const enPago = Boolean(diaPago && (!desde || diaPago >= desde) && (!hasta || diaPago <= hasta));
      if (!enVenta && !enPago) continue;
      const clave = claveProducto(detalle);
      if (enPago && (productoElegido === "todos" || productoElegido === clave)) {
        const periodoPago = llavePeriodo(diaPago, granularidad);
        const pago = acumulado.get(periodoPago) || { periodo: periodoPago, venta: 0, ganancia: 0, cantidad: 0, pagadas: 0, pagadasEnFecha: 0, totalUnidades: 0 };
        pago.pagadasEnFecha += numero(detalle.cantidad);
        acumulado.set(periodoPago, pago);
      }
      if (!enVenta) continue;
      const venta = numero(detalle.cantidad) * numero(detalle.precio);
      const ganancia = venta - numero(detalle.cantidad) * numero(detalle.costo);
      const ranking = gananciaPorProducto.get(clave) || { nombre: detalle.productos?.nombre || "Producto sin nombre", ganancia: 0, venta: 0, cantidad: 0 };
      ranking.ganancia += ganancia; ranking.venta += venta; ranking.cantidad += numero(detalle.cantidad);
      gananciaPorProducto.set(clave, ranking);
      const periodoProducto = llavePeriodo(dia, granularidad);
      const totalPeriodo = acumulado.get(periodoProducto) || { periodo: periodoProducto, venta: 0, ganancia: 0, cantidad: 0, pagadas: 0, pagadasEnFecha: 0, totalUnidades: 0 };
      totalPeriodo.totalUnidades += numero(detalle.cantidad);
      acumulado.set(periodoProducto, totalPeriodo);
      const gananciasDelPeriodo = gananciaPorPeriodo.get(periodoProducto) || new Map<string, number>();
      gananciasDelPeriodo.set(clave, (gananciasDelPeriodo.get(clave) || 0) + ganancia);
      gananciaPorPeriodo.set(periodoProducto, gananciasDelPeriodo);
      if (productoElegido !== "todos" && productoElegido !== clave) continue;
      const periodo = periodoProducto;
      const actual = acumulado.get(periodo)!;
      actual.venta += venta; actual.ganancia += ganancia; actual.cantidad += numero(detalle.cantidad);
      if (pedido.pago_estado?.trim().toLowerCase() === "pagado" && numero(pedido.saldo_pendiente) <= 0) actual.pagadas += numero(detalle.cantidad);
      acumulado.set(periodo, actual);
    }
    const ordenados = [...acumulado.keys()].sort();
    const inicio = desde ? llavePeriodo(desde, granularidad) : ordenados[0];
    const fin = hasta ? llavePeriodo(hasta, granularidad) : ordenados.at(-1);
    const periodos: { periodo: string; venta: number; ganancia: number; cantidad: number; pagadas: number; pagadasEnFecha: number; totalUnidades: number; participacion: number; margen: number; porcentajePagado: number }[] = [];
    if (inicio && fin) {
      let actual = inicio;
      for (let pasos = 0; actual <= fin && pasos < 1200; pasos++, actual = siguientePeriodo(actual, granularidad)) {
        const fila = acumulado.get(actual) || { periodo: actual, venta: 0, ganancia: 0, cantidad: 0, pagadas: 0, pagadasEnFecha: 0, totalUnidades: 0 };
        periodos.push({ ...fila, margen: fila.venta ? fila.ganancia / fila.venta * 100 : 0, porcentajePagado: fila.cantidad ? fila.pagadas / fila.cantidad * 100 : 0, participacion: fila.totalUnidades ? fila.cantidad / fila.totalUnidades * 100 : 0 });
      }
    }
    return { periodos, ranking: [...gananciaPorProducto.entries()].sort((a, b) => b[1].ganancia - a[1].ganancia), gananciaPorPeriodo };
  }, [pedidos, detalles, desde, hasta, granularidad, productoElegido]);
  const limite = granos.find((item) => item.valor === granularidad)!.maximo;
  const visibles = datos.periodos.slice(-limite);
  const principales = datos.ranking.slice(0, 5);
  const comparacion = visibles.map((fila) => Object.fromEntries([["periodo", fila.periodo], ...principales.map(([clave]) => [clave, datos.gananciaPorPeriodo.get(fila.periodo)?.get(clave) || 0])]));
  const colores = ["#059669", "#f97316", "#2563eb", "#7c3aed", "#e11d48"];

  return <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-xl font-black text-slate-950">Tendencia de productos</h2><p className="mt-1 text-sm text-slate-600">Ventas, ganancia bruta y unidades por fecha del pedido. La ganancia usa el costo guardado en cada venta; no descuenta IVA, comisiones ni gastos generales.</p></div><div className="flex flex-wrap gap-2" aria-label="Agrupación de tendencia">{granos.map((item) => <button key={item.valor} type="button" onClick={() => setGranularidad(item.valor)} aria-pressed={granularidad === item.valor} className={`rounded-xl px-3 py-2 text-sm font-bold ${granularidad === item.valor ? "bg-slate-950 text-white" : "border border-slate-200 text-slate-700"}`}>{item.etiqueta}</button>)}</div></div>
    <div className="mt-4 flex flex-wrap items-center gap-3"><label htmlFor="producto-tendencia" className="text-sm font-bold text-slate-700">Producto</label><select id="producto-tendencia" value={productoElegido} onChange={(event) => setProductoElegido(event.target.value)} className="max-w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"><option value="todos">Todos los productos</option>{productos.map(([clave, nombre]) => <option key={clave} value={clave}>{nombre}</option>)}</select></div>
    {visibles.length ? <>
      <div className="mt-4 flex flex-wrap gap-2" aria-label="Medida de tendencia">{([["capital", "Capital (Q)"], ["unidades", "Unidades"], ["porcentaje", "Porcentaje"]] as const).map(([clave, titulo]) => <button key={clave} type="button" onClick={() => setMedida(clave)} aria-pressed={medida === clave} className={`rounded-xl border px-3 py-2 text-sm font-bold ${medida === clave ? "border-slate-950 bg-slate-950 text-white" : "border-slate-200 text-slate-700"}`}>{titulo}</button>)}</div>
      <p className="mt-3 text-xs text-slate-500">Se muestran los últimos {visibles.length} períodos. {medida === "unidades" ? "Pagadas = unidades de pedidos liquidados en la fecha del pago final. Los pedidos antiguos sin fecha de liquidación registrada no aparecen en esa serie." : medida === "porcentaje" ? "Participación = unidades del producto / todas las unidades del período. Para «Todos», siempre es 100%. Margen = ganancia bruta / ventas." : "Venta registrada y ganancia bruta no equivalen al efectivo cobrado."}</p>
      <div className="mt-4 h-80"><ResponsiveContainer width="100%" height="100%"><LineChart data={visibles} margin={{ top: 8, right: 14, left: 5, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="periodo" tick={{ fontSize: 11 }} minTickGap={22}/><YAxis tickFormatter={(valor: number) => medida === "capital" ? `Q${valor >= 1000 ? `${Math.round(valor / 1000)}k` : valor}` : medida === "porcentaje" ? `${valor}%` : String(valor)} allowDecimals={medida !== "unidades"}/><Tooltip formatter={(valor, nombre) => medida === "capital" ? moneda(Number(valor || 0)) : medida === "porcentaje" ? `${Number(valor || 0).toFixed(1)}%` : `${Number(valor || 0).toLocaleString("es-GT")} unidades`}/><Legend/>{medida === "capital" ? <><Line type="monotone" dataKey="venta" name="Vendido" stroke="#f97316" strokeWidth={3}/><Line type="monotone" dataKey="ganancia" name="Ganancia bruta" stroke="#059669" strokeWidth={3}/></> : medida === "unidades" ? <><Line type="monotone" dataKey="cantidad" name="Vendidas" stroke="#2563eb" strokeWidth={3}/><Line type="monotone" dataKey="pagadasEnFecha" name="Liquidadas en la fecha" stroke="#059669" strokeWidth={3}/></> : <><Line type="monotone" dataKey="participacion" name="Participación en unidades" stroke="#2563eb" strokeWidth={3}/><Line type="monotone" dataKey="porcentajePagado" name="Unidades de pedidos pagados" stroke="#059669" strokeWidth={3}/><Line type="monotone" dataKey="margen" name="Margen bruto" stroke="#f97316" strokeWidth={3}/></>}</LineChart></ResponsiveContainer></div>
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[850px] text-sm"><thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Período</th><th className="text-right">Vendido</th><th className="text-right">Ganancia bruta</th><th className="text-right">Margen</th><th className="text-right">Unidades vendidas</th><th className="text-right">De pedidos hoy pagados</th><th className="text-right">Liquidadas en fecha</th><th className="text-right">Participación en unidades</th></tr></thead><tbody>{visibles.map((fila) => <tr key={fila.periodo} className="border-b border-slate-100"><td className="py-2 font-bold">{fila.periodo}</td><td className="text-right">{moneda(fila.venta)}</td><td className="text-right">{moneda(fila.ganancia)}</td><td className="text-right">{fila.venta ? `${fila.margen.toFixed(1)}%` : "—"}</td><td className="text-right">{fila.cantidad.toLocaleString("es-GT")}</td><td className="text-right">{fila.pagadas.toLocaleString("es-GT")}</td><td className="text-right">{fila.pagadasEnFecha.toLocaleString("es-GT")}</td><td className="text-right">{fila.totalUnidades ? `${fila.participacion.toFixed(1)}%` : "—"}</td></tr>)}</tbody></table></div>
    </> : <p className="mt-5 text-sm text-slate-500">No hay ventas de este producto en el rango seleccionado.</p>}
    <div className="mt-6 border-t border-slate-100 pt-5"><h3 className="text-lg font-black text-slate-950">Productos con mayor ganancia bruta</h3><p className="mt-1 text-sm text-slate-600">Ordenados por ganancia acumulada en el período filtrado. Selecciona uno para ver su evolución.</p><div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-5">{principales.map(([clave, item]) => <button key={clave} type="button" onClick={() => setProductoElegido(clave)} className="rounded-xl border border-slate-200 p-3 text-left hover:border-emerald-400"><span className="block min-h-10 text-sm font-bold text-slate-900">{item.nombre}</span><span className="mt-2 block font-black text-emerald-700">{moneda(item.ganancia)}</span><span className="block text-xs text-slate-500">{item.cantidad.toLocaleString("es-GT")} unidades · {item.venta ? `${(item.ganancia / item.venta * 100).toFixed(1)}%` : "—"}</span></button>)}{!principales.length && <p className="text-sm text-slate-500">Sin productos en este período.</p>}</div>{principales.length > 0 && comparacion.length > 0 && <div className="mt-5 h-72"><ResponsiveContainer width="100%" height="100%"><LineChart data={comparacion} margin={{ top: 8, right: 12, left: 5, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="periodo" tick={{ fontSize: 11 }} minTickGap={22}/><YAxis tickFormatter={(valor: number) => `Q${valor >= 1000 ? `${Math.round(valor / 1000)}k` : valor}`}/><Tooltip formatter={(valor) => moneda(Number(valor || 0))}/><Legend/>{principales.map(([clave, item], indice) => <Line key={clave} type="monotone" dataKey={clave} name={item.nombre} stroke={colores[indice]} strokeWidth={2.5} dot={false}/>)}</LineChart></ResponsiveContainer></div>}</div>
  </section>;
}
