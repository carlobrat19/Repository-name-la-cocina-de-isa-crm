"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";

type Ingrediente = {
  id: string;
  nombre: string;
  unidad_base: "g" | "ml" | "unidad";
  stock_actual: number | string;
  costo_referencia: number | string;
  activo: boolean;
};

const normalizar = (nombre: string) => nombre.normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, " ").trim();

export default function UnificarIngredientes({ ingredientes, alUnificar }: {
  ingredientes: Ingrediente[];
  alUnificar: () => Promise<void>;
}) {
  const [abierto, setAbierto] = useState(false);
  const [origenId, setOrigenId] = useState("");
  const [principalId, setPrincipalId] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [conteos, setConteos] = useState<Record<string, number> | null>(null);
  const [cargandoVista, setCargandoVista] = useState(false);
  const [fusionando, setFusionando] = useState(false);

  const disponibles = useMemo(() => ingredientes.filter((item) => item.activo), [ingredientes]);
  const origen = disponibles.find((item) => item.id === origenId);
  const principal = disponibles.find((item) => item.id === principalId);
  const sugerencias = useMemo(() => {
    const grupos = new Map<string, Ingrediente[]>();
    for (const ingrediente of disponibles) {
      const clave = `${normalizar(ingrediente.nombre)}|${ingrediente.unidad_base}`;
      grupos.set(clave, [...(grupos.get(clave) || []), ingrediente]);
    }
    return [...grupos.values()].filter((grupo) => grupo.length > 1);
  }, [disponibles]);

  useEffect(() => {
    if (!abierto || !origenId || !principalId || origenId === principalId) return;
    let vigente = true;
    const timer = window.setTimeout(async () => {
      const tablas = ["receta_ingredientes", "combo_ingredientes", "compras_ingredientes", "facturas_compra_lineas", "equivalencias_proveedor_ingrediente", "produccion_pedido_ingredientes", "combo_consumos_pedido"];
      const respuestas = await Promise.all(tablas.map((tabla) => supabase.from(tabla)
        .select("ingrediente_id", { count: "exact", head: true }).eq("ingrediente_id", origenId)));
      if (!vigente) return;
      setCargandoVista(false);
      if (respuestas.some((respuesta) => respuesta.error)) {
        setConteos(null);
        return;
      }
      setConteos(Object.fromEntries(tablas.map((tabla, indice) => [tabla, respuestas[indice].count || 0])));
    }, 0);
    return () => { vigente = false; window.clearTimeout(timer); };
  }, [abierto, origenId, principalId]);

  const cambiarOrigen = (id: string) => { setOrigenId(id); setConteos(null); setCargandoVista(Boolean(id && principalId)); setConfirmacion(""); };
  const cambiarPrincipal = (id: string) => { setPrincipalId(id); setConteos(null); setCargandoVista(Boolean(id && origenId)); setConfirmacion(""); };
  const mismoIngrediente = Boolean(origen && principal && origen.id === principal.id);
  const unidadDistinta = Boolean(origen && principal && origen.unidad_base !== principal.unidad_base);
  const stockFinal = Number(origen?.stock_actual || 0) + Number(principal?.stock_actual || 0);
  const costoFinal = stockFinal > 0
    ? (Number(origen?.stock_actual || 0) * Number(origen?.costo_referencia || 0)
      + Number(principal?.stock_actual || 0) * Number(principal?.costo_referencia || 0)) / stockFinal
    : Number(principal?.costo_referencia || 0);

  async function unificar() {
    if (!origen || !principal || mismoIngrediente || unidadDistinta || !conteos || confirmacion !== "UNIFICAR") return;
    if (!window.confirm(`¿Unificar ${origen.nombre} en ${principal.nombre}? Esta operación no se deshace desde la pantalla.`)) return;
    setFusionando(true);
    const { error } = await supabase.rpc("unificar_ingredientes_controlado", {
      p_principal_id: principal.id, p_origen_id: origen.id, p_confirmacion: confirmacion,
    });
    setFusionando(false);
    if (error) { alert(`No se pudo unificar: ${error.message}`); return; }
    setAbierto(false); setOrigenId(""); setPrincipalId(""); setConteos(null); setConfirmacion("");
    await alUnificar();
  }

  return <section className="mb-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-500">Control del catálogo</p>
        <h2 className="mt-1 text-xl font-black text-slate-950">Unificar ingredientes</h2>
        <p className="mt-1 text-sm text-slate-600">Une fichas duplicadas sin borrar compras, facturas ni consumos anteriores.</p></div>
      <button type="button" onClick={() => setAbierto((valor) => !valor)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold hover:border-orange-500">{abierto ? "Cerrar" : "Revisar duplicados"}</button>
    </div>
    {abierto && <div className="mt-5 space-y-4 border-t border-slate-100 pt-5">
      <p className="text-sm text-slate-600">{sugerencias.length ? `${sugerencias.length} grupo(s) con el mismo nombre normalizado.` : "No hay nombres idénticos normalizados. Puedes buscar dos variantes manualmente."}</p>
      {sugerencias.length > 0 && <div className="flex flex-wrap gap-2">{sugerencias.slice(0, 8).map((grupo) => <button key={grupo[0].id} type="button" onClick={() => { cambiarOrigen(grupo[0].id); cambiarPrincipal(grupo[1].id); }} className="rounded-full bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-800">{grupo.map((item) => item.nombre).join(" / ")}</button>)}</div>}
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm font-bold">Duplicado que se archivará<select value={origenId} onChange={(event) => cambiarOrigen(event.target.value)} className="mt-1 block w-full rounded-xl border border-slate-200 bg-white p-3"><option value="">Seleccionar ingrediente</option>{disponibles.map((item) => <option key={item.id} value={item.id}>{item.nombre} · {item.unidad_base}</option>)}</select></label>
        <label className="text-sm font-bold">Ingrediente principal que permanecerá<select value={principalId} onChange={(event) => cambiarPrincipal(event.target.value)} className="mt-1 block w-full rounded-xl border border-slate-200 bg-white p-3"><option value="">Seleccionar ingrediente</option>{disponibles.map((item) => <option key={item.id} value={item.id}>{item.nombre} · {item.unidad_base}</option>)}</select></label>
      </div>
      {mismoIngrediente && <p className="text-sm font-bold text-rose-700">Elige dos ingredientes distintos.</p>}
      {unidadDistinta && <p className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-800">Las unidades son diferentes. Primero revisa y convierte el inventario y las cantidades de las recetas; esta unión está bloqueada.</p>}
      {origen && principal && !mismoIngrediente && !unidadDistinta && <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm">
        <p className="font-black">Vista previa · no se ha cambiado nada</p>
        <p className="mt-2">Existencias: {Number(principal.stock_actual).toLocaleString("es-GT")} + {Number(origen.stock_actual).toLocaleString("es-GT")} = <b>{stockFinal.toLocaleString("es-GT")} {principal.unidad_base}</b>.</p>
        <p>Costo de referencia combinado: <b>Q{costoFinal.toFixed(6)} por {principal.unidad_base}</b>, ponderado por existencias.</p>
        <p className="mt-2">{cargandoVista ? "Revisando relaciones…" : conteos ? `${conteos.receta_ingredientes} recetas y ${conteos.combo_ingredientes} boxes se actualizarán. ${conteos.compras_ingredientes} movimientos, ${conteos.facturas_compra_lineas} líneas de factura y ${(conteos.produccion_pedido_ingredientes || 0) + (conteos.combo_consumos_pedido || 0)} consumos conservarán su historial.` : "No se pudo cargar el detalle de relaciones; no se habilita la unión."}</p>
        <p className="mt-1">No se registra una compra nueva ni un gasto. Las sugerencias por proveedor apuntarán al principal.</p>
        <label className="mt-4 block font-bold">Escribe UNIFICAR para confirmar<input value={confirmacion} onChange={(event) => setConfirmacion(event.target.value)} className="mt-1 block w-full max-w-xs rounded-xl border border-slate-200 bg-white p-2.5" /></label>
        <button type="button" onClick={() => void unificar()} disabled={!conteos || confirmacion !== "UNIFICAR" || fusionando} className="mt-3 rounded-xl bg-slate-950 px-4 py-2.5 font-bold text-white disabled:opacity-40">{fusionando ? "Unificando…" : "Confirmar unificación"}</button>
      </div>}
    </div>}
  </section>;
}
