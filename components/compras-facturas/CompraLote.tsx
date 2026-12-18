"use client";

import { FormEvent, useMemo, useState } from "react";
import { moneda } from "@/lib/crm";
import { supabase } from "@/lib/supabase";

type Proveedor = { id: string; nombre: string; nit: string | null };
type Ingrediente = { id: string; nombre: string; unidad_base: "g" | "ml" | "unidad" };
type Cuenta = { id: string; nombre: string; tipo: string; activa: boolean };
type Linea = { clave: number; ingredienteId: string; cantidad: string; total: string };

const nuevaLinea = (clave: number): Linea => ({ clave, ingredienteId: "", cantidad: "", total: "" });
const categorias = ["Materia prima", "Empaques", "Limpieza e higiene", "Utensilios de cocina", "Otros gastos"];
const tiposPorMetodo: Record<string, string[]> = {
  Efectivo: ["Caja"], Transferencia: ["Banco", "Billetera digital"],
  "Tarjeta débito": ["Banco"], "Tarjeta de crédito": ["Tarjeta de crédito"],
  POS: ["POS", "Banco"], Otro: ["Caja", "Banco", "Billetera digital", "POS", "Tarjeta de crédito"],
};

export default function CompraLote({ proveedores, ingredientes, cuentas, alGuardar }: {
  proveedores: Proveedor[]; ingredientes: Ingrediente[]; cuentas: Cuenta[]; alGuardar: () => Promise<void>;
}) {
  const [proveedorId, setProveedorId] = useState("");
  const [fecha, setFecha] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [categoria, setCategoria] = useState("Materia prima");
  const [metodo, setMetodo] = useState("Efectivo");
  const [cuentaId, setCuentaId] = useState("");
  const [nota, setNota] = useState("");
  const [lineas, setLineas] = useState<Linea[]>([nuevaLinea(1)]);
  const [siguienteClave, setSiguienteClave] = useState(2);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const cuentasDisponibles = useMemo(() => cuentas.filter((item) => item.activa && tiposPorMetodo[metodo]?.includes(item.tipo)), [cuentas, metodo]);
  const total = lineas.reduce((suma, linea) => suma + (Number(linea.total) || 0), 0);

  function cambiar(clave: number, datos: Partial<Linea>) {
    setLineas((actual) => actual.map((linea) => linea.clave === clave ? { ...linea, ...datos } : linea));
  }

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setAviso("");
    if (!proveedorId || !fecha || !cuentaId || !lineas.length || lineas.some((linea) =>
      !linea.ingredienteId || !Number.isFinite(Number(linea.cantidad)) || Number(linea.cantidad) <= 0 ||
      !Number.isFinite(Number(linea.total)) || Number(linea.total) <= 0)) {
      setError("Completa proveedor, fecha, cuenta y cada línea con ingrediente, cantidad y total válidos."); return;
    }
    if (!window.confirm(`¿Registrar ${lineas.length} ingredientes por ${moneda(total)}? Se sumarán existencias y se registrará el gasto de cada línea en caja. No repitas una compra ya ingresada desde factura.`)) return;
    setGuardando(true);
    try {
      const { error: registroError } = await supabase.rpc("registrar_compras_ingredientes_lote", {
        p_lineas: lineas.map((linea) => ({ ingrediente_id: linea.ingredienteId, cantidad: Number(linea.cantidad), total: Number(linea.total) })),
        p_proveedor_id: proveedorId, p_fecha_compra: fecha, p_categoria: categoria,
        p_nota: nota.trim() || null, p_metodo_pago: metodo, p_cuenta_id: cuentaId,
      });
      if (registroError) throw registroError;
      setLineas([nuevaLinea(siguienteClave)]); setSiguienteClave((valor) => valor + 1); setNota("");
      setAviso(`${lineas.length} ingredientes registrados. Inventario y caja quedaron actualizados; conserva tu comprobante para vincularlo sin duplicar el pago.`);
      await alGuardar();
    } catch (fallo) {
      setError(`No se guardó la compra por lote: ${fallo instanceof Error ? fallo.message : "error desconocido"}`);
    } finally { setGuardando(false); }
  }

  return <section className="rounded-2xl border border-orange-200 bg-white p-5 shadow-sm">
    <h2 className="text-xl font-black">Compra de varios ingredientes</h2>
    <p className="mt-1 text-sm text-slate-600">Para una compra del mercado sin factura ingresada. Indica cantidades en la unidad base del ingrediente; por ejemplo, gramos, mililitros o unidades. Todas las líneas comparten proveedor, fecha y pago.</p>
    {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    {aviso && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{aviso}</p>}
    <form onSubmit={guardar} className="mt-5 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-sm font-bold">Proveedor<select required value={proveedorId} onChange={(e) => setProveedorId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3"><option value="">Seleccionar proveedor</option>{proveedores.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
        <label className="text-sm font-bold">Fecha de compra<input required type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-3"/></label>
        <label className="text-sm font-bold">Tipo de compra<select value={categoria} onChange={(e) => setCategoria(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3">{categorias.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className="text-sm font-bold">Medio de pago<select value={metodo} onChange={(e) => { setMetodo(e.target.value); setCuentaId(""); }} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3">{Object.keys(tiposPorMetodo).map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className="text-sm font-bold">Cuenta que paga<select required value={cuentaId} onChange={(e) => setCuentaId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3"><option value="">Seleccionar cuenta</option>{cuentasDisponibles.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
        <label className="text-sm font-bold sm:col-span-2 xl:col-span-3">Nota opcional<input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej. mercado para producción del viernes" className="mt-1 w-full rounded-xl border border-slate-200 p-3"/></label>
      </div>
      <div className="space-y-2">{lineas.map((linea, indice) => {
        const ingrediente = ingredientes.find((item) => item.id === linea.ingredienteId);
        return <div key={linea.clave} className="grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
          <label className="text-xs font-bold">Ingrediente #{indice + 1}<select required value={linea.ingredienteId} onChange={(e) => cambiar(linea.clave, { ingredienteId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-sm"><option value="">Seleccionar</option>{ingredientes.map((item) => <option key={item.id} value={item.id}>{item.nombre} ({item.unidad_base})</option>)}</select></label>
          <label className="text-xs font-bold">Cantidad {ingrediente ? `(${ingrediente.unidad_base})` : "base"}<input required type="number" min="0.001" step="0.001" value={linea.cantidad} onChange={(e) => cambiar(linea.clave, { cantidad: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm"/></label>
          <label className="text-xs font-bold">Costo total (Q)<input required type="number" min="0.01" step="0.01" value={linea.total} onChange={(e) => cambiar(linea.clave, { total: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm"/></label>
          <button type="button" disabled={lineas.length === 1 || guardando} onClick={() => setLineas((actual) => actual.filter((item) => item.clave !== linea.clave))} className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-bold text-rose-700 disabled:opacity-40">Quitar</button>
        </div>;
      })}</div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-orange-50 p-4 text-sm">
        <button type="button" disabled={guardando || lineas.length >= 100} onClick={() => { setLineas((actual) => [...actual, nuevaLinea(siguienteClave)]); setSiguienteClave((valor) => valor + 1); }} className="rounded-xl border border-orange-300 bg-white px-4 py-2 font-bold text-orange-800">+ Agregar ingrediente</button>
        <span>Total de la compra: <b>{moneda(total)}</b></span>
        <button disabled={guardando || !cuentasDisponibles.length} className="rounded-xl bg-orange-600 px-5 py-3 font-bold text-white disabled:opacity-50">{guardando ? "Registrando…" : `Registrar ${lineas.length} ingrediente${lineas.length === 1 ? "" : "s"}`}</button>
      </div>
    </form>
  </section>;
}
