"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { supabase } from "../../lib/supabase";
import { exportarExcel } from "../../lib/exportar-excel";
import { cargarTodasLasPaginas } from "../../lib/cargar-paginas";
import { sugerirSku } from "../../lib/sugerir-sku";

type IngredienteReceta = {
  cantidad: number;
  ingredientes: { nombre: string; unidad_base: string; costo_referencia: number | string; stock_actual: number | string } | null;
};

type RecetaPiloto = {
  producto_id?: string;
  rendimiento: number | string;
  unidad_rendimiento: string;
  merma_pct: number | string;
  margen_pct: number | string;
  iva_pct: number | string;
  recargo_carta_pct: number | string;
  comision_canal_pct: number | string;
  costos_adicionales: number | string;
  receta_ingredientes: IngredienteReceta[];
};

type Producto = {
  id: string;
  nombre: string;
  categoria?: string | null;
  precio_venta: number | string;
  costo?: number | string | null;
  estado?: string | null;
  stock?: number | string | null;
  descripcion?: string | null;
  sku?: string | null;
  imagen_url?: string | null;
  stock_minimo?: number | string | null;
  disponible_online?: boolean | null;
  publicar_catalogo?: boolean | null;
  tiempo_preparacion_min?: number | string | null;
  etiquetas?: string[] | null;
  canales_venta?: string[] | null;
  tipo_producto?: "preparado" | "reventa" | "combo";
  costo_adicional_combo?: number | string | null;
  combo_merma_pct?: number | string | null;
  combo_indirectos_pct?: number | string | null;
  combo_ganancia_pct?: number | string | null;
  combo_comision_pct?: number | string | null;
  combo_iva_pct?: number | string | null;
};

type ComponenteCombo = { producto_id: string; cantidad: string };
type IngredienteCombo = { ingrediente_id: string; cantidad: string };
type IngredienteDisponible = { id: string; nombre: string; unidad_base: string; costo_referencia: number | string; stock_actual: number | string; activo: boolean };
type MetricaGanancia = { costoTotal: number; costoIngredientes: number | null; margenCompleto: number; margenIngredientes: number | null; porcentajeCompleto: number; porcentajeIngredientes: number | null; porcentajeComision: number; tieneReceta: boolean };

function MargenProducto({ metrica, tipo }: { metrica?: MetricaGanancia; tipo: "completo" | "ingredientes" }) {
  const porcentaje = tipo === "completo" ? metrica?.porcentajeCompleto : metrica?.porcentajeIngredientes;
  if (!metrica || porcentaje == null) return <span className="text-xs font-semibold text-slate-400">Sin receta</span>;
  const bajo = porcentaje < 20;
  const margen = tipo === "completo" ? metrica.margenCompleto : metrica.margenIngredientes;
  const costo = tipo === "completo" ? metrica.costoTotal : metrica.costoIngredientes;
  return <div className="min-w-[128px]"><p className={`font-black ${bajo ? "text-rose-700" : porcentaje < 35 ? "text-amber-700" : "text-emerald-700"}`}>{porcentaje.toFixed(1)}%</p><p className="mt-1 text-xs font-bold text-slate-700">Ganancia Q{margen?.toFixed(2)}</p><p className="mt-1 text-[11px] text-slate-500">{tipo === "completo" ? "Costo total" : "Costo ingredientes"} Q{costo?.toFixed(2)}</p></div>;
}

function FichaReventa({ producto, onCerrar }: { producto: Producto; onCerrar: () => void }) {
  const costo = Number(producto.costo || 0);
  const precio = Number(producto.precio_venta || 0);
  const ivaPct = Number(producto.combo_iva_pct ?? 0);
  const precioSinIva = precio / (1 + ivaPct);
  const ivaIncluido = precio - precioSinIva;
  const gananciaBruta = precioSinIva - costo;
  const dinero = (valor: number) => `Q${valor.toFixed(2)}`;
  return <section className="overflow-hidden rounded-[32px] bg-slate-950 p-6 text-white sm:p-8">
    <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-400">Ficha de reventa · {producto.categoria || "Sin categoría"}</p><h1 className="mt-2 text-3xl font-black sm:text-4xl">{producto.nombre}</h1></div><button type="button" autoFocus onClick={onCerrar} className="rounded-lg border border-white/30 px-3 py-2 text-xs font-bold hover:bg-white/10">Cerrar ficha</button></div>
    <p className="mt-3 text-sm text-slate-300">Artículo comprado listo para vender. Su costo es el valor guardado en el producto, sin receta de preparación.</p>
    <div className="mt-6 rounded-2xl bg-white p-4 text-slate-950 sm:p-5">
      <h2 className="text-lg font-black">Cómo se calcula el costo y precio de reventa</h2>
      <p className="mt-1 text-xs text-slate-500">Desglose del costo y precio guardados. No se suponen merma, preparación, comisión ni una ganancia objetivo que no estén configuradas.</p>
      <dl className="mt-4 divide-y divide-slate-100 text-sm">
        <div className="flex justify-between gap-3 py-2"><dt>Costo de compra por unidad</dt><dd className="font-bold">{dinero(costo)}</dd></div>
        <div className="flex justify-between gap-3 py-2 font-black"><dt>Costo completo registrado</dt><dd>{dinero(costo)}</dd></div>
        <div className="flex justify-between gap-3 py-2"><dt>Precio antes de IVA incluido ({(ivaPct * 100).toFixed(0)}%)</dt><dd className="font-bold">{dinero(precioSinIva)}</dd></div>
        <div className="flex justify-between gap-3 py-2"><dt>IVA incluido en el precio</dt><dd className="font-bold">{dinero(ivaIncluido)}</dd></div>
        <div className="flex justify-between gap-3 py-2"><dt>Ganancia bruta estimada antes de otros gastos</dt><dd className={`font-bold ${gananciaBruta < 0 ? "text-rose-700" : "text-emerald-700"}`}>{dinero(gananciaBruta)}</dd></div>
      </dl>
      <div className="mt-3 rounded-xl bg-slate-100 p-4"><p className="text-xs font-bold uppercase text-slate-600">Precio final actual</p><p className="mt-1 text-2xl font-black">{dinero(precio)}</p></div>
      <p className="mt-3 text-xs text-slate-500">No hay precio sugerido por receta para un artículo de reventa. La ganancia mostrada no descuenta comisiones, envío ni gastos generales.</p>
    </div>
  </section>;
}

function FichaCombo({
  combo,
  productos,
  ingredientes,
  componentes,
  insumos,
  errorComposicion,
  onCerrar,
  onVerProducto,
}: {
  combo: Producto;
  productos: Producto[];
  ingredientes: IngredienteDisponible[];
  componentes: (ComponenteCombo & { combo_id: string })[];
  insumos: (IngredienteCombo & { combo_id: string })[];
  errorComposicion: boolean;
  onCerrar: () => void;
  onVerProducto: (producto: Producto) => void;
}) {
  const productosIncluidos = componentes.filter((item) => item.combo_id === combo.id);
  const insumosDirectos = insumos.filter((item) => item.combo_id === combo.id);
  const costoProductos = productosIncluidos.reduce((total, item) => {
    const producto = productos.find((actual) => actual.id === item.producto_id);
    return total + Number(item.cantidad) * Number(producto?.costo || 0);
  }, 0);
  const costoInsumos = insumosDirectos.reduce((total, item) => {
    const ingrediente = ingredientes.find((actual) => actual.id === item.ingrediente_id);
    return total + Number(item.cantidad) * Number(ingrediente?.costo_referencia || 0);
  }, 0);
  const mermaPct = Number(combo.combo_merma_pct || 0);
  const indirectosPct = Number(combo.combo_indirectos_pct || 0);
  const gananciaPct = Number(combo.combo_ganancia_pct || 0);
  const comisionPct = Number(combo.combo_comision_pct || 0);
  const ivaPct = Number(combo.combo_iva_pct ?? 0.12);
  const costoMerma = (costoProductos + costoInsumos) * mermaPct;
  const costoAdicional = Number(combo.costo_adicional_combo || 0);
  const subtotalProduccion = costoProductos + costoInsumos + costoMerma + costoAdicional;
  const costoPreparacion = subtotalProduccion * indirectosPct;
  const costoCompletoCalculado = subtotalProduccion + costoPreparacion;
  const costoGuardado = Number(combo.costo || 0);
  const costoPendienteDeActualizar = Math.abs(costoCompletoCalculado - costoGuardado) >= 0.01;
  const gananciaSugerida = costoCompletoCalculado * gananciaPct;
  const precioAntesComision = costoCompletoCalculado + gananciaSugerida;
  const precioSinIva = precioAntesComision / Math.max(0.01, 1 - comisionPct);
  const precioSugerido = precioSinIva * (1 + ivaPct);
  const dineroCombo = (valor: number) => `Q${valor.toFixed(2)}`;
  const porcentajeCombo = (valor: number) => `${(valor * 100).toFixed(0)}%`;
  return <section className="overflow-hidden rounded-[32px] bg-slate-950 p-6 text-white sm:p-8">
    <div className="flex items-start justify-between gap-4">
      <div><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-400">Ficha de la box · {combo.categoria || "Sin categoría"}</p><h1 className="mt-2 text-3xl font-black sm:text-4xl">{combo.nombre}</h1></div>
      <button type="button" autoFocus onClick={onCerrar} className="rounded-lg border border-white/30 px-3 py-2 text-xs font-bold hover:bg-white/10">Cerrar ficha</button>
    </div>
    <p className="mt-3 text-sm text-slate-300">Composición guardada de una box: productos incluidos y materiales directos. Los costos unitarios muestran los valores actuales del catálogo.</p>
    {errorComposicion && <p className="mt-5 rounded-xl bg-rose-100 p-3 text-sm font-bold text-rose-900">No se pudo cargar toda la composición. Actualiza la página antes de usar esta ficha.</p>}
    <div className="mt-6 grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl bg-white/10 p-4"><p className="text-xs text-slate-300">Productos incluidos</p><b className="mt-1 block text-2xl">{dineroCombo(costoProductos)}</b></div>
      <div className="rounded-2xl bg-white/10 p-4"><p className="text-xs text-slate-300">Insumos directos</p><b className="mt-1 block text-2xl">{dineroCombo(costoInsumos)}</b></div>
      <div className="rounded-2xl bg-orange-500 p-4"><p className="text-xs text-orange-100">{costoPendienteDeActualizar ? "Costo guardado · pendiente de actualizar" : "Costo completo guardado"}</p><b className="mt-1 block text-2xl">{dineroCombo(costoGuardado)}</b></div>
    </div>
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <div className="rounded-2xl bg-white p-4 text-slate-950">
        <h2 className="text-lg font-black">Productos incluidos</h2>
        <div className="mt-3 divide-y divide-slate-100">
          {productosIncluidos.map((item) => {
            const producto = productos.find((actual) => actual.id === item.producto_id);
            return <div key={item.producto_id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div><p className="font-bold">{producto?.nombre || "Producto no disponible"}</p><p className="text-xs text-slate-500">{Number(item.cantidad)} × {dineroCombo(Number(producto?.costo || 0))} · {producto?.estado === "Interno" ? "Preparación interna" : "Producto"}</p></div>
              <div className="flex items-center gap-3"><b>{dineroCombo(Number(item.cantidad) * Number(producto?.costo || 0))}</b>{producto && <button type="button" onClick={() => onVerProducto(producto)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold text-orange-700">Ver ficha</button>}</div>
            </div>;
          })}
          {!productosIncluidos.length && <p className="py-4 text-sm text-slate-500">No hay productos incluidos registrados.</p>}
        </div>
      </div>
      <div className="rounded-2xl bg-white p-4 text-slate-950">
        <h2 className="text-lg font-black">Insumos directos</h2>
        <div className="mt-3 divide-y divide-slate-100">
          {insumosDirectos.map((item) => {
            const ingrediente = ingredientes.find((actual) => actual.id === item.ingrediente_id);
            return <div key={item.ingrediente_id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div><p className="font-bold">{ingrediente?.nombre || "Insumo no disponible"}</p><p className="text-xs text-slate-500">{Number(item.cantidad)} {ingrediente?.unidad_base || ""} × {dineroCombo(Number(ingrediente?.costo_referencia || 0))}/{ingrediente?.unidad_base || "unidad"}</p></div>
              <b>{dineroCombo(Number(item.cantidad) * Number(ingrediente?.costo_referencia || 0))}</b>
            </div>;
          })}
          {!insumosDirectos.length && <p className="py-4 text-sm text-slate-500">No hay insumos directos registrados.</p>}
        </div>
      </div>
    </div>
    <div className="mt-6 rounded-2xl bg-white p-4 text-slate-950 sm:p-5">
      <h2 className="text-lg font-black">Cómo se calcula el costo y precio de la box</h2>
      <p className="mt-1 text-xs text-slate-500">Cálculo con los costos actuales de los componentes y los porcentajes guardados para esta box.</p>
      <dl className="mt-4 divide-y divide-slate-100 text-sm">
        <div className="flex justify-between gap-3 py-2"><dt>Productos incluidos</dt><dd className="font-bold">{dineroCombo(costoProductos)}</dd></div>
        <div className="flex justify-between gap-3 py-2"><dt>Insumos directos</dt><dd className="font-bold">{dineroCombo(costoInsumos)}</dd></div>
        <div className="flex justify-between gap-3 py-2"><dt>Merma ({porcentajeCombo(mermaPct)} sobre productos e insumos)</dt><dd className="font-bold">{dineroCombo(costoMerma)}</dd></div>
        <div className="flex justify-between gap-3 py-2"><dt>Otros costos directos</dt><dd className="font-bold">{dineroCombo(costoAdicional)}</dd></div>
        <div className="flex justify-between gap-3 py-2"><dt>Preparación / costos indirectos ({porcentajeCombo(indirectosPct)})</dt><dd className="font-bold">{dineroCombo(costoPreparacion)}</dd></div>
        <div className="flex justify-between gap-3 py-2 font-black"><dt>Costo completo calculado</dt><dd>{dineroCombo(costoCompletoCalculado)}</dd></div>
        <div className="flex justify-between gap-3 py-2"><dt>Ganancia sugerida ({porcentajeCombo(gananciaPct)} sobre costo completo)</dt><dd className="font-bold">{dineroCombo(gananciaSugerida)}</dd></div>
        <div className="flex justify-between gap-3 py-2"><dt>Comisión prevista ({porcentajeCombo(comisionPct)})</dt><dd className="font-bold">{dineroCombo(precioSinIva - precioAntesComision)}</dd></div>
        <div className="flex justify-between gap-3 py-2"><dt>IVA ({porcentajeCombo(ivaPct)})</dt><dd className="font-bold">{dineroCombo(precioSugerido - precioSinIva)}</dd></div>
      </dl>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-orange-50 p-4"><p className="text-xs font-bold uppercase text-orange-700">Precio sugerido con IVA</p><p className="mt-1 text-2xl font-black text-orange-900">{dineroCombo(precioSugerido)}</p></div>
        <div className="rounded-xl bg-slate-100 p-4"><p className="text-xs font-bold uppercase text-slate-600">Precio final actual</p><p className="mt-1 text-2xl font-black">{dineroCombo(Number(combo.precio_venta || 0))}</p></div>
      </div>
      <p className="mt-3 text-xs text-slate-500">El precio sugerido es orientativo y no cambia el precio final. {costoPendienteDeActualizar ? "Para sincronizar el costo guardado con este cálculo, abre Editar y guarda la box; los pedidos existentes no se recalculan." : "El costo guardado coincide con el cálculo actual."}</p>
    </div>
  </section>;
}

export default function ProductosPage() {

const [nombre,setNombre]=useState("");
const [categoria,setCategoria]=useState("");
const [precio,setPrecio]=useState("");
const [costo,setCosto]=useState("");
const [stock,setStock]=useState("0");
const [stockMinimo,setStockMinimo]=useState("0");
const [descripcion,setDescripcion]=useState("");
const [sku,setSku]=useState("");
const [skuEditadoManualmente,setSkuEditadoManualmente]=useState(false);
const [catalogoCargado,setCatalogoCargado]=useState(false);
const [tiempoPreparacion,setTiempoPreparacion]=useState("");
const [etiquetas,setEtiquetas]=useState("");
const [publicarCatalogo,setPublicarCatalogo]=useState(false);
const [disponibleOnline,setDisponibleOnline]=useState(true);
const [canalesVenta,setCanalesVenta]=useState<string[]>(["WhatsApp", "Web"]);
const [tipoProducto,setTipoProducto]=useState<"preparado" | "reventa" | "combo">("preparado");
const [usoInterno,setUsoInterno]=useState(false);
const [estadoOriginal,setEstadoOriginal]=useState("Activo");
const [componentesCombo,setComponentesCombo]=useState<ComponenteCombo[]>([]);
const [ingredientesCombo,setIngredientesCombo]=useState<IngredienteCombo[]>([]);
const [ingredientesDisponibles,setIngredientesDisponibles]=useState<IngredienteDisponible[]>([]);
const [costoAdicionalCombo,setCostoAdicionalCombo]=useState("0");
const [mermaCombo,setMermaCombo]=useState("0");
const [indirectosCombo,setIndirectosCombo]=useState("0");
const [gananciaCombo,setGananciaCombo]=useState("0");
const [comisionCombo,setComisionCombo]=useState("0");
const [ivaCombo,setIvaCombo]=useState("12");
const [fotoProducto,setFotoProducto]=useState<File | null>(null);
const [fotoActual,setFotoActual]=useState("");
const [fotoPrevia,setFotoPrevia]=useState("");
const [subiendoFoto,setSubiendoFoto]=useState(false);
const [editorAbierto,setEditorAbierto]=useState(false);

const [productos,setProductos]=
useState<Producto[]>([]);
const [componentesCatalogo,setComponentesCatalogo]=useState<(ComponenteCombo & { combo_id: string })[]>([]);
const [insumosCatalogo,setInsumosCatalogo]=useState<(IngredienteCombo & { combo_id: string })[]>([]);
const [errorComposicion,setErrorComposicion]=useState(false);

const [recetaPiloto, setRecetaPiloto] = useState<RecetaPiloto | null>(null);
const [cargandoFicha, setCargandoFicha] = useState(false);
const [recetasCatalogo, setRecetasCatalogo] = useState<RecetaPiloto[]>([]);
const [productoReceta, setProductoReceta] = useState<Producto | null>(null);
const [precioFinalProducto, setPrecioFinalProducto] = useState("");
const [guardandoPrecioFinal, setGuardandoPrecioFinal] = useState(false);
const [busquedaProducto, setBusquedaProducto] = useState("");
const [categoriaFiltro, setCategoriaFiltro] = useState("Todas");
const [inventarioFiltro, setInventarioFiltro] = useState("Todos");
const [catalogoFiltro, setCatalogoFiltro] = useState("Todos");
const [canalFiltro, setCanalFiltro] = useState("Todos");
const [estadoFiltro, setEstadoFiltro] = useState("Activos");
const [vistaProductos, setVistaProductos] = useState<"administracion" | "catalogo">("administracion");

const [
productoEditando,
setProductoEditando
]=
useState<string|null>(
null
);
const skuSugerido = useMemo(() => catalogoCargado ? sugerirSku(categoria, productos) : null, [catalogoCargado, categoria, productos]);
const skuVisible = !productoEditando && !skuEditadoManualmente ? skuSugerido ?? "" : sku;

useEffect(() => {
  if (!editorAbierto && !productoReceta) return;
  const overflowAnterior = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  const cerrarConEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    setEditorAbierto(false);
    setProductoReceta(null);
  };
  document.addEventListener("keydown", cerrarConEscape);
  return () => {
    document.body.style.overflow = overflowAnterior;
    document.removeEventListener("keydown", cerrarConEscape);
  };
}, [editorAbierto, productoReceta]);

// ======================
// OBTENER PRODUCTOS
// ======================

async function obtenerProductos(){

const [productosRespuesta, recetasRespuesta, ingredientesRespuesta, componentesRespuesta, insumosRespuesta] = await Promise.all([
cargarTodasLasPaginas((inicio, fin) => supabase.from("productos").select("*").order("id", { ascending: false }).range(inicio, fin)),
supabase.from("recetas_estandar").select("producto_id,rendimiento,unidad_rendimiento,merma_pct,margen_pct,iva_pct,recargo_carta_pct,comision_canal_pct,costos_adicionales,receta_ingredientes(cantidad,ingredientes(nombre,unidad_base,costo_referencia,stock_actual))").eq("activa", true),
supabase.from("ingredientes").select("id,nombre,unidad_base,costo_referencia,stock_actual,activo").order("nombre"),
supabase.from("combo_componentes").select("combo_id,producto_id,cantidad"),
supabase.from("combo_ingredientes").select("combo_id,ingrediente_id,cantidad")
]);
const { data, error } = productosRespuesta;

if(error){

console.log(error);

return;

}

const productosCargados = (data || []) as Producto[];

setProductos(
productosCargados
);
setCatalogoCargado(true);
setRecetasCatalogo((recetasRespuesta.data || []) as unknown as RecetaPiloto[]);
if (!ingredientesRespuesta.error) setIngredientesDisponibles((ingredientesRespuesta.data || []) as IngredienteDisponible[]);
if (!componentesRespuesta.error) setComponentesCatalogo((componentesRespuesta.data || []).map((item) => ({ ...item, cantidad: String(item.cantidad) })));
if (!insumosRespuesta.error) setInsumosCatalogo((insumosRespuesta.data || []).map((item) => ({ ...item, cantidad: String(item.cantidad) })));
setErrorComposicion(Boolean(componentesRespuesta.error || insumosRespuesta.error));

}

async function cargarResumenProducto(producto: Producto) {
setProductoReceta(producto);
setRecetaPiloto(null);
setPrecioFinalProducto(String(producto.precio_venta ?? ""));
if (producto.tipo_producto === "combo") { setCargandoFicha(false); return; }
setCargandoFicha(true);
const recetaRespuesta = await supabase
.from("recetas_estandar")
.select("rendimiento, unidad_rendimiento, merma_pct, margen_pct, iva_pct, recargo_carta_pct, comision_canal_pct, costos_adicionales, receta_ingredientes(cantidad, ingredientes(nombre, unidad_base, costo_referencia, stock_actual))")
.eq("producto_id", producto.id)
.maybeSingle();
setCargandoFicha(false);
if (recetaRespuesta.error) { console.error(recetaRespuesta.error); return; }
setRecetaPiloto(recetaRespuesta.data as RecetaPiloto | null);
}

const costoComponentesCombo = componentesCombo.reduce((total, componente) => total + (Number(productos.find((producto) => producto.id === componente.producto_id)?.costo || 0) * Number(componente.cantidad || 0)), 0);
const costoIngredientesCombo = ingredientesCombo.reduce((total, componente) => total + Number(ingredientesDisponibles.find((ingrediente) => ingrediente.id === componente.ingrediente_id)?.costo_referencia || 0) * Number(componente.cantidad || 0), 0);
const costoConMermaCombo = (costoComponentesCombo + costoIngredientesCombo) * (1 + Number(mermaCombo || 0) / 100) + Number(costoAdicionalCombo || 0);
const costoTotalCombo = costoConMermaCombo * (1 + Number(indirectosCombo || 0) / 100);
const precioSugeridoCombo = costoTotalCombo * (1 + Number(gananciaCombo || 0) / 100) / Math.max(0.01, 1 - Number(comisionCombo || 0) / 100) * (1 + Number(ivaCombo || 0) / 100);
const etiquetaTipo = (tipo?: Producto["tipo_producto"]) => tipo === "combo" ? "Combo / box" : tipo === "reventa" ? "Reventa" : "Preparado";

async function cargarComponentesCombo(productoId: string) {
 const { data, error } = await supabase.from("combo_componentes").select("producto_id,cantidad").eq("combo_id", productoId).order("created_at");
 if (error) { console.error(error); setComponentesCombo([]); return; }
 setComponentesCombo((data || []).map((item) => ({ producto_id: item.producto_id, cantidad: String(item.cantidad) })));
}

async function cargarIngredientesCombo(productoId: string) {
 const { data, error } = await supabase.from("combo_ingredientes").select("ingrediente_id,cantidad").eq("combo_id", productoId).order("created_at");
 if (error) { console.error(error); setIngredientesCombo([]); return; }
 setIngredientesCombo((data || []).map((item) => ({ ingrediente_id: item.ingrediente_id, cantidad: String(item.cantidad) })));
}

function seleccionarFoto(archivo: File | null) {
if (!archivo) return;
if (archivo.size > 5 * 1024 * 1024) {
alert("La foto debe pesar menos de 5 MB.");
return;
}
setFotoProducto(archivo);
setFotoPrevia(URL.createObjectURL(archivo));
}

function limpiarFormulario() {
setProductoEditando(null);
setNombre(""); setCategoria(""); setPrecio(""); setCosto("");
setSkuEditadoManualmente(false);
setStock("0"); setStockMinimo("0"); setDescripcion(""); setSku("");
setTiempoPreparacion(""); setEtiquetas(""); setPublicarCatalogo(false);
setDisponibleOnline(true); setCanalesVenta(["WhatsApp", "Web"]);
setTipoProducto("preparado"); setComponentesCombo([]); setIngredientesCombo([]); setCostoAdicionalCombo("0");
setUsoInterno(false); setEstadoOriginal("Activo");
setMermaCombo("0"); setIndirectosCombo("0"); setGananciaCombo("0"); setComisionCombo("0"); setIvaCombo("12");
setFotoProducto(null); setFotoActual(""); setFotoPrevia("");
}

function abrirNuevoProducto() {
limpiarFormulario();
setProductoReceta(null);
setEditorAbierto(true);
}

async function guardarPrecioFinalPan() {
if (!productoReceta || !precioFinalProducto || Number(precioFinalProducto) < 0) {
alert("Ingresa un precio de venta final válido.");
return;
}

setGuardandoPrecioFinal(true);
const { error } = await supabase
.from("productos")
.update({ precio_venta: Number(precioFinalProducto) })
.eq("id", productoReceta.id);
setGuardandoPrecioFinal(false);

if (error) {
console.error(error);
alert("No se pudo guardar el precio final de venta.");
return;
}

alert("Precio final de venta actualizado.");
await obtenerProductos();
setProductoReceta({ ...productoReceta, precio_venta: Number(precioFinalProducto) });
}

// ======================
// GUARDAR
// ======================

async function guardarProducto(){

if(
!nombre
||
(!usoInterno && !precio)
||
(!usoInterno && tipoProducto !== "combo" && !costo)
|| (usoInterno && tipoProducto !== "preparado")
||
(tipoProducto === "combo" && componentesCombo.length + ingredientesCombo.length === 0)
||
(tipoProducto === "combo" && componentesCombo.some((componente) => !componente.producto_id || !Number.isFinite(Number(componente.cantidad)) || Number(componente.cantidad) <= 0))
|| (tipoProducto === "combo" && ingredientesCombo.some((componente) => !componente.ingrediente_id || !Number.isFinite(Number(componente.cantidad)) || Number(componente.cantidad) <= 0))
|| (tipoProducto === "combo" && new Set(componentesCombo.map((componente) => componente.producto_id)).size !== componentesCombo.length)
|| (tipoProducto === "combo" && new Set(ingredientesCombo.map((componente) => componente.ingrediente_id)).size !== ingredientesCombo.length)
|| (tipoProducto === "combo" && [mermaCombo, indirectosCombo, gananciaCombo, comisionCombo, ivaCombo, costoAdicionalCombo].some((valor) => !Number.isFinite(Number(valor)) || Number(valor) < 0))
|| (tipoProducto === "combo" && Number(comisionCombo) >= 100)
|| (tipoProducto === "combo" && componentesCombo.some((componente) => {
  const producto = productos.find((item) => item.id === componente.producto_id);
  return producto?.estado === "Interno" && !recetasCatalogo.some((receta) => receta.producto_id === producto.id);
}))
){

alert(
tipoProducto === "combo" ? "Agrega componentes válidos. Toda preparación interna debe tener una receta activa antes de incluirla en la box." : "Completa campos"
);

return;

}

const skuNormalizado = skuVisible.trim().toLowerCase();
const productoConMismoSku = skuNormalizado
  ? productos.find((producto) => producto.id !== productoEditando && producto.sku?.trim().toLowerCase() === skuNormalizado)
  : null;
if (productoConMismoSku) {
  alert(`El código ${skuVisible.trim()} ya pertenece a «${productoConMismoSku.nombre}». Usa un código diferente o deja el campo vacío.`);
  return;
}

 let error;
 let imagenUrl = fotoActual || null;
 if (fotoProducto) {
 setSubiendoFoto(true);
 const extension = fotoProducto.name.split(".").pop()?.toLowerCase() || "jpg";
 const ruta = `${crypto.randomUUID()}.${extension}`;
 const { error: errorFoto } = await supabase.storage.from("productos").upload(ruta, fotoProducto, { contentType: fotoProducto.type });
 setSubiendoFoto(false);
 if (errorFoto) { console.error(errorFoto); alert("No se pudo subir la foto del producto."); return; }
 imagenUrl = supabase.storage.from("productos").getPublicUrl(ruta).data.publicUrl;
 }

 const datosProducto = {
 nombre,
 categoria: categoria || null,
 precio_venta: usoInterno ? 0 : Number(precio),
 costo: tipoProducto === "combo" ? costoTotalCombo : Number(costo || 0),
 // El stock de un combo es virtual: depende de sus componentes, no se duplica.
 stock: tipoProducto === "combo" || usoInterno ? 0 : Number(stock || 0),
 stock_minimo: Number(stockMinimo || 0),
 descripcion: descripcion.trim() || null,
 sku: skuVisible.trim() || null,
 imagen_url: imagenUrl,
 tiempo_preparacion_min: tiempoPreparacion === "" ? null : Number(tiempoPreparacion),
 etiquetas: etiquetas.split(",").map((etiqueta) => etiqueta.trim()).filter(Boolean),
 publicar_catalogo: usoInterno ? false : publicarCatalogo,
 disponible_online: usoInterno ? false : disponibleOnline,
 canales_venta: usoInterno ? [] : canalesVenta,
 tipo_producto: tipoProducto,
 costo_adicional_combo: tipoProducto === "combo" ? Number(costoAdicionalCombo || 0) : 0,
 combo_merma_pct: tipoProducto === "combo" ? Number(mermaCombo) / 100 : 0,
 combo_indirectos_pct: tipoProducto === "combo" ? Number(indirectosCombo) / 100 : 0,
 combo_ganancia_pct: tipoProducto === "combo" ? Number(gananciaCombo) / 100 : 0,
 combo_comision_pct: tipoProducto === "combo" ? Number(comisionCombo) / 100 : 0,
 combo_iva_pct: tipoProducto === "combo" ? Number(ivaCombo) / 100 : 0.12,
 };

 let productoId = productoEditando;
if(
productoEditando
){

const resultado =

await supabase

.from(
"productos"
)

.update({ ...datosProducto, estado: usoInterno ? "Interno" : estadoOriginal === "Interno" ? "Activo" : estadoOriginal })

.eq(
"id",
productoEditando
);

error =
resultado.error;

}else{

const resultado =

await supabase

.from(
"productos"
)

.insert([{ ...datosProducto, estado: usoInterno ? "Interno" : "Activo" }])
.select("id")
.single();

error =
resultado.error;
 productoId = resultado.data?.id || null;

}

if(error){

console.error(error);

alert(error.code === "23505" && error.message.includes("productos_sku_unico_idx")
  ? `El código ${skuVisible.trim()} ya está asignado a otro producto. Actualiza el catálogo y usa el siguiente disponible.`
  : `No se pudo guardar el producto: ${error.message}`);

return;

}

if (productoId && tipoProducto === "combo") {
  const { error: composicionError } = await supabase.rpc("guardar_composicion_combo", {
    p_combo_id: productoId,
    p_productos: componentesCombo.map((componente) => ({ producto_id: componente.producto_id, cantidad: Number(componente.cantidad) })),
    p_ingredientes: ingredientesCombo.map((componente) => ({ ingrediente_id: componente.ingrediente_id, cantidad: Number(componente.cantidad) })),
  });
  if (composicionError) { console.error(composicionError); alert(`El producto se guardó, pero no se pudo actualizar su composición: ${composicionError.message}. Revisa los componentes y vuelve a guardar.`); return; }
}

alert(

productoEditando

?

"Producto actualizado"

:

"Producto guardado"

);

limpiarFormulario();
setEditorAbierto(false);

obtenerProductos();

}

// ======================
// ELIMINAR
// ======================

async function eliminarProducto(
id:string,
nombre:string
){

const ok =
confirm(
`¿Eliminar ${nombre}?`
);

if(!ok) return;

const { data, error } = await supabase.from("productos").delete().eq("id", id).select("id");
if (error) {
  console.error(error);
  alert(error.code === "23503"
    ? `No se puede eliminar ${nombre} porque está vinculado a una box, un pedido o al inventario. Puedes desactivarlo para retirarlo de la venta sin perder el historial; si es componente de una box, quítalo de esa box antes de intentar borrarlo.`
    : `No se pudo eliminar ${nombre}: ${error.message}`);
  return;
}
if (!data?.length) {
  alert(`No se eliminó ${nombre}. Solo un administrador puede borrar productos sin referencias; también puedes desactivarlo.`);
  return;
}
await obtenerProductos();

}

async function cambiarEstadoProducto(producto: Producto) {
  const activar = producto.estado !== "Activo";
  if (!window.confirm(activar
    ? `¿Reactivar ${producto.nombre} para volver a ofrecerlo?`
    : `¿Desactivar ${producto.nombre}? Se ocultará del catálogo digital y dejará de estar disponible para nuevos pedidos; se conservarán los pedidos y costos anteriores.`)) return;
  const { data, error } = await supabase.from("productos").update(activar
    ? { estado: "Activo" }
    : { estado: "Inactivo", publicar_catalogo: false, disponible_online: false }
  ).eq("id", producto.id).select("id");
  if (error) { console.error(error); alert(`No se pudo ${activar ? "reactivar" : "desactivar"} ${producto.nombre}: ${error.message}`); return; }
  if (!data?.length) { alert(`No se pudo cambiar el estado de ${producto.nombre}. Revisa tus permisos.`); return; }
  await obtenerProductos();
}

// ======================

useEffect(()=>{
const timer = window.setTimeout(() => void obtenerProductos(), 0);
return () => window.clearTimeout(timer);
// obtenerProductos no depende de estado y solo debe ejecutarse al cargar el módulo.
},[]);

const categorias = Array.from(new Set(productos.map((producto) => producto.categoria?.trim()).filter(Boolean))) as string[];
const canales = Array.from(new Set(productos.flatMap((producto) => producto.canales_venta || []))).sort();
const productosFiltrados = productos.filter((producto) => {
const texto = `${producto.nombre} ${producto.categoria ?? ""} ${producto.sku ?? ""} ${(producto.etiquetas || []).join(" ")}`.toLowerCase();
const stockActual = Number(producto.stock || 0);
const stockMinimoActual = Number(producto.stock_minimo || 0);
const pasaInventario = inventarioFiltro === "Todos" || (inventarioFiltro === "Sin existencias" && stockActual <= 0) || (inventarioFiltro === "Stock bajo" && stockActual > 0 && stockActual <= stockMinimoActual) || (inventarioFiltro === "Disponible" && stockActual > stockMinimoActual);
const pasaCatalogo = catalogoFiltro === "Todos" || (catalogoFiltro === "Publicado" && producto.publicar_catalogo) || (catalogoFiltro === "No publicado" && !producto.publicar_catalogo) || (catalogoFiltro === "Disponible online" && producto.disponible_online);
const pasaEstado = estadoFiltro === "Todos" || (estadoFiltro === "Activos" && producto.estado === "Activo") || (estadoFiltro === "Internos" && producto.estado === "Interno") || (estadoFiltro === "Inactivos" && producto.estado === "Inactivo");
return texto.includes(busquedaProducto.trim().toLowerCase()) && (categoriaFiltro === "Todas" || producto.categoria === categoriaFiltro) && pasaInventario && pasaCatalogo && pasaEstado && (canalFiltro === "Todos" || (producto.canales_venta || []).includes(canalFiltro));
});
const metricasGanancia = useMemo(() => {
const recetasPorProducto = new Map(recetasCatalogo.filter((receta) => receta.producto_id).map((receta) => [receta.producto_id as string, receta]));
return new Map(productos.map((producto) => {
const receta = recetasPorProducto.get(producto.id);
const ingredientesReceta = receta ? receta.receta_ingredientes.reduce((total, linea) => total + Number(linea.cantidad || 0) * Number(linea.ingredientes?.costo_referencia || 0), 0) / Math.max(0.001, Number(receta.rendimiento || 1)) : null;
const insumosDirectos = insumosCatalogo.filter((item) => item.combo_id === producto.id);
const componentes = componentesCatalogo.filter((item) => item.combo_id === producto.id);
const costoIngredientesCombo = insumosDirectos.reduce((total, item) => total + Number(item.cantidad) * Number(ingredientesDisponibles.find((ingrediente) => ingrediente.id === item.ingrediente_id)?.costo_referencia || 0), 0)
  + componentes.reduce((total, item) => { const recetaComponente = recetasPorProducto.get(item.producto_id); return total + Number(item.cantidad) * (recetaComponente ? recetaComponente.receta_ingredientes.reduce((subtotal, linea) => subtotal + Number(linea.cantidad || 0) * Number(linea.ingredientes?.costo_referencia || 0), 0) / Math.max(0.001, Number(recetaComponente.rendimiento || 1)) : 0); }, 0);
const costoIngredientes = producto.tipo_producto === "combo" ? (insumosDirectos.length || componentes.some((item) => recetasPorProducto.has(item.producto_id)) ? costoIngredientesCombo : null) : ingredientesReceta;
const precioFinal = Number(producto.precio_venta || 0);
const iva = producto.tipo_producto === "combo" ? Number(producto.combo_iva_pct ?? 0.12) : Number(receta?.iva_pct || 0);
const comision = producto.tipo_producto === "combo" ? Number(producto.combo_comision_pct || 0) : Number(receta?.comision_canal_pct || 0);
const ventaSinIva = precioFinal / (1 + iva);
const comisionPrevista = ventaSinIva * comision;
const costoProduccion = Number(producto.costo || 0);
const costoTotal = costoProduccion + (precioFinal - ventaSinIva) + comisionPrevista;
const margenCompleto = precioFinal - costoTotal;
const margenIngredientes = costoIngredientes == null ? null : ventaSinIva - comisionPrevista - costoIngredientes;
return [producto.id, { costoTotal, costoIngredientes, margenCompleto, margenIngredientes, porcentajeCompleto: ventaSinIva > 0 ? margenCompleto / ventaSinIva * 100 : 0, porcentajeIngredientes: margenIngredientes != null && ventaSinIva > 0 ? margenIngredientes / ventaSinIva * 100 : null, porcentajeComision: comision * 100, tieneReceta: Boolean(receta) || (producto.tipo_producto === "combo" && (componentes.length + insumosDirectos.length > 0)) }];
}));
}, [productos, recetasCatalogo, componentesCatalogo, insumosCatalogo, ingredientesDisponibles]);
function descargarProductos() {
  const filas = productosFiltrados.map((producto) => {
    const metrica = metricasGanancia.get(producto.id);
    return {
      "Producto": producto.nombre,
      "Código": producto.sku || "",
      "Categoría": producto.categoria || "",
      "Tipo": producto.tipo_producto || "preparado",
      "Estado": producto.estado || "",
      "Precio (Q)": Number(producto.precio_venta || 0),
      "Costo producción (Q)": Number(producto.costo || 0),
      "Existencia": Number(producto.stock || 0),
      "Stock mínimo": Number(producto.stock_minimo || 0),
      "Publicado": Boolean(producto.publicar_catalogo),
      "Disponible online": Boolean(producto.disponible_online),
      "Canales": (producto.canales_venta || []).join(", "),
      "Margen completo (%)": metrica?.porcentajeCompleto ?? null,
      "Margen ingredientes (%)": metrica?.porcentajeIngredientes ?? null,
    };
  });
  exportarExcel("productos-la-cocina-de-isa", [{ nombre: "Productos", filas }]);
}
const productosConMargen = productos.filter((producto) => producto.estado === "Activo" && metricasGanancia.get(producto.id)?.tieneReceta);
const margenPromedio = productosConMargen.length ? productosConMargen.reduce((total, producto) => total + (metricasGanancia.get(producto.id)?.porcentajeCompleto || 0), 0) / productosConMargen.length : 0;
const productosConMargenIngredientes = productosConMargen.filter((producto) => metricasGanancia.get(producto.id)?.porcentajeIngredientes != null);
const margenPromedioIngredientes = productosConMargenIngredientes.length ? productosConMargenIngredientes.reduce((total, producto) => total + (metricasGanancia.get(producto.id)?.porcentajeIngredientes || 0), 0) / productosConMargenIngredientes.length : 0;
const comisionPromedio = productosConMargen.length ? productosConMargen.reduce((total, producto) => total + (metricasGanancia.get(producto.id)?.porcentajeComision || 0), 0) / productosConMargen.length : 0;
const productosMargenBajo = productosConMargen.filter((producto) => (metricasGanancia.get(producto.id)?.porcentajeCompleto || 0) < 20).length;
const productosActivos = productos.filter((producto) => producto.estado === "Activo").length;
const productosPublicados = productos.filter((producto) => producto.estado === "Activo" && producto.publicar_catalogo).length;
function verFicha(producto: Producto) {
  setEditorAbierto(false);
  void cargarResumenProducto(producto);
}

function editarProducto(producto: Producto) {
  setProductoReceta(null);
  setProductoEditando(producto.id);
  setEditorAbierto(true);
  setNombre(producto.nombre);
  setTipoProducto(producto.tipo_producto || "preparado");
  setUsoInterno(producto.estado === "Interno");
  setEstadoOriginal(producto.estado || "Activo");
  setCostoAdicionalCombo(String(producto.costo_adicional_combo ?? 0));
  void cargarComponentesCombo(producto.id);
  void cargarIngredientesCombo(producto.id);
  setMermaCombo(String(Number(producto.combo_merma_pct || 0) * 100));
  setIndirectosCombo(String(Number(producto.combo_indirectos_pct || 0) * 100));
  setGananciaCombo(String(Number(producto.combo_ganancia_pct || 0) * 100));
  setComisionCombo(String(Number(producto.combo_comision_pct || 0) * 100));
  setIvaCombo(String(Number(producto.combo_iva_pct ?? 0.12) * 100));
  setCategoria(producto.categoria ?? "");
  setPrecio(String(producto.precio_venta));
  setCosto(String(producto.costo));
  setStock(String(producto.stock ?? 0));
  setStockMinimo(String(producto.stock_minimo ?? 0));
  setDescripcion(producto.descripcion ?? "");
  setSku(producto.sku ?? "");
  setSkuEditadoManualmente(true);
  setTiempoPreparacion(producto.tiempo_preparacion_min == null ? "" : String(producto.tiempo_preparacion_min));
  setEtiquetas((producto.etiquetas || []).join(", "));
  setPublicarCatalogo(Boolean(producto.publicar_catalogo));
  setDisponibleOnline(producto.disponible_online !== false);
  setCanalesVenta(producto.canales_venta?.length ? producto.canales_venta : ["WhatsApp", "Web"]);
  setFotoActual(producto.imagen_url ?? "");
  setFotoProducto(null);
  setFotoPrevia("");
}

// ======================

return(

<main className="min-h-screen min-w-0 bg-slate-100 px-4 py-6 sm:px-5 lg:px-6 lg:py-9">

<div className="w-full min-w-0">

<header className="mb-7 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div><p className="text-xs font-bold uppercase tracking-[.22em] text-orange-600">Catálogo comercial</p><h1 className="mt-2 text-4xl font-black tracking-tight text-slate-950">Productos</h1><p className="mt-2 max-w-2xl text-sm text-slate-600">Administra tu catálogo, fotos, disponibilidad e información para ventas y canales digitales.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={descargarProductos} className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-800">Descargar Excel</button><button type="button" onClick={abrirNuevoProducto} className="rounded-xl bg-orange-500 px-5 py-3 text-sm font-black text-white transition hover:bg-orange-600">+ Nuevo producto</button></div></header>

<section className="mb-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">Productos activos</p><p className="mt-2 text-3xl font-black text-slate-950">{productosActivos}</p><p className="mt-1 text-sm text-slate-500">de {productos.length} registrados</p></div>
  <div className="rounded-2xl border border-sky-100 bg-sky-50 p-5 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-sky-700">Catálogo publicado</p><p className="mt-2 text-3xl font-black text-sky-800">{productosPublicados}</p><p className="mt-1 text-sm text-sky-700">listos para mostrar</p></div>
  <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-5 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Margen completo promedio</p><p className="mt-2 text-3xl font-black text-emerald-800">{margenPromedio.toFixed(1)}%</p><p className="mt-1 text-xs text-emerald-700">después de IVA y comisión prevista</p></div>
  <div className="rounded-2xl border border-teal-100 bg-teal-50 p-5 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-teal-700">Margen ingredientes promedio</p><p className="mt-2 text-3xl font-black text-teal-800">{margenPromedioIngredientes.toFixed(1)}%</p><p className="mt-1 text-xs text-teal-700">solo insumos · {productosConMargenIngredientes.length} recetas</p></div>
  <div className="rounded-2xl border border-indigo-100 bg-indigo-50 p-5 shadow-sm"><p className="text-xs font-bold uppercase tracking-wide text-indigo-700">Comisión prevista promedio</p><p className="mt-2 text-3xl font-black text-indigo-800">{comisionPromedio.toFixed(1)}%</p><p className="mt-1 text-xs text-indigo-700">configurada en recetas · no pagos reales</p></div>
  <div className={`rounded-2xl border p-5 shadow-sm ${productosMargenBajo ? "border-rose-100 bg-rose-50" : "border-amber-100 bg-amber-50"}`}><p className={`text-xs font-bold uppercase tracking-wide ${productosMargenBajo ? "text-rose-700" : "text-amber-700"}`}>Margen bajo</p><p className={`mt-2 text-3xl font-black ${productosMargenBajo ? "text-rose-800" : "text-amber-800"}`}>{productosMargenBajo}</p><p className={`mt-1 text-sm ${productosMargenBajo ? "text-rose-700" : "text-amber-700"}`}>productos bajo 20%</p></div>
</section>

{productoReceta && <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6"><div role="dialog" aria-modal="true" aria-label={`Ficha de ${productoReceta.nombre}`} className="mx-auto max-h-[calc(100dvh-1.5rem)] max-w-5xl overflow-y-auto rounded-[32px] shadow-2xl sm:max-h-[calc(100dvh-3rem)]">{(() => {
if (productoReceta.tipo_producto === "combo") return <FichaCombo combo={productoReceta} productos={productos} ingredientes={ingredientesDisponibles} componentes={componentesCatalogo} insumos={insumosCatalogo} errorComposicion={errorComposicion} onCerrar={() => setProductoReceta(null)} onVerProducto={verFicha} />;
if (productoReceta.tipo_producto === "reventa") return <FichaReventa producto={productoReceta} onCerrar={() => setProductoReceta(null)} />;
if (cargandoFicha) return <section className="rounded-[32px] bg-slate-950 p-6 text-white sm:p-8"><div className="flex items-center justify-between gap-4"><p className="font-bold">Cargando ficha de {productoReceta.nombre}…</p><button type="button" onClick={() => setProductoReceta(null)} className="rounded-lg border border-white/30 px-3 py-2 text-xs font-bold">Cerrar</button></div></section>;
if (!recetaPiloto) return <section className="rounded-[32px] bg-slate-950 p-6 text-white sm:p-8"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-400">Ficha del producto · {productoReceta.categoria || "Sin categoría"}</p><h1 className="mt-2 text-3xl font-black sm:text-4xl">{productoReceta.nombre}</h1></div><button type="button" autoFocus onClick={() => setProductoReceta(null)} className="rounded-lg border border-white/30 px-3 py-2 text-xs font-bold hover:bg-white/10">Cerrar</button></div><p className="mt-3 max-w-2xl text-sm text-slate-300">Este producto todavía no tiene una receta estándar. Créala para calcular sus costos automáticamente desde ingredientes e inventario.</p><Link href="/recetas" className="mt-6 inline-block rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold text-white hover:bg-orange-400">Crear receta para este producto</Link></section>;
const costoBase = recetaPiloto.receta_ingredientes.reduce((total, detalle) => total + Number(detalle.cantidad || 0) * Number(detalle.ingredientes?.costo_referencia || 0), 0);
const conMerma = costoBase * (1 + Number(recetaPiloto.merma_pct || 0));
const costoDirectoLote = conMerma + Number(recetaPiloto.costos_adicionales || 0);
const costoDirectoPorUnidad = costoDirectoLote / Math.max(0.001, Number(recetaPiloto.rendimiento || 1));
const indirectos = costoDirectoPorUnidad * Number(recetaPiloto.margen_pct || 0);
const costoCompleto = costoDirectoPorUnidad + indirectos;
const utilidadCarta = costoCompleto * Number(recetaPiloto.recargo_carta_pct || 0);
const precioAntesComision = costoCompleto + utilidadCarta;
const precioSinIva = precioAntesComision / Math.max(0.01, 1 - Number(recetaPiloto.comision_canal_pct || 0));
const precioSugerido = precioSinIva * (1 + Number(recetaPiloto.iva_pct || 0));
const rendimiento = Math.max(0.001, Number(recetaPiloto.rendimiento || 1));
const costoIngredientesPorUnidad = costoBase / rendimiento;
const mermaPorUnidad = (conMerma - costoBase) / rendimiento;
const adicionalesPorUnidad = Number(recetaPiloto.costos_adicionales || 0) / rendimiento;
const dineroReceta = (valor: number) => `Q${valor.toFixed(2)}`;
const porcentajeReceta = (valor: number | string) => `${(Number(valor || 0) * 100).toFixed(0)}%`;
return <section className="overflow-hidden rounded-[32px] bg-slate-950 p-6 text-white sm:p-8">
<div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-400">Ficha y receta estándar · {productoReceta.categoria || "Sin categoría"}</p>
<h1 className="mt-2 text-3xl font-black sm:text-4xl">{productoReceta.nombre}</h1></div><button type="button" autoFocus onClick={() => setProductoReceta(null)} className="rounded-lg border border-white/30 px-3 py-2 text-xs font-bold hover:bg-white/10">Cerrar ficha</button></div>
<p className="mt-2 text-sm text-slate-300">Costo calculado automáticamente desde los ingredientes de tu receta estándar.</p>
<div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><div className="rounded-2xl bg-white/10 p-4"><p className="text-xs text-slate-300">Costo ingredientes</p><b className="text-2xl">Q{costoBase.toFixed(2)}</b></div><div className="rounded-2xl bg-white/10 p-4"><p className="text-xs text-slate-300">Costo con merma</p><b className="text-2xl">Q{costoDirectoPorUnidad.toFixed(2)}</b></div><div className="rounded-2xl bg-white/10 p-4"><p className="text-xs text-slate-300">Costo completo</p><b className="text-2xl">Q{costoCompleto.toFixed(2)}</b></div><div className="rounded-2xl bg-orange-500 p-4"><p className="text-xs text-orange-100">Precio sugerido con IVA</p><b className="text-2xl">Q{precioSugerido.toFixed(2)}</b></div></div>
<div className="mt-5 flex flex-col gap-3 rounded-2xl border border-orange-400/40 bg-orange-500/10 p-4 sm:flex-row sm:items-end"><div className="flex-1"><label className="block text-xs font-bold uppercase tracking-wide text-orange-200">Precio final de venta</label><p className="mt-1 text-xs text-slate-300">Este es el precio que verá el cliente y el que se usará en los pedidos.</p><div className="mt-2 flex max-w-xs overflow-hidden rounded-xl bg-white"><span className="px-3 py-3 font-bold text-slate-600">Q</span><input aria-label={`Precio final de venta de ${productoReceta.nombre}`} type="number" min="0" step="0.01" className="w-full bg-white py-3 pr-3 text-lg font-bold text-slate-900 outline-none" value={precioFinalProducto} onChange={(event) => setPrecioFinalProducto(event.target.value)} /></div></div><button type="button" onClick={guardarPrecioFinalPan} disabled={guardandoPrecioFinal} className="rounded-xl bg-orange-500 px-5 py-3 font-bold text-white transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-60">{guardandoPrecioFinal ? "Guardando..." : "Guardar precio final"}</button></div>
<div className="mt-7 overflow-x-auto rounded-2xl bg-white text-slate-900"><table className="w-full text-sm"><thead className="bg-slate-100 text-left text-xs uppercase text-slate-500"><tr><th className="p-3">Ingrediente</th><th className="p-3">Cantidad</th><th className="p-3">Costo unitario</th><th className="p-3 text-right">Costo receta</th><th className="p-3 text-right">Stock</th></tr></thead><tbody>{recetaPiloto.receta_ingredientes.map((detalle) => <tr key={detalle.ingredientes?.nombre} className="border-t"><td className="p-3 font-bold">{detalle.ingredientes?.nombre}</td><td className="p-3">{Number(detalle.cantidad).toFixed(detalle.ingredientes?.unidad_base === "g" ? 1 : 2)} {detalle.ingredientes?.unidad_base}</td><td className="p-3">Q{Number(detalle.ingredientes?.costo_referencia || 0).toFixed(detalle.ingredientes?.unidad_base === "g" ? 4 : 2)}</td><td className="p-3 text-right font-bold">Q{(Number(detalle.cantidad) * Number(detalle.ingredientes?.costo_referencia || 0)).toFixed(2)}</td><td className="p-3 text-right">{Number(detalle.ingredientes?.stock_actual || 0).toFixed(detalle.ingredientes?.unidad_base === "g" ? 1 : 0)} {detalle.ingredientes?.unidad_base}</td></tr>)}</tbody></table></div>
<div className="mt-6 rounded-2xl bg-white p-4 text-slate-950 sm:p-5">
  <h2 className="text-lg font-black">Cómo se calcula el costo y precio de la receta</h2>
  <p className="mt-1 text-xs text-slate-500">Valores por {recetaPiloto.unidad_rendimiento || "unidad"}, calculados con los costos actuales de ingredientes y los porcentajes de la receta. Rendimiento del lote: {Number(recetaPiloto.rendimiento || 1)}.</p>
  <dl className="mt-4 divide-y divide-slate-100 text-sm">
    <div className="flex justify-between gap-3 py-2"><dt>Ingredientes</dt><dd className="font-bold">{dineroReceta(costoIngredientesPorUnidad)}</dd></div>
    <div className="flex justify-between gap-3 py-2"><dt>Merma ({porcentajeReceta(recetaPiloto.merma_pct)} sobre ingredientes)</dt><dd className="font-bold">{dineroReceta(mermaPorUnidad)}</dd></div>
    <div className="flex justify-between gap-3 py-2"><dt>Otros costos directos</dt><dd className="font-bold">{dineroReceta(adicionalesPorUnidad)}</dd></div>
    <div className="flex justify-between gap-3 py-2"><dt>Preparación / costos indirectos ({porcentajeReceta(recetaPiloto.margen_pct)})</dt><dd className="font-bold">{dineroReceta(indirectos)}</dd></div>
    <div className="flex justify-between gap-3 py-2 font-black"><dt>Costo completo calculado</dt><dd>{dineroReceta(costoCompleto)}</dd></div>
    <div className="flex justify-between gap-3 py-2"><dt>Ganancia sugerida ({porcentajeReceta(recetaPiloto.recargo_carta_pct)} sobre costo completo)</dt><dd className="font-bold">{dineroReceta(utilidadCarta)}</dd></div>
    <div className="flex justify-between gap-3 py-2"><dt>Comisión prevista ({porcentajeReceta(recetaPiloto.comision_canal_pct)})</dt><dd className="font-bold">{dineroReceta(precioSinIva - precioAntesComision)}</dd></div>
    <div className="flex justify-between gap-3 py-2"><dt>IVA ({porcentajeReceta(recetaPiloto.iva_pct)})</dt><dd className="font-bold">{dineroReceta(precioSugerido - precioSinIva)}</dd></div>
  </dl>
  <div className="mt-3 grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-orange-50 p-4"><p className="text-xs font-bold uppercase text-orange-700">Precio sugerido con IVA</p><p className="mt-1 text-2xl font-black text-orange-900">{dineroReceta(precioSugerido)}</p></div><div className="rounded-xl bg-slate-100 p-4"><p className="text-xs font-bold uppercase text-slate-600">Precio final actual</p><p className="mt-1 text-2xl font-black">{dineroReceta(Number(productoReceta.precio_venta || 0))}</p></div></div>
  <p className="mt-3 text-xs text-slate-500">El precio sugerido es orientativo y no modifica el precio final. Si cambian los costos de ingredientes, el costo calculado puede diferir del costo guardado hasta actualizar la receta.</p>
</div>
<p className="mt-4 text-xs text-slate-300">Regla Intecap: {(Number(recetaPiloto.merma_pct) * 100).toFixed(0)}% merma · {(Number(recetaPiloto.margen_pct) * 100).toFixed(0)}% costos indirectos · {(Number(recetaPiloto.recargo_carta_pct) * 100).toFixed(0)}% utilidad de carta · {(Number(recetaPiloto.comision_canal_pct || 0) * 100).toFixed(0)}% comisión de canal · {(Number(recetaPiloto.iva_pct) * 100).toFixed(0)}% IVA.</p>
</section>;
})()}</div></div>}

{editorAbierto && <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6"><div id="editor-producto" role="dialog" aria-modal="true" aria-labelledby="titulo-editor-producto" className="mx-auto max-h-[calc(100dvh-1.5rem)] max-w-3xl overflow-y-auto rounded-[32px] border border-slate-200 bg-white p-5 shadow-2xl sm:max-h-[calc(100dvh-3rem)] sm:p-8">

<div className="mb-5 flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-500">Catálogo comercial</p><h2 id="titulo-editor-producto" className="mt-2 text-2xl font-black text-slate-950">{productoEditando ? `Editar ${nombre}` : "Nuevo producto"}</h2></div><button type="button" autoFocus onClick={() => { limpiarFormulario(); setEditorAbierto(false); }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">Cerrar</button></div>

<div>

<p className="text-xs font-bold uppercase tracking-[.2em] text-orange-500">{productoEditando ? "Edición" : "Nuevo producto"}</p>
<h1 className="mt-2 text-4xl font-black text-slate-950 mb-2">

{productoEditando ? "Actualiza la información" : "Agrega un producto al catálogo"}

</h1>
<p className="mb-7 text-sm text-slate-500">Los campos con valores monetarios se registran en quetzales.</p>
{productoEditando && <div className="mb-5 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900"><b>Producto en edición:</b> {nombre}. Los cambios de esta pantalla se guardarán únicamente para este producto.</div>}

<div className="grid gap-4 sm:grid-cols-2">

<input
className="border border-slate-200 p-4 rounded-2xl outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100 sm:col-span-2"
placeholder="Nombre del producto *"
value={nombre}
onChange={(e)=>
setNombre(
e.target.value
)}
/>

<input
className="border border-slate-200 p-4 rounded-2xl outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100"
placeholder="Marca o categoría"
list="marcas-producto"
value={categoria}
onChange={(e)=>
setCategoria(
e.target.value
)}
/>
<datalist id="marcas-producto"><option value="La Cocina de Isa" /><option value="Brasas Bravas" /></datalist>

<input
type="number"
className="border border-slate-200 p-4 rounded-2xl outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100"
placeholder={usoInterno ? "Sin precio de venta (componente interno)" : "Precio final de venta"}
value={precio}
disabled={usoInterno}
onChange={(e)=>
setPrecio(
e.target.value
)}
/>

<label className="text-sm font-bold text-slate-700">Tipo de producto<select value={tipoProducto} onChange={(e) => setTipoProducto(e.target.value as "preparado" | "reventa" | "combo")} disabled={usoInterno} className="mt-2 w-full border border-slate-200 bg-white p-4 rounded-2xl outline-none transition focus:border-orange-500 disabled:bg-slate-100"><option value="preparado">Preparado con receta</option><option value="reventa">Artículo de reventa</option><option value="combo">Combo / box</option></select><span className="mt-1 block text-xs font-normal text-slate-500">{tipoProducto === "combo" ? "Se vende como una sola box y descuenta sus componentes." : tipoProducto === "reventa" ? "Se compra listo para vender, como Lays o bebidas." : "Se produce a partir de su receta estándar."}</span></label>
<label className="flex items-start gap-3 rounded-2xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-950 sm:col-span-2"><input type="checkbox" checked={usoInterno} disabled={Boolean(productoEditando && estadoOriginal !== "Interno" && tipoProducto === "combo")} onChange={(event) => { setUsoInterno(event.target.checked); if (event.target.checked) { setTipoProducto("preparado"); setPrecio(""); setPublicarCatalogo(false); setDisponibleOnline(false); } }} className="mt-1"/><span><b>Preparación interna · no se vende sola</b><span className="mt-1 block text-xs font-normal">Para cóctel, fresco o pan que forma parte de una box. Guarda este producto, crea su receta en «Recetas y costos» y luego selecciónalo en la composición de la box. Sus ingredientes se descuentan al iniciar la producción del pedido, no al guardar la receta.</span></span></label>

{tipoProducto === "combo" && <div className="space-y-5 rounded-2xl border border-orange-200 bg-orange-50 p-4 sm:col-span-2">
  <div><p className="font-black text-slate-950">Composición de la box</p><p className="mt-1 text-xs text-slate-600">Combina productos preparados o de reventa con insumos directos. Estos últimos se descuentan del inventario de ingredientes al iniciar Producción.</p></div>
  <div className="rounded-xl bg-white p-4"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-black">Productos incluidos</h3><button type="button" onClick={() => setComponentesCombo((actual) => [...actual, { producto_id: "", cantidad: "1" }])} className="rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white">+ Producto</button></div><div className="mt-3 space-y-2">{componentesCombo.map((componente, indice) => <div key={indice} className="grid gap-2 sm:grid-cols-[1fr_130px_auto]"><select aria-label={`Producto ${indice + 1}`} value={componente.producto_id} onChange={(e) => setComponentesCombo((actual) => actual.map((item, posicion) => posicion === indice ? { ...item, producto_id: e.target.value } : item))} className="rounded-xl border border-orange-200 bg-white p-3 text-sm"><option value="">Seleccionar producto</option>{productos.filter((producto) => producto.id !== productoEditando && producto.tipo_producto !== "combo").map((producto) => <option key={producto.id} value={producto.id}>{producto.nombre} · Q{Number(producto.costo || 0).toFixed(2)}</option>)}</select><input aria-label={`Cantidad del producto ${indice + 1}`} type="number" min="0.001" step="0.001" value={componente.cantidad} onChange={(e) => setComponentesCombo((actual) => actual.map((item, posicion) => posicion === indice ? { ...item, cantidad: e.target.value } : item))} className="rounded-xl border border-orange-200 bg-white p-3 text-sm"/><button type="button" onClick={() => setComponentesCombo((actual) => actual.filter((_, posicion) => posicion !== indice))} className="rounded-xl px-3 py-2 text-xs font-bold text-rose-700">Quitar</button></div>)}</div></div>
  <div className="min-w-0 rounded-xl bg-white p-4"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-black">Insumos directos</h3><button type="button" onClick={() => setIngredientesCombo((actual) => [...actual, { ingrediente_id: "", cantidad: "1" }])} className="rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white">+ Insumo</button></div><p className="mt-1 text-xs text-slate-500">Registra Play-Doh, crayones, toppings o empaques como ingredientes en unidades, gramos o mililitros.</p><div className="mt-3 space-y-2">{ingredientesCombo.map((componente, indice) => { const ingrediente = ingredientesDisponibles.find((item) => item.id === componente.ingrediente_id); return <div key={indice} className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_130px_auto]"><select aria-label={`Insumo ${indice + 1}`} value={componente.ingrediente_id} onChange={(e) => setIngredientesCombo((actual) => actual.map((item, posicion) => posicion === indice ? { ...item, ingrediente_id: e.target.value } : item))} className="w-full min-w-0 max-w-full rounded-xl border border-orange-200 bg-white p-3 text-sm"><option value="">Seleccionar insumo</option>{ingredientesDisponibles.filter((item) => item.activo || item.id === componente.ingrediente_id).map((item) => <option key={item.id} value={item.id}>{item.nombre} · {item.unidad_base} · Q{Number(item.costo_referencia).toFixed(4)}</option>)}</select><label className="min-w-0 text-xs text-slate-500"><input aria-label={`Cantidad del insumo ${indice + 1}`} type="number" min="0.001" step="0.001" value={componente.cantidad} onChange={(e) => setIngredientesCombo((actual) => actual.map((item, posicion) => posicion === indice ? { ...item, cantidad: e.target.value } : item))} className="w-full min-w-0 rounded-xl border border-orange-200 bg-white p-3 text-sm text-slate-900"/>{ingrediente?.unidad_base || "unidad"}</label><button type="button" onClick={() => setIngredientesCombo((actual) => actual.filter((_, posicion) => posicion !== indice))} className="rounded-xl px-3 py-2 text-xs font-bold text-rose-700">Quitar</button></div>; })}</div></div>
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><div className="rounded-xl bg-white p-3 text-sm">Productos: <b>Q{costoComponentesCombo.toFixed(2)}</b></div><div className="rounded-xl bg-white p-3 text-sm">Insumos: <b>Q{costoIngredientesCombo.toFixed(2)}</b></div><label className="rounded-xl bg-white p-3 text-xs font-bold">Otro costo directo (Q)<input type="number" min="0" step="0.01" value={costoAdicionalCombo} onChange={(e) => setCostoAdicionalCombo(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-200 p-2 text-sm"/></label></div>
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{[["Merma %",mermaCombo,setMermaCombo],["Costos indirectos %",indirectosCombo,setIndirectosCombo],["Ganancia deseada %",gananciaCombo,setGananciaCombo],["Comisión prevista %",comisionCombo,setComisionCombo],["IVA %",ivaCombo,setIvaCombo]].map(([etiqueta,valor,actualizar]) => <label key={etiqueta as string} className="rounded-xl bg-white p-3 text-xs font-bold">{etiqueta as string}<input type="number" min="0" max={etiqueta === "Comisión prevista %" ? 99.99 : undefined} step="0.1" value={valor as string} onChange={(e) => (actualizar as (value: string) => void)(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-200 p-2 text-sm"/></label>)}</div>
  <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-slate-950 p-4 text-white"><p className="text-xs">Costo completo estimado</p><p className="text-xl font-black">Q{costoTotalCombo.toFixed(2)}</p></div><div className="rounded-xl bg-orange-500 p-4 text-white"><p className="text-xs">Precio sugerido con IVA</p><p className="text-xl font-black">Q{precioSugeridoCombo.toFixed(2)}</p><button type="button" onClick={() => setPrecio(precioSugeridoCombo.toFixed(2))} className="mt-2 rounded-lg bg-white px-3 py-2 text-xs font-bold text-orange-700">Usar como precio final</button></div></div><p className="text-xs text-slate-600">La merma se aplica al costo de todos los productos e insumos incluidos en la box, antes de sumar otros costos directos y preparación. El precio sugerido es orientativo; el precio final de venta se ingresa arriba. Estos porcentajes no aumentan las cantidades descontadas del inventario.</p>
</div>}

<textarea className="border border-slate-200 p-4 rounded-2xl outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100 sm:col-span-2" placeholder="Descripción comercial: qué incluye, sabor, tamaño y condiciones" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
<div className="space-y-2">
  <label htmlFor="sku-producto" className="text-sm font-bold text-slate-700">SKU o código interno</label>
  <input id="sku-producto" className="w-full border border-slate-200 p-4 rounded-2xl outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100" placeholder="SKU o código interno" value={skuVisible} onChange={(e) => { setSku(e.target.value); setSkuEditadoManualmente(true); }} />
  {skuSugerido ? <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600"><span>Siguiente disponible: <b className="text-slate-900">{skuSugerido}</b></span>{skuVisible.trim().toLowerCase() !== skuSugerido.toLowerCase() && <button type="button" onClick={() => { setSku(skuSugerido); setSkuEditadoManualmente(true); }} className="font-bold text-orange-700 underline">Usar sugerido</button>}</div> : <p className="text-xs text-slate-500">Escribe «La Cocina de Isa» o «Brasas Bravas» en Marca o categoría para sugerir un SKU.</p>}
  {skuVisible.trim() && productos.some((producto) => producto.id !== productoEditando && producto.sku?.trim().toLowerCase() === skuVisible.trim().toLowerCase()) && <p className="text-xs font-semibold text-rose-700">Este SKU ya pertenece a otro producto.</p>}
</div>
<label className="text-sm font-bold text-slate-700">Tiempo de preparación (minutos)<input type="number" min="0" className="mt-2 w-full border border-slate-200 p-4 rounded-2xl outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100" value={tiempoPreparacion} onChange={(e) => setTiempoPreparacion(e.target.value)} /></label>
{tipoProducto === "combo" || usoInterno ? <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-900"><b>Existencia virtual</b><p className="mt-1 text-xs">La box descuenta los ingredientes de esta preparación al iniciar producción. No se ingresa existencia propia aquí.</p></div> : <label className="text-sm font-bold text-slate-700">Existencias disponibles para vender<input type="number" min="0" className="mt-2 w-full border border-slate-200 p-4 rounded-2xl outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100" value={stock} onChange={(e) => setStock(e.target.value)} /><span className="mt-1 block text-xs font-normal text-slate-500">Unidades listas para aceptar pedidos.</span></label>}
<label className="text-sm font-bold text-slate-700">Stock mínimo de alerta<input type="number" min="0" className="mt-2 w-full border border-slate-200 p-4 rounded-2xl outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100" value={stockMinimo} onChange={(e) => setStockMinimo(e.target.value)} /><span className="mt-1 block text-xs font-normal text-slate-500">El sistema marcará stock bajo al llegar a esta cantidad.</span></label>
<input className="border border-slate-200 p-4 rounded-2xl outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100 sm:col-span-2" placeholder="Etiquetas separadas por coma: regalo, postre, aniversario" value={etiquetas} onChange={(e) => setEtiquetas(e.target.value)} />
<label className="rounded-2xl border border-dashed border-orange-300 bg-orange-50/50 p-4 text-sm font-bold text-slate-700 sm:col-span-2">Foto principal para catálogo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => seleccionarFoto(e.target.files?.[0] || null)} className="mt-2 block w-full text-sm font-normal" /><span className="mt-2 block text-xs font-normal text-slate-500">JPG, PNG o WebP · máximo 5 MB · idealmente imagen cuadrada o vertical.</span>{(fotoPrevia || fotoActual) && <div className="mt-4 flex items-center gap-3 rounded-xl bg-white p-3"><Image src={fotoPrevia || fotoActual} alt="Vista previa del producto" width={72} height={72} className="size-[72px] rounded-xl border border-slate-200 object-cover" /><span className="text-xs font-normal text-emerald-700">{fotoPrevia ? "Nueva foto lista para guardar." : "Este producto ya tiene una foto. Selecciona otra solo si deseas reemplazarla."}</span></div>}</label>
{!usoInterno && <div className="grid gap-3 rounded-2xl bg-slate-50 p-4 sm:col-span-2"><p className="text-sm font-black text-slate-900">Catálogo y canales de venta</p><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={publicarCatalogo} onChange={(e) => setPublicarCatalogo(e.target.checked)} /> Publicar en el catálogo digital</label><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={disponibleOnline} onChange={(e) => setDisponibleOnline(e.target.checked)} /> Disponible para pedidos en línea</label><div className="flex flex-wrap gap-3">{["WhatsApp", "Web", "Facebook", "Instagram", "PedidosYa", "Uber Eats"].map((canal) => <label key={canal} className="flex items-center gap-1 text-xs font-semibold"><input type="checkbox" checked={canalesVenta.includes(canal)} onChange={(e) => setCanalesVenta(e.target.checked ? [...canalesVenta, canal] : canalesVenta.filter((actual) => actual !== canal))} /> {canal}</label>)}</div></div>}

{tipoProducto !== "combo" && <label className="text-sm font-bold text-slate-700">Costo estimado (Q) · se actualiza al guardar la receta<input type="number" min="0" step="0.01" className="mt-2 w-full border border-slate-200 p-4 rounded-2xl outline-none transition focus:border-orange-500 focus:ring-4 focus:ring-orange-100" value={costo} onChange={(e) => setCosto(e.target.value)} /></label>}

<button

disabled={subiendoFoto}
onClick={
guardarProducto
}

className="bg-slate-950 text-white p-4 rounded-2xl font-bold transition hover:bg-orange-600 sm:col-span-2"

>

{

productoEditando

?

subiendoFoto ? "Subiendo foto..." : "Actualizar Producto"

:

subiendoFoto ? "Subiendo foto..." : "Guardar Producto"

}

</button>

<button type="button" onClick={() => { limpiarFormulario(); setEditorAbierto(false); }} className="-mt-1 text-sm font-bold text-slate-500 underline sm:col-span-2">{productoEditando ? "Cancelar edición" : "Cerrar formulario"}</button>

</div>

</div>

</div></div>}

<div className="overflow-hidden rounded-[32px] border border-slate-200 bg-white shadow-xl">

<div className="border-b border-slate-200 p-6 sm:p-8">
<div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Vista de productos">
<button type="button" aria-pressed={vistaProductos === "administracion"} onClick={() => setVistaProductos("administracion")} className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${vistaProductos === "administracion" ? "bg-slate-950 text-white" : "border border-slate-200 bg-white text-slate-700 hover:border-orange-300"}`}>Administración</button>
<button type="button" aria-pressed={vistaProductos === "catalogo"} onClick={() => setVistaProductos("catalogo")} className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${vistaProductos === "catalogo" ? "bg-slate-950 text-white" : "border border-slate-200 bg-white text-slate-700 hover:border-orange-300"}`}>Catálogo visual</button>
<button type="button" aria-pressed={estadoFiltro === "Internos"} onClick={() => { setEstadoFiltro(estadoFiltro === "Internos" ? "Activos" : "Internos"); setVistaProductos("administracion"); }} className={`rounded-xl px-4 py-2.5 text-sm font-bold transition ${estadoFiltro === "Internos" ? "bg-teal-700 text-white" : "border border-teal-200 bg-teal-50 text-teal-800"}`}>Preparaciones internas</button>
</div>
<div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
<div><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-500">Catálogo</p><h2 className="mt-2 text-3xl font-black text-slate-950">{vistaProductos === "catalogo" ? "Catálogo visual" : "Productos guardados"}</h2><p className="mt-1 text-sm text-slate-500">{productosFiltrados.length} de {productos.length} productos visibles</p></div>
<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><Link href="/recetas" className="rounded-xl bg-slate-950 px-4 py-3 text-center text-sm font-bold text-white transition hover:bg-orange-600">Recetas y costos</Link><input aria-label="Buscar productos" className="rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-orange-500" placeholder="Nombre, código, etiqueta o categoría" value={busquedaProducto} onChange={(event) => setBusquedaProducto(event.target.value)} /><select aria-label="Filtrar por categoría" className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium outline-none focus:border-orange-500" value={categoriaFiltro} onChange={(event) => setCategoriaFiltro(event.target.value)}><option>Todas</option>{categorias.map((categoria) => <option key={categoria}>{categoria}</option>)}</select><select aria-label="Filtrar por inventario" className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium outline-none focus:border-orange-500" value={inventarioFiltro} onChange={(event) => setInventarioFiltro(event.target.value)}><option>Todos</option><option>Disponible</option><option>Stock bajo</option><option>Sin existencias</option></select><select aria-label="Filtrar por catálogo" className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium outline-none focus:border-orange-500" value={catalogoFiltro} onChange={(event) => setCatalogoFiltro(event.target.value)}><option>Todos</option><option>Publicado</option><option>No publicado</option><option>Disponible online</option></select><select aria-label="Filtrar por canal" className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium outline-none focus:border-orange-500" value={canalFiltro} onChange={(event) => setCanalFiltro(event.target.value)}><option>Todos</option>{canales.map((canal) => <option key={canal}>{canal}</option>)}</select><select aria-label="Filtrar por estado" className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium outline-none focus:border-orange-500" value={estadoFiltro} onChange={(event) => setEstadoFiltro(event.target.value)}><option>Activos</option><option value="Internos">Preparaciones internas</option><option>Inactivos</option><option>Todos</option></select></div>
</div>
</div>

{vistaProductos === "catalogo" ? (
<div className="grid gap-5 p-5 sm:grid-cols-2 sm:p-7 lg:grid-cols-3 2xl:grid-cols-4">
{productosFiltrados.map((producto) => (
  <article key={producto.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
    <div className="relative aspect-[4/3] overflow-hidden bg-orange-50">
      {producto.imagen_url ? <Image src={producto.imagen_url} alt={producto.nombre} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, (max-width: 1536px) 33vw, 25vw" className="object-cover" /> : <div className="grid h-full place-items-center text-sm font-bold text-orange-600">Sin fotografía</div>}
    </div>
    <div className="p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-orange-600">{producto.categoria || "Sin categoría"}</p>
      <h3 className="mt-1 min-h-12 text-lg font-black leading-snug text-slate-950">{producto.nombre}</h3>
      <div className="mt-3 flex items-end justify-between gap-2 border-t border-slate-100 pt-3">
        <span className="text-xs text-slate-500">Código: {producto.sku || "Sin código"}</span>
        <span className="whitespace-nowrap text-xl font-black text-emerald-700">Q{Number(producto.precio_venta || 0).toFixed(2)}</span>
      </div>
    </div>
  </article>
))}
{productosFiltrados.length === 0 && <p className="col-span-full py-8 text-center text-sm text-slate-500">No encontramos productos con esos filtros.</p>}
</div>
) : <div className="max-h-[68vh] divide-y divide-slate-100 overflow-y-auto">
{productosFiltrados.map((producto) => (
  <article key={producto.id} className="grid min-w-0 gap-4 p-4 sm:p-5 lg:grid-cols-2 2xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1.5fr)_auto] 2xl:items-center">
    <div className="flex min-w-0 items-start gap-3">
      {producto.imagen_url ? <Image src={producto.imagen_url} alt={producto.nombre} width={48} height={48} className="size-12 shrink-0 rounded-xl border border-slate-200 object-cover" /> : <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-orange-50 text-[10px] font-black text-orange-600">SIN FOTO</div>}
      <div className="min-w-0"><h3 className="break-words font-bold text-slate-950">{producto.nombre}</h3><p className="text-xs text-slate-500">{producto.sku || "Sin código"} · {producto.categoria || "Sin categoría"}</p><p className="mt-2 text-xs text-slate-600">{etiquetaTipo(producto.tipo_producto)} · {producto.estado || "Sin estado"}</p></div>
    </div>
    <div className="grid min-w-0 grid-cols-2 gap-3 text-sm">
      <div><p className="text-xs text-slate-500">Precio final</p><p className="font-bold text-emerald-700">{producto.estado === "Interno" ? "No se vende sola" : `Q${Number(producto.precio_venta).toFixed(2)}`}</p></div>
      <div><p className="text-xs text-slate-500">Costo producción</p><p className="font-bold text-rose-600">Q{Number(producto.costo || 0).toFixed(2)}</p></div>
      <div><p className="text-xs text-slate-500">Existencia</p><p className="font-bold text-slate-900">{Number(producto.stock || 0)} u.</p></div>
      <div><p className="text-xs text-slate-500">Catálogo</p><p className="font-bold text-slate-900">{producto.publicar_catalogo ? "Publicado" : "Interno"}</p><p className="text-[11px] text-slate-500">{producto.disponible_online && Number(producto.stock || 0) > 0 ? "Disponible online" : "No disponible"}</p></div>
    </div>
    <div className="grid min-w-0 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2 lg:col-span-2 2xl:col-span-1">{producto.estado === "Interno" ? <p className="text-sm text-slate-600 sm:col-span-2">Componente de box · el margen se calcula en el producto final.</p> : <><div><p className="mb-1 text-xs font-bold text-slate-600">Margen completo</p><MargenProducto metrica={metricasGanancia.get(producto.id)} tipo="completo" /></div><div><p className="mb-1 text-xs font-bold text-slate-600">Margen ingredientes</p><MargenProducto metrica={metricasGanancia.get(producto.id)} tipo="ingredientes" /></div></>}</div>
    <div className="flex flex-wrap gap-2 lg:col-span-2 2xl:col-span-1 2xl:w-28 2xl:flex-col"><button type="button" onClick={() => verFicha(producto)} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Ver ficha</button><button type="button" onClick={() => editarProducto(producto)} className="rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-white">Editar / foto</button>{producto.estado !== "Interno" && <button type="button" onClick={() => void cambiarEstadoProducto(producto)} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">{producto.estado === "Activo" ? "Desactivar" : "Reactivar"}</button>}<button type="button" onClick={() => void eliminarProducto(producto.id, producto.nombre)} className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white">Eliminar</button></div>
  </article>
))}
{productosFiltrados.length === 0 && <p className="p-8 text-center text-sm text-slate-500">No encontramos productos con esos filtros.</p>}
</div>}


</div>

</div>

</main>

);

}
