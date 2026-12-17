"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ChevronRight,
  CircleDollarSign,
  Download,
  ChefHat,
  LayoutGrid,
  List,
  MapPin,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Truck,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { supabase } from "../../../lib/supabase";
import { exportarExcel } from "../../../lib/exportar-excel";
import { cargarTodasLasPaginas } from "../../../lib/cargar-paginas";

type Pedido = {
  id: string;
  codigo?: string | null;
  cliente?: string | null;
  telefono?: string | null;
  direccion?: string | null;
  departamento_entrega?: string | null;
  municipio_entrega?: string | null;
  zona_entrega?: string | null;
  fecha_pedido?: string | null;
  fecha_creacion?: string | null;
  fecha_entrega?: string | null;
  estado?: string | null;
  pago_estado?: string | null;
  forma_pago?: string | null;
  vendedor?: string | null;
  requiere_envio?: boolean | null;
  entrega_mensajero?: boolean | null;
  costo_envio?: number | string | null;
  descuento?: number | string | null;
  envio_gratis?: boolean | null;
  costo_envio_real?: number | string | null;
  total?: number | string | null;
  saldo_pendiente?: number | string | null;
};

type Detalle = {
  pedido_id: string;
  producto_id?: string | null;
  cantidad?: number | null;
  precio?: number | string | null;
  costo?: number | string | null;
  es_cortesia?: boolean | null;
};

type Producto = { id: string; nombre?: string | null };

const ESTADOS = ["Pendiente", "Producción", "Empaquetado", "En Ruta", "Entregado"];
const ETAPAS_PIPELINE = [...ESTADOS, "Cancelado"];
const ETAPA_TONO: Record<string, string> = {
  Pendiente: "border-amber-200 bg-amber-50 text-amber-900",
  Producción: "border-blue-200 bg-blue-50 text-blue-900",
  Empaquetado: "border-violet-200 bg-violet-50 text-violet-900",
  "En Ruta": "border-sky-200 bg-sky-50 text-sky-900",
  Entregado: "border-emerald-200 bg-emerald-50 text-emerald-900",
  Cancelado: "border-slate-200 bg-slate-100 text-slate-700",
};
const PAGOS = ["Pendiente", "Pagado"];
const esAnulado = (estado?: string | null) => ["cancelado", "anulado"].includes((estado || "").trim().toLowerCase());
const etapaPipeline = (estado?: string | null) => esAnulado(estado) ? "Cancelado" : estado || "Sin estado";

function ProgresoPipeline({ estado }: { estado?: string | null }) {
  const indice = ESTADOS.indexOf(etapaPipeline(estado));
  return <div className="flex w-16 gap-0.5" aria-label={`Etapa del pipeline: ${etapaPipeline(estado)}`}>
    {ESTADOS.map((paso, posicion) => <span key={paso} title={paso} className={`h-1.5 flex-1 rounded-full ${indice >= posicion ? "bg-orange-500" : "bg-slate-200"}`} />)}
  </div>;
}

function formatDate(value?: string | null) {
  if (!value) return "Sin fecha";
  return new Date(`${value}T12:00:00`).toLocaleDateString("es-GT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatMoney(value?: number | string | null) {
  return `Q${Number(value || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fechaHoyGuatemala() {
  const partes = new Intl.DateTimeFormat("en-US", { timeZone: "America/Guatemala", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const valor = (tipo: string) => partes.find((parte) => parte.type === tipo)?.value || "";
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
}

function statusClass(status?: string | null) {
  const classes: Record<string, string> = {
    Pendiente: "bg-amber-50 text-amber-700 ring-amber-200",
    Producción: "bg-blue-50 text-blue-700 ring-blue-200",
    Empaquetado: "bg-violet-50 text-violet-700 ring-violet-200",
    "En Ruta": "bg-sky-50 text-sky-700 ring-sky-200",
    Entregado: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  };
  return classes[status || ""] || "bg-slate-100 text-slate-600 ring-slate-200";
}

function PipelineBoard({ pedidos, detallesPorPedido, productosPorId }: {
  pedidos: Pedido[];
  detallesPorPedido: Map<string, Detalle[]>;
  productosPorId: Map<string, string>;
}) {
  return <div className="overflow-x-auto" aria-label="Pipeline completo de pedidos">
    <div className="flex min-w-max gap-3 p-4">
      {ETAPAS_PIPELINE.map((etapa) => {
        const enEtapa = pedidos.filter((pedido) => etapaPipeline(pedido.estado) === etapa);
        return <section key={etapa} aria-label={`${etapa}: ${enEtapa.length} pedidos`} className="w-[290px] shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
          <div className={`flex items-center justify-between border-b px-4 py-3 ${ETAPA_TONO[etapa]}`}><h3 className="font-black">{etapa}</h3><span className="rounded-full bg-white/80 px-2 py-0.5 text-xs font-black">{enEtapa.length}</span></div>
          <div className="max-h-[65vh] space-y-3 overflow-y-auto p-3">
            {enEtapa.map((pedido) => {
              const items = detallesPorPedido.get(pedido.id) || [];
              return <article key={pedido.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-mono text-[11px] font-bold text-orange-700">{pedido.codigo || "SIN CÓDIGO"}</p><h4 className="mt-1 truncate text-sm font-black text-slate-950">{pedido.cliente || "Cliente sin nombre"}</h4></div><Link href={`/pedidos/${pedido.id}`} className="shrink-0 text-xs font-bold text-orange-700 underline">Ver</Link></div>
                <p className="mt-2 text-xs text-slate-600">Entrega: {formatDate(pedido.fecha_entrega)}</p>
                <p className="mt-2 line-clamp-2 text-xs text-slate-700">{items.length ? items.map((item) => `${item.cantidad || 0}× ${productosPorId.get(item.producto_id || "") || "Producto"}`).join(" · ") : "Sin productos registrados"}</p>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs"><span className={pedido.pago_estado === "Pagado" ? "font-bold text-emerald-700" : "font-bold text-rose-700"}>{pedido.pago_estado || "Pago pendiente"}</span><span className="font-black text-slate-900">{formatMoney(pedido.total)}</span></div>
              </article>;
            })}
            {!enEtapa.length && <p className="py-8 text-center text-xs text-slate-500">Sin pedidos con estos filtros</p>}
          </div>
        </section>;
      })}
    </div>
  </div>;
}

function CompactOrdersTable({ pedidos, detallesPorPedido, productosPorId, eliminandoId, onDelete }: {
  pedidos: Pedido[];
  detallesPorPedido: Map<string, Detalle[]>;
  productosPorId: Map<string, string>;
  eliminandoId: string | null;
  onDelete: (pedido: Pedido) => void;
}) {
  return <div className="max-h-[68vh] overflow-auto">
    <table className="w-full min-w-[1280px] table-fixed text-left text-xs">
      <thead className="sticky top-0 z-10 bg-slate-100 text-[10px] uppercase tracking-wide text-slate-600">
        <tr>{[
          ["Pedido", "w-24"], ["Cliente / teléfono", "w-44"], ["Entrega", "w-28"], ["Dirección", "w-44"],
          ["Productos", "w-56"], ["Etapa", "w-44"], ["Pago", "w-28"], ["Vendedor", "w-28"],
          ["Total / saldo", "w-32"], ["Acciones", "w-24"],
        ].map(([titulo, ancho]) => <th key={titulo} scope="col" className={`${ancho} px-3 py-2 font-bold`}>{titulo}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {pedidos.map((pedido) => {
          const items = detallesPorPedido.get(pedido.id) || [];
          const productosTexto = items.length ? items.map((item) => `${item.cantidad || 0}× ${productosPorId.get(item.producto_id || "") || "Producto"}`).join(" · ") : "Sin productos";
          const ubicacion = [pedido.direccion, pedido.zona_entrega, pedido.municipio_entrega].filter(Boolean).join(" · ") || "—";
          return <tr key={pedido.id} className="h-11 hover:bg-orange-50/40">
            <td className="whitespace-nowrap px-3 py-2 font-mono font-bold text-orange-700" title={`Creado: ${formatDate(pedido.fecha_pedido)}`}>{pedido.codigo || "Sin código"}</td>
            <td className="px-3 py-2"><div className="truncate font-bold text-slate-900" title={`${pedido.cliente || "Sin nombre"} · ${pedido.telefono || "Sin teléfono"}`}>{pedido.cliente || "Sin nombre"}<span className="ml-1 font-normal text-slate-500">· {pedido.telefono || "—"}</span></div></td>
            <td className="whitespace-nowrap px-3 py-2" title={pedido.requiere_envio ? pedido.entrega_mensajero ? "Mensajería externa" : "Nuestro equipo" : "Recoger en tienda"}>{formatDate(pedido.fecha_entrega)}</td>
            <td className="px-3 py-2"><div className="truncate text-slate-600" title={ubicacion}>{ubicacion}</div></td>
            <td className="px-3 py-2"><div className="truncate text-slate-700" title={productosTexto}>{productosTexto}</div></td>
            <td className="px-3 py-2"><div className="flex items-center gap-2 whitespace-nowrap"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset ${statusClass(pedido.estado)}`}>{etapaPipeline(pedido.estado)}</span><ProgresoPipeline estado={pedido.estado} /></div></td>
            <td className="px-3 py-2"><span className={`whitespace-nowrap font-semibold ${pedido.pago_estado === "Pagado" ? "text-emerald-700" : "text-rose-700"}`} title={pedido.forma_pago || ""}>{pedido.pago_estado || "Pendiente"}</span></td>
            <td className="truncate px-3 py-2" title={pedido.vendedor || "Sin asignar"}>{pedido.vendedor || "—"}</td>
            <td className="whitespace-nowrap px-3 py-2 text-right font-bold" title={`Saldo pendiente: ${formatMoney(pedido.saldo_pendiente)}`}>{formatMoney(pedido.total)}<span className="ml-1 font-normal text-slate-500">/ {formatMoney(pedido.saldo_pendiente)}</span></td>
            <td className="whitespace-nowrap px-3 py-2"><Link href={`/pedidos/${pedido.id}`} className="font-bold text-orange-700 underline">Ver</Link><button type="button" aria-label={`Eliminar ${pedido.codigo || "pedido"}`} title="Eliminar pedido" disabled={eliminandoId === pedido.id} onClick={() => onDelete(pedido)} className="ml-3 align-middle text-rose-700 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /></button></td>
          </tr>;
        })}
      </tbody>
    </table>
  </div>;
}

export default function ListaPedidosPage() {
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [detalles, setDetalles] = useState<Detalle[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  const [estado, setEstado] = useState("Todos");
  const [pago, setPago] = useState("Todos");
  const [vendedor, setVendedor] = useState("Todos");
  const [envio, setEnvio] = useState("Todos");
  const [tipoEntrega, setTipoEntrega] = useState("Todos");
  const [productoFiltro, setProductoFiltro] = useState("Todos");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [creadoDesde, setCreadoDesde] = useState("");
  const [creadoHasta, setCreadoHasta] = useState("");
  const [tomaDesde, setTomaDesde] = useState("");
  const [tomaHasta, setTomaHasta] = useState("");
  const [sinFechaEntrega, setSinFechaEntrega] = useState(false);
  const [vista, setVista] = useState<"tarjetas" | "tabla" | "pipeline">("tarjetas");
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");

  async function cargarPedidos() {
    setLoading(true);
    const [pedidosResult, detallesResult, productosResult] = await Promise.all([
      cargarTodasLasPaginas((inicio, fin) => supabase.from("pedidos").select("*").order("numero_pedido", { ascending: false }).range(inicio, fin)),
      cargarTodasLasPaginas((inicio, fin) => supabase.from("pedido_detalle").select("*").order("id").range(inicio, fin)),
      cargarTodasLasPaginas((inicio, fin) => supabase.from("productos").select("id, nombre").order("id").range(inicio, fin)),
    ]);

    if (pedidosResult.error || detallesResult.error || productosResult.error) {
      console.error(pedidosResult.error || detallesResult.error || productosResult.error);
      setError("No se pudieron cargar todos los pedidos. Intenta actualizar la lista.");
    } else {
      setError("");
    }
    setPedidos((pedidosResult.data || []) as Pedido[]);
    setDetalles((detallesResult.data || []) as Detalle[]);
    setProductos((productosResult.data || []) as Producto[]);
    setLoading(false);
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => void cargarPedidos(), 0);
    return () => window.clearTimeout(timeout);
  }, []);

  const productosPorId = useMemo(() => new Map(productos.map((producto) => [producto.id, producto.nombre || "Producto"])), [productos]);
  const detallesPorPedido = useMemo(() => {
    const agrupados = new Map<string, Detalle[]>();
    detalles.forEach((detalle) => agrupados.set(detalle.pedido_id, [...(agrupados.get(detalle.pedido_id) || []), detalle]));
    return agrupados;
  }, [detalles]);
  const productosEnPedidos = useMemo(() => {
    const ids = new Set(detalles.map((detalle) => detalle.producto_id).filter((id): id is string => Boolean(id)));
    return productos.filter((producto) => ids.has(producto.id)).sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es"));
  }, [detalles, productos]);

  const vendedores = useMemo(
    () => [...new Set(pedidos.map((pedido) => pedido.vendedor?.trim()).filter((nombre): nombre is string => Boolean(nombre)))].sort(),
    [pedidos],
  );

  const pedidosFiltrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return pedidos.filter((pedido) => {
      const items = detallesPorPedido.get(pedido.id) || [];
      const coincideTexto = !texto || [pedido.codigo, pedido.cliente, pedido.telefono, pedido.direccion, pedido.departamento_entrega, pedido.municipio_entrega, pedido.zona_entrega]
        .some((valor) => valor?.toLowerCase().includes(texto)) || items.some((item) => productosPorId.get(item.producto_id || "")?.toLowerCase().includes(texto));
      const coincideProducto = productoFiltro === "Todos" || items.some((item) => item.producto_id === productoFiltro);
      const coincideEstado = estado === "Todos" || etapaPipeline(pedido.estado) === estado;
      const coincidePago = pago === "Todos" || pedido.pago_estado === pago;
      const coincideVendedor = vendedor === "Todos" || (vendedor === "__sin_asignar__" ? !pedido.vendedor?.trim() : pedido.vendedor?.trim() === vendedor);
      const coincideEnvio = envio === "Todos" || (envio === "Con envío" ? pedido.requiere_envio : !pedido.requiere_envio);
      const coincideTipoEntrega = tipoEntrega === "Todos" || (tipoEntrega === "Mensajería externa" ? pedido.requiere_envio && pedido.entrega_mensajero : tipoEntrega === "Nuestro equipo" ? pedido.requiere_envio && !pedido.entrega_mensajero : !pedido.requiere_envio);
      const fecha = pedido.fecha_entrega?.slice(0, 10) || "";
      const coincideFecha = sinFechaEntrega ? !fecha : (!desde || fecha >= desde) && (!hasta || fecha <= hasta);
      const fechaCreacion = pedido.fecha_creacion?.slice(0, 10) || "";
      const coincideCreacion = (!creadoDesde || fechaCreacion >= creadoDesde) && (!creadoHasta || fechaCreacion <= creadoHasta);
      const fechaToma = pedido.fecha_pedido?.slice(0, 10) || "";
      const coincideToma = (!tomaDesde || fechaToma >= tomaDesde) && (!tomaHasta || fechaToma <= tomaHasta);
      return coincideTexto && coincideProducto && coincideEstado && coincidePago && coincideVendedor && coincideEnvio && coincideTipoEntrega && coincideFecha && coincideCreacion && coincideToma;
    });
  }, [pedidos, detallesPorPedido, productosPorId, busqueda, productoFiltro, estado, pago, vendedor, envio, tipoEntrega, desde, hasta, creadoDesde, creadoHasta, tomaDesde, tomaHasta, sinFechaEntrega]);
  const pedidosPipeline = useMemo(() => [...pedidosFiltrados].sort((a, b) =>
    (a.fecha_entrega || "9999-12-31").localeCompare(b.fecha_entrega || "9999-12-31") || (a.codigo || "").localeCompare(b.codigo || "")), [pedidosFiltrados]);

  const resumen = useMemo(() => {
    const pedidosValidos = pedidosFiltrados.filter((pedido) => !esAnulado(pedido.estado));
    const total = pedidosValidos.reduce((acumulado, pedido) => acumulado + Number(pedido.total || 0), 0);
    return {
      total,
      pendientes: pedidosValidos.filter((pedido) => (pedido.estado || "").trim().toLowerCase() !== "entregado").length,
      porCobrar: pedidosValidos.reduce((acumulado, pedido) => acumulado + Math.max(0, Number(pedido.saldo_pendiente ?? (pedido.pago_estado === "Pagado" ? 0 : pedido.total || 0))), 0),
      entregas: pedidosValidos.filter((pedido) => pedido.requiere_envio).length,
      mensajeria: pedidosValidos.filter((pedido) => pedido.requiere_envio && pedido.entrega_mensajero).length,
      envioMensajeria: pedidosValidos.filter((pedido) => pedido.requiere_envio && pedido.entrega_mensajero).reduce((acumulado, pedido) => acumulado + Number(pedido.costo_envio || 0), 0),
      costoCortesias: pedidosValidos.reduce((acumulado, pedido) => acumulado + (detallesPorPedido.get(pedido.id) || []).filter((detalle) => detalle.es_cortesia).reduce((costo, detalle) => costo + Number(detalle.costo || 0) * Number(detalle.cantidad || 0), 0), 0),
    };
  }, [pedidosFiltrados, detallesPorPedido]);

  const hayFiltros = Boolean(busqueda || productoFiltro !== "Todos" || estado !== "Todos" || pago !== "Todos" || vendedor !== "Todos" || envio !== "Todos" || tipoEntrega !== "Todos" || desde || hasta || creadoDesde || creadoHasta || tomaDesde || tomaHasta || sinFechaEntrega);
  const limpiarFiltros = () => { setBusqueda(""); setProductoFiltro("Todos"); setEstado("Todos"); setPago("Todos"); setVendedor("Todos"); setEnvio("Todos"); setTipoEntrega("Todos"); setDesde(""); setHasta(""); setCreadoDesde(""); setCreadoHasta(""); setTomaDesde(""); setTomaHasta(""); setSinFechaEntrega(false); };
  const filtrarToma = (inicio: string, fin: string) => {
    setTomaDesde(inicio); setTomaHasta(fin);
    setCreadoDesde(""); setCreadoHasta("");
    setDesde(""); setHasta(""); setSinFechaEntrega(false);
  };
  const filtrarPeriodo = (dias: number) => {
    const hoy = new Date(`${fechaHoyGuatemala()}T12:00:00Z`);
    const inicio = new Date(hoy);
    inicio.setUTCDate(hoy.getUTCDate() - dias);
    filtrarToma(inicio.toISOString().slice(0, 10), hoy.toISOString().slice(0, 10));
  };
  const filtrarMesActual = () => {
    const [anio, mes] = fechaHoyGuatemala().split("-").map(Number);
    filtrarToma(`${anio}-${String(mes).padStart(2, "0")}-01`, `${anio}-${String(mes).padStart(2, "0")}-${String(new Date(anio, mes, 0).getDate()).padStart(2, "0")}`);
  };
  const filtrarMesAnterior = () => {
    const [anio, mes] = fechaHoyGuatemala().split("-").map(Number);
    const anterior = new Date(Date.UTC(anio, mes - 2, 1));
    const anioAnterior = anterior.getUTCFullYear(); const mesAnterior = anterior.getUTCMonth() + 1;
    filtrarToma(`${anioAnterior}-${String(mesAnterior).padStart(2, "0")}-01`, `${anioAnterior}-${String(mesAnterior).padStart(2, "0")}-${String(new Date(Date.UTC(anioAnterior, mesAnterior, 0)).getUTCDate()).padStart(2, "0")}`);
  };

  function descargarPedidos() {
    const filas = pedidosFiltrados.map((pedido) => ({
      "Pedido": pedido.codigo || "",
      "Cliente": pedido.cliente || "",
      "Teléfono": pedido.telefono || "",
      "Fecha pedido": pedido.fecha_pedido?.slice(0, 10) || "",
      "Fecha de creación": pedido.fecha_creacion?.slice(0, 10) || "",
      "Fecha entrega": pedido.fecha_entrega?.slice(0, 10) || "",
      "Estado pedido": pedido.estado || "",
      "Estado pago": pedido.pago_estado || "",
      "Medio de pago": pedido.forma_pago || "",
      "Tipo de entrega": !pedido.requiere_envio ? "Recoger en tienda" : pedido.entrega_mensajero ? "Mensajería externa" : "Nuestro equipo",
      "Dirección": pedido.direccion || "",
      "Departamento": pedido.departamento_entrega || "",
      "Municipio": pedido.municipio_entrega || "",
      "Zona": pedido.zona_entrega || "",
      "Vendedor": pedido.vendedor || "",
      "Productos": (detallesPorPedido.get(pedido.id) || []).map((item) => `${item.cantidad || 0} × ${productosPorId.get(item.producto_id || "") || "Producto eliminado"}${item.es_cortesia ? " (cortesía)" : ""}`).join("; "),
      "Descuento (Q)": Number(pedido.descuento || 0),
      "Envío cobrado (Q)": Number(pedido.costo_envio || 0),
      "Total (Q)": Number(pedido.total || 0),
      "Saldo pendiente (Q)": Number(pedido.saldo_pendiente || 0),
    }));
    const ids = new Set(pedidosFiltrados.map((pedido) => pedido.id));
    const porId = new Map(pedidosFiltrados.map((pedido) => [pedido.id, pedido]));
    const articulos = detalles.filter((detalle) => ids.has(detalle.pedido_id)).map((detalle) => {
      const pedido = porId.get(detalle.pedido_id);
      const cantidad = Number(detalle.cantidad || 0);
      const precio = Number(detalle.precio || 0);
      return {
        "Pedido": pedido?.codigo || "",
        "Cliente": pedido?.cliente || "",
        "Fecha entrega": pedido?.fecha_entrega?.slice(0, 10) || "",
        "Estado pedido": pedido?.estado || "",
        "Producto": productosPorId.get(detalle.producto_id || "") || "Producto eliminado",
        "Cantidad": cantidad,
        "Precio unitario (Q)": precio,
        "Subtotal (Q)": cantidad * precio,
        "Cortesía": Boolean(detalle.es_cortesia),
      };
    });
    exportarExcel("pedidos-la-cocina-de-isa", [{ nombre: "Pedidos", filas }, { nombre: "Artículos", filas: articulos }]);
  }

  async function eliminarPedido(pedido: Pedido) {
    const codigo = pedido.codigo || "";
    if (!codigo) { setError("Este pedido no tiene código; no se puede confirmar su eliminación."); return; }
    const confirmacion = window.prompt(`Para eliminar ${codigo} de ${pedido.cliente || "este cliente"}, escribe exactamente ${codigo}. Solo se permiten pedidos sin pagos, facturas, producción ni otros movimientos vinculados.`);
    if (confirmacion === null) return;
    if (confirmacion.trim() !== codigo) { setError("El código de confirmación no coincide. No se eliminó el pedido."); return; }
    if (!window.confirm(`¿Eliminar ${codigo}? Desaparecerá de los módulos y quedará una copia privada para recuperación administrativa.`)) return;
    setEliminandoId(pedido.id); setError(""); setMensaje("");
    const { error: eliminacionError } = await supabase.rpc("eliminar_pedido_erroneo_seguro", { p_pedido_id: pedido.id, p_codigo_confirmacion: codigo });
    setEliminandoId(null);
    if (eliminacionError) { setError(eliminacionError.message); return; }
    await cargarPedidos();
    setMensaje(`${codigo} fue eliminado de los pedidos visibles. Se guardó una copia privada para recuperación.`);
  }

  return (
    <main className="min-h-screen min-w-0 bg-[#f7f7f8] px-4 py-6 sm:px-5 lg:px-6 lg:py-9">
      <div className="w-full min-w-0 space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-orange-600">Operación comercial</p>
            <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Pedidos</h1>
            <p className="mt-1 text-sm text-slate-500">Controla ventas, entregas, pagos y producción desde una sola vista.</p>
          </div>
          <div className="flex flex-wrap gap-2">
          <button type="button" onClick={descargarPedidos} disabled={loading || Boolean(error)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-800 disabled:opacity-50"><Download className="h-4 w-4" /> Descargar Excel</button>
          <Link href="/pedidos" className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-slate-900/15 transition hover:bg-orange-600">
            <Plus className="h-4 w-4" /> Nuevo pedido
          </Link>
          </div>
        </header>

        {(error || mensaje) && <p role={error ? "alert" : "status"} className={`rounded-xl border p-4 text-sm font-semibold ${error ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>{error || mensaje}</p>}

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          {[
            ["Pedidos visibles", `${pedidosFiltrados.length}`, PackageCheck, "text-slate-900 bg-white"],
            ["Total de pedidos filtrados · no cobrado", formatMoney(resumen.total), CircleDollarSign, "text-emerald-700 bg-emerald-50"],
            ["Pendientes de gestión", `${resumen.pendientes}`, ChefHat, "text-amber-700 bg-amber-50"],
            ["Pendiente de cobro", formatMoney(resumen.porCobrar), Truck, "text-sky-700 bg-sky-50"],
            ["Por mensajería", `${resumen.mensajeria}`, Truck, "text-violet-700 bg-violet-50"],
            ["Invertido en cortesías", formatMoney(resumen.costoCortesias), PackageCheck, "text-orange-700 bg-orange-50"],
          ].map(([label, value, Icon, tone]) => {
            const CardIcon = Icon as typeof PackageCheck;
            return <div key={label as string} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold text-slate-500">{label as string}</p><p className="mt-2 text-2xl font-black tracking-tight text-slate-950">{value as string}</p></div><div className={`rounded-xl p-2.5 ${tone as string}`}><CardIcon className="h-5 w-5" /></div></div></div>;
          })}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2"><div className="rounded-lg bg-orange-50 p-2 text-orange-600"><SlidersHorizontal className="h-4 w-4" /></div><div><h2 className="text-sm font-bold text-slate-900">Filtros inteligentes</h2><p className="text-xs text-slate-500">Los accesos rápidos usan la fecha de toma del pedido. Los rangos manuales se pueden combinar.</p></div></div>
            <div className="flex flex-wrap gap-2">
              <span className="self-center text-xs font-bold text-slate-500">Toma del pedido:</span>
              <button onClick={() => filtrarPeriodo(0)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-orange-300 hover:text-orange-700">Hoy</button>
              <button onClick={() => filtrarPeriodo(6)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-orange-300 hover:text-orange-700">7 días</button>
              <button onClick={() => filtrarPeriodo(29)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-orange-300 hover:text-orange-700">30 días</button>
              <button onClick={filtrarMesActual} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-orange-300 hover:text-orange-700">Este mes</button>
              <button onClick={filtrarMesAnterior} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-orange-300 hover:text-orange-700">Mes anterior</button>
              <button onClick={() => { setSinFechaEntrega((actual) => !actual); setDesde(""); setHasta(""); }} aria-pressed={sinFechaEntrega} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${sinFechaEntrega ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-600 hover:border-orange-300 hover:text-orange-700"}`}>Sin fecha de entrega</button>
              {hayFiltros && <button onClick={limpiarFiltros} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200"><X className="h-3.5 w-3.5" /> Limpiar</button>}
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="relative xl:col-span-2"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" /><input value={busqueda} onChange={(event) => setBusqueda(event.target.value)} placeholder="Buscar cliente, código, teléfono, dirección o producto" aria-label="Buscar pedidos, clientes o productos" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:bg-white focus:ring-4 focus:ring-orange-100" /></label>
            <select value={estado} onChange={(event) => setEstado(event.target.value)} aria-label="Filtrar etapa del pedido" className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-orange-400"><option>Todos</option>{ETAPAS_PIPELINE.map((item) => <option key={item}>{item}</option>)}</select>
            <select value={pago} onChange={(event) => setPago(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-orange-400"><option>Todos</option>{PAGOS.map((item) => <option key={item}>{item}</option>)}</select>
            <select value={vendedor} onChange={(event) => setVendedor(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-orange-400"><option value="Todos">Todos los vendedores</option><option value="__sin_asignar__">Sin asignar</option>{vendedores.map((item) => <option key={item}>{item}</option>)}</select>
            <select value={envio} onChange={(event) => setEnvio(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-orange-400"><option>Todos los envíos</option><option>Con envío</option><option>Sin envío</option></select>
            <select value={tipoEntrega} onChange={(event) => setTipoEntrega(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-orange-400"><option value="Todos">Todas las entregas</option><option>Mensajería externa</option><option>Nuestro equipo</option><option>Recoger en tienda</option></select>
            <select value={productoFiltro} onChange={(event) => setProductoFiltro(event.target.value)} aria-label="Filtrar por producto" className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-orange-400"><option value="Todos">Todos los productos</option>{productosEnPedidos.map((producto) => <option key={producto.id} value={producto.id}>{producto.nombre || "Producto sin nombre"}</option>)}</select>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <label className="text-xs font-bold text-slate-600">Toma del pedido · desde<input type="date" value={tomaDesde} onChange={(event) => setTomaDesde(event.target.value)} aria-label="Toma del pedido desde" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-orange-400" /></label>
            <label className="text-xs font-bold text-slate-600">Toma del pedido · hasta<input type="date" value={tomaHasta} onChange={(event) => setTomaHasta(event.target.value)} aria-label="Toma del pedido hasta" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-orange-400" /></label>
            <label className="text-xs font-bold text-slate-600">Creación · desde<input type="date" value={creadoDesde} onChange={(event) => setCreadoDesde(event.target.value)} aria-label="Creación desde" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-orange-400" /></label>
            <label className="text-xs font-bold text-slate-600">Creación · hasta<input type="date" value={creadoHasta} onChange={(event) => setCreadoHasta(event.target.value)} aria-label="Creación hasta" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-orange-400" /></label>
            <label className="text-xs font-bold text-slate-600">Entrega · desde<input type="date" value={desde} onChange={(event) => { setDesde(event.target.value); setSinFechaEntrega(false); }} aria-label="Entrega desde" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-orange-400" /></label>
            <label className="text-xs font-bold text-slate-600">Entrega · hasta<input type="date" value={hasta} onChange={(event) => { setHasta(event.target.value); setSinFechaEntrega(false); }} aria-label="Entrega hasta" className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none focus:border-orange-400" /></label>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div><h2 className="font-bold text-slate-900">Resultados</h2><p className="text-xs text-slate-500">{pedidosFiltrados.length} pedido{pedidosFiltrados.length === 1 ? "" : "s"} encontrado{pedidosFiltrados.length === 1 ? "" : "s"}</p></div>
            <div className="flex items-center gap-2">
              <div className="flex rounded-lg border border-slate-200 p-1" role="tablist" aria-label="Vista de pedidos">
                <button type="button" role="tab" aria-selected={vista === "tarjetas"} onClick={() => setVista("tarjetas")} className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-bold ${vista === "tarjetas" ? "bg-slate-950 text-white" : "text-slate-600"}`}><LayoutGrid className="h-3.5 w-3.5" /> Tarjetas</button>
                <button type="button" role="tab" aria-selected={vista === "pipeline"} onClick={() => setVista("pipeline")} className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-bold ${vista === "pipeline" ? "bg-slate-950 text-white" : "text-slate-600"}`}><PackageCheck className="h-3.5 w-3.5" /> Pipeline</button>
                <button type="button" role="tab" aria-selected={vista === "tabla"} onClick={() => setVista("tabla")} className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-bold ${vista === "tabla" ? "bg-slate-950 text-white" : "text-slate-600"}`}><List className="h-3.5 w-3.5" /> Tabla</button>
              </div>
              <button onClick={() => void cargarPedidos()} disabled={loading} className="inline-flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-orange-600 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Actualizar</button>
            </div>
          </div>
          {loading ? <div className="p-12 text-center text-sm text-slate-500">Cargando pedidos…</div> : pedidosFiltrados.length === 0 ? <div className="p-12 text-center"><PackageCheck className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 font-semibold text-slate-700">No encontramos pedidos con estos filtros.</p><button onClick={limpiarFiltros} className="mt-3 text-sm font-bold text-orange-600">Limpiar filtros</button></div> : vista === "pipeline" ? <PipelineBoard pedidos={pedidosPipeline} detallesPorPedido={detallesPorPedido} productosPorId={productosPorId} /> : vista === "tabla" ? <CompactOrdersTable pedidos={pedidosFiltrados} detallesPorPedido={detallesPorPedido} productosPorId={productosPorId} eliminandoId={eliminandoId} onDelete={(pedido) => void eliminarPedido(pedido)} /> : <div className="max-h-[68vh] divide-y divide-slate-100 overflow-y-auto">{pedidosFiltrados.map((pedido) => {
            const items = detallesPorPedido.get(pedido.id) || [];
            const ubicacion = [pedido.departamento_entrega, pedido.municipio_entrega, pedido.zona_entrega].filter(Boolean).join(" · "); const etiquetaEntrega = pedido.requiere_envio ? (pedido.entrega_mensajero ? "Mensajería externa" : "Entrega por nuestro equipo") : "Recoger en tienda"; return <article key={pedido.id} className="group grid gap-4 px-5 py-5 transition hover:bg-orange-50/30 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] lg:items-center"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-[11px] font-bold text-slate-600">{pedido.codigo || "SIN CÓDIGO"}</span><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${statusClass(pedido.estado)}`}>{pedido.estado || "Sin estado"}</span>{pedido.pago_estado === "Pagado" ? <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-inset ring-emerald-200">Pagado</span> : <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 ring-inset ring-rose-200">Pendiente de pago</span>}</div><div className="mt-3 flex items-start gap-3"><div className="rounded-xl bg-orange-100 p-2 text-orange-700"><UserRound className="h-4 w-4" /></div><div className="min-w-0"><h3 className="truncate text-base font-black text-slate-950">{pedido.cliente || "Cliente sin nombre"}</h3><p className="mt-0.5 text-sm text-slate-500">{pedido.telefono || "Sin teléfono"}</p>{pedido.direccion && <p className="mt-1 flex items-center gap-1 truncate text-xs text-slate-500"><MapPin className="h-3.5 w-3.5 text-orange-500" />{pedido.direccion}</p>}{ubicacion && <p className="mt-1 truncate pl-5 text-xs font-semibold text-orange-700">{ubicacion}</p>}</div></div></div><div className="grid grid-cols-2 gap-x-5 gap-y-3 border-y border-slate-100 py-3 text-sm lg:border-y-0 lg:py-0"><div><p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Entrega</p><p className="mt-1 font-semibold text-slate-700">{formatDate(pedido.fecha_entrega)}</p></div><div><p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Vendedor</p><p className="mt-1 font-semibold text-slate-700">{pedido.vendedor || "Sin asignar"}</p></div><div className="col-span-2"><p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Tipo de entrega</p><p className="mt-1 text-sm font-semibold text-violet-700">{etiquetaEntrega}</p></div><div className="col-span-2"><p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Productos</p><p className="mt-1 truncate text-sm text-slate-600">{items.length ? items.map((item) => `${item.cantidad || 0}× ${productosPorId.get(item.producto_id || "") || "Producto"}`).join(" · ") : "Sin productos registrados"}</p></div></div><div className="flex items-center justify-between gap-4 lg:flex-col lg:items-end"><div className="text-right"><p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Total</p><p className="mt-1 text-xl font-black text-emerald-600">{formatMoney(pedido.total)}</p><p className="mt-1 text-xs text-slate-500">{etiquetaEntrega}</p></div><div className="flex flex-wrap gap-2"><Link href={`/pedidos/${pedido.id}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition group-hover:border-orange-300 group-hover:text-orange-700">Ver pedido <ChevronRight className="h-3.5 w-3.5" /></Link><button type="button" disabled={eliminandoId === pedido.id} onClick={() => void eliminarPedido(pedido)} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" /> Eliminar</button></div></div></article>;
          })}</div>}
        </section>
      </div>
    </main>
  );
}
