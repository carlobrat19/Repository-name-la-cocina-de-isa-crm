"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

const campos = [
  ["ingredientes", "Ingredientes", "Ingredientes"], ["empaque", "Empaque", "Empaque"],
  ["entrega", "Entrega", "Entrega"], ["comisiones", "Comisiones", "Comisiones"],
  ["gastos_fijos", "Gastos fijos", "Gastos fijos"], ["impuestos_pagados", "Impuestos pagados", "Impuestos pagados"],
  ["pago_trabajo", "Pago por trabajo", "Pago por trabajo"], ["devoluciones", "Devoluciones", "Devoluciones"],
  ["otros", "Otros sin clasificar", "Otros sin clasificar"],
] as const;
const reservas = [["reserva_fiscal", "Reserva fiscal prevista"], ["reposicion", "Reposición para próxima tanda"], ["colchon", "Colchón operativo"]] as const;
type Campo = (typeof campos)[number][0] | (typeof reservas)[number][0];
type Montos = Record<Campo, string>;
type Registro = Partial<Record<Campo, number | null>> & { estado: "borrador" | "aprobado"; notas: string | null; actualizado_en: string | null; aprobado_en: string | null };
const todos = [...campos.map(([clave]) => clave), ...reservas.map(([clave]) => clave)] as Campo[];
const vacio = () => Object.fromEntries(todos.map((clave) => [clave, ""])) as Montos;
const dinero = (valor: number) => `Q ${valor.toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function PresupuestoCajaMensual({ mes, reales, datosConfiables }: { mes: string; reales: Map<string, number>; datosConfiables: boolean }) {
  const [montos, setMontos] = useState<Montos>(vacio);
  const [notas, setNotas] = useState("");
  const [estado, setEstado] = useState<"sin presupuesto" | "borrador" | "aprobado">("sin presupuesto");
  const [actualizado, setActualizado] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const [sucio, setSucio] = useState(false);
  const cobertura = useMemo(() => todos.filter((clave) => montos[clave] !== "").length, [montos]);

  useEffect(() => {
    let vigente = true;
    const cargar = async () => {
      setCargando(true); setError(""); setMensaje(""); setSucio(false); setMontos(vacio()); setNotas(""); setEstado("sin presupuesto"); setActualizado(null);
      const { data, error: fallo } = await supabase.from("presupuestos_caja_mensuales")
        .select("estado,ingredientes,empaque,entrega,comisiones,gastos_fijos,impuestos_pagados,pago_trabajo,devoluciones,otros,reserva_fiscal,reposicion,colchon,notas,actualizado_en,aprobado_en")
        .eq("periodo", `${mes}-01`).maybeSingle();
      if (!vigente) return;
      if (fallo) setError(`No se pudo consultar el presupuesto mensual: ${fallo.message}`);
      else if (data) {
        const fila = data as Registro;
        setMontos(Object.fromEntries(todos.map((clave) => [clave, fila[clave] == null ? "" : String(fila[clave])])) as Montos);
        setNotas(fila.notas || ""); setEstado(fila.estado); setActualizado(fila.actualizado_en);
      }
      setCargando(false);
    };
    void cargar();
    return () => { vigente = false; };
  }, [mes]);

  const guardar = async (nuevoEstado: "borrador" | "aprobado") => {
    setError(""); setMensaje("");
    if (nuevoEstado === "aprobado" && cobertura === 0) { setError("Ingresá al menos un importe para aprobar. Los campos vacíos seguirán Por confirmar."); return; }
    const invalidos = todos.filter((clave) => montos[clave] !== "" && (!Number.isFinite(Number(montos[clave])) || Number(montos[clave]) < 0));
    if (invalidos.length) { setError("Revisá los importes: deben ser números iguales o mayores que cero."); return; }
    setGuardando(true);
    const { data: usuario, error: errorUsuario } = await supabase.auth.getUser();
    if (errorUsuario || !usuario.user) { setError("Iniciá sesión para guardar el presupuesto."); setGuardando(false); return; }
    const fila = Object.fromEntries(todos.map((clave) => [clave, montos[clave] === "" ? null : Number(montos[clave])])) as Record<Campo, number | null>;
    const ahora = new Date().toISOString();
    const { error: fallo } = await supabase.from("presupuestos_caja_mensuales").upsert({
      periodo: `${mes}-01`, estado: nuevoEstado, ...fila, notas: notas.trim() || null,
      actualizado_por: usuario.user.id, actualizado_en: ahora, aprobado_en: nuevoEstado === "aprobado" ? ahora : null,
    }, { onConflict: "periodo" });
    if (fallo) setError(`No se guardó el presupuesto: ${fallo.message}. Solo un administrador puede editarlo.`);
    else { setEstado(nuevoEstado); setActualizado(ahora); setSucio(false); setMensaje(nuevoEstado === "aprobado" ? "Presupuesto aprobado para este mes. No crea gastos ni autoriza retiros." : "Borrador guardado para este mes."); }
    setGuardando(false);
  };

  return <div className="min-w-0">
    <h3 className="font-black">Presupuesto frente a gastos registrados</h3>
    <p className="mt-1 text-xs text-slate-500">Plan mensual separado del flujo real. Solo un administrador puede guardar o aprobar; un campo vacío es «Por confirmar», no Q0. Los gastos reales son salidas registradas, no necesariamente costos consumidos.</p>
    <p className="mt-2 text-xs font-bold text-slate-700">Estado: {cargando ? "Cargando…" : estado === "sin presupuesto" ? "Sin presupuesto" : estado === "aprobado" ? "Aprobado" : "Borrador"} · {cobertura}/{todos.length} conceptos definidos{actualizado ? ` · Actualizado ${new Date(actualizado).toLocaleString("es-GT")}` : ""}{sucio ? " · Cambios sin guardar" : ""}</p>
    {error && <p role="alert" className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-800">{error}</p>}
    {mensaje && <p role="status" className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">{mensaje}</p>}
    <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[440px] text-sm"><thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Concepto</th><th className="py-2 text-right">Presupuesto (Q)</th><th className="py-2 text-right">Registrado</th></tr></thead><tbody>
      {campos.map(([clave, nombre, grupo]) => <tr key={clave} className="border-b border-slate-100"><td className="py-2">{nombre}</td><td className="py-2 text-right"><input aria-label={`Presupuesto de ${nombre}`} type="number" min="0" step="0.01" inputMode="decimal" value={montos[clave]} onChange={(e) => { setMontos((actual) => ({ ...actual, [clave]: e.target.value })); setSucio(true); }} disabled={cargando || guardando} placeholder="Por confirmar" className="w-36 rounded-lg border border-slate-200 px-2 py-1 text-right disabled:opacity-50" /></td><td className="py-2 text-right font-bold">{datosConfiables ? dinero(reales.get(grupo) || 0) : "Por confirmar"}</td></tr>)}
      <tr className="border-b border-slate-100 text-slate-600"><td className="py-2">Retiro de utilidades · fuera del presupuesto operativo</td><td className="py-2 text-right">—</td><td className="py-2 text-right font-bold">{datosConfiables ? dinero(reales.get("Retiro de utilidades") || 0) : "Por confirmar"}</td></tr>
    </tbody></table></div>
    <p className="mt-2 text-xs text-slate-500">Q0 registrado significa que no hay un movimiento clasificado; no confirma que el costo real sea cero. «Impuestos pagados» no es lo mismo que reserva fiscal.</p>
    <h4 className="mt-4 text-sm font-black">Reservas planeadas</h4>
    <div className="mt-2 grid gap-2 sm:grid-cols-3">{reservas.map(([clave, nombre]) => <label key={clave} className="text-xs font-bold text-slate-700">{nombre}<input type="number" min="0" step="0.01" inputMode="decimal" value={montos[clave]} onChange={(e) => { setMontos((actual) => ({ ...actual, [clave]: e.target.value })); setSucio(true); }} disabled={cargando || guardando} placeholder="Por confirmar" className="mt-1 block w-full rounded-lg border border-slate-200 px-2 py-2 font-normal disabled:opacity-50" /></label>)}</div>
    <label className="mt-3 block text-xs font-bold text-slate-700">Notas del presupuesto<textarea value={notas} onChange={(e) => { setNotas(e.target.value); setSucio(true); }} disabled={cargando || guardando} rows={2} className="mt-1 block w-full rounded-lg border border-slate-200 p-2 font-normal" placeholder="Supuestos y decisiones para este mes" /></label>
    <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={cargando || guardando} onClick={() => void guardar("borrador")} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold disabled:opacity-50">Guardar borrador</button><button type="button" disabled={cargando || guardando} onClick={() => void guardar("aprobado")} className="rounded-xl bg-slate-950 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Aprobar presupuesto</button></div>
    <p className="mt-2 text-xs text-slate-500">Aprobar fija el plan vigente, no concilia la cuenta bancaria ni calcula automáticamente pagos o utilidades repartibles. Los campos vacíos seguirán pendientes.</p>
  </div>;
}
