"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { exportarExcel } from "@/lib/exportar-excel";
import { combinarNecesidadConInventario, type InsumoInventario } from "@/lib/plan-compras-ingredientes";

type RespuestaPlan = {
  pedidos_considerados: number;
  pedidos_sin_fecha: number;
  primera_entrega: string | null;
  ultima_entrega: string | null;
  por_fecha: { fecha: string; pedidos: number }[];
  necesidad: { ingrediente_id: string; cantidad: number }[];
  sin_receta: string[];
};
type PedidoIngrediente = { ingrediente_id: string; codigo: string; fecha_entrega: string | null; cantidad: number };

const cantidad = (valor: number) => valor.toLocaleString("es-GT", { maximumFractionDigits: 3 });
const dinero = (valor: number) => `Q${valor.toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ReporteIngredientes({ ingredientes, onInventarioActualizado }: { ingredientes: InsumoInventario[]; onInventarioActualizado: () => Promise<void> }) {
  const [plan, setPlan] = useState<RespuestaPlan | null>(null);
  const [detallePedidos, setDetallePedidos] = useState<PedidoIngrediente[]>([]);
  const [detalleError, setDetalleError] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [categoria, setCategoria] = useState("Todas");
  const [subcategoria, setSubcategoria] = useState("Todas");
  const [estado, setEstado] = useState("Por comprar");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [rangoAplicado, setRangoAplicado] = useState("");
  const [cantidadesCargar, setCantidadesCargar] = useState<Record<string, string>>({});
  const [guardandoExistencias, setGuardandoExistencias] = useState(false);
  const [mensajeExistencias, setMensajeExistencias] = useState("");

  const cargarPlan = useCallback(async (fechaDesde: string, fechaHasta: string) => {
    if (fechaDesde && fechaHasta && fechaDesde > fechaHasta) {
      setError("La fecha inicial no puede ser posterior a la final.");
      return;
    }
    setCargando(true);
    setError("");
    const parametros = { p_desde: fechaDesde || null, p_hasta: fechaHasta || null };
    const [resumen, detalle] = await Promise.all([
      supabase.rpc("plan_compra_ingredientes_por_fecha", parametros),
      supabase.rpc("detalle_pedidos_plan_compra", parametros),
    ]);
    setCargando(false);
    if (resumen.error) {
      console.error(resumen.error);
      setError("No se pudo calcular lo que falta para los pedidos pendientes o en producción. Intenta actualizar.");
      return;
    }
    setPlan(resumen.data as RespuestaPlan);
    setDetallePedidos(detalle.error ? [] : (detalle.data as PedidoIngrediente[]));
    setDetalleError(Boolean(detalle.error));
    setRangoAplicado(fechaDesde || fechaHasta ? `${fechaDesde || "inicio"} a ${fechaHasta || "sin límite"}` : "Pendientes y producción sin terminar");
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void cargarPlan("", ""), 0); return () => window.clearTimeout(timer); }, [cargarPlan]);

  const filas = useMemo(() => combinarNecesidadConInventario(
    ingredientes,
    new Map((plan?.necesidad || []).map((item) => [item.ingrediente_id, Number(item.cantidad)])),
  ), [ingredientes, plan]);
  const categorias = useMemo(() => [...new Set(filas.map((fila) => fila.categoria_insumo))].sort(), [filas]);
  const subcategorias = useMemo(() => [...new Set(filas.filter((fila) => categoria === "Todas" || fila.categoria_insumo === categoria).map((fila) => fila.subcategoria_insumo))].sort(), [filas, categoria]);
  const filtradas = useMemo(() => filas.filter((fila) =>
    fila.nombre.toLocaleLowerCase("es").includes(busqueda.trim().toLocaleLowerCase("es"))
    && (categoria === "Todas" || fila.categoria_insumo === categoria)
    && (subcategoria === "Todas" || fila.subcategoria_insumo === subcategoria)
    && (estado === "Todos" || estado === fila.estado || (estado === "Por comprar" && fila.compra_total > 0) || (estado === "Para pedidos" && fila.faltante > 0) || (estado === "Para reponer" && fila.reposicion > 0))
  ).sort((a, b) => b.compra_total - a.compra_total || a.nombre.localeCompare(b.nombre, "es")), [filas, busqueda, categoria, subcategoria, estado]);
  const resumenCategorias = useMemo(() => {
    const grupos = new Map<string, { total: number; sin: number; bajos: number; faltantes: number; costo: number }>();
    for (const fila of filtradas) {
      const grupo = grupos.get(fila.categoria_insumo) || { total: 0, sin: 0, bajos: 0, faltantes: 0, costo: 0 };
      grupo.total++;
      if (fila.estado === "Sin existencia") grupo.sin++;
      if (fila.estado === "Bajo mínimo") grupo.bajos++;
      if (fila.compra_total > 0) grupo.faltantes++;
      grupo.costo += fila.costo_total;
      grupos.set(fila.categoria_insumo, grupo);
    }
    return [...grupos.entries()].sort(([a], [b]) => a.localeCompare(b, "es"));
  }, [filtradas]);
  const sinExistencia = filas.filter((fila) => fila.estado === "Sin existencia").length;
  const bajos = filas.filter((fila) => fila.estado === "Bajo mínimo").length;
  const porComprar = filas.filter((fila) => fila.compra_total > 0);
  const paraPedidos = filas.filter((fila) => fila.faltante > 0);
  const paraReponer = filas.filter((fila) => fila.reposicion > 0);
  const ingredientesPendientes = useMemo(() => filas.filter((fila) => fila.necesario > 0)
    .sort((a, b) => b.faltante - a.faltante || a.nombre.localeCompare(b.nombre, "es")), [filas]);
  const cantidadesElegidas = ingredientesPendientes.map((fila) => ({ fila, texto: cantidadesCargar[fila.id]?.trim() || "" }))
    .filter(({ texto }) => texto !== "");
  const costoFaltante = porComprar.reduce((total, fila) => total + fila.costo_total, 0);
  const sinPrecio = porComprar.filter((fila) => Number(fila.costo_referencia) <= 0);
  const pedidosPorIngrediente = useMemo(() => {
    const mapa = new Map<string, PedidoIngrediente[]>();
    for (const pedido of detallePedidos) mapa.set(pedido.ingrediente_id, [...(mapa.get(pedido.ingrediente_id) || []), pedido]);
    return mapa;
  }, [detallePedidos]);
  const gruposCompra = useMemo(() => {
    const mapa = new Map<string, typeof porComprar>();
    for (const fila of filtradas.filter((item) => item.compra_total > 0))
      mapa.set(fila.categoria_insumo, [...(mapa.get(fila.categoria_insumo) || []), fila]);
    return [...mapa.entries()].map(([nombre, insumos]) => ({
      nombre,
      insumos: insumos.sort((a, b) => b.costo_total - a.costo_total || a.nombre.localeCompare(b.nombre, "es")),
      segmentos: [...new Set(insumos.map((fila) => fila.subcategoria_insumo))].map((segmento) => ({
        nombre: segmento,
        insumos: insumos.filter((fila) => fila.subcategoria_insumo === segmento).length,
        presupuesto: insumos.filter((fila) => fila.subcategoria_insumo === segmento).reduce((suma, fila) => suma + fila.costo_total, 0),
      })).sort((a, b) => b.presupuesto - a.presupuesto || a.nombre.localeCompare(b.nombre, "es")),
      presupuesto: insumos.reduce((suma, fila) => suma + fila.costo_total, 0),
      pedidos: insumos.reduce((suma, fila) => suma + fila.faltante * Number(fila.costo_referencia || 0), 0),
      reposicion: insumos.reduce((suma, fila) => suma + fila.reposicion * Number(fila.costo_referencia || 0), 0),
      sinPrecio: insumos.filter((fila) => Number(fila.costo_referencia) <= 0).length,
      primeraEntrega: insumos.flatMap((fila) => pedidosPorIngrediente.get(fila.id) || []).map((pedido) => pedido.fecha_entrega).filter((fecha): fecha is string => Boolean(fecha)).sort()[0] || null,
    })).sort((a, b) => b.presupuesto - a.presupuesto || a.nombre.localeCompare(b.nombre, "es"));
  }, [filtradas, pedidosPorIngrediente]);
  const presupuestoMaximo = Math.max(1, ...gruposCompra.map((grupo) => grupo.presupuesto));

  function completarFaltantes() {
    setCantidadesCargar(Object.fromEntries(ingredientesPendientes.filter((fila) => fila.faltante > 0)
      .map((fila) => [fila.id, String(Math.ceil(fila.faltante * 1000) / 1000)])));
    setMensajeExistencias("Revisa las cantidades antes de guardar: solo registra lo que ya tienes físicamente.");
  }

  async function guardarExistencias() {
    if (guardandoExistencias || cargando) return;
    if (!cantidadesElegidas.length) { setMensajeExistencias("Escribe la cantidad que recibiste de al menos un ingrediente."); return; }
    if (cantidadesElegidas.some(({ texto }) => !Number.isFinite(Number(texto)) || Number(texto) <= 0 || Math.abs(Math.round(Number(texto) * 1000) - Number(texto) * 1000) > 0.000001)) {
      setMensajeExistencias("Usa cantidades positivas con máximo tres decimales; deja en blanco lo que no recibiste."); return;
    }
    if (!window.confirm(`¿Registrar existencias físicas de ${cantidadesElegidas.length} ingrediente(s)? Esto no crea una compra ni un gasto.`)) return;
    setGuardandoExistencias(true); setMensajeExistencias("");
    let guardados = 0;
    let fallo = "";
    try {
      const ids = cantidadesElegidas.map(({ fila }) => fila.id);
      const { data: actuales, error: errorLectura } = await supabase.from("ingredientes")
        .select("id,nombre,unidad_base,stock_actual,costo_referencia").in("id", ids);
      if (errorLectura || !actuales || actuales.length !== ids.length) throw new Error("No se pudo verificar el inventario actual. Actualiza e intenta de nuevo.");
      const porId = new Map(actuales.map((item) => [item.id, item]));
      for (const { fila, texto } of cantidadesElegidas) {
        const actual = porId.get(fila.id);
        if (!actual || Number(actual.stock_actual) !== Number(fila.stock_actual)) throw new Error(`Cambió la existencia de ${fila.nombre}. Actualiza la lista antes de continuar.`);
        const nuevaExistencia = Number((Number(actual.stock_actual) + Number(texto)).toFixed(3));
        const { error: errorAjuste } = await supabase.rpc("ajustar_ingrediente", {
          p_ingrediente_id: fila.id, p_nombre: actual.nombre, p_unidad_base: actual.unidad_base,
          p_stock_final: nuevaExistencia, p_costo_referencia: Number(actual.costo_referencia),
          p_nota: `Carga de existencias para pedidos pendientes · +${texto} ${fila.unidad_base}`,
        });
        if (errorAjuste) throw new Error(`No se pudo registrar ${fila.nombre}: ${errorAjuste.message}`);
        guardados++;
      }
    } catch (error) { fallo = error instanceof Error ? error.message : "No se pudo completar la carga."; }
    setCantidadesCargar({});
    await onInventarioActualizado();
    await cargarPlan(desde, hasta);
    setGuardandoExistencias(false);
    setMensajeExistencias(fallo ? `${guardados} ingrediente(s) guardados. ${fallo} Revisa la lista antes de reintentar.` : `${guardados} ingrediente(s) actualizados. El historial quedó registrado; no se creó ningún gasto.`);
  }

  function descargar() {
    exportarExcel("reporte-ingredientes-la-cocina-de-isa", [
      { nombre: "Ingredientes", filas: filtradas.map((fila) => ({
        Ingrediente: fila.nombre, Categoría: fila.categoria_insumo, Subcategoría: fila.subcategoria_insumo,
        Unidad: fila.unidad_base, Existencia: Number(fila.stock_actual), "Mínimo configurado": Number(fila.stock_minimo),
        Estado: fila.estado, "Necesario pedidos pendientes": fila.necesario, "Comprar para pedidos": fila.faltante,
        "Comprar para reponer mínimo": fila.reposicion, "Compra total sin duplicar": fila.compra_total,
        "Precio de referencia por unidad Q": Number(fila.costo_referencia), "Precio pendiente de cotizar": Number(fila.costo_referencia) <= 0 ? "Sí" : "No",
        "Costo estimado total Q": fila.costo_total,
      })) },
      { nombre: "Resumen", filas: resumenCategorias.map(([nombre, grupo]) => ({
        Categoría: nombre, Ingredientes: grupo.total, "Sin existencia": grupo.sin,
        "Bajo mínimo": grupo.bajos, "Con faltante": grupo.faltantes, "Costo estimado total Q": grupo.costo,
      })) },
      { nombre: "Pedidos por fecha", filas: (plan?.por_fecha || []).map((fila) => ({ "Fecha de entrega": fila.fecha, "Pedidos pendientes": fila.pedidos })) },
      { nombre: "Pedidos por ingrediente", filas: detallePedidos.map((pedido) => ({
        Ingrediente: ingredientes.find((item) => item.id === pedido.ingrediente_id)?.nombre || pedido.ingrediente_id,
        Pedido: pedido.codigo, "Fecha de entrega": pedido.fecha_entrega || "Sin fecha", "Cantidad necesaria": Number(pedido.cantidad),
      })) },
    ]);
  }

  return <div className="flex flex-col gap-6">
    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-500">Inventario y planificación</p>
          <h2 className="mt-2 text-2xl font-black text-slate-950">Reporte de ingredientes e insumos</h2>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">La necesidad incluye pedidos pendientes y lo que falta preparar de los que ya están en Producción. Los ingredientes se descuentan al marcar unidades preparadas; las ya listas no se vuelven a contar. Las boxes se desglosan en sus componentes e insumos directos.</p></div>
        <div className="flex gap-2"><button type="button" onClick={() => void cargarPlan(desde, hasta)} disabled={cargando} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold disabled:opacity-50">Actualizar</button>
          <button type="button" onClick={descargar} disabled={cargando || Boolean(error)} className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Descargar Excel</button></div>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-3"><label className="text-sm font-bold">Entrega desde<input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="mt-1 block rounded-xl border border-slate-200 p-2" /></label><label className="text-sm font-bold">Hasta<input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="mt-1 block rounded-xl border border-slate-200 p-2" /></label><button type="button" onClick={() => void cargarPlan(desde, hasta)} disabled={cargando} className="rounded-xl bg-orange-500 px-4 py-2 font-bold text-white disabled:opacity-50">Aplicar fechas</button><button type="button" onClick={() => { setDesde(""); setHasta(""); void cargarPlan("", ""); }} disabled={cargando} className="rounded-xl border border-slate-200 px-4 py-2 font-bold disabled:opacity-50">Todos</button><span className="text-xs text-slate-500">{rangoAplicado}</span></div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-700">{error}</p>}
      {detalleError && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">No se pudo cargar el detalle por pedido. El presupuesto general sigue disponible; intenta actualizar.</p>}
      {plan?.pedidos_sin_fecha && !desde && !hasta ? <p className="mt-3 text-sm text-amber-800">{plan.pedidos_sin_fecha} pedidos sin fecha de entrega se incluyen en «Todos», pero no en rangos de fecha.</p> : null}
      {plan?.sin_receta?.length ? <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Hay productos pendientes sin receta activa o con rendimiento inválido: <b>{plan.sin_receta.join(", ")}</b>. El total por comprar es parcial hasta completar esas recetas.</p> : null}
      {sinPrecio.length > 0 && !cargando ? <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><b>Presupuesto parcial:</b> {sinPrecio.length} insumos por comprar no tienen precio de referencia. Cotízalos antes de decidir el gasto total.</p> : null}
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[ ["Pedidos considerados", plan?.pedidos_considerados || 0, plan?.primera_entrega ? `Primera entrega: ${plan.primera_entrega}` : "En el rango elegido"], ["Para pedidos", paraPedidos.length, "insumos que faltan para producir"], ["Para reponer", paraReponer.length, "insumos para volver al mínimo"], [sinPrecio.length ? "Presupuesto parcial" : "Compra total estimada", dinero(costoFaltante), `${porComprar.length} insumos, sin duplicar`], ["Sin existencias", sinExistencia, "ingredientes en cero"], ["Bajo mínimo", bajos, "con mínimo configurado"] ].map(([etiqueta, valor, detalle]) => <div key={String(etiqueta)} className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-bold uppercase text-slate-500">{etiqueta}</p><p className="mt-1 text-2xl font-black text-slate-950">{cargando ? "…" : valor}</p><p className="text-xs text-slate-500">{detalle}</p></div>)}
      </div>
      {plan?.por_fecha?.length ? <p className="mt-3 text-sm text-slate-600">Pedidos por entrega: {plan.por_fecha.map((item) => `${item.fecha}: ${item.pedidos}`).join(" · ")}</p> : null}
    </section>
    <section className="order-1 rounded-3xl border border-emerald-200 bg-white p-5 shadow-sm" aria-label="Carga de existencias para pedidos pendientes">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-black text-slate-950">Cargar existencias para pedidos pendientes</h3><p className="mt-1 max-w-3xl text-sm text-slate-600">Todos los ingredientes necesarios están aquí, sin buscarlos uno por uno. Escribe cuánto ya tienes físicamente y aún no está registrado; se suma a la existencia actual. Esto es un ajuste, no una compra. Si registras la misma entrada después en Compras y facturas, duplicarías el inventario.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={completarFaltantes} disabled={cargando || guardandoExistencias || !paraPedidos.length} className="rounded-xl border border-emerald-300 px-3 py-2 text-sm font-bold text-emerald-800 disabled:opacity-50">Rellenar faltantes</button><button type="button" onClick={() => void guardarExistencias()} disabled={cargando || guardandoExistencias || !cantidadesElegidas.length} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{guardandoExistencias ? "Guardando…" : `Guardar ${cantidadesElegidas.length} existencias`}</button></div></div>
      {mensajeExistencias && <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{mensajeExistencias}</p>}
      {plan?.sin_receta?.length ? <p className="mt-3 text-xs text-amber-800">El cálculo es parcial porque hay productos sin receta; verifica esas cantidades antes de usar «Rellenar faltantes».</p> : null}
      <div className="mt-4 max-h-[29rem] overflow-auto rounded-xl border border-slate-200"><table className="w-full min-w-[690px] text-sm"><thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-600"><tr><th className="p-3">Ingrediente</th><th className="p-3 text-right">Necesario</th><th className="p-3 text-right">Hay</th><th className="p-3 text-right">Falta</th><th className="p-3">Agregar existencia</th></tr></thead><tbody>{ingredientesPendientes.map((fila) => <tr key={fila.id} className="border-t border-slate-100"><td className="p-3 font-semibold text-slate-900">{fila.nombre}<span className="block text-xs font-normal text-slate-500">{fila.categoria_insumo} · {fila.subcategoria_insumo}</span></td><td className="p-3 text-right">{cantidad(fila.necesario)} {fila.unidad_base}</td><td className="p-3 text-right">{cantidad(Number(fila.stock_actual))}</td><td className={`p-3 text-right font-bold ${fila.faltante > 0 ? "text-rose-700" : "text-emerald-700"}`}>{cantidad(fila.faltante)}</td><td className="p-3"><div className="flex items-center gap-2"><input type="number" inputMode="decimal" min="0" step="0.001" value={cantidadesCargar[fila.id] || ""} onChange={(e) => setCantidadesCargar((actual) => ({ ...actual, [fila.id]: e.target.value }))} aria-label={`Agregar existencia de ${fila.nombre} en ${fila.unidad_base}`} placeholder="0" className="w-28 rounded-lg border border-slate-200 px-2 py-2 text-right"/><span className="text-slate-500">{fila.unidad_base}</span></div></td></tr>)}{!ingredientesPendientes.length && <tr><td colSpan={5} className="p-6 text-center text-slate-500">No hay ingredientes requeridos para estos pedidos y fechas.</td></tr>}</tbody></table></div>
    </section>
    <section className="order-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <h3 className="text-lg font-black">Presupuesto de compra por categoría</h3>
      <p className="mt-1 text-sm text-slate-600">Ordenado por gasto estimado con los filtros actuales. No se suman gramos con unidades: la comparación es en quetzales.</p>
      {!gruposCompra.length ? <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No hay cantidades por comprar con estos filtros.</p> : <div className="mt-5 space-y-4" role="img" aria-label="Gráfica de presupuesto por categoría">
        {gruposCompra.map((grupo) => <div key={grupo.nombre}>
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm"><span className="font-bold text-slate-900">{grupo.nombre} <span className="font-normal text-slate-500">· {grupo.insumos.length} insumos</span></span><span className="font-black text-orange-700">{dinero(grupo.presupuesto)}{grupo.sinPrecio ? " · parcial" : ""}</span></div>
          <div className="h-4 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-orange-500" style={{ width: `${grupo.presupuesto / presupuestoMaximo * 100}%` }} /></div>
          <p className="mt-1 text-xs text-slate-500">Pedidos: {dinero(grupo.pedidos)} · Reposición: {dinero(grupo.reposicion)}{grupo.primeraEntrega ? ` · Próxima entrega: ${grupo.primeraEntrega}` : ""}{grupo.sinPrecio ? ` · ${grupo.sinPrecio} sin precio` : ""}</p>
          <div className="mt-2 flex flex-wrap gap-2">{grupo.segmentos.map((segmento) => <span key={segmento.nombre} className="rounded-full bg-orange-50 px-2 py-1 text-xs text-orange-900">{segmento.nombre}: {dinero(segmento.presupuesto)} · {segmento.insumos} insumos</span>)}</div>
        </div>)}
      </div>}
      <p className="mt-4 text-xs text-slate-500">Los precios son referencias guardadas en cada ingrediente, no cotizaciones en tiempo real. Si falta alguno, los totales son parciales.</p>
    </section>
    <section className="order-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <h3 className="text-lg font-black">Qué comprar en cada categoría</h3>
      <p className="mt-1 text-sm text-slate-600">Abre los pedidos de cada ingrediente para ver la fecha y la cantidad que requiere cada uno. La reposición del mínimo se muestra aparte.</p>
      <div className="mt-5 space-y-5">{gruposCompra.map((grupo) => <div key={grupo.nombre} className="overflow-hidden rounded-2xl border border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3"><h4 className="font-black text-slate-950">{grupo.nombre}</h4><span className="text-sm font-bold text-orange-700">{dinero(grupo.presupuesto)}{grupo.sinPrecio ? " + pendientes de cotizar" : ""}</span></div>
        <div className="divide-y divide-slate-100">{grupo.insumos.map((fila) => {
          const pedidos = pedidosPorIngrediente.get(fila.id) || [];
          const precio = Number(fila.costo_referencia);
          return <div key={fila.id} className="grid gap-3 p-4 text-sm lg:grid-cols-[minmax(180px,1fr)_minmax(170px,1fr)_minmax(200px,1fr)] lg:items-start">
            <div><p className="font-bold text-slate-950">{fila.nombre}</p><p className="text-xs text-slate-500">{fila.subcategoria_insumo}</p><p className="mt-1 text-xs text-slate-600">Existencia: {cantidad(Number(fila.stock_actual))} {fila.unidad_base} · Mínimo: {cantidad(Number(fila.stock_minimo))} {fila.unidad_base}</p></div>
            <div><p>Para pedidos: <b>{cantidad(fila.faltante)} {fila.unidad_base}</b></p><p>Para reponer: <b>{cantidad(fila.reposicion)} {fila.unidad_base}</b></p><p className="mt-1 font-black text-orange-700">Comprar: {cantidad(fila.compra_total)} {fila.unidad_base}</p></div>
            <div><p>Precio de referencia: <b>{precio > 0 ? `${dinero(precio)} / ${fila.unidad_base}` : "Pendiente de cotizar"}</b></p><p>Presupuesto: <b>{precio > 0 ? dinero(fila.costo_total) : "Sin estimación"}</b></p>
              {pedidos.length > 0 ? <details className="mt-2"><summary className="cursor-pointer font-bold text-blue-700">{pedidos.length} pedido{pedidos.length === 1 ? "" : "s"} que lo necesitan</summary><ul className="mt-2 max-h-40 space-y-1 overflow-auto rounded-lg bg-slate-50 p-2 text-xs">{pedidos.map((pedido, indice) => <li key={`${pedido.codigo}-${indice}`}>{pedido.codigo || "Pedido sin código"} · {pedido.fecha_entrega || "Sin fecha"} · {cantidad(Number(pedido.cantidad))} {fila.unidad_base}</li>)}</ul></details> : fila.necesario > 0 && !detalleError ? <p className="mt-1 text-xs text-slate-500">Sin desglose por pedido.</p> : null}
            </div>
          </div>;
        })}</div>
      </div>)}</div>
    </section>
    <section className="order-2 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <div className="p-6"><div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-lg font-black">Lista para comprar</h3><p className="font-bold text-orange-700">{porComprar.length} insumos · {dinero(costoFaltante)}{sinPrecio.length ? " + pendientes de cotizar" : ""}</p></div><p className="mt-1 text-sm text-slate-500">Aquí está primero tu lista práctica; las gráficas y el análisis por categoría quedan abajo.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4"><input aria-label="Buscar ingrediente" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar ingrediente" className="rounded-xl border border-slate-200 p-3" />
          <select aria-label="Filtrar categoría" value={categoria} onChange={(e) => { setCategoria(e.target.value); setSubcategoria("Todas"); }} className="rounded-xl border border-slate-200 bg-white p-3"><option>Todas</option>{categorias.map((opcion) => <option key={opcion}>{opcion}</option>)}</select>
          <select aria-label="Filtrar subcategoría" value={subcategoria} onChange={(e) => setSubcategoria(e.target.value)} className="rounded-xl border border-slate-200 bg-white p-3"><option>Todas</option>{subcategorias.map((opcion) => <option key={opcion}>{opcion}</option>)}</select>
          <select aria-label="Filtrar estado" value={estado} onChange={(e) => setEstado(e.target.value)} className="rounded-xl border border-slate-200 bg-white p-3"><option>Todos</option><option>Sin existencia</option><option>Bajo mínimo</option><option>Disponible</option><option>Para pedidos</option><option>Para reponer</option><option>Por comprar</option></select></div>
        <p className="mt-3 text-xs text-slate-500">{filtradas.length} de {filas.length} ingredientes. «Para pedidos» cubre la demanda no disponible; «Para reponer» recupera el mínimo tras reservar esa demanda. La compra total es la suma sin duplicar inventario.</p>
      </div>
      <div className="max-h-[68vh] overflow-auto"><table className="w-full min-w-[1390px] text-sm"><thead className="sticky top-0 z-10 bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="p-2">Ingrediente</th><th className="p-2">Categoría</th><th className="p-2">Estado</th><th className="p-2 text-right">Existencia</th><th className="p-2 text-right">Mínimo</th><th className="p-2 text-right">Necesario</th><th className="p-2 text-right">Para pedidos</th><th className="p-2 text-right">Para reponer</th><th className="p-2 text-right">Compra total</th><th className="p-2 text-right">Precio ref.</th><th className="p-2 text-right">Costo est.</th><th className="p-2">Pedidos</th></tr></thead><tbody>
        {filtradas.map((fila) => { const pedidos = pedidosPorIngrediente.get(fila.id) || []; return <tr key={fila.id} className="border-t border-slate-100"><td className="p-2 font-bold">{fila.nombre}</td><td className="p-2 text-slate-600">{fila.categoria_insumo}<br/><span className="text-xs">{fila.subcategoria_insumo}</span></td><td className="p-2">{fila.estado}</td><td className="p-2 text-right">{cantidad(Number(fila.stock_actual))} {fila.unidad_base}</td><td className="p-2 text-right">{cantidad(Number(fila.stock_minimo))}</td><td className="p-2 text-right">{cantidad(fila.necesario)}</td><td className="p-2 text-right">{cantidad(fila.faltante)}</td><td className="p-2 text-right">{cantidad(fila.reposicion)}</td><td className={`p-2 text-right font-black ${fila.compra_total > 0 ? "text-rose-700" : "text-slate-500"}`}>{cantidad(fila.compra_total)} {fila.unidad_base}</td><td className="p-2 text-right">{Number(fila.costo_referencia) > 0 ? `${dinero(Number(fila.costo_referencia))} / ${fila.unidad_base}` : "Cotizar"}</td><td className="p-2 text-right">{fila.compra_total > 0 && Number(fila.costo_referencia) <= 0 ? "Sin estimación" : dinero(fila.costo_total)}</td><td className="p-2">{pedidos.length ? <details><summary className="cursor-pointer font-bold text-blue-700">{pedidos.length} · {pedidos.find((pedido) => pedido.fecha_entrega)?.fecha_entrega || "sin fecha"}</summary><ul className="mt-1 min-w-48 space-y-1 text-xs">{pedidos.map((pedido, indice) => <li key={`${pedido.codigo}-${indice}`}>{pedido.codigo || "Sin código"} · {pedido.fecha_entrega || "Sin fecha"} · {cantidad(Number(pedido.cantidad))} {fila.unidad_base}</li>)}</ul></details> : "—"}</td></tr>; })}
        {!filtradas.length && <tr><td colSpan={12} className="p-8 text-center text-slate-500">No hay ingredientes para estos filtros.</td></tr>}
      </tbody></table></div>
    </section>
  </div>;
}
