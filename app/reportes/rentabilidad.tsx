"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { moneda } from "@/lib/crm";
import { cargarTodasLasPaginas } from "@/lib/cargar-paginas";
import { supabase } from "@/lib/supabase";
import { type DetalleParaTendencia } from "./tendencia-productos";

type Pedido = { id: string; fecha_pedido: string | null; fecha_creacion: string | null; estado: string | null };
type Producto = { id: string; nombre: string; tipo_producto: string | null; costo: number | string | null; combo_merma_pct: number | string | null; combo_indirectos_pct: number | string | null; combo_comision_pct: number | string | null; combo_iva_pct: number | string | null; costo_adicional_combo: number | string | null };
type Receta = { producto_id: string | null; rendimiento: number | string | null; merma_pct: number | string | null; margen_pct: number | string | null; iva_pct: number | string | null; comision_canal_pct: number | string | null; costos_adicionales: number | string | null; receta_ingredientes: { cantidad: number | string | null; ingredientes: { costo_referencia: number | string | null } | null }[] };
type Componente = { combo_id: string; producto_id: string; cantidad: number | string };
type Insumo = { combo_id: string; ingrediente_id: string; cantidad: number | string };
type Ingrediente = { id: string; costo_referencia: number | string | null };
type Perfil = { tipo: string; base: number; merma: number; otros: number; preparacion: number; completo: number; ivaPct: number; comisionPct: number; mermaPct: number; preparacionPct: number };
type Totales = { venta: number; costoHistorico: number; unidades: number; unidadesCubiertas: number; base: number; merma: number; otros: number; preparacion: number; completo: number; iva: number; comision: number; gananciaBase: number; gananciaCompleta: number; gananciaConFoto: number; gananciaEstimada: number; ventaCubierta: number; lineasSinPerfil: number; lineasConFoto: number; lineasEstimadas: number };
type Fila = Totales & { clave: string; nombre: string; tipo: string; mermaPct: number | null; preparacionPct: number | null; ivaPct: number | null };

const numero = (valor: number | string | null | undefined) => {
  const convertido = Number(valor ?? 0);
  return Number.isFinite(convertido) ? convertido : 0;
};
const vacio = (): Totales => ({ venta: 0, costoHistorico: 0, unidades: 0, unidadesCubiertas: 0, base: 0, merma: 0, otros: 0, preparacion: 0, completo: 0, iva: 0, comision: 0, gananciaBase: 0, gananciaCompleta: 0, gananciaConFoto: 0, gananciaEstimada: 0, ventaCubierta: 0, lineasSinPerfil: 0, lineasConFoto: 0, lineasEstimadas: 0 });
// Totales se mezcla con metadatos (mes, nombre, tipo y porcentajes). Solo sumar importes y conteos.
const clavesTotales = Object.keys(vacio()) as (keyof Totales)[];
const sumar = (total: Totales, fila: Totales) => { for (const clave of clavesTotales) total[clave] += fila[clave]; return total; };
const meses = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

export default function RentabilidadReportes({ pedidos, detalles }: { pedidos: Pedido[]; detalles: DetalleParaTendencia[] }) {
  const [anio, setAnio] = useState(() => new Date().getFullYear());
  const [mes, setMes] = useState("todos");
  const [producto, setProducto] = useState("todos");
  const [medida, setMedida] = useState<"capital" | "unidades" | "porcentaje">("capital");
  const [catalogo, setCatalogo] = useState<Producto[]>([]);
  const [recetas, setRecetas] = useState<Receta[]>([]);
  const [componentes, setComponentes] = useState<Componente[]>([]);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [ingredientes, setIngredientes] = useState<Ingrediente[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    setCargando(true); setError("");
    const [productosRes, recetasRes, componentesRes, insumosRes, ingredientesRes] = await Promise.all([
      cargarTodasLasPaginas((desde, hasta) => supabase.from("productos").select("id,nombre,tipo_producto,costo,combo_merma_pct,combo_indirectos_pct,combo_comision_pct,combo_iva_pct,costo_adicional_combo").order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("recetas_estandar").select("producto_id,rendimiento,merma_pct,margen_pct,iva_pct,comision_canal_pct,costos_adicionales,receta_ingredientes(cantidad,ingredientes(costo_referencia))").eq("activa", true).order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("combo_componentes").select("combo_id,producto_id,cantidad").order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("combo_ingredientes").select("combo_id,ingrediente_id,cantidad").order("id").range(desde, hasta)),
      cargarTodasLasPaginas((desde, hasta) => supabase.from("ingredientes").select("id,costo_referencia").order("id").range(desde, hasta)),
    ]);
    const fallo = productosRes.error || recetasRes.error || componentesRes.error || insumosRes.error || ingredientesRes.error;
    if (fallo) { setError(`No se pudo cargar el desglose: ${fallo.message}`); setCargando(false); return; }
    setCatalogo(productosRes.data as Producto[]); setRecetas(recetasRes.data as unknown as Receta[]);
    setComponentes(componentesRes.data as Componente[]); setInsumos(insumosRes.data as Insumo[]); setIngredientes(ingredientesRes.data as Ingrediente[]);
    setCargando(false);
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void cargar(), 0); return () => window.clearTimeout(timer); }, [cargar]);

  const perfiles = useMemo(() => {
    const productos = new Map(catalogo.map((item) => [item.id, item]));
    const recetasPorId = new Map(recetas.filter((item) => item.producto_id).map((item) => [item.producto_id, item]));
    const costosIngredientes = new Map(ingredientes.map((item) => [item.id, item.costo_referencia == null ? null : Number(item.costo_referencia)]));
    const componentesPorCombo = new Map<string, Componente[]>();
    const insumosPorCombo = new Map<string, Insumo[]>();
    for (const item of componentes) componentesPorCombo.set(item.combo_id, [...(componentesPorCombo.get(item.combo_id) || []), item]);
    for (const item of insumos) insumosPorCombo.set(item.combo_id, [...(insumosPorCombo.get(item.combo_id) || []), item]);
    const resultado = new Map<string, Perfil>();
    for (const item of catalogo) {
      if (item.tipo_producto === "combo") {
        const productosBox = componentesPorCombo.get(item.id) || []; const insumosBox = insumosPorCombo.get(item.id) || [];
        if (!productosBox.length && !insumosBox.length) continue;
        if (productosBox.some((linea) => productos.get(linea.producto_id)?.costo == null || Number(linea.cantidad) <= 0)
          || insumosBox.some((linea) => costosIngredientes.get(linea.ingrediente_id) == null || Number(linea.cantidad) <= 0)) continue;
        const base = productosBox.reduce((suma, linea) => suma + numero(linea.cantidad) * numero(productos.get(linea.producto_id)?.costo), 0)
          + insumosBox.reduce((suma, linea) => suma + numero(linea.cantidad) * (costosIngredientes.get(linea.ingrediente_id) || 0), 0);
        const mermaPct = numero(item.combo_merma_pct); const preparacionPct = numero(item.combo_indirectos_pct);
        const merma = base * mermaPct; const otros = numero(item.costo_adicional_combo);
        const preparacion = (base + merma + otros) * preparacionPct;
        resultado.set(item.id, { tipo: "Box · componentes e insumos", base, merma, otros, preparacion, completo: base + merma + otros + preparacion, ivaPct: numero(item.combo_iva_pct), comisionPct: numero(item.combo_comision_pct), mermaPct, preparacionPct });
        continue;
      }
      const receta = recetasPorId.get(item.id);
      if (receta && receta.receta_ingredientes.length) {
        if (receta.rendimiento == null || Number(receta.rendimiento) <= 0 || receta.receta_ingredientes.some((linea) => linea.cantidad == null || linea.ingredientes?.costo_referencia == null)) continue;
        const rendimiento = Math.max(0.001, numero(receta.rendimiento));
        const base = receta.receta_ingredientes.reduce((suma, linea) => suma + numero(linea.cantidad) * numero(linea.ingredientes?.costo_referencia), 0) / rendimiento;
        const mermaPct = numero(receta.merma_pct); const preparacionPct = numero(receta.margen_pct);
        const merma = base * mermaPct; const otros = numero(receta.costos_adicionales) / rendimiento;
        const preparacion = (base + merma + otros) * preparacionPct;
        resultado.set(item.id, { tipo: "Receta · ingredientes", base, merma, otros, preparacion, completo: base + merma + otros + preparacion, ivaPct: numero(receta.iva_pct), comisionPct: numero(receta.comision_canal_pct), mermaPct, preparacionPct });
        continue;
      }
      if (item.tipo_producto === "reventa") {
        if (item.costo == null) continue;
        const base = numero(item.costo);
        resultado.set(item.id, { tipo: "Reventa · compra", base, merma: 0, otros: 0, preparacion: 0, completo: base, ivaPct: numero(item.combo_iva_pct), comisionPct: 0, mermaPct: 0, preparacionPct: 0 });
      }
    }
    return resultado;
  }, [catalogo, recetas, componentes, insumos, ingredientes]);

  const resultado = useMemo(() => {
    const pedidosPorId = new Map(pedidos.filter((item) => !/cancelado|anulado/i.test(item.estado || "")).map((item) => [item.id, item]));
    const porProducto = new Map<string, Fila>();
    const porMes = meses.map((nombre) => ({ mes: nombre, ...vacio() }));
    const opciones = new Map<string, string>();
    for (const linea of detalles) {
      const pedido = pedidosPorId.get(linea.pedido_id); if (!pedido) continue;
      const fecha = (pedido.fecha_pedido || pedido.fecha_creacion || "").slice(0, 10);
      if (fecha.slice(0, 4) !== String(anio)) continue;
      const mesIndice = Number(fecha.slice(5, 7)) - 1; if (!porMes[mesIndice]) continue;
      const clave = linea.producto_id || `${linea.productos?.nombre || "Producto eliminado"}::${linea.productos?.categoria || ""}`;
      const nombre = linea.productos?.nombre || catalogo.find((item) => item.id === linea.producto_id)?.nombre || "Producto eliminado";
      opciones.set(clave, nombre);
      if ((mes !== "todos" && mesIndice !== Number(mes)) || (producto !== "todos" && producto !== clave)) continue;
      const foto = linea.desglose_costo?.version === 1 ? linea.desglose_costo : null;
      const perfilActual = linea.producto_id ? perfiles.get(linea.producto_id) : undefined;
      const perfil: Perfil | undefined = foto ? {
        tipo: `Foto histórica · ${String(foto.fuente || "producto")}`,
        base: numero(foto.base), merma: numero(foto.merma), otros: numero(foto.otros_directos), preparacion: numero(foto.preparacion),
        completo: numero(foto.costo_completo_calculado), ivaPct: numero(foto.iva_pct), comisionPct: numero(foto.comision_pct),
        mermaPct: numero(foto.merma_pct), preparacionPct: numero(foto.preparacion_pct),
      } : perfilActual;
      const cantidad = numero(linea.cantidad); const venta = cantidad * numero(linea.precio); const costoHistorico = cantidad * numero(linea.costo);
      const fila: Totales = vacio(); fila.venta = venta; fila.costoHistorico = costoHistorico; fila.unidades = cantidad;
      if (perfil) {
        fila.unidadesCubiertas = cantidad;
        if (foto) fila.lineasConFoto = 1; else fila.lineasEstimadas = 1;
        fila.ventaCubierta = venta; fila.base = cantidad * perfil.base; fila.merma = cantidad * perfil.merma;
        fila.otros = cantidad * perfil.otros; fila.preparacion = cantidad * perfil.preparacion; fila.completo = cantidad * perfil.completo;
        fila.iva = foto ? cantidad * numero(foto.iva_incluido) : venta - venta / (1 + perfil.ivaPct);
        fila.comision = foto ? cantidad * numero(foto.comision_estimada) : (venta - fila.iva) * perfil.comisionPct;
        fila.gananciaBase = venta - fila.iva - fila.comision - fila.base;
        fila.gananciaCompleta = venta - fila.iva - fila.comision - fila.completo;
        if (foto) fila.gananciaConFoto = fila.gananciaCompleta;
        else fila.gananciaEstimada = fila.gananciaCompleta;
      } else fila.lineasSinPerfil = 1;
      const actual = porProducto.get(clave) || { clave, nombre, tipo: perfil?.tipo || "Sin desglose actual", mermaPct: perfil?.mermaPct ?? null, preparacionPct: perfil?.preparacionPct ?? null, ivaPct: perfil?.ivaPct ?? null, ...vacio() };
      // Una foto antigua puede no traer porcentajes; nunca mostrar NaN% como si fuera un dato.
      if (perfil && !foto && actual.lineasConFoto === 0) {
        actual.mermaPct = perfil.mermaPct;
        actual.preparacionPct = perfil.preparacionPct;
        actual.ivaPct = perfil.ivaPct;
      }
      sumar(actual, fila); porProducto.set(clave, actual); sumar(porMes[mesIndice], fila);
    }
    const filas = [...porProducto.values()].sort((a, b) => b.venta - a.venta);
    const total = filas.reduce((acumulado, fila) => sumar(acumulado, fila), vacio());
    return { filas, total, porMes, opciones: [...opciones.entries()].sort((a, b) => a[1].localeCompare(b[1], "es")) };
  }, [pedidos, detalles, perfiles, catalogo, anio, mes, producto]);
  const anios = useMemo(() => [...new Set([new Date().getFullYear(), ...pedidos.map((item) => Number((item.fecha_pedido || item.fecha_creacion || "").slice(0, 4))).filter(Number.isFinite)])].sort((a, b) => b - a), [pedidos]);
  const total = resultado.total;
  const margen = total.ventaCubierta - total.iva ? total.gananciaCompleta / (total.ventaCubierta - total.iva) * 100 : 0;
  const porMesVisual = resultado.porMes.map((fila) => ({ ...fila,
    pctBase: fila.completo ? fila.base / fila.completo * 100 : 0,
    pctMerma: fila.completo ? fila.merma / fila.completo * 100 : 0,
    pctOtros: fila.completo ? fila.otros / fila.completo * 100 : 0,
    pctPreparacion: fila.completo ? fila.preparacion / fila.completo * 100 : 0,
    pctMargen: fila.ventaCubierta > fila.iva ? fila.gananciaCompleta / (fila.ventaCubierta - fila.iva) * 100 : 0,
  }));

  return <div className="min-w-0 space-y-5" translate="no">
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-xl font-black text-slate-950">Desglose de rentabilidad</h2><p className="mt-1 text-sm text-slate-600">Las ventas nuevas conservan una foto de ingredientes, merma, preparación, IVA y comisión. Para ventas antiguas sin foto se muestra una estimación con la receta vigente.</p><div className="mt-4 flex flex-wrap gap-3"><label className="text-sm font-bold text-slate-700">Año <select value={anio} onChange={(event) => setAnio(Number(event.target.value))} className="ml-2 rounded-xl border border-slate-200 bg-white px-3 py-2">{anios.map((valor) => <option key={valor}>{valor}</option>)}</select></label><label className="text-sm font-bold text-slate-700">Mes <select value={mes} onChange={(event) => setMes(event.target.value)} className="ml-2 rounded-xl border border-slate-200 bg-white px-3 py-2"><option value="todos">Todo el año</option>{meses.map((nombre, indice) => <option key={nombre} value={indice}>{nombre}</option>)}</select></label><label className="text-sm font-bold text-slate-700">Producto <select value={producto} onChange={(event) => setProducto(event.target.value)} className="ml-2 max-w-full rounded-xl border border-slate-200 bg-white px-3 py-2"><option value="todos">Todos los productos</option>{resultado.opciones.map(([clave, nombre]) => <option key={clave} value={clave}>{nombre}</option>)}</select></label><button type="button" onClick={() => void cargar()} disabled={cargando} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold disabled:opacity-50">{cargando ? "Cargando…" : "Actualizar costos"}</button></div></section>
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
    {cargando && <p role="status" className="rounded-xl bg-blue-50 p-4 text-sm text-blue-800">Cargando recetas y costos actuales…</p>}
    {!cargando && !error && <>
      <div className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">
        <p><strong>{total.lineasConFoto} líneas</strong> tienen desglose capturado al vender; <strong>{total.lineasEstimadas} líneas</strong> son ventas anteriores reconstruidas con la receta y precios actuales; <strong>{total.lineasSinPerfil} líneas</strong> no tienen desglose disponible.</p>
        {total.lineasEstimadas > 0 && <p className="mt-2 font-semibold">La ganancia combinada de abajo mezcla fotos de venta con estimaciones actuales. No es una utilidad histórica exacta ni dinero disponible para retirar.</p>}
        <p className="mt-2">El precio y el costo total guardados en cada línea sí son históricos; el desglose antiguo de ingredientes, merma, preparación e IVA no se puede recuperar con certeza.</p>
      </div>
      <section className="grid gap-3 sm:grid-cols-2" aria-label="Origen de la ganancia calculada">
        <article className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900"><p className="text-xs font-bold uppercase">Ganancia con foto de costos</p><p className="mt-2 text-xl font-black">{moneda(total.gananciaConFoto)}</p><p className="text-sm">{total.lineasConFoto} líneas capturadas al vender; aún usa el IVA configurado, no impuesto liquidado.</p></article>
        <article className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900"><p className="text-xs font-bold uppercase">Ganancia reconstruida</p><p className="mt-2 text-xl font-black">{total.lineasSinPerfil ? "Parcial" : moneda(total.gananciaEstimada)}</p><p className="text-sm">{total.lineasEstimadas} líneas sin foto; cálculo con costos de receta actuales, no costo histórico comprobado.</p></article>
      </section>
      {total.lineasSinPerfil > 0 && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{total.lineasSinPerfil} línea(s) vendidas no tienen receta, composición o costo de reventa suficiente para desglosarse. Las cifras estimadas de ingredientes, merma, IVA y ganancia solo incluyen las ventas con perfil; el total histórico de ventas y costos sí incluye todas.</p>}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumen de costos y ganancias">{[["Precio total vendido", total.venta], ["Costo histórico guardado", total.costoHistorico], ["Base directa estimada", total.base], ["Merma estimada", total.merma], ["Costo con merma y directos", total.base + total.merma + total.otros], ["Preparación / indirectos", total.preparacion], ["Costo completo estimado", total.completo], ["IVA incluido estimado", total.iva], ["Comisión estimada", total.comision], ["Ganancia sobre base directa", total.gananciaBase], ["Ganancia sobre costo completo", total.gananciaCompleta], ["Margen sobre costo completo", margen]].map(([etiqueta, valor]) => <article key={String(etiqueta)} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold uppercase text-slate-500">{etiqueta}</p><p className="mt-2 text-xl font-black text-slate-950">{etiqueta === "Margen sobre costo completo" ? `${Number(valor).toFixed(1)}%` : moneda(Number(valor))}</p></article>)}</section>
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-lg font-black">Rentabilidad por mes · {anio}</h3>
        <p className="mt-1 text-sm text-slate-600">Se usan fotos históricas cuando existen; si no, costos estimados con recetas y precios de ingredientes actuales. La base de una box incluye componentes e insumos; la reventa usa el costo de compra. No se aplica un porcentaje uniforme a todos los productos.</p>
        <div className="mt-4 flex flex-wrap gap-2" aria-label="Medida de rentabilidad">{([["capital", "Capital (Q)"], ["unidades", "Unidades"], ["porcentaje", "Porcentaje"]] as const).map(([clave, titulo]) => <button key={clave} type="button" onClick={() => setMedida(clave)} aria-pressed={medida === clave} className={`rounded-xl border px-3 py-2 text-sm font-bold ${medida === clave ? "border-slate-950 bg-slate-950 text-white" : "border-slate-200 text-slate-700"}`}>{titulo}</button>)}</div>
        <p className="mt-2 text-xs text-slate-500">{medida === "porcentaje" ? "Base, merma, otros y preparación son participaciones del costo completo estimado; el margen compara ganancia con ventas sin IVA estimado." : medida === "unidades" ? "Unidades con desglose = ventas cuyos productos tienen receta, composición o costo de reventa disponible." : "Capital: desglose del costo y ganancia estimada por fecha de pedido."}</p>
        <div className="mt-5 h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={porMesVisual}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="mes"/><YAxis tickFormatter={(valor: number) => medida === "capital" ? valor >= 1000 ? `Q${Math.round(valor / 1000)}k` : `Q${valor}` : medida === "porcentaje" ? `${valor}%` : String(valor)} allowDecimals={medida !== "unidades"}/><Tooltip formatter={(valor) => medida === "capital" ? moneda(Number(valor || 0)) : medida === "porcentaje" ? `${Number(valor || 0).toFixed(1)}%` : `${Number(valor || 0).toLocaleString("es-GT")} unidades`}/><Legend/>{medida === "capital" ? <><Bar stackId="costo" dataKey="base" name="Base directa" fill="#2563eb"/><Bar stackId="costo" dataKey="merma" name="Merma" fill="#f97316"/><Bar stackId="costo" dataKey="otros" name="Otros directos" fill="#a855f7"/><Bar stackId="costo" dataKey="preparacion" name="Preparación" fill="#059669"/><Bar dataKey="gananciaCompleta" name="Ganancia completa" fill="#0f766e"/></> : medida === "unidades" ? <><Bar dataKey="unidades" name="Vendidas" fill="#2563eb"/><Bar dataKey="unidadesCubiertas" name="Con desglose" fill="#059669"/></> : <><Bar stackId="pct" dataKey="pctBase" name="Base / costo" fill="#2563eb"/><Bar stackId="pct" dataKey="pctMerma" name="Merma / costo" fill="#f97316"/><Bar stackId="pct" dataKey="pctOtros" name="Otros / costo" fill="#a855f7"/><Bar stackId="pct" dataKey="pctPreparacion" name="Preparación / costo" fill="#059669"/><Bar dataKey="pctMargen" name="Margen completo" fill="#0f766e"/></>}</BarChart></ResponsiveContainer></div>
        <div role="region" aria-label="Rentabilidad mensual desplazable" tabIndex={0} className="mt-4 overflow-x-auto"><table className="w-full min-w-[1050px] text-sm"><thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Mes</th><th className="text-right">Unidades</th><th className="text-right">Vendido</th><th className="text-right">Base</th><th className="text-right">Merma</th><th className="text-right">Preparación</th><th className="text-right">Costo completo</th><th className="text-right">IVA</th><th className="text-right">Ganancia completa</th><th className="text-right">Margen</th></tr></thead><tbody>{porMesVisual.map((fila) => <tr key={fila.mes} className="border-b border-slate-100"><td className="py-2 font-bold">{fila.mes}</td><td className="text-right">{fila.unidades.toLocaleString("es-GT")}</td><td className="text-right">{moneda(fila.venta)}</td><td className="text-right">{moneda(fila.base)}</td><td className="text-right">{moneda(fila.merma)}</td><td className="text-right">{moneda(fila.preparacion)}</td><td className="text-right">{moneda(fila.completo)}</td><td className="text-right">{moneda(fila.iva)}</td><td className="text-right">{moneda(fila.gananciaCompleta)}</td><td className="text-right">{fila.ventaCubierta > fila.iva ? `${fila.pctMargen.toFixed(1)}%` : "—"}</td></tr>)}</tbody></table></div>
      </section>
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="text-lg font-black">Detalle por producto · {resultado.filas.length}</h3><p className="mt-1 text-sm text-slate-600">Las líneas con foto usan los costos guardados al vender; las anteriores se estiman con la receta actual. Un producto puede combinar ambas fuentes. El precio vendido y el costo total guardado son históricos.</p><div role="region" aria-label="Desglose desplazable por producto" tabIndex={0} className="mt-4 overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[1350px] text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-600"><tr><th className="p-3">Producto / tipo</th><th className="p-3 text-right">Unid.</th><th className="p-3 text-right">Vendido</th><th className="p-3 text-right">Base directa</th><th className="p-3 text-right">Merma</th><th className="p-3 text-right">Prep.</th><th className="p-3 text-right">Costo completo</th><th className="p-3 text-right">IVA</th><th className="p-3 text-right">Ganancia base</th><th className="p-3 text-right">Ganancia completa</th><th className="p-3 text-right">Margen</th></tr></thead><tbody>{resultado.filas.map((fila) => <tr key={fila.clave} className="border-t border-slate-100"><td className="p-3"><span className="font-bold text-slate-900">{fila.nombre}</span><span className="block text-xs text-slate-500">{fila.tipo} · {fila.lineasConFoto} con foto / {fila.lineasEstimadas} estimadas{fila.mermaPct !== null ? ` · merma ${(fila.mermaPct * 100).toFixed(0)}% · preparación ${((fila.preparacionPct || 0) * 100).toFixed(0)}% · IVA ${((fila.ivaPct || 0) * 100).toFixed(0)}%` : ""}</span></td><td className="p-3 text-right">{fila.unidades}</td><td className="p-3 text-right">{moneda(fila.venta)}</td><td className="p-3 text-right">{fila.lineasSinPerfil ? "Parcial" : moneda(fila.base)}</td><td className="p-3 text-right">{fila.lineasSinPerfil ? "Parcial" : moneda(fila.merma)}</td><td className="p-3 text-right">{fila.lineasSinPerfil ? "Parcial" : moneda(fila.preparacion)}</td><td className="p-3 text-right">{fila.lineasSinPerfil ? "Parcial" : moneda(fila.completo)}</td><td className="p-3 text-right">{fila.lineasSinPerfil ? "Parcial" : moneda(fila.iva)}</td><td className="p-3 text-right">{fila.lineasSinPerfil ? "Parcial" : moneda(fila.gananciaBase)}</td><td className="p-3 text-right font-bold text-emerald-700">{fila.lineasSinPerfil ? "Parcial" : moneda(fila.gananciaCompleta)}</td><td className="p-3 text-right">{fila.ventaCubierta - fila.iva ? `${(fila.gananciaCompleta / (fila.ventaCubierta - fila.iva) * 100).toFixed(1)}%` : "—"}</td></tr>)}{!resultado.filas.length && <tr><td colSpan={11} className="p-8 text-center text-slate-500">No hay productos vendidos en este período.</td></tr>}</tbody></table></div><p className="mt-3 text-xs text-slate-500">Ganancia sobre base = venta sin IVA estimado − comisión estimada − base directa. Ganancia completa resta el costo completo estimado. No se descuentan descuentos globales, envíos ni gastos fuera de receta. La ganancia objetivo del 50% es una regla para sugerir precios, no un gasto adicional.</p></section>
    </>}
  </div>;
}
