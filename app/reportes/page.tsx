"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, Boxes, CircleDollarSign, Download, FileCheck2, ReceiptText, RefreshCw, TrendingUp, Truck, UsersRound } from "lucide-react";
import * as XLSX from "xlsx";

import { moneda } from "@/lib/crm";
import { supabase } from "@/lib/supabase";
import { cargarTodasLasPaginas } from "@/lib/cargar-paginas";
import TendenciasReportes from "./tendencias";
import FlujoCajaReportes from "./flujo-caja";
import ProductosReportes from "./productos";
import RentabilidadReportes from "./rentabilidad";
import { rangoMesAnteriorGuatemala } from "@/lib/rangos-fecha";
import { calcularCostoIngredientesProducto } from "@/lib/costo-ingredientes-producto";
import { resumirMovimientosCaja, type MovimientoCajaResumen } from "@/lib/resumen-movimientos-caja";

type Pedido = { id: string; codigo: string | null; cliente: string | null; telefono: string | null; fecha_entrega: string | null; fecha_pago_completo: string | null; pago_estado: string | null; forma_pago: string | null; total: number | string | null; saldo_pendiente: number | string | null; estado: string | null; vendedor: string | null; canal_origen: string | null; cliente_id: string | null; fecha_creacion: string; fecha_pedido: string | null; requiere_envio: boolean | null; entrega_mensajero: boolean | null; costo_envio: number | string | null; envio_gratis: boolean | null; costo_envio_real: number | string | null; descuento: number | string | null };
type Pago = { pedido_id: string | null; monto: number | string | null; fecha: string | null; metodo: string | null };
type Cliente = { id: string; nombre: string; created_at: string };
type ProductoDetalle = { pedido_id: string; producto_id: string | null; cantidad: number | string | null; precio: number | string | null; costo: number | string | null; desglose_costo: Record<string, number | string> | null; es_cortesia: boolean | null; productos: { nombre: string | null; categoria: string | null } | null };
type Receta = { producto_id: string | null; rendimiento: number | string | null; iva_pct: number | string | null; comision_canal_pct: number | string | null; receta_ingredientes: { cantidad: number | string | null; ingredientes: { costo_referencia: number | string | null } | null }[] };
type ProductoCosto = { id: string; tipo_producto: string | null; combo_iva_pct: number | string | null; combo_comision_pct: number | string | null };
type ComponenteCosto = { combo_id: string; producto_id: string; cantidad: number | string | null };
type InsumoCosto = { combo_id: string; ingrediente_id: string; cantidad: number | string | null };
type Ingrediente = { id: string; nombre: string; stock_actual: number | string | null; costo_referencia: number | string | null; unidad_base: string };
type Factura = { estado: string | null; total: number | string | null; emitida_at: string | null; created_at: string };

const numero = (valor: number | string | null | undefined) => Number(valor || 0);
const fechaLocal = (valor: string | null | undefined) => valor ? valor.slice(0, 10) : "";
const fechaDeCalendario = (valor: Date) => `${valor.getFullYear()}-${String(valor.getMonth() + 1).padStart(2, "0")}-${String(valor.getDate()).padStart(2, "0")}`;
const esFacturaEmitida = (estado: string | null) => /emitida|facturada|certificada/i.test(estado || "");
const esAnulado = (estado: string | null) => /cancelado|anulado/i.test(estado || "");
const enRango = (valor: string | null | undefined, desde: string, hasta: string) => {
  const fecha = fechaLocal(valor);
  return Boolean(fecha) && (!desde || fecha >= desde) && (!hasta || fecha <= hasta);
};
const diasDesde = (valor: string | null | undefined) => {
  const fecha = fechaLocal(valor);
  if (!fecha) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(`${fecha}T12:00:00`).getTime()) / 86_400_000));
};

export default function ReportesPage() {
  const [vista, setVista] = useState<"resumen" | "productos" | "rentabilidad" | "tendencias" | "flujo">("resumen");
  const [pedidos, setPedidos] = useState<Pedido[]>([]); const [pagos, setPagos] = useState<Pago[]>([]); const [clientes, setClientes] = useState<Cliente[]>([]);
  const [detalles, setDetalles] = useState<ProductoDetalle[]>([]); const [ingredientes, setIngredientes] = useState<Ingrediente[]>([]); const [facturas, setFacturas] = useState<Factura[]>([]);
  const [recetas, setRecetas] = useState<Receta[]>([]);
  const [productosCosto, setProductosCosto] = useState<ProductoCosto[]>([]);
  const [componentesCosto, setComponentesCosto] = useState<ComponenteCosto[]>([]);
  const [insumosCosto, setInsumosCosto] = useState<InsumoCosto[]>([]);
  const [movimientosCaja, setMovimientosCaja] = useState<MovimientoCajaResumen[] | null>(null);
  const [desde, setDesde] = useState(""); const [hasta, setHasta] = useState(""); const [entregaDesde, setEntregaDesde] = useState(""); const [entregaHasta, setEntregaHasta] = useState(""); const [canal, setCanal] = useState("Todos"); const [estado, setEstado] = useState("Todos"); const [tipoEntrega, setTipoEntrega] = useState("Todos");
  const [periodoRapido, setPeriodoRapido] = useState<"Hoy" | "7 días" | "Este mes" | "Mes anterior" | null>(null);
  const [cargando, setCargando] = useState(true); const [error, setError] = useState("");

  const aplicarPeriodo = (periodo: "Hoy" | "7 días" | "Este mes" | "Mes anterior") => {
    if (periodo === "Mes anterior") {
      const rango = rangoMesAnteriorGuatemala();
      setDesde(rango.desde); setHasta(rango.hasta); setPeriodoRapido(periodo); return;
    }
    const hoy = new Date();
    const inicio = periodo === "Hoy"
      ? hoy
      : periodo === "7 días"
        ? new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 6)
        : new Date(hoy.getFullYear(), hoy.getMonth(), 1);
    setDesde(fechaDeCalendario(inicio));
    setHasta(fechaDeCalendario(hoy));
    setPeriodoRapido(periodo);
  };

  const cargar = useCallback(async () => {
    setCargando(true); setError("");
    const [pedidosRes, pagosRes, clientesRes, detallesRes, ingredientesRes, facturasRes, recetasRes, productosCostoRes, componentesRes, insumosRes, movimientosRes] = await Promise.all([
      cargarTodasLasPaginas((inicio, fin) => supabase.from("pedidos").select("id,codigo,cliente,telefono,fecha_entrega,fecha_pago_completo,pago_estado,forma_pago,total,saldo_pendiente,estado,vendedor,canal_origen,cliente_id,fecha_creacion,fecha_pedido,requiere_envio,entrega_mensajero,costo_envio,envio_gratis,costo_envio_real,descuento").order("fecha_creacion", { ascending: false }).order("id").range(inicio, fin)),
      cargarTodasLasPaginas((inicio, fin) => supabase.from("pagos").select("pedido_id,monto,fecha,metodo").order("fecha", { ascending: false }).order("id").range(inicio, fin)),
      cargarTodasLasPaginas((inicio, fin) => supabase.from("clientes").select("id,nombre,created_at").order("created_at", { ascending: false }).order("id").range(inicio, fin)),
      cargarTodasLasPaginas((inicio, fin) => supabase.from("pedido_detalle").select("pedido_id,producto_id,cantidad,precio,costo,desglose_costo,es_cortesia,productos(nombre,categoria)").order("id").range(inicio, fin)),
      supabase.from("ingredientes").select("id,nombre,stock_actual,costo_referencia,unidad_base").eq("activo", true).order("nombre"),
      supabase.from("facturas").select("estado,total,emitida_at,created_at").order("created_at", { ascending: false }).limit(2000),
      supabase.from("recetas_estandar").select("producto_id,rendimiento,iva_pct,comision_canal_pct,receta_ingredientes(cantidad,ingredientes(costo_referencia))").eq("activa", true),
      cargarTodasLasPaginas((inicio, fin) => supabase.from("productos").select("id,tipo_producto,combo_iva_pct,combo_comision_pct").order("id").range(inicio, fin)),
      cargarTodasLasPaginas((inicio, fin) => supabase.from("combo_componentes").select("combo_id,producto_id,cantidad").order("id").range(inicio, fin)),
      cargarTodasLasPaginas((inicio, fin) => supabase.from("combo_ingredientes").select("combo_id,ingrediente_id,cantidad").order("id").range(inicio, fin)),
      cargarTodasLasPaginas((inicio, fin) => supabase.from("movimientos_caja").select("tipo,monto,fecha").order("fecha", { ascending: false }).order("id").range(inicio, fin)),
    ]);
    const problema = pedidosRes.error || pagosRes.error || clientesRes.error || detallesRes.error || ingredientesRes.error || facturasRes.error || recetasRes.error || productosCostoRes.error || componentesRes.error || insumosRes.error || movimientosRes.error;
    if (problema) setError(`No se pudieron cargar todos los reportes: ${problema.message}`);
    setPedidos((pedidosRes.data || []) as Pedido[]); setPagos((pagosRes.data || []) as Pago[]); setClientes((clientesRes.data || []) as Cliente[]);
    setDetalles((detallesRes.data || []) as unknown as ProductoDetalle[]); setIngredientes((ingredientesRes.data || []) as Ingrediente[]); setFacturas((facturasRes.data || []) as Factura[]); setRecetas((recetasRes.data || []) as unknown as Receta[]); setCargando(false);
    setProductosCosto((productosCostoRes.data || []) as ProductoCosto[]); setComponentesCosto((componentesRes.data || []) as ComponenteCosto[]); setInsumosCosto((insumosRes.data || []) as InsumoCosto[]);
    setMovimientosCaja(movimientosRes.error ? null : (movimientosRes.data || []) as MovimientoCajaResumen[]);
  }, []);

  useEffect(() => { const temporizador = window.setTimeout(() => void cargar(), 0); return () => window.clearTimeout(temporizador); }, [cargar]);

  const pedidosValidos = useMemo(() => pedidos.filter((pedido) => !esAnulado(pedido.estado)), [pedidos]);
  const pedidosPorEntrega = useMemo(() => pedidosValidos.filter((pedido) => (!entregaDesde && !entregaHasta) || enRango(pedido.fecha_entrega, entregaDesde, entregaHasta)), [pedidosValidos, entregaDesde, entregaHasta]);
  const canales = useMemo(() => Array.from(new Set(pedidosValidos.map((pedido) => pedido.canal_origen || "Manual"))).sort(), [pedidosValidos]);
  const estados = useMemo(() => Array.from(new Set(pedidosValidos.map((pedido) => pedido.estado || "Sin estado"))).sort(), [pedidosValidos]);
  const pedidosFiltrados = useMemo(() => pedidosPorEntrega.filter((pedido) => { const coincideEntrega = tipoEntrega === "Todos" || (tipoEntrega === "Mensajería externa" ? pedido.requiere_envio && pedido.entrega_mensajero : tipoEntrega === "Nuestro equipo" ? pedido.requiere_envio && !pedido.entrega_mensajero : !pedido.requiere_envio); return enRango(pedido.fecha_pedido || pedido.fecha_creacion, desde, hasta) && (canal === "Todos" || (pedido.canal_origen || "Manual") === canal) && (estado === "Todos" || (pedido.estado || "Sin estado") === estado) && coincideEntrega; }), [pedidosPorEntrega, desde, hasta, canal, estado, tipoEntrega]);
  const idsPedidos = useMemo(() => new Set(pedidosFiltrados.map((pedido) => pedido.id)), [pedidosFiltrados]);
  const detallesFiltrados = useMemo(() => detalles.filter((detalle) => idsPedidos.has(detalle.pedido_id)), [detalles, idsPedidos]);
  const totalVendido = pedidosFiltrados.reduce((suma, pedido) => suma + numero(pedido.total), 0);
  const saldoPendiente = pedidosFiltrados.reduce((suma, pedido) => suma + numero(pedido.saldo_pendiente), 0);
  const cobrado = pagos.filter((pago) => Boolean(pago.pedido_id) && idsPedidos.has(pago.pedido_id as string) && enRango(pago.fecha, desde, hasta)).reduce((suma, pago) => suma + numero(pago.monto), 0);
  const resumenCaja = movimientosCaja == null ? null : resumirMovimientosCaja(movimientosCaja, desde, hasta);
  const clientesConCompra = new Set(pedidosFiltrados.map((pedido) => pedido.cliente_id).filter(Boolean)).size;
  const ventasProductos = detallesFiltrados.reduce((suma, detalle) => suma + numero(detalle.cantidad) * numero(detalle.precio), 0);
  const lineasSinCostoHistorico = detallesFiltrados.filter((detalle) => numero(detalle.precio) > 0 && (detalle.costo == null || numero(detalle.costo) <= 0)).length;
  const costoHistorico = detallesFiltrados.reduce((suma, detalle) => suma + numero(detalle.cantidad) * numero(detalle.costo), 0);
  const cortesias = detallesFiltrados.filter((detalle) => detalle.es_cortesia);
  const costoCortesias = cortesias.reduce((suma, detalle) => suma + numero(detalle.cantidad) * numero(detalle.costo), 0);
  const unidadesCortesia = cortesias.reduce((suma, detalle) => suma + numero(detalle.cantidad), 0);
  const pedidosConCortesia = new Set(cortesias.map((detalle) => detalle.pedido_id)).size;
  const totalDescuentos = pedidosFiltrados.reduce((suma, pedido) => suma + numero(pedido.descuento), 0);
  const enviosGratis = pedidosFiltrados.filter((pedido) => pedido.requiere_envio && pedido.envio_gratis);
  const costoEnviosGratis = enviosGratis.reduce((suma, pedido) => suma + numero(pedido.costo_envio_real), 0);
  const enviosGratisSinCosto = enviosGratis.filter((pedido) => pedido.costo_envio_real === null).length;
  const margenBruto = lineasSinCostoHistorico ? null : ventasProductos - costoHistorico;
  const margenesConReceta = useMemo(() => {
    const recetasPorProducto = new Map(recetas.filter((receta) => receta.producto_id).map((receta) => [receta.producto_id, receta]));
    const productosPorId = new Map(productosCosto.map((producto) => [producto.id, producto]));
    return detallesFiltrados.reduce((totales, detalle) => {
      const receta = recetasPorProducto.get(detalle.producto_id);
      const producto = productosPorId.get(detalle.producto_id || "");
      if (!producto) return totales;
      const esCombo = producto.tipo_producto === "combo";
      const esReventa = producto.tipo_producto === "reventa";
      if (!esCombo && !esReventa && !receta) return totales;
      const cantidad = numero(detalle.cantidad);
      const iva = esCombo || esReventa ? producto.combo_iva_pct : receta?.iva_pct;
      const comisionPct = esCombo || esReventa ? producto.combo_comision_pct : receta?.comision_canal_pct;
      if (iva == null || comisionPct == null || !Number.isFinite(Number(iva)) || Number(iva) < 0 || !Number.isFinite(Number(comisionPct)) || Number(comisionPct) < 0) return totales;
      const ventaSinIva = cantidad * numero(detalle.precio) / (1 + numero(iva));
      const comision = ventaSinIva * numero(comisionPct);
      if (detalle.costo != null && (numero(detalle.precio) <= 0 || numero(detalle.costo) > 0)) {
        totales.gananciaCompleta += ventaSinIva - comision - cantidad * numero(detalle.costo);
        totales.ventaSinIvaCompleta += ventaSinIva;
        totales.lineasCompletas += 1;
      }
      if (detalle.producto_id) {
        const ingredientesUnidad = esReventa
          ? detalle.costo == null ? null : Number(detalle.costo)
          : calcularCostoIngredientesProducto(detalle.producto_id, recetas, componentesCosto, insumosCosto, ingredientes);
        if (ingredientesUnidad != null) {
          totales.gananciaIngredientes += ventaSinIva - comision - cantidad * ingredientesUnidad;
          totales.ventaSinIvaIngredientes += ventaSinIva;
          totales.lineasIngredientes += 1;
        }
      }
      return totales;
    }, { gananciaCompleta: 0, gananciaIngredientes: 0, ventaSinIvaCompleta: 0, ventaSinIvaIngredientes: 0, lineasCompletas: 0, lineasIngredientes: 0 });
  }, [detallesFiltrados, recetas, productosCosto, componentesCosto, insumosCosto, ingredientes]);
  const gananciaCostoCompleto = margenesConReceta.lineasCompletas === detallesFiltrados.length ? margenesConReceta.gananciaCompleta : null;
  const gananciaIngredientes = margenesConReceta.lineasIngredientes === detallesFiltrados.length ? margenesConReceta.gananciaIngredientes : null;
  const ticketPromedio = pedidosFiltrados.length ? totalVendido / pedidosFiltrados.length : 0;
  const pedidosMensajeria = pedidosFiltrados.filter((pedido) => pedido.requiere_envio && pedido.entrega_mensajero);
  const envioCobradoMensajeria = pedidosMensajeria.reduce((suma, pedido) => suma + numero(pedido.costo_envio), 0);
  const productosResumen = useMemo(() => Object.values(detallesFiltrados.reduce<Record<string, { clave: string; producto: string; categoria: string; cantidad: number; venta: number; costo: number; costosFaltantes: number }>>((acumulado, detalle) => {
    const producto = detalle.productos?.nombre || "Producto sin nombre"; const clave = detalle.producto_id || `${producto}::${detalle.productos?.categoria || "Sin categoría"}`;
    const actual = acumulado[clave] || { clave, producto, categoria: detalle.productos?.categoria || "Sin categoría", cantidad: 0, venta: 0, costo: 0, costosFaltantes: 0 };
    actual.cantidad += numero(detalle.cantidad); actual.venta += numero(detalle.cantidad) * numero(detalle.precio); actual.costo += numero(detalle.cantidad) * numero(detalle.costo);
    if (numero(detalle.precio) > 0 && (detalle.costo == null || numero(detalle.costo) <= 0)) actual.costosFaltantes += 1;
    acumulado[clave] = actual; return acumulado;
  }, {})).sort((a, b) => b.venta - a.venta), [detallesFiltrados]);
  const productoMasGanador = useMemo(() => productosResumen.filter((producto) => !producto.costosFaltantes).reduce<(typeof productosResumen)[number] | null>((mejor, producto) => !mejor || producto.venta - producto.costo > mejor.venta - mejor.costo ? producto : mejor, null), [productosResumen]);
  const responsablesResumen = useMemo(() => Object.values(pedidosFiltrados.reduce<Record<string, { nombre: string; pedidos: number; ventas: number }>>((acumulado, pedido) => {
    const nombre = pedido.vendedor?.trim() || "Sin responsable";
    const clave = nombre.toLocaleLowerCase("es");
    const actual = acumulado[clave] || { nombre, pedidos: 0, ventas: 0 };
    actual.pedidos += 1; actual.ventas += numero(pedido.total); acumulado[clave] = actual; return acumulado;
  }, {})).sort((a, b) => b.pedidos - a.pedidos || b.ventas - a.ventas), [pedidosFiltrados]);
  const porCanal = useMemo(() => Object.values(pedidosFiltrados.reduce<Record<string, { nombre: string; pedidos: number; ventas: number }>>((acumulado, pedido) => {
    const nombre = pedido.canal_origen || "Manual";
    const actual = acumulado[nombre] || { nombre, pedidos: 0, ventas: 0 };
    actual.pedidos += 1; actual.ventas += numero(pedido.total); acumulado[nombre] = actual; return acumulado;
  }, {})).sort((a, b) => b.ventas - a.ventas), [pedidosFiltrados]);
  const porEstado = useMemo(() => Object.entries(pedidosFiltrados.reduce<Record<string, number>>((acumulado, pedido) => { const clave = pedido.estado || "Sin estado"; acumulado[clave] = (acumulado[clave] || 0) + 1; return acumulado; }, {})).sort((a, b) => b[1] - a[1]), [pedidosFiltrados]);
  const antiguedad = useMemo(() => pedidosValidos.filter((pedido) => numero(pedido.saldo_pendiente) > 0).reduce<Record<string, number>>((acumulado, pedido) => { const dias = diasDesde(pedido.fecha_pedido || pedido.fecha_creacion); const tramo = dias <= 30 ? "0–30 días" : dias <= 60 ? "31–60 días" : dias <= 90 ? "61–90 días" : "+90 días"; acumulado[tramo] = (acumulado[tramo] || 0) + numero(pedido.saldo_pendiente); return acumulado; }, { "0–30 días": 0, "31–60 días": 0, "61–90 días": 0, "+90 días": 0 }), [pedidosValidos]);
  const clientesNuevos = clientes.filter((cliente) => enRango(cliente.created_at, desde, hasta)).length;
  const clientesRecurrentes = Array.from(new Set(pedidosFiltrados.map((pedido) => pedido.cliente_id).filter(Boolean))).filter((id) => pedidosFiltrados.filter((pedido) => pedido.cliente_id === id).length > 1).length;
  const ingredientesSinStock = ingredientes.filter((ingrediente) => numero(ingrediente.stock_actual) <= 0); const valorInventario = ingredientes.reduce((suma, ingrediente) => suma + numero(ingrediente.stock_actual) * numero(ingrediente.costo_referencia), 0);
  const facturasRango = facturas.filter((factura) => enRango(factura.emitida_at || factura.created_at, desde, hasta)); const felEmitido = facturasRango.filter((factura) => esFacturaEmitida(factura.estado));

  function exportarExcel() {
    const resumen = [
      { indicador: "Ventas registradas", valor: totalVendido }, { indicador: "Pedidos", valor: pedidosFiltrados.length }, { indicador: "Costo de cortesías", valor: costoCortesias }, { indicador: "Unidades de cortesía", valor: unidadesCortesia }, { indicador: "Descuentos aplicados", valor: totalDescuentos }, { indicador: "Costo registrado de envíos gratis", valor: costoEnviosGratis }, { indicador: "Envíos gratis sin costo real", valor: enviosGratisSinCosto }, { indicador: "Pedidos por mensajería", valor: pedidosMensajeria.length }, { indicador: "Envío cobrado por mensajería", valor: envioCobradoMensajeria }, { indicador: "Ticket promedio", valor: ticketPromedio }, { indicador: "Cobrado", valor: cobrado }, { indicador: "Saldo por cobrar", valor: saldoPendiente },
      { indicador: "Margen bruto estimado (costo histórico)", valor: margenBruto }, { indicador: "Líneas sin costo histórico", valor: lineasSinCostoHistorico },
      { indicador: "Ganancia estimada tras costo completo, IVA supuesto y comisión", valor: gananciaCostoCompleto },
      { indicador: "Margen sobre costo completo (%)", valor: gananciaCostoCompleto != null && margenesConReceta.ventaSinIvaCompleta ? gananciaCostoCompleto / margenesConReceta.ventaSinIvaCompleta * 100 : null },
      { indicador: "Ganancia estimada tras ingredientes, IVA supuesto y comisión", valor: gananciaIngredientes },
      { indicador: "Margen sobre ingredientes (%)", valor: gananciaIngredientes != null && margenesConReceta.ventaSinIvaIngredientes ? gananciaIngredientes / margenesConReceta.ventaSinIvaIngredientes * 100 : null },
      { indicador: "Líneas con costo completo", valor: margenesConReceta.lineasCompletas }, { indicador: "Líneas con costo de ingredientes", valor: margenesConReceta.lineasIngredientes }, { indicador: "Líneas totales", valor: detallesFiltrados.length }, { indicador: "Clientes con compra", valor: clientesConCompra }, { indicador: "Facturas FEL emitidas", valor: felEmitido.length },
    ];
    const libro = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(resumen), "Resumen");
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(productosResumen), "Productos");
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(responsablesResumen.map((responsable) => ({ responsable: responsable.nombre, pedidos: responsable.pedidos, ventas: responsable.ventas, ticket_promedio: responsable.ventas / responsable.pedidos }))), "Responsables");
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(porCanal), "Canales");
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(pedidosFiltrados.map((pedido) => ({ codigo: pedido.codigo, cliente: pedido.cliente, telefono: pedido.telefono, fecha: fechaLocal(pedido.fecha_pedido || pedido.fecha_creacion), fecha_entrega: fechaLocal(pedido.fecha_entrega), estado: pedido.estado, estado_pago: pedido.pago_estado, medio_pago: pedido.forma_pago, vendedor: pedido.vendedor, canal: pedido.canal_origen, tipo_entrega: pedido.requiere_envio ? (pedido.entrega_mensajero ? "Mensajería externa" : "Nuestro equipo") : "Recoger en tienda", productos: detallesFiltrados.filter((detalle) => detalle.pedido_id === pedido.id).map((detalle) => `${numero(detalle.cantidad)} × ${detalle.productos?.nombre || "Producto eliminado"}`).join("; "), envio_cobrado: numero(pedido.costo_envio), envio_gratis: Boolean(pedido.envio_gratis), costo_envio_real: pedido.costo_envio_real === null ? null : numero(pedido.costo_envio_real), descuento: numero(pedido.descuento), costo_cortesias: detallesFiltrados.filter((detalle) => detalle.pedido_id === pedido.id && detalle.es_cortesia).reduce((suma, detalle) => suma + numero(detalle.cantidad) * numero(detalle.costo), 0), total: numero(pedido.total), saldo_pendiente: numero(pedido.saldo_pendiente) }))), "Pedidos");
    const pedidosPorId = new Map(pedidosFiltrados.map((pedido) => [pedido.id, pedido]));
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(detallesFiltrados.map((detalle) => { const pedido = pedidosPorId.get(detalle.pedido_id); return { codigo: pedido?.codigo || "", cliente: pedido?.cliente || "", fecha_entrega: fechaLocal(pedido?.fecha_entrega), estado: pedido?.estado || "", producto: detalle.productos?.nombre || "Producto eliminado", categoria: detalle.productos?.categoria || "", cantidad: numero(detalle.cantidad), precio_unitario: numero(detalle.precio), subtotal: numero(detalle.cantidad) * numero(detalle.precio), cortesia: Boolean(detalle.es_cortesia) }; })), "Artículos de pedidos");
    XLSX.writeFile(libro, `reporte-la-cocina-de-isa-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  const Barra = ({ etiqueta, valor, maximo = totalVendido, formato = moneda }: { etiqueta: string; valor: number; maximo?: number; formato?: (valor: number) => string }) => <div><div className="mb-1 flex justify-between gap-4 text-sm"><span className="font-semibold text-slate-700">{etiqueta}</span><span className="font-black text-slate-950">{formato(valor)}</span></div><div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-orange-500" style={{ width: `${maximo ? Math.max(3, Math.min(100, valor / maximo * 100)) : 0}%` }} /></div></div>;

  return <main className="min-h-screen bg-slate-100 px-4 py-7 sm:px-7 lg:px-10"><div className="mx-auto max-w-[1600px]">
    <header className="mb-7 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div><p className="text-xs font-bold uppercase tracking-[.22em] text-orange-600">Inteligencia comercial</p><h1 className="mt-2 text-4xl font-black text-slate-950">Reportes y control</h1><p className="mt-2 max-w-3xl text-sm text-slate-600">{vista === "resumen" ? "Ventas, clientes, cobranza, rentabilidad, inventario y FEL en un solo lugar. Los pedidos cancelados no se incluyen. Compara el margen bruto histórico con las estimaciones basadas en recetas actuales." : vista === "productos" ? "Compara productos por dinero ingresado, ganancia bruta estimada y unidades vendidas." : vista === "rentabilidad" ? "Revisa costos, merma, preparación, IVA y márgenes estimados por producto, mes y año." : vista === "tendencias" ? "Analiza la evolución mensual de pedidos y flujo de caja, con un desglose de ingresos y gastos por categoría." : "Examina ingresos, gastos, categorías, medios de pago y movimientos con descarga detallada."}</p></div>{(vista === "resumen" || vista === "productos") && <div className="flex gap-3"><button onClick={exportarExcel} disabled={cargando} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-800 disabled:opacity-60"><Download size={17}/> Excel</button><button onClick={() => void cargar()} disabled={cargando} className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"><RefreshCw size={17} className={cargando ? "animate-spin" : ""}/>{cargando ? "Actualizando…" : "Actualizar"}</button></div>}</header>
    <nav aria-label="Vistas de reportes" className="mb-6 flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm"><button type="button" onClick={() => setVista("resumen")} aria-current={vista === "resumen" ? "page" : undefined} className={`rounded-xl px-5 py-3 text-sm font-bold ${vista === "resumen" ? "bg-slate-950 text-white" : "text-slate-600 hover:bg-slate-50"}`}>Resumen actual</button><button type="button" onClick={() => setVista("productos")} aria-current={vista === "productos" ? "page" : undefined} className={`rounded-xl px-5 py-3 text-sm font-bold ${vista === "productos" ? "bg-slate-950 text-white" : "text-slate-600 hover:bg-slate-50"}`}>Productos</button><button type="button" onClick={() => setVista("rentabilidad")} aria-current={vista === "rentabilidad" ? "page" : undefined} className={`rounded-xl px-5 py-3 text-sm font-bold ${vista === "rentabilidad" ? "bg-slate-950 text-white" : "text-slate-600 hover:bg-slate-50"}`}>Rentabilidad</button><button type="button" onClick={() => setVista("tendencias")} aria-current={vista === "tendencias" ? "page" : undefined} className={`rounded-xl px-5 py-3 text-sm font-bold ${vista === "tendencias" ? "bg-slate-950 text-white" : "text-slate-600 hover:bg-slate-50"}`}>Tendencias anuales</button><button type="button" onClick={() => setVista("flujo")} aria-current={vista === "flujo" ? "page" : undefined} className={`rounded-xl px-5 py-3 text-sm font-bold ${vista === "flujo" ? "bg-slate-950 text-white" : "text-slate-600 hover:bg-slate-50"}`}>Flujo de caja</button></nav>
    {vista !== "flujo" && <section aria-label="Filtrar pedidos por fecha de entrega" className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex flex-wrap items-end gap-3"><div className="mr-2"><p className="text-sm font-bold text-slate-900">Fecha programada de entrega</p><p className="text-xs text-slate-500">Filtra los pedidos de esta vista; no cambia la fecha de venta ni la de cobro.</p></div><label className="text-xs font-bold text-slate-600">Entrega desde<input type="date" value={entregaDesde} max={entregaHasta || undefined} onChange={(event) => setEntregaDesde(event.target.value)} className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm"/></label><label className="text-xs font-bold text-slate-600">Entrega hasta<input type="date" value={entregaHasta} min={entregaDesde || undefined} onChange={(event) => setEntregaHasta(event.target.value)} className="mt-1 block rounded-xl border border-slate-200 px-3 py-2 text-sm"/></label><button type="button" onClick={() => { setEntregaDesde(""); setEntregaHasta(""); }} disabled={!entregaDesde && !entregaHasta} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 disabled:opacity-40">Quitar filtro</button></div></section>}
    {error && <p className="mb-5 rounded-xl bg-rose-50 p-4 text-sm font-semibold text-rose-700">{error}</p>}
    {vista === "tendencias" ? <TendenciasReportes pedidosProductos={pedidosPorEntrega} detallesProductos={detalles} pagosPedidos={pagos} entregaDesde={entregaDesde} entregaHasta={entregaHasta} onActualizar={cargar} cargandoDatos={cargando}/> : vista === "rentabilidad" ? <RentabilidadReportes pedidos={pedidosPorEntrega} detalles={detalles}/> : vista === "flujo" ? <FlujoCajaReportes/> : <>
    <section className="mb-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex flex-wrap items-center gap-2"><span className="mr-1 text-sm font-semibold text-slate-600">Período del pedido:</span>{(["Hoy", "7 días", "Este mes", "Mes anterior"] as const).map((periodo) => <button key={periodo} type="button" onClick={() => aplicarPeriodo(periodo)} aria-pressed={periodoRapido === periodo} className={`rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${periodoRapido === periodo ? "border-slate-950 bg-slate-950 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{periodo}</button>)}</div><div className="grid gap-3 lg:grid-cols-[180px_180px_1fr_1fr_1fr_auto]"><input type="date" value={desde} onChange={(event) => { setDesde(event.target.value); setPeriodoRapido(null); }} aria-label="Pedido desde" className="rounded-xl border border-slate-200 px-3 py-3 text-sm"/><input type="date" value={hasta} onChange={(event) => { setHasta(event.target.value); setPeriodoRapido(null); }} aria-label="Pedido hasta" className="rounded-xl border border-slate-200 px-3 py-3 text-sm"/><select value={canal} onChange={(event) => setCanal(event.target.value)} className="rounded-xl border border-slate-200 px-3 py-3 text-sm"><option>Todos</option>{canales.map((item) => <option key={item}>{item}</option>)}</select><select value={estado} onChange={(event) => setEstado(event.target.value)} className="rounded-xl border border-slate-200 px-3 py-3 text-sm"><option>Todos</option>{estados.map((item) => <option key={item}>{item}</option>)}</select><select value={tipoEntrega} onChange={(event) => setTipoEntrega(event.target.value)} className="rounded-xl border border-slate-200 px-3 py-3 text-sm"><option value="Todos">Todas las entregas</option><option>Mensajería externa</option><option>Nuestro equipo</option><option>Recoger en tienda</option></select><button onClick={() => { setDesde(""); setHasta(""); setEntregaDesde(""); setEntregaHasta(""); setPeriodoRapido(null); setCanal("Todos"); setEstado("Todos"); setTipoEntrega("Todos"); }} className="text-sm font-bold text-slate-500 underline">Limpiar</button></div></section>
    {vista === "productos" ? <ProductosReportes productos={productosResumen} pedidos={pedidosFiltrados} detalles={detallesFiltrados} desde={desde} hasta={hasta}/> : <>
    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[
      ["Ventas", moneda(totalVendido), `${pedidosFiltrados.length} pedidos`, BarChart3, "bg-blue-50 text-blue-800"], ["Cobrado de esos pedidos", moneda(cobrado), "Abonos de pedidos filtrados, recibidos en el rango", CircleDollarSign, "bg-emerald-50 text-emerald-800"], ["Por cobrar", moneda(saldoPendiente), "Saldos del período", ReceiptText, "bg-amber-50 text-amber-800"], ["Margen bruto estimado", margenBruto == null ? "Por confirmar" : moneda(margenBruto), margenBruto == null ? `${lineasSinCostoHistorico} líneas sin costo guardado` : `${ventasProductos ? (margenBruto / ventasProductos * 100).toFixed(1) : "0.0"}% · ventas de productos menos costo guardado`, TrendingUp, "bg-violet-50 text-violet-800"],
      ["Ganancia sobre costo completo", gananciaCostoCompleto == null ? "Por confirmar" : moneda(gananciaCostoCompleto), `${margenesConReceta.lineasCompletas}/${detallesFiltrados.length} líneas con costo y parámetros; IVA solo supuesto de precio`, TrendingUp, "bg-emerald-50 text-emerald-800"], ["Ganancia sobre ingredientes", gananciaIngredientes == null ? "Por confirmar" : moneda(gananciaIngredientes), `${margenesConReceta.lineasIngredientes}/${detallesFiltrados.length} líneas con receta, box o costo de compra para reventa; IVA solo supuesto de precio`, TrendingUp, "bg-teal-50 text-teal-800"],
      ["Ticket promedio", moneda(ticketPromedio), "Valor promedio por pedido", BarChart3, "bg-cyan-50 text-cyan-800"], ["Clientes con compra", clientesConCompra, `${clientesRecurrentes} recurrentes · ${clientesNuevos} nuevos`, UsersRound, "bg-fuchsia-50 text-fuchsia-800"], ["Inventario actual", moneda(valorInventario), `${ingredientesSinStock.length} ingredientes sin stock`, Boxes, "bg-orange-50 text-orange-800"], ["FEL emitido", moneda(felEmitido.reduce((suma, factura) => suma + numero(factura.total), 0)), `${felEmitido.length} documentos emitidos`, FileCheck2, "bg-teal-50 text-teal-800"],
      ["Pedidos por mensajería", pedidosMensajeria.length, "Entrega externa dentro del rango", ReceiptText, "bg-violet-50 text-violet-800"], ["Envío cobrado", moneda(envioCobradoMensajeria), "Solo pedidos por mensajería", CircleDollarSign, "bg-indigo-50 text-indigo-800"],
      ["Invertido en cortesías", moneda(costoCortesias), `${unidadesCortesia} unidades · ${pedidosConCortesia} pedidos`, Boxes, "bg-orange-50 text-orange-800"],
      ["Descuentos aplicados", moneda(totalDescuentos), "Reducción del precio cobrado", ReceiptText, "bg-rose-50 text-rose-800"],
      ["Envíos gratis", enviosGratis.length, `${moneda(costoEnviosGratis)} de costo registrado${enviosGratisSinCosto ? ` · ${enviosGratisSinCosto} sin costo` : ""}`, Truck, "bg-sky-50 text-sky-800"],
    ].map(([titulo, valor, detalle, Icono, colores]) => { const Icon = Icono as typeof BarChart3; return <article key={titulo as string} className={`rounded-2xl border border-white p-5 shadow-sm ${colores as string}`}><Icon size={20}/><p className="mt-4 text-xs font-bold uppercase tracking-wide opacity-70">{titulo as string}</p><p className="mt-2 text-2xl font-black">{valor as string | number}</p><p className="mt-1 text-sm opacity-80">{detalle as string}</p></article>; })}</section>
    <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Resumen de caja registrada">
      <h2 className="text-lg font-black text-slate-950">Caja registrada</h2>
      <p className="mt-1 text-sm text-slate-600">Ingresos y gastos según la fecha de cada movimiento en Flujo de caja. Usa el rango de fechas de arriba; los filtros de pedidos, canal y entrega no cambian estos movimientos. No equivale a ganancia ni a dinero disponible para retirar.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl bg-emerald-50 p-4 text-emerald-900"><p className="text-xs font-bold uppercase">Ingresos de caja</p><p className="mt-2 text-2xl font-black">{resumenCaja?.ingresos == null ? "Por confirmar" : moneda(resumenCaja.ingresos)}</p><p className="text-sm">{resumenCaja?.cantidadIngresos ?? 0} movimientos registrados</p></article>
        <article className="rounded-2xl bg-rose-50 p-4 text-rose-900"><p className="text-xs font-bold uppercase">Gastos de caja</p><p className="mt-2 text-2xl font-black">{resumenCaja?.gastos == null ? "Por confirmar" : moneda(resumenCaja.gastos)}</p><p className="text-sm">{resumenCaja?.cantidadGastos ?? 0} movimientos registrados</p></article>
        <article className="rounded-2xl bg-blue-50 p-4 text-blue-900"><p className="text-xs font-bold uppercase">Flujo neto</p><p className="mt-2 text-2xl font-black">{resumenCaja?.neto == null ? "Por confirmar" : moneda(resumenCaja.neto)}</p><p className="text-sm">Ingresos menos gastos; excluye transferencias internas</p></article>
      </div>
    </section>
<p className="mt-3 text-xs text-slate-600">Cobertura: costo completo {margenesConReceta.lineasCompletas}/{detallesFiltrados.length}; ingredientes o compra de reventa {margenesConReceta.lineasIngredientes}/{detallesFiltrados.length}. Las boxes incluyen componentes e insumos directos; la reventa usa el costo guardado de compra, no ingredientes inventados. Si falta una receta o precio, el total queda por confirmar. El IVA configurado es un supuesto de precio, no impuesto liquidado.</p>
    <section className="mt-6 rounded-3xl border border-orange-200 bg-white p-5 shadow-sm" aria-label="Inversión en beneficios para clientes">
      <h2 className="text-lg font-black text-slate-950">Cortesías, descuentos y envío gratis</h2>
      <p className="mt-1 text-sm text-slate-600">Resumen de los pedidos no cancelados que cumplen los filtros de fecha, canal, estado y entrega.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <p className="rounded-xl bg-orange-50 p-4 text-sm text-slate-700"><b className="block text-orange-800">{moneda(costoCortesias)} en cortesías</b>{unidadesCortesia} unidades en {pedidosConCortesia} pedidos. Es costo de producción, no precio de venta.</p>
        <p className="rounded-xl bg-rose-50 p-4 text-sm text-slate-700"><b className="block text-rose-800">{moneda(totalDescuentos)} en descuentos</b>Importe que se dejó de cobrar al cliente.</p>
        <p className="rounded-xl bg-sky-50 p-4 text-sm text-slate-700"><b className="block text-sky-800">{enviosGratis.length} envíos gratis</b>{moneda(costoEnviosGratis)} de costo real registrado{enviosGratisSinCosto ? `; faltan costos en ${enviosGratisSinCosto} pedidos` : ""}.</p>
      </div>
      <p className="mt-3 text-xs text-slate-500">El costo de las cortesías ya forma parte del costo de productos en el margen; no debe restarse una segunda vez. El costo de envíos gratis solo es completo cuando se registra el costo real de cada entrega.</p>
    </section>
    <section className="mt-6 grid gap-4 md:grid-cols-2" aria-label="Líderes del período filtrado">
      <article className="rounded-2xl border border-orange-100 bg-orange-50 p-5">
        <p className="text-xs font-bold uppercase tracking-wide text-orange-700">Responsable con más pedidos</p>
        <p className="mt-2 text-xl font-black text-slate-950">{responsablesResumen[0]?.nombre || "Sin datos"}</p>
        <p className="mt-1 text-sm text-slate-700">{responsablesResumen[0] ? `${responsablesResumen[0].pedidos} pedidos · ${moneda(responsablesResumen[0].ventas)} en ventas` : "No hay pedidos con estos filtros."}</p>
        <p className="mt-2 text-xs text-slate-500">Cuenta pedidos no cancelados según los filtros. Los pedidos sin vendedor se agrupan como «Sin responsable».</p>
      </article>
      <article className="rounded-2xl border border-emerald-100 bg-emerald-50 p-5">
        <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">Producto con mayor ganancia bruta</p>
        <p className="mt-2 text-xl font-black text-slate-950">{productoMasGanador?.producto || "Sin datos"}</p>
        <p className="mt-1 text-sm text-slate-700">{productoMasGanador ? `${moneda(productoMasGanador.venta - productoMasGanador.costo)} de ganancia · ${productoMasGanador.cantidad} unidades` : "No hay productos vendidos con estos filtros."}</p>
        <p className="mt-2 text-xs text-slate-500">Ventas menos costo de producción guardado; no descuenta IVA, comisión ni envío.</p>
      </article>
    </section>
    <section className="mt-6 grid gap-6 xl:grid-cols-2"><article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="text-xl font-black text-slate-950">Ventas por canal</h2><p className="mt-1 text-sm text-slate-500">Origen de los pedidos dentro del rango seleccionado.</p><div className="mt-6 space-y-4">{porCanal.map((item) => <Barra key={item.nombre} etiqueta={`${item.nombre} · ${item.pedidos} ${item.pedidos === 1 ? "pedido" : "pedidos"}`} valor={item.ventas}/>)}{!porCanal.length && <p className="text-sm text-slate-500">Todavía no hay ventas con estos filtros.</p>}</div></article><article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="text-xl font-black text-slate-950">Pedidos por estado</h2><p className="mt-1 text-sm text-slate-500">Control comercial y operativo. Los cancelados y anulados no se incluyen en las cifras financieras.</p><div className="mt-6 space-y-4">{porEstado.map(([item, valor]) => <Barra key={item} etiqueta={item} valor={valor} maximo={Math.max(1, ...porEstado.map(([, cantidad]) => cantidad))} formato={(cantidad) => `${cantidad} pedidos`}/>) || null}{!porEstado.length && <p className="text-sm text-slate-500">No hay pedidos con estos filtros.</p>}</div></article>
    </section>
    <section className="mt-6 grid gap-6 xl:grid-cols-2" aria-label="Responsables y saldos por cobrar">
      <article className="min-w-0 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-black text-slate-950">Pedidos por responsable</h2>
        <p className="mt-1 text-sm text-slate-500">Todos los responsables con pedidos en los filtros seleccionados, ordenados por cantidad.</p>
        <div role="region" aria-label="Tabla desplazable de responsables" tabIndex={0} className="mt-5 max-h-[34rem] overflow-auto overscroll-contain rounded-xl border border-slate-100 focus:outline-2 focus:outline-offset-2 focus:outline-orange-500">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="sticky top-0 z-10 bg-white text-left text-xs uppercase text-slate-500 shadow-[0_1px_0_#e2e8f0]"><tr><th className="px-3 py-3">Responsable</th><th className="px-3 py-3 text-right">Pedidos</th><th className="px-3 py-3 text-right">Ventas</th><th className="px-3 py-3 text-right">Ticket promedio</th></tr></thead>
            <tbody>{responsablesResumen.map((responsable) => <tr key={responsable.nombre.toLocaleLowerCase("es")} className="border-b border-slate-100 last:border-0"><td className="px-3 py-3 font-bold text-slate-900">{responsable.nombre}</td><td className="px-3 py-3 text-right">{responsable.pedidos}</td><td className="px-3 py-3 text-right font-bold">{moneda(responsable.ventas)}</td><td className="px-3 py-3 text-right">{moneda(responsable.ventas / responsable.pedidos)}</td></tr>)}{!responsablesResumen.length && <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-500">No hay pedidos con estos filtros.</td></tr>}</tbody>
          </table>
        </div>
      </article>
      <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="text-xl font-black text-slate-950">Antigüedad de saldos por cobrar</h2><p className="mt-1 text-sm text-slate-500">Calculada desde la fecha del pedido. No depende de los filtros para no ocultar deudas antiguas.</p><div className="mt-6 space-y-4">{Object.entries(antiguedad).map(([item, valor]) => <Barra key={item} etiqueta={item} valor={valor} maximo={Math.max(1, ...Object.values(antiguedad))}/>)}</div></article>
    </section>
<section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="text-xl font-black text-slate-950">Notas para tomar decisiones</h2><div className="mt-4 grid gap-4 md:grid-cols-3"><p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-700"><b>Margen bruto estimado:</b> {margenBruto == null ? "Por confirmar" : moneda(margenBruto)} = venta de productos menos costo de producción guardado. Faltan costos en {lineasSinCostoHistorico} líneas; no resta comisiones ni envío.</p><p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-700"><b>Ganancias comparables:</b> costo completo usa el costo guardado; ingredientes usa recetas actuales, incluyendo componentes e insumos de boxes. Si la cobertura no es total, no se muestra una cifra parcial como ganancia total.</p><p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-700"><b>Precisión histórica:</b> la tasa IVA configurada es un supuesto de precio y no un impuesto liquidado. Para utilidad neta real faltan costos históricos completos, comisiones y mensajería por pedido.</p></div></section>
    </>}
    </>}
  </div></main>;
}
