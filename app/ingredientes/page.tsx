"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import UnificarIngredientes from "./unificar-ingredientes";
import ReporteIngredientes from "./reporte-ingredientes";

const SUBCATEGORIAS: Record<string, string[]> = {
  "Sin clasificar": ["Sin clasificar"],
  "Materia prima": ["Aceites y grasas", "Verduras y hortalizas", "Carnes y embutidos", "Frutas", "Lácteos", "Huevos", "Granos, harinas y pastas", "Semillas y frutos secos", "Azúcares y endulzantes", "Dulces y chocolates", "Repostería y decoración comestible", "Condimentos y salsas", "Bebidas e infusiones", "Conservas y enlatados", "Panificados y preparados", "Otros"],
  Empaques: ["Bolsas", "Cajas y bandejas", "Contenedores y moldes", "Papel y etiquetas", "Presentación", "Otros"],
  "Otros insumos": ["Decoración de panes", "Materiales de actividad", "Utensilios desechables", "Compras por desglosar", "Otros"],
};

type Unidad = "g" | "ml" | "unidad";
type Ingrediente = {
  id: string;
  nombre: string;
  unidad_base: Unidad;
  costo_referencia: number | string;
  stock_actual: number | string;
  stock_minimo: number | string;
  categoria_insumo: string;
  subcategoria_insumo: string;
  activo: boolean;
  fusionado_en_id: string | null;
  notas: string | null;
};
type Movimiento = {
  id: string;
  ingrediente_id: string;
  tipo: "compra" | "ajuste" | "consumo_produccion";
  cantidad: number | string;
  costo_unitario: number | string;
  total: number | string;
  nota: string | null;
  created_at: string;
  ingredientes: { nombre: string; unidad_base: Unidad } | null;
};

const numero = (valor: number | string | null | undefined, decimales = 3) =>
  Number(valor || 0).toLocaleString("es-GT", {
    maximumFractionDigits: decimales,
  });
const dinero = (valor: number | string | null | undefined, decimales = 4) =>
  `Q${Number(valor || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: decimales })}`;

export default function IngredientesPage() {
  const [ingredientes, setIngredientes] = useState<Ingrediente[]>([]);
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [busquedaMovimientos, setBusquedaMovimientos] = useState("");
  const [cargandoMovimientos, setCargandoMovimientos] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [filtroUnidad, setFiltroUnidad] = useState<"todos" | Unidad>("todos");
  const [filtroExistencia, setFiltroExistencia] = useState<
    "todos" | "con_existencia" | "sin_existencia"
  >("todos");
  const [pagina, setPagina] = useState(1);
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [movimientosAbiertos, setMovimientosAbiertos] = useState(false);
  const [seleccionado, setSeleccionado] = useState<Ingrediente | null>(null);
  const [nombre, setNombre] = useState("");
  const [unidad, setUnidad] = useState<Unidad>("g");
  const [stock, setStock] = useState("0");
  const [costo, setCosto] = useState("0");
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [puedeUnificar, setPuedeUnificar] = useState(false);
  const [vista, setVista] = useState<"inventario" | "reporte" | "unificar">("inventario");
  useEffect(() => {
    const timer = window.setTimeout(() => { if (window.location.hash === "#cargar-existencias") setVista("reporte"); }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  const [categoria, setCategoria] = useState("Sin clasificar");
  const [subcategoria, setSubcategoria] = useState("Sin clasificar");
  const [stockMinimo, setStockMinimo] = useState("0");

  useEffect(() => {
    let vigente = true;
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const { data } = await supabase.from("perfiles_crm").select("rol").eq("id", auth.user.id).maybeSingle();
      if (vigente) setPuedeUnificar(data?.rol === "Administrador");
    })();
    return () => { vigente = false; };
  }, []);

  useEffect(() => {
    if (!formularioAbierto) return;
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const cerrarConEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFormularioAbierto(false);
    };
    document.addEventListener("keydown", cerrarConEscape);
    return () => {
      document.body.style.overflow = overflowAnterior;
      document.removeEventListener("keydown", cerrarConEscape);
    };
  }, [formularioAbierto]);

  const cargar = async () => {
    setCargando(true);
    const [ingredientesRespuesta, movimientosRespuesta] = await Promise.all([
      supabase
        .from("ingredientes")
        .select(
          "id,nombre,unidad_base,costo_referencia,stock_actual,stock_minimo,categoria_insumo,subcategoria_insumo,activo,notas,fusionado_en_id",
        )
        .order("nombre"),
      supabase
        .from("compras_ingredientes")
        .select(
          "id,ingrediente_id,tipo,cantidad,costo_unitario,total,nota,created_at,ingredientes(nombre,unidad_base)",
        )
        .order("created_at", { ascending: false })
        .limit(25),
    ]);
    setCargando(false);
    if (ingredientesRespuesta.error || movimientosRespuesta.error) {
      console.error(ingredientesRespuesta.error || movimientosRespuesta.error);
      alert("No se pudo cargar el inventario de ingredientes.");
      return;
    }
    setIngredientes(((ingredientesRespuesta.data || []) as Ingrediente[]).filter((item) => !item.fusionado_en_id));
    setMovimientos(
      (movimientosRespuesta.data || []) as unknown as Movimiento[],
    );
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void cargar(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!movimientosAbiertos) return;
    const timer = window.setTimeout(async () => {
      setCargandoMovimientos(true);
      const termino = busquedaMovimientos.trim().replace(/[%,_]/g, "");
      let consulta = supabase
        .from("compras_ingredientes")
        .select("id,ingrediente_id,tipo,cantidad,costo_unitario,total,nota,created_at,ingredientes!inner(nombre,unidad_base)")
        .order("created_at", { ascending: false })
        .limit(termino ? 100 : 25);
      if (termino) consulta = consulta.ilike("ingredientes.nombre", `%${termino}%`);
      const { data, error } = await consulta;
      setCargandoMovimientos(false);
      if (error) {
        console.error(error);
        return;
      }
      setMovimientos((data || []) as unknown as Movimiento[]);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [movimientosAbiertos, busquedaMovimientos]);

  const limpiar = () => {
    setSeleccionado(null);
    setNombre("");
    setUnidad("g");
    setStock("0");
    setCosto("0");
    setNota("");
    setCategoria("Sin clasificar");
    setSubcategoria("Sin clasificar");
    setStockMinimo("0");
  };
  const editar = (ingrediente: Ingrediente) => {
    setSeleccionado(ingrediente);
    setNombre(ingrediente.nombre);
    setUnidad(ingrediente.unidad_base);
    setStock(String(ingrediente.stock_actual));
    setCosto(String(ingrediente.costo_referencia));
    setNota("");
    setCategoria(ingrediente.categoria_insumo);
    setSubcategoria(ingrediente.subcategoria_insumo);
    setStockMinimo(String(ingrediente.stock_minimo));
    setFormularioAbierto(true);
  };
  const eliminar = async (ingrediente: Ingrediente) => {
    if (
      !window.confirm(
        `¿Eliminar definitivamente ${ingrediente.nombre}? Solo se permite si no se usa en una receta ni tiene compras registradas.`,
      )
    )
      return;
    const { error } = await supabase.rpc("eliminar_ingrediente_seguro", {
      p_ingrediente_id: ingrediente.id,
    });
    if (error) {
      alert(error.message);
      return;
    }
    if (seleccionado?.id === ingrediente.id) limpiar();
    await cargar();
  };

  const guardar = async (event: FormEvent) => {
    event.preventDefault();
    if (!nombre.trim() || Number(stock) < 0 || Number(costo) < 0 || Number(stockMinimo) < 0 || !SUBCATEGORIAS[categoria]?.includes(subcategoria)) {
      alert("Completa nombre, existencias y costo con valores válidos.");
      return;
    }
    if (!seleccionado && ingredientes.some((item) =>
      item.nombre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
      === nombre.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim())) {
      alert("Ya hay un ingrediente con un nombre equivalente. Revísalo antes de crear otro.");
      return;
    }
    setGuardando(true);
    if (seleccionado) {
      const { error } = await supabase.rpc("ajustar_ingrediente_clasificado", {
        p_ingrediente_id: seleccionado.id,
        p_nombre: nombre.trim(),
        p_unidad_base: unidad,
        p_stock_final: Number(stock),
        p_costo_referencia: Number(costo),
        p_nota: nota.trim() || null,
        p_categoria_insumo: categoria,
        p_subcategoria_insumo: subcategoria,
        p_stock_minimo: Number(stockMinimo),
      });
      setGuardando(false);
      if (error) {
        console.error(error);
        alert(
          "No se pudo guardar el ajuste. Verifica que el nombre no esté repetido.",
        );
        return;
      }
      alert(
        "Ingrediente actualizado. El cambio quedó registrado en el historial.",
      );
    } else {
      const { error } = await supabase
        .from("ingredientes")
        .insert({
          nombre: nombre.trim(),
          unidad_base: unidad,
          stock_actual: Number(stock),
          costo_referencia: Number(costo),
          notas: nota.trim() || null,
          categoria_insumo: categoria,
          subcategoria_insumo: subcategoria,
          stock_minimo: Number(stockMinimo),
        });
      setGuardando(false);
      if (error) {
        console.error(error);
        alert(
          error.code === "23505"
            ? "Ya existe un ingrediente con ese nombre."
            : "No se pudo crear el ingrediente.",
        );
        return;
      }
      alert("Ingrediente creado.");
    }
    limpiar();
    setFormularioAbierto(false);
    await cargar();
  };

  const filtrados = useMemo(
    () =>
      ingredientes.filter((ingrediente) => {
        const coincideNombre = ingrediente.nombre
          .toLowerCase()
          .includes(busqueda.trim().toLowerCase());
        const coincideUnidad =
          filtroUnidad === "todos" || ingrediente.unidad_base === filtroUnidad;
        const tieneExistencia = Number(ingrediente.stock_actual) > 0;
        const coincideExistencia =
          filtroExistencia === "todos" ||
          (filtroExistencia === "con_existencia" && tieneExistencia) ||
          (filtroExistencia === "sin_existencia" && !tieneExistencia);
        return coincideNombre && coincideUnidad && coincideExistencia;
      }),
    [ingredientes, busqueda, filtroUnidad, filtroExistencia],
  );
  const valorInventario = ingredientes.reduce(
    (total, ingrediente) =>
      total +
      Number(ingrediente.stock_actual) * Number(ingrediente.costo_referencia),
    0,
  );
  const conExistencias = ingredientes.filter(
    (ingrediente) => Number(ingrediente.stock_actual) > 0,
  ).length;
  const sinExistencias = ingredientes.length - conExistencias;
  const sinCosto = ingredientes.filter(
    (ingrediente) => Number(ingrediente.costo_referencia) <= 0,
  ).length;
  const porPagina = 10;
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / porPagina));
  const paginaSegura = Math.min(pagina, totalPaginas);
  const ingredientesPagina = filtrados.slice(
    (paginaSegura - 1) * porPagina,
    paginaSegura * porPagina,
  );


  return (
    <main className="min-h-screen bg-slate-100 px-4 py-8 sm:px-8 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.22em] text-orange-600">
              Costos e inventario
            </p>
            <h1 className="mt-2 text-4xl font-black tracking-tight text-slate-950">
              Ingredientes
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              Administra las materias primas que usan tus recetas. El costo por
              unidad y las existencias se reflejan automáticamente en el cálculo
              de cada receta.
            </p>
          </div>
          <Link
            href="/recetas"
            className="rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white transition hover:bg-orange-600"
          >
            Ir a recetas y costos
          </Link>
        </header>
        <nav aria-label="Secciones de ingredientes" className="mb-6 flex flex-wrap gap-2">
          {(["inventario", "reporte", ...(puedeUnificar ? ["unificar" as const] : [])] as const).map((opcion) => (
            <button key={opcion} type="button" onClick={() => setVista(opcion)} aria-current={vista === opcion ? "page" : undefined}
              className={`rounded-xl px-4 py-2 text-sm font-bold ${vista === opcion ? "bg-slate-950 text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
              {opcion === "inventario" ? "Inventario" : opcion === "reporte" ? "Reporte y compras" : "Unificar duplicados"}
            </button>
          ))}
        </nav>
        {vista === "reporte" && <ReporteIngredientes ingredientes={ingredientes.filter((item) => item.activo)} onInventarioActualizado={cargar} />}
        {vista === "unificar" && puedeUnificar && <UnificarIngredientes ingredientes={ingredientes} alUnificar={cargar} />}
        {vista === "inventario" && <>
        <section className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Ingredientes</p>
            <p className="mt-2 text-3xl font-black text-slate-950">{ingredientes.length}</p>
            <p className="mt-1 text-sm text-slate-500">materias primas registradas</p>
          </div>
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Con existencias</p>
            <p className="mt-2 text-3xl font-black text-emerald-800">{conExistencias}</p>
            <p className="mt-1 text-sm text-emerald-700">{sinExistencias} sin existencia</p>
          </div>
          <div className="rounded-2xl border border-orange-100 bg-orange-50 p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-orange-700">Valor estimado</p>
            <p className="mt-2 text-2xl font-black text-orange-800">{dinero(valorInventario, 2)}</p>
            <p className="mt-1 text-sm text-orange-700">stock × costo de referencia</p>
          </div>
          <div className={`rounded-2xl border p-5 shadow-sm ${sinCosto ? "border-rose-100 bg-rose-50" : "border-sky-100 bg-sky-50"}`}>
            <p className={`text-xs font-bold uppercase tracking-wide ${sinCosto ? "text-rose-700" : "text-sky-700"}`}>Costos por completar</p>
            <p className={`mt-2 text-3xl font-black ${sinCosto ? "text-rose-800" : "text-sky-800"}`}>{sinCosto}</p>
            <p className={`mt-1 text-sm ${sinCosto ? "text-rose-700" : "text-sky-700"}`}>{sinCosto ? "ingredientes con costo Q0.00" : "todos tienen costo"}</p>
          </div>
        </section>
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-100 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.2em] text-orange-500">Registro y ajustes</p>
              <h2 className="mt-1 text-xl font-black text-slate-950">Ingredientes guardados</h2>
            </div>
            <button type="button" onClick={() => { limpiar(); setFormularioAbierto(true); }} className="rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white hover:bg-orange-600">
              + Nuevo ingrediente
            </button>
          </div>
          {formularioAbierto && <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6"><form
            onSubmit={guardar}
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-formulario-ingrediente"
            className="mx-auto max-h-[calc(100dvh-1.5rem)] max-w-2xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:max-h-[calc(100dvh-3rem)] sm:p-6"
          >
            <div className="flex justify-end"><button type="button" autoFocus onClick={() => setFormularioAbierto(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">Cerrar</button></div>
            <p className="text-xs font-bold uppercase tracking-[.2em] text-orange-500">
              {seleccionado ? "Editar ingrediente" : "Nueva materia prima"}
            </p>
            <h2 id="titulo-formulario-ingrediente" className="mt-2 text-2xl font-black text-slate-950">
              {seleccionado ? seleccionado.nombre : "Agregar ingrediente"}
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Un cambio de costo o existencia se guarda también en el historial
              como ajuste.
            </p>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <label className="block text-sm font-bold text-slate-700 md:col-span-2">
                Nombre
                <input
                  value={nombre}
                  onChange={(event) => setNombre(event.target.value)}
                  placeholder="Ej. Aceite vegetal"
                  className="mt-2 w-full rounded-xl border border-slate-200 p-3 outline-none focus:border-orange-500"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-sm font-bold text-slate-700">
                  Unidad
                  <select
                    value={unidad}
                    onChange={(event) =>
                      setUnidad(event.target.value as Unidad)
                    }
                    className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <option value="g">Gramos (g)</option>
                    <option value="ml">Mililitros (ml)</option>
                    <option value="unidad">Unidad</option>
                  </select>
                </label>
                <label className="text-sm font-bold text-slate-700">
                  Existencia actual
                  <input
                    type="number"
                    min="0"
                    step="0.001"
                    value={stock}
                    onChange={(event) => setStock(event.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-200 p-3"
                  />
                </label>
              </div>
              <label className="block text-sm font-bold text-slate-700">
                Categoría
                <select value={categoria} onChange={(event) => { setCategoria(event.target.value); setSubcategoria(SUBCATEGORIAS[event.target.value][0]); }} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3">
                  {Object.keys(SUBCATEGORIAS).map((opcion) => <option key={opcion}>{opcion}</option>)}
                </select>
              </label>
              <label className="block text-sm font-bold text-slate-700">
                Subcategoría
                <select value={subcategoria} onChange={(event) => setSubcategoria(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3">
                  {SUBCATEGORIAS[categoria].map((opcion) => <option key={opcion}>{opcion}</option>)}
                </select>
              </label>
              <label className="block text-sm font-bold text-slate-700 md:col-span-2">
                Costo por {unidad}
                <input
                  type="number"
                  min="0"
                  step="0.000001"
                  value={costo}
                  onChange={(event) => setCosto(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-200 p-3"
                />
                <span className="mt-1 block text-xs font-normal text-slate-500">
                  Ejemplo: si compras 1 litro de aceite a Q25, usa ml y registra
                  1000 existencias con costo Q0.025 por ml.
                </span>
              </label>
              <label className="block text-sm font-bold text-slate-700">
                Existencia mínima para alerta ({unidad})
                <input type="number" min="0" step="0.001" value={stockMinimo} onChange={(event) => setStockMinimo(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 p-3" />
              </label>
              <label className="block text-sm font-bold text-slate-700">
                Nota del ajuste
                <textarea
                  value={nota}
                  onChange={(event) => setNota(event.target.value)}
                  placeholder="Motivo, proveedor o referencia"
                  className="mt-2 min-h-24 w-full rounded-xl border border-slate-200 p-3"
                />
              </label>
              <div className="md:col-span-2 flex flex-wrap gap-3">
              <button
                disabled={guardando}
                className="w-full rounded-xl bg-orange-500 p-3 font-bold text-white transition hover:bg-orange-600 disabled:opacity-60"
              >
                {guardando
                  ? "Guardando…"
                  : seleccionado
                    ? "Guardar ajuste"
                    : "Crear ingrediente"}
              </button>
              {seleccionado && (
                <button
                  type="button"
                  onClick={() => { limpiar(); setFormularioAbierto(false); }}
                  className="w-full text-sm font-bold text-slate-500 underline"
                >
                  Cancelar edición
                </button>
              )}
              </div>
            </div>
          </form></div>}
        </section>
        <section className="mt-6 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-6">
              <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[.2em] text-orange-500">
                    Inventario de cocina
                  </p>
                  <h2 className="mt-2 text-2xl font-black text-slate-950">
                    Ingredientes registrados
                  </h2>
                </div>
                <div className="rounded-2xl bg-emerald-50 px-4 py-3 text-right">
                  <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                    Valor estimado
                  </p>
                  <p className="text-xl font-black text-emerald-800">
                    {dinero(valorInventario, 2)}
                  </p>
                </div>
              </div>
              <div className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_170px_190px]">
                <input value={busqueda} onChange={(event) => { setBusqueda(event.target.value); setPagina(1); }} placeholder="Buscar ingrediente" className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 outline-none focus:border-orange-500" />
                <select value={filtroUnidad} onChange={(event) => { setFiltroUnidad(event.target.value as "todos" | Unidad); setPagina(1); }} className="rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold">
                  <option value="todos">Todas las unidades</option><option value="g">Gramos (g)</option><option value="ml">Mililitros (ml)</option><option value="unidad">Unidades</option>
                </select>
                <select value={filtroExistencia} onChange={(event) => { setFiltroExistencia(event.target.value as "todos" | "con_existencia" | "sin_existencia"); setPagina(1); }} className="rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold">
                  <option value="todos">Todo el inventario</option><option value="con_existencia">Con existencias</option><option value="sin_existencia">Sin existencia</option>
                </select>
              </div>
              <p className="mt-3 text-sm text-slate-500">Mostrando {filtrados.length} de {ingredientes.length} ingredientes.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                  <tr>
                    <th className="p-4">Ingrediente</th>
                    <th className="p-4">Unidad</th>
                    <th className="p-4 text-right">Existencia</th>
                    <th className="p-4 text-right">Costo unitario</th>
                    <th className="p-4 text-right">Valor</th>
                    <th className="p-4"></th>
                  </tr>
                </thead>
                <tbody>
                  {cargando ? (
                    <tr>
                      <td className="p-8 text-slate-500" colSpan={6}>
                        Cargando ingredientes…
                      </td>
                    </tr>
                  ) : (
                    ingredientesPagina.map((ingrediente) => (
                      <tr
                        key={ingrediente.id}
                        className="border-t border-slate-100"
                      >
                        <td className="p-4 font-bold text-slate-900">
                          {ingrediente.nombre}
                        </td>
                        <td className="p-4 text-slate-600">
                          {ingrediente.unidad_base}
                        </td>
                        <td className="p-4 text-right font-semibold">
                          {numero(ingrediente.stock_actual)}{" "}
                          {ingrediente.unidad_base}
                        </td>
                        <td className="p-4 text-right">
                          {dinero(ingrediente.costo_referencia)}
                        </td>
                        <td className="p-4 text-right font-bold text-emerald-700">
                          {dinero(
                            Number(ingrediente.stock_actual) *
                              Number(ingrediente.costo_referencia),
                            2,
                          )}
                        </td>
                    <td className="p-4 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => editar(ingrediente)}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:border-orange-500 hover:text-orange-700"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => void eliminar(ingrediente)}
                          className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"
                        >
                          Eliminar
                        </button>
                      </div>
                    </td>
                      </tr>
                    ))
                  )}
                  {!cargando && !filtrados.length && (
                    <tr>
                      <td
                        className="p-8 text-center text-slate-500"
                        colSpan={6}
                      >
                        No hay ingredientes con ese nombre.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {!cargando && filtrados.length > porPagina && (
              <div className="flex items-center justify-between gap-3 border-t border-slate-100 p-4">
                <p className="text-sm text-slate-500">Página {paginaSegura} de {totalPaginas}</p>
                <div className="flex gap-2"><button type="button" disabled={paginaSegura === 1} onClick={() => setPagina((actual) => Math.max(1, actual - 1))} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold disabled:opacity-40">Anterior</button><button type="button" disabled={paginaSegura === totalPaginas} onClick={() => setPagina((actual) => Math.min(totalPaginas, actual + 1))} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-bold disabled:opacity-40">Siguiente</button></div>
              </div>
            )}
          </section>
        <section className="mt-7 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 p-6">
            <div>
            <p className="text-xs font-bold uppercase tracking-[.2em] text-orange-500">
              Trazabilidad
            </p>
            <h2 className="mt-2 text-2xl font-black text-slate-950">
              Últimos movimientos
            </h2>
            </div>
            <button type="button" onClick={() => setMovimientosAbiertos((abierto) => !abierto)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:border-orange-400">
              {movimientosAbiertos ? "Ocultar" : `Ver ${movimientos.length} movimientos`}
            </button>
          </div>
          {movimientosAbiertos && <><div className="border-b border-slate-100 bg-slate-50/70 px-6 py-4"><label className="block max-w-md text-xs font-bold text-slate-600">Buscar movimientos por ingrediente<input value={busquedaMovimientos} onChange={(event) => setBusquedaMovimientos(event.target.value)} placeholder="Ej. Champurradas" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 outline-none focus:border-orange-400 focus:ring-4 focus:ring-orange-100" /></label><p className="mt-2 text-xs text-slate-500">{cargandoMovimientos ? "Buscando movimientos…" : busquedaMovimientos.trim() ? `${movimientos.length} movimiento${movimientos.length === 1 ? "" : "s"} encontrado${movimientos.length === 1 ? "" : "s"}.` : "Muestra los 25 movimientos más recientes."}</p></div><div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr>
                  <th className="p-4">Fecha</th>
                  <th className="p-4">Ingrediente</th>
                  <th className="p-4">Tipo</th>
                  <th className="p-4 text-right">Cambio</th>
                  <th className="p-4 text-right">Costo unitario</th>
                  <th className="p-4">Nota</th>
                </tr>
              </thead>
              <tbody>
                {movimientos.map((movimiento) => (
                  <tr key={movimiento.id} className="border-t border-slate-100">
                    <td className="p-4 text-slate-600">
                      {new Date(movimiento.created_at).toLocaleString("es-GT", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </td>
                    <td className="p-4 font-bold">
                      {movimiento.ingredientes?.nombre || "Ingrediente"}
                    </td>
                    <td className="p-4">
                      <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-bold capitalize">
                        {movimiento.tipo.replace("_", " ")}
                      </span>
                    </td>
                    <td className="p-4 text-right font-semibold">
                      {Number(movimiento.cantidad) > 0 ? "+" : ""}
                      {numero(movimiento.cantidad)}{" "}
                      {movimiento.ingredientes?.unidad_base}
                    </td>
                    <td className="p-4 text-right">
                      {dinero(movimiento.costo_unitario)}
                    </td>
                    <td className="p-4 text-slate-600">
                      {movimiento.nota || "—"}
                    </td>
                  </tr>
                ))}
                {!cargandoMovimientos && !movimientos.length && (
                  <tr>
                    <td className="p-8 text-center text-slate-500" colSpan={6}>
                      {busquedaMovimientos.trim() ? "No encontramos movimientos para ese ingrediente." : "Aún no hay compras ni ajustes registrados."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div></>
          }
        </section>
        </>}
      </div>
    </main>
  );
}
