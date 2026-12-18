"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  FileText,
  MessageCircle,
  Minus,
  Package,
  Pencil,
  Plus,
  Printer,
  Save,
  ShieldCheck,
  Trash2,
  Truck,
  UserRound,
  WalletCards,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { imprimirEtiquetaEnvio } from "@/lib/imprimir-etiqueta-envio";

type Pedido = {
  id: string;
  cliente_id?: string | null;
  codigo?: string | null;
  cliente?: string | null;
  telefono?: string | null;
  direccion?: string | null;
  departamento_entrega?: string | null;
  municipio_entrega?: string | null;
  zona_entrega?: string | null;
  fecha_pedido?: string | null;
  fecha_entrega?: string | null;
  hora_entrega?: string | null;
  estado?: string | null;
  pago_estado?: string | null;
  forma_pago?: string | null;
  vendedor?: string | null;
  requiere_envio?: boolean | null;
  entrega_mensajero?: boolean | null;
  total?: number | string | null;
  subtotal_productos?: number | string | null;
  costo_envio?: number | string | null;
  envio_tarifa?: number | string | null;
  envio_gratis?: boolean | null;
  costo_envio_real?: number | string | null;
  descuento?: number | string | null;
  descuento_tipo?: string | null;
  descuento_valor?: number | string | null;
  saldo_pendiente?: number | string | null;
  observaciones?: string | null;
  canal_origen?: string | null;
  tipo_documento?: string | null;
  creado_por?: string | null;
  creado_por_nombre?: string | null;
  responsable_id?: string | null;
};
type Detalle = {
  id?: string;
  producto_id?: string | null;
  cantidad?: number | null;
  precio?: number | string | null;
  costo?: number | string | null;
  es_cortesia?: boolean | null;
  productos?: { nombre?: string | null } | null;
};
type Producto = {
  id: string;
  nombre?: string | null;
  precio_venta?: number | string | null;
  costo?: number | string | null;
};
type ClienteFiscal = {
  id: string;
  nombre?: string | null;
  telefono?: string | null;
  email?: string | null;
  nit?: string | null;
  razon_social?: string | null;
  direccion?: string | null;
};
type Pago = {
  id: string;
  monto?: number | string | null;
  metodo?: string | null;
  referencia?: string | null;
  fecha?: string | null;
};
type MovimientoPago = {
  id: string;
  tipo: string;
  monto: number | string;
  fecha: string | null;
  cuenta: string | null;
  cuenta_id: string | null;
  metodo_pago: string | null;
  origen: string | null;
  origen_id: string | null;
};
type Factura = {
  id: string;
  estado?: string | null;
  serie?: string | null;
  numero?: string | null;
  uuid_fel?: string | null;
  total?: number | string | null;
  error_fel?: string | null;
  emitida_at?: string | null;
};

const dinero = (valor?: number | string | null) =>
  `Q${Number(valor || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fecha = (valor?: string | null) =>
  valor
    ? new Date(`${valor.slice(0, 10)}T12:00:00`).toLocaleDateString("es-GT", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "Por confirmar";
const etiquetaEstado = (estado?: string | null) =>
  estado === "Entregado"
    ? "bg-emerald-100 text-emerald-700"
    : estado === "En Ruta"
      ? "bg-sky-100 text-sky-700"
      : "bg-amber-100 text-amber-800";
const ESTADOS_PEDIDO = ["Pendiente", "Producción", "Empaquetado", "En Ruta", "Entregado", "Cancelado"];
const ESTADOS_PAGO = ["Pendiente", "Pago parcial", "Pagado"];
const METODOS_PAGO = ["Efectivo", "Transferencia", "Tarjeta", "Link de pago", "POS"];
const VENDEDORES = ["LUCIA", "CARLO", "ISA", "MONICA", "RENATA", "REDES"];
const CANALES_ORIGEN = [
  { valor: "Manual", etiqueta: "Manual / sin canal identificado" },
  { valor: "WhatsApp", etiqueta: "WhatsApp" },
  { valor: "Instagram", etiqueta: "Instagram" },
  { valor: "Facebook", etiqueta: "Facebook" },
  { valor: "Web", etiqueta: "Tienda en línea / web" },
  { valor: "Llamada", etiqueta: "Llamada telefónica" },
  { valor: "Mostrador", etiqueta: "Mostrador" },
  { valor: "Referido", etiqueta: "Referido" },
  { valor: "PedidosYa", etiqueta: "PedidosYa" },
  { valor: "Uber Eats", etiqueta: "Uber Eats" },
  { valor: "Otro", etiqueta: "Otro" },
];

export default function DetallePedidoPage() {
  const { id } = useParams<{ id: string }>();
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [detalles, setDetalles] = useState<Detalle[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [productoAAgregar, setProductoAAgregar] = useState("");
  const [agregarCortesia, setAgregarCortesia] = useState(false);
  const [clienteFiscal, setClienteFiscal] = useState<ClienteFiscal | null>(
    null,
  );
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [movimientosPago, setMovimientosPago] = useState<MovimientoPago[]>([]);
  const [errorMovimientosPago, setErrorMovimientosPago] = useState(false);
  const [devolviendoPagoId, setDevolviendoPagoId] = useState<string | null>(null);
  const [fechaDevolucion, setFechaDevolucion] = useState("");
  const [referenciaDevolucion, setReferenciaDevolucion] = useState("");
  const [factura, setFactura] = useState<Factura | null>(null);
  const [responsableNombre, setResponsableNombre] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [facturando, setFacturando] = useState(false);
  const [actualizandoEstado, setActualizandoEstado] = useState(false);
  const [cobroPendiente, setCobroPendiente] = useState<"Pagado" | "Pago parcial" | null>(null);
  const [montoCobro, setMontoCobro] = useState("");
  const [metodoCobro, setMetodoCobro] = useState("");
  const [cargando, setCargando] = useState(true);

  const cargarPedido = useCallback(async () => {
    if (!id) return;
    setCargando(true);
    const pedidoRespuesta = await supabase
      .from("pedidos")
      .select("*")
      .eq("id", id)
      .single();
    if (pedidoRespuesta.error || !pedidoRespuesta.data) {
      setCargando(false);
      return;
    }
    const pedidoActual = pedidoRespuesta.data as Pedido;
    const [
      detallesRespuesta,
      pagosRespuesta,
      movimientosRespuesta,
      facturaRespuesta,
      clienteRespuesta,
      responsableRespuesta,
      productosRespuesta,
    ] = await Promise.all([
      supabase
        .from("pedido_detalle")
        .select("id, producto_id, cantidad, precio, costo, es_cortesia, productos(nombre)")
        .eq("pedido_id", id),
      supabase
        .from("pagos")
        .select("id, monto, metodo, referencia, fecha")
        .eq("pedido_id", id)
        .order("fecha", { ascending: false }),
      supabase
        .from("movimientos_caja")
        .select("id,tipo,monto,fecha,cuenta,cuenta_id,metodo_pago,origen,origen_id")
        .eq("pedido_id", id),
      supabase
        .from("facturas")
        .select("*")
        .eq("pedido_id", id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      pedidoActual.cliente_id
        ? supabase
            .from("clientes")
            .select("id, nombre, telefono, email, nit, razon_social, direccion")
            .eq("id", pedidoActual.cliente_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      pedidoActual.responsable_id
        ? supabase.from("perfiles_crm").select("nombre,email").eq("id", pedidoActual.responsable_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("productos")
        .select("id,nombre,precio_venta,costo")
        .eq("estado", "Activo")
        .order("nombre"),
    ]);
    setPedido(pedidoActual);
    setDetalles((detallesRespuesta.data ?? []) as Detalle[]);
    setPagos((pagosRespuesta.data ?? []) as Pago[]);
    setMovimientosPago((movimientosRespuesta.data ?? []) as MovimientoPago[]);
    setErrorMovimientosPago(Boolean(movimientosRespuesta.error));
    setFactura((facturaRespuesta.data ?? null) as Factura | null);
    setClienteFiscal((clienteRespuesta.data ?? null) as ClienteFiscal | null);
    setResponsableNombre(responsableRespuesta.data ? (responsableRespuesta.data.nombre || responsableRespuesta.data.email) : null);
    setProductos((productosRespuesta.data ?? []) as Producto[]);
    setCargando(false);
  }, [id]);
  useEffect(() => {
    const timer = window.setTimeout(() => void cargarPedido(), 0);
    return () => window.clearTimeout(timer);
  }, [cargarPedido]);

  const subtotalEditado = useMemo(
    () => detalles.reduce((acumulado, item) => acumulado + Number(item.precio || 0) * Number(item.cantidad || 0), 0),
    [detalles],
  );
  const puedeEditarProductos = pedido?.estado === "Pendiente" && !factura;
  const subtotal = pedido
    ? editando && puedeEditarProductos
      ? subtotalEditado
      : Number(pedido.subtotal_productos ?? subtotalEditado)
    : 0;
  const tarifaEnvio = Number(pedido?.envio_tarifa ?? pedido?.costo_envio ?? 0);
  const envio = pedido?.requiere_envio && !pedido?.envio_gratis ? tarifaEnvio : 0;
  const descuentoValor = Number(pedido?.descuento_valor || 0);
  const descuento = editando ? Math.round((pedido?.descuento_tipo === "Porcentaje" ? subtotal * descuentoValor / 100 : descuentoValor) * 100) / 100 : Number(pedido?.descuento || 0);
  const total = editando ? subtotal - descuento + envio : Number(pedido?.total ?? subtotal - descuento + envio);
  const costoEnvioConocido = !pedido?.requiere_envio || pedido.costo_envio_real !== null && pedido.costo_envio_real !== undefined;
  const abonadoRegistrado = pagos.reduce(
    (suma, pago) => suma + Number(pago.monto || 0),
    0,
  );
  const abonado = abonadoRegistrado;
  const saldo = Math.max(0, total - abonado);
  const pagoConfirmado = saldo <= 0.009 && total > 0;
  const ubicacion = [
    pedido?.departamento_entrega,
    pedido?.municipio_entrega,
    pedido?.zona_entrega,
  ]
    .filter(Boolean)
    .join(" · ");
  const datosFiscalesCompletos = Boolean(
    clienteFiscal?.nit &&
      clienteFiscal?.razon_social &&
      (clienteFiscal?.direccion || pedido?.direccion),
  );

  async function guardarCambios() {
    if (!pedido) return;
    if (!pedido.cliente?.trim()) {
      alert("Escribe el nombre del cliente antes de guardar.");
      return;
    }
    if (pedido.requiere_envio && (!pedido.direccion?.trim() || !pedido.departamento_entrega?.trim() || !pedido.municipio_entrega?.trim() || !pedido.zona_entrega?.trim())) {
      alert("Completa dirección, departamento, municipio y zona para cambiar a envío.");
      return;
    }
    if (!Number.isFinite(tarifaEnvio) || tarifaEnvio < 0) {
      alert("El costo de envío debe ser un monto válido igual o mayor a cero.");
      return;
    }
    if (descuento < 0 || descuento > subtotal || (pedido.descuento_tipo === "Porcentaje" && descuentoValor > 100)) {
      alert("El descuento no puede superar el subtotal ni el 100%.");
      return;
    }
    setGuardando(true);
    const { error } = await supabase.rpc("editar_pedido_con_cliente_seguro", {
      p_datos: {
        pedido_id: pedido.id,
        cliente: pedido.cliente.trim(),
        telefono: pedido.telefono?.trim() || null,
        forma_pago: pedido.forma_pago || "Efectivo",
        ...(clienteFiscal ? {
          correo_fiscal: clienteFiscal.email || null,
          nit: clienteFiscal.nit || null,
          razon_social: clienteFiscal.razon_social || null,
          direccion_fiscal: clienteFiscal.direccion || null,
        } : {}),
        fecha_entrega: pedido.fecha_entrega || null,
        hora_entrega: pedido.hora_entrega || null,
        direccion: pedido.direccion || null,
        departamento_entrega: pedido.departamento_entrega || null,
        municipio_entrega: pedido.municipio_entrega || null,
        zona_entrega: pedido.zona_entrega || null,
        observaciones: pedido.observaciones || null,
        vendedor: pedido.vendedor || null,
        canal_origen: pedido.canal_origen || "Manual",
        requiere_envio: Boolean(pedido.requiere_envio),
        entrega_mensajero: Boolean(pedido.requiere_envio) && Boolean(pedido.entrega_mensajero),
        costo_envio: envio,
        envio_tarifa: tarifaEnvio,
        envio_gratis: Boolean(pedido.envio_gratis),
        costo_envio_real: pedido.costo_envio_real ?? null,
        descuento_tipo: pedido.descuento_tipo || "Monto",
        descuento_valor: descuentoValor,
        ...(puedeEditarProductos
          ? {
              lineas: detalles.map((detalle) => ({
                producto_id: detalle.producto_id,
                cantidad: Number(detalle.cantidad || 0),
                es_cortesia: Boolean(detalle.es_cortesia),
              })),
            }
          : {}),
      },
    });
    setGuardando(false);
    if (error) {
      alert(`No se pudo guardar: ${error.message}`);
      return;
    }
    setEditando(false);
    await cargarPedido();
  }

  function imprimir() {
    if (!pedido) return;
    const filas = detalles
      .map(
        (detalle) =>
          `<tr><td>${detalle.productos?.nombre || "Producto"}${detalle.es_cortesia ? " · Cortesía" : ""}</td><td class="c">${detalle.cantidad || 0}</td><td class="m">${dinero(detalle.precio)}</td><td class="m">${dinero(Number(detalle.precio || 0) * Number(detalle.cantidad || 0))}</td></tr>`,
      )
      .join("") + `<tr><td colspan="3" class="m"><b>Productos</b></td><td class="m">${dinero(subtotal)}</td></tr>${descuento > 0 ? `<tr><td colspan="3" class="m"><b>Descuento</b></td><td class="m">-${dinero(descuento)}</td></tr>` : ""}${pedido.requiere_envio ? `<tr><td colspan="3" class="m"><b>Envío</b></td><td class="m">${pedido.envio_gratis ? "Gratis" : dinero(envio)}</td></tr>` : ""}<tr><td colspan="3" class="m"><b>Total pedido</b></td><td class="m"><b>${dinero(total)}</b></td></tr><tr><td colspan="3" class="m">Estado de pago: ${pedido.pago_estado || "Pendiente"}</td><td class="m">Pagado: ${dinero(abonado)}</td></tr><tr><td colspan="3" class="m"><b>Saldo por cobrar</b></td><td class="m"><b>${dinero(saldo)}</b></td></tr>`;
    const ventana = window.open("", "_blank", "width=900,height=700");
    if (!ventana) return;
    ventana.document.write(
      `<!doctype html><html><head><meta charset="utf-8"/><title>${pedido.codigo || "Pedido"}</title><style>body{font-family:Arial,sans-serif;color:#172033;padding:32px}header{display:flex;justify-content:space-between;border-bottom:3px solid #f97316;padding-bottom:18px}.code{font-weight:bold;color:#ea580c}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{padding:11px;border-bottom:1px solid #ddd;text-align:left}.m{text-align:right}.c{text-align:center}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-top:22px}.box{background:#f8fafc;padding:14px;border-radius:10px}.label{font-size:10px;text-transform:uppercase;font-weight:bold;color:#64748b}.total{margin-top:22px;text-align:right;font-size:20px;font-weight:bold}.note{margin-top:20px;padding:14px;background:#fff7ed;border-radius:10px;white-space:pre-wrap}</style></head><body><header><div><div class="code">${pedido.codigo || "PEDIDO"}</div><h1>Comprobante de pedido</h1></div><div><b>La Cocina de Isa</b><br/>${fecha(pedido.fecha_pedido)}</div></header><section class="grid"><div class="box"><div class="label">Cliente</div><b>${pedido.cliente || "Sin nombre"}</b><br/>${pedido.telefono || "Sin teléfono"}</div><div class="box"><div class="label">Entrega</div>${fecha(pedido.fecha_entrega)} · ${pedido.hora_entrega || "Hora por confirmar"}<br/>${pedido.requiere_envio ? (pedido.entrega_mensajero ? "Mensajería externa" : "Entrega por nuestro equipo") : "Recoge en tienda"}</div><div class="box"><div class="label">Dirección</div>${pedido.direccion || "Recoger en tienda"}<br/>${ubicacion || ""}</div><div class="box"><div class="label">Cobro</div>${pedido.pago_estado || "Pendiente"} · ${pedido.forma_pago || ""}</div></section><table><thead><tr><th>Producto</th><th class="c">Cant.</th><th class="m">Precio</th><th class="m">Subtotal</th></tr></thead><tbody>${filas}</tbody></table><div class="total">Total: ${dinero(total)}</div>${pedido.observaciones ? `<div class="note"><b>Notas</b><br/>${pedido.observaciones}</div>` : ""}<script>window.onload=()=>window.print()<\/script></body></html>`,
    );
    ventana.document.close();
  }
  function imprimirEtiqueta() {
    if (!pedido) return;
    const abierta = imprimirEtiquetaEnvio({
      codigo: pedido.codigo || "Pedido",
      cliente: pedido.cliente || "Sin nombre",
      telefono: pedido.telefono,
      direccion: pedido.direccion,
      departamento: pedido.departamento_entrega,
      municipio: pedido.municipio_entrega,
      zona: pedido.zona_entrega,
      fechaEntrega: fecha(pedido.fecha_entrega),
      horaEntrega: pedido.hora_entrega,
      tipoEntrega: pedido.requiere_envio
        ? pedido.entrega_mensajero ? "Mensajería externa" : "Entrega por nuestro equipo"
        : "Recoger en tienda",
      estadoPago: pedido.pago_estado || "Pendiente",
      metodoPago: pedido.forma_pago || pagos[0]?.metodo,
      total,
      abonado,
      saldo,
      observaciones: pedido.observaciones,
      productos: detalles.map((detalle) => ({
        nombre: detalle.productos?.nombre || "Producto",
        cantidad: Number(detalle.cantidad || 0),
      })),
    });
    if (!abierta) alert("El navegador bloqueó la ventana de impresión. Permite ventanas emergentes para imprimir la etiqueta.");
  }
  function enviarWhatsApp() {
    if (!pedido?.telefono) {
      alert("Este pedido no tiene teléfono.");
      return;
    }
    const texto = `Hola ${pedido.cliente || ""}, te compartimos tu pedido ${pedido.codigo || ""}. Total: ${dinero(total)}. Entrega: ${fecha(pedido.fecha_entrega)}.`;
    window.open(
      `https://wa.me/${pedido.telefono.replace(/\D/g, "")}?text=${encodeURIComponent(texto)}`,
      "_blank",
    );
  }
  function actualizar<K extends keyof Pedido>(campo: K, valor: Pedido[K]) {
    setPedido((actual) => (actual ? { ...actual, [campo]: valor } : actual));
  }

  function agregarProductoAlPedido() {
    const producto = productos.find((item) => item.id === productoAAgregar);
    if (!producto) return;
    setDetalles((actuales) => {
      const existente = actuales.find((item) => item.producto_id === producto.id && Boolean(item.es_cortesia) === agregarCortesia);
      if (existente) {
        return actuales.map((item) =>
          item.producto_id === producto.id && Boolean(item.es_cortesia) === agregarCortesia
            ? { ...item, cantidad: Number(item.cantidad || 0) + 1 }
            : item,
        );
      }
      return [
        ...actuales,
        {
          producto_id: producto.id,
          cantidad: 1,
          precio: agregarCortesia ? 0 : producto.precio_venta || 0,
          costo: producto.costo || 0,
          es_cortesia: agregarCortesia,
          productos: { nombre: producto.nombre },
        },
      ];
    });
    setProductoAAgregar("");
    setAgregarCortesia(false);
  }

  function cambiarCantidadDetalle(indice: number, cambio: number) {
    setDetalles((actuales) =>
      actuales.map((detalle, posicion) =>
        posicion === indice
          ? { ...detalle, cantidad: Math.max(1, Number(detalle.cantidad || 1) + cambio) }
          : detalle,
      ),
    );
  }

  function quitarDetalle(indice: number) {
    setDetalles((actuales) => actuales.filter((_, posicion) => posicion !== indice));
  }

  async function actualizarEstadoRapido(campo: "estado" | "pago_estado", valor: string) {
    if (!pedido) return;
    if (campo === "estado" && valor === "Cancelado" && !window.confirm("¿Confirmas que deseas cancelar este pedido? No se podrá emitir FEL mientras esté cancelado.")) return;
    setActualizandoEstado(true);
    if (campo === "pago_estado") {
      if (valor === "Pendiente") {
        alert("El estado de pago se calcula con los abonos registrados. Para corregir un cobro utiliza un ajuste autorizado; no se eliminan pagos para conservar la trazabilidad.");
        setActualizandoEstado(false);
        return;
      }
      if (saldo <= 0) { setActualizandoEstado(false); return; }
      setCobroPendiente(valor === "Pagado" ? "Pagado" : "Pago parcial");
      setMontoCobro(valor === "Pagado" ? saldo.toFixed(2) : "");
      setMetodoCobro("");
      setActualizandoEstado(false);
      return;
    }
    const { error } = await supabase.rpc("cambiar_estado_pedido_seguro", { p_pedido_id: pedido.id, p_estado: valor });
    setActualizandoEstado(false);
    if (error) { alert(`No se pudo actualizar: ${error.message}`); return; }
    await cargarPedido();
  }

  async function reactivarPedido() {
    if (!pedido || pedido.estado !== "Cancelado") return;
    if (errorMovimientosPago) {
      alert("No se pudo verificar la caja. Intenta actualizar antes de reactivar este pedido.");
      return;
    }
    if (movimientosPago.some((movimiento) => movimiento.origen === "devolucion_pago")) {
      alert("Este pedido tiene dinero devuelto. Para reactivarlo, primero concilia los cobros con Caja; el pago original no vuelve a estar disponible.");
      return;
    }
    if (!window.confirm("¿Reactivar este pedido como Pendiente con fecha de entrega de hoy? Los pagos registrados se conservarán. Después podrás avanzar a Producción y las demás etapas.")) return;
    setActualizandoEstado(true);
    const { data, error } = await supabase.rpc("reactivar_pedido_cancelado", { p_pedido_id: pedido.id });
    setActualizandoEstado(false);
    if (error) { alert(`No se pudo reactivar: ${error.message}`); return; }
    await cargarPedido();
    if (Number(data?.pagado || 0) === 0) {
      alert("Pedido reactivado como Pendiente para hoy. No hay abonos registrados en el CRM; revisa el cobro antes de marcarlo como Pagado.");
    }
  }

  async function registrarCobroRapido() {
    if (!pedido || !cobroPendiente) return;
    const monto = cobroPendiente === "Pagado" ? saldo : Number(montoCobro);
    if (!Number.isFinite(monto) || monto <= 0 || monto > saldo) {
      alert("Ingresa un monto válido que no supere el saldo pendiente.");
      return;
    }
    if (!metodoCobro) { alert("Selecciona el medio de pago utilizado."); return; }
    setActualizandoEstado(true);
    const { error } = await supabase.rpc("registrar_abono_pedido", { p_pedido_id: pedido.id, p_monto: monto, p_metodo: metodoCobro, p_referencia: null });
    setActualizandoEstado(false);
    if (error) { alert(`No se pudo registrar el pago: ${error.message}`); return; }
    setCobroPendiente(null);
    await cargarPedido();
  }

  async function registrarDevolucion(pago: Pago) {
    if (!pedido || pedido.estado !== "Cancelado" || devolviendoPagoId || errorMovimientosPago) return;
    if (factura?.estado === "Emitida") {
      alert("Este pedido tiene una factura emitida. Revisa primero el ajuste documental correspondiente antes de registrar la devolución.");
      return;
    }
    const hoyGuatemala = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Guatemala", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const origen = movimientosPago.find((movimiento) => movimiento.origen === "pago" && movimiento.origen_id === pago.id && movimiento.tipo === "Ingreso");
    if (!origen || !origen.cuenta) {
      alert("No se encontró el cobro original en caja. Concílialo antes de registrar la devolución.");
      return;
    }
    if (movimientosPago.some((movimiento) => movimiento.origen === "devolucion_pago" && movimiento.origen_id === pago.id)) return;
    if (!fechaDevolucion || fechaDevolucion < (pago.fecha || "") || fechaDevolucion > hoyGuatemala || !referenciaDevolucion.trim()) {
      alert("Indica la fecha real de devolución (entre la fecha del pago y hoy) y una referencia o motivo.");
      return;
    }
    if (!window.confirm(`¿Confirmas que ya devolviste ${dinero(pago.monto)} al cliente? Esto registrará una salida de caja; no enviará dinero automáticamente.`)) return;
    setDevolviendoPagoId(pago.id);
    try {
      const { data: sesion } = await supabase.auth.getSession();
      if (!sesion.session?.access_token) throw new Error("Tu sesión expiró. Ingresa nuevamente.");
      const respuesta = await fetch("/api/caja/devolver-pago", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sesion.session.access_token}` },
        body: JSON.stringify({ pagoId: pago.id, fecha: fechaDevolucion, referencia: referenciaDevolucion.trim() }),
      });
      const resultado = await respuesta.json() as { error?: string; duplicated?: boolean };
      if (!respuesta.ok) throw new Error(resultado.error || "No se pudo registrar la devolución");
      setReferenciaDevolucion("");
      await cargarPedido();
      if (resultado.duplicated) alert("Este pago ya tenía una devolución registrada; no se duplicó.");
    } catch (error) {
      alert(error instanceof Error ? error.message : "No se pudo registrar la devolución");
    } finally {
      setDevolviendoPagoId(null);
    }
  }

  async function emitirFEL() {
    if (!pedido?.cliente_id) return;
    if (pedido.estado === "Cancelado") { alert("No puedes emitir FEL de un pedido cancelado."); return; }
    if (!pagoConfirmado) { alert("Marca el pedido como Pagado antes de emitir FEL."); return; }
    if (!datosFiscalesCompletos) { alert("Completa NIT, razón social y dirección fiscal antes de emitir FEL."); return; }
    if (!window.confirm("¿Confirmas que deseas preparar la emisión FEL de este pedido? Una factura certificada no se edita.")) return;
    setFacturando(true);
    try {
      const { data: sesion } = await supabase.auth.getSession();
      if (!sesion.session?.access_token) throw new Error("Tu sesión expiró. Ingresa nuevamente.");
      const respuesta = await fetch("/api/fel/emitir", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${sesion.session.access_token}` }, body: JSON.stringify({ pedidoId: pedido.id }) });
      const resultado = await respuesta.json() as { error?: string; pendienteConfiguracion?: boolean };
      if (!respuesta.ok) throw new Error(resultado.error || "No se pudo preparar la factura");
      alert(resultado.pendienteConfiguracion ? "Factura preparada. Falta conectar las credenciales del certificador FEL para emitir el DTE legal." : "Factura FEL emitida.");
      await cargarPedido();
    } catch (error) { alert(error instanceof Error ? error.message : "No se pudo preparar la factura"); }
    finally { setFacturando(false); }
  }

  if (cargando)
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 text-sm font-semibold text-slate-500">
        Cargando pedido…
      </main>
    );
  if (!pedido)
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50">
        <div className="text-center">
          <p className="font-bold text-slate-800">
            No encontramos este pedido.
          </p>
          <Link
            href="/pedidos/lista"
            className="mt-3 inline-block text-sm font-bold text-orange-600"
          >
            Volver a pedidos
          </Link>
        </div>
      </main>
    );

  const input =
    "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-orange-400 focus:ring-4 focus:ring-orange-100";
  return (
    <main className="min-h-screen bg-[#f7f7f8] px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <Link
              href="/pedidos/lista"
              className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-orange-600"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Volver a pedidos
            </Link>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="rounded-lg bg-orange-100 px-2.5 py-1 font-mono text-xs font-black text-orange-700">
                {pedido.codigo || "SIN CÓDIGO"}
              </span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${etiquetaEstado(pedido.estado)}`}
              >
                {pedido.estado || "Pendiente"}
              </span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${pedido.pago_estado === "Pagado" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}
              >
                {pedido.pago_estado || "Pago pendiente"}
              </span>
            </div>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-950">
              Pedido de {pedido.cliente || "cliente"}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Vista operativa, de cobro y preparación para facturación
              electrónica.
            </p>
            <p className="mt-2 text-xs font-semibold text-slate-500">
              Registrado por: {pedido.creado_por_nombre || "No disponible (pedido creado antes de esta mejora)"}
            </p>
            {responsableNombre && <p className="mt-1 text-xs font-semibold text-orange-700">Seguimiento asignado a: {responsableNombre}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setEditando(!editando)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:border-orange-300 hover:text-orange-700"
            >
              <Pencil className="h-4 w-4" /> {editando ? "Cancelar" : "Editar"}
            </button>
            {editando && (
              <button
                disabled={guardando}
                onClick={() => void guardarCambios()}
                className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />{" "}
                {guardando ? "Guardando…" : "Guardar cambios"}
              </button>
            )}
            <button
              onClick={imprimir}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
            >
              <Printer className="h-4 w-4" /> Imprimir pedido
            </button>
            <button
              onClick={imprimirEtiqueta}
              className="inline-flex items-center gap-2 rounded-xl border border-orange-300 bg-orange-50 px-4 py-2.5 text-sm font-bold text-orange-800 hover:bg-orange-100"
            >
              <Printer className="h-4 w-4" /> Etiqueta de envío
            </button>
          </div>
        </header>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Metric
                label="Total pedido"
                value={dinero(total)}
                color="text-slate-950"
              />
              <Metric
                label="Cobrado"
                value={dinero(abonado)}
                color="text-emerald-600"
              />
              <Metric
                label="Saldo pendiente"
                value={dinero(saldo)}
                color={saldo > 0 ? "text-rose-600" : "text-emerald-600"}
              />
              <Metric
                label="Entrega"
                value={fecha(pedido.fecha_entrega)}
                color="text-slate-950"
              />
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <SectionTitle
                icon={<UserRound className="h-5 w-5" />}
                title="Cliente y datos fiscales"
                text="Información que necesitarás para emitir FEL."
              />
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {editando ? (
                  <>
                    <Editable label="Cliente" value={pedido.cliente || ""} onChange={(value) => actualizar("cliente", value)} placeholder="Nombre del cliente" />
                    <Editable label="Teléfono" type="tel" value={pedido.telefono || ""} onChange={(value) => actualizar("telefono", value)} placeholder="Número de celular" />
                    <label className="block text-xs font-bold text-slate-600">
                      Método de pago del pedido
                      <select value={pedido.forma_pago || "Efectivo"} onChange={(event) => actualizar("forma_pago", event.target.value)} className={`${input} mt-1.5`}>
                        {pedido.forma_pago && !METODOS_PAGO.includes(pedido.forma_pago) && <option value={pedido.forma_pago}>{pedido.forma_pago} (histórico)</option>}
                        {METODOS_PAGO.map((metodo) => <option key={metodo} value={metodo}>{metodo}</option>)}
                      </select>
                      <span className="mt-1 block font-normal text-slate-500">No cambia el medio de pagos ya registrados.</span>
                    </label>
                  </>
                ) : (
                  <>
                    <Field label="Cliente" value={pedido.cliente || "Sin nombre"} />
                    <Field label="Teléfono" value={pedido.telefono || "Sin teléfono"} />
                    <Field label="Método de pago del pedido" value={pedido.forma_pago || "Sin definir"} />
                  </>
                )}
                {editando ? (
                  <>
                    <Editable
                      label="NIT"
                      value={clienteFiscal?.nit || ""}
                      onChange={(value) =>
                        setClienteFiscal((actual) =>
                          actual ? { ...actual, nit: value } : actual,
                        )
                      }
                      placeholder="CF o NIT del cliente"
                    />
                    <Editable
                      label="Razón social / nombre en factura"
                      value={clienteFiscal?.razon_social || ""}
                      onChange={(value) =>
                        setClienteFiscal((actual) =>
                          actual ? { ...actual, razon_social: value } : actual,
                        )
                      }
                      placeholder="Nombre para factura"
                    />
                    <Editable
                      label="Correo para factura"
                      value={clienteFiscal?.email || ""}
                      onChange={(value) =>
                        setClienteFiscal((actual) =>
                          actual ? { ...actual, email: value } : actual,
                        )
                      }
                      placeholder="correo@cliente.com"
                    />
                    <Editable
                      label="Dirección fiscal"
                      value={clienteFiscal?.direccion || ""}
                      onChange={(value) =>
                        setClienteFiscal((actual) =>
                          actual ? { ...actual, direccion: value } : actual,
                        )
                      }
                      placeholder="Dirección para factura"
                    />
                  </>
                ) : (
                  <>
                    <Field
                      label="NIT"
                      value={clienteFiscal?.nit || "Pendiente"}
                    />
                    <Field
                      label="Razón social"
                      value={clienteFiscal?.razon_social || "Pendiente"}
                    />
                    <Field
                      label="Correo fiscal"
                      value={clienteFiscal?.email || "Pendiente"}
                    />
                    <Field
                      label="Dirección fiscal"
                      value={clienteFiscal?.direccion || "Pendiente"}
                    />
                  </>
                )}
              </div>
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <SectionTitle
                icon={<Truck className="h-5 w-5" />}
                title="Entrega y operación"
                text={
                  pedido.requiere_envio
                    ? "Entrega a domicilio"
                    : "Recoge en tienda"
                }
              />
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {editando ? (
                  <>
                    <label className="block text-xs font-bold text-slate-600">
                      Tipo de entrega
                      <select value={!pedido.requiere_envio ? "recoger" : pedido.entrega_mensajero ? "mensajeria" : "propia"} onChange={(event) => {
                        const tipo = event.target.value;
                        setPedido((actual) => actual ? { ...actual, requiere_envio: tipo !== "recoger", entrega_mensajero: tipo === "mensajeria" } : actual);
                      }} className={`${input} mt-1.5`}>
                        <option value="recoger">Recoger en tienda</option>
                        <option value="propia">Nuestro equipo</option>
                        <option value="mensajeria">Mensajería externa</option>
                      </select>
                    </label>
                    {pedido.requiere_envio && <>
                    <Editable
                      label="Dirección de entrega"
                      value={pedido.direccion || ""}
                      onChange={(value) => actualizar("direccion", value)}
                    />
                    <Editable
                      label="Departamento"
                      value={pedido.departamento_entrega || ""}
                      onChange={(value) =>
                        actualizar("departamento_entrega", value)
                      }
                    />
                    <Editable
                      label="Municipio"
                      value={pedido.municipio_entrega || ""}
                      onChange={(value) =>
                        actualizar("municipio_entrega", value)
                      }
                    />
                    <Editable
                      label="Zona"
                      value={pedido.zona_entrega || ""}
                      onChange={(value) => actualizar("zona_entrega", value)}
                    />
                    </>}
                    <Editable
                      label="Fecha de entrega"
                      type="date"
                      value={pedido.fecha_entrega || ""}
                      onChange={(value) => actualizar("fecha_entrega", value)}
                    />
                    <Editable
                      label="Hora de entrega"
                      value={pedido.hora_entrega || ""}
                      onChange={(value) => actualizar("hora_entrega", value)}
                    />
                    {pedido.requiere_envio && (
                      <label className="block text-xs font-bold text-slate-600">
                        Tarifa de envío al cliente (Q)
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={pedido.envio_tarifa ?? pedido.costo_envio ?? ""}
                          onChange={(event) => actualizar("envio_tarifa", event.target.value)}
                          className={`${input} mt-1.5`}
                        />
                      </label>
                    )}
                    {pedido.requiere_envio && <label className="flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={Boolean(pedido.envio_gratis)} onChange={(event) => actualizar("envio_gratis", event.target.checked)} /> Envío gratis para el cliente</label>}
                    {pedido.requiere_envio && <label className="block text-xs font-bold text-slate-600">Costo real de entregar (Q)<input type="number" min="0" step="0.01" value={pedido.costo_envio_real ?? ""} onChange={(event) => actualizar("costo_envio_real", event.target.value === "" ? null : event.target.value)} className={`${input} mt-1.5`} placeholder="Sin registrar" /></label>}
                    <label className="block text-xs font-bold text-slate-600">Tipo de descuento<select value={pedido.descuento_tipo || "Monto"} onChange={(event) => actualizar("descuento_tipo", event.target.value)} className={`${input} mt-1.5`}><option value="Monto">Monto fijo (Q)</option><option value="Porcentaje">Porcentaje (%)</option></select></label>
                    <label className="block text-xs font-bold text-slate-600">Descuento<input type="number" min="0" max={pedido.descuento_tipo === "Porcentaje" ? 100 : undefined} step="0.01" value={pedido.descuento_valor ?? 0} onChange={(event) => actualizar("descuento_valor", event.target.value)} className={`${input} mt-1.5`} /></label>
                    <label className="block text-xs font-bold text-slate-600">
                      Vendedor responsable
                      <select
                        value={pedido.vendedor || ""}
                        onChange={(event) => actualizar("vendedor", event.target.value)}
                        className={`${input} mt-1.5`}
                      >
                        <option value="">Sin asignar</option>
                        {pedido.vendedor && !VENDEDORES.includes(pedido.vendedor) && (
                          <option value={pedido.vendedor}>{pedido.vendedor} (histórico)</option>
                        )}
                        {VENDEDORES.map((vendedor) => (
                          <option key={vendedor} value={vendedor}>{vendedor}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-bold text-slate-600">
                      Canal de origen
                      <select
                        value={pedido.canal_origen || "Manual"}
                        onChange={(event) => actualizar("canal_origen", event.target.value)}
                        className={`${input} mt-1.5`}
                      >
                        {CANALES_ORIGEN.map((canal) => (
                          <option key={canal.valor} value={canal.valor}>{canal.etiqueta}</option>
                        ))}
                      </select>
                    </label>
                  </>
                ) : (
                  <>
                    <Field
                      label="Dirección"
                      value={pedido.direccion || "Recoger en tienda"}
                      wide
                    />
                    <Field
                      label="Ubicación"
                      value={ubicacion || "Sin ubicación registrada"}
                    />
                    <Field
                      label="Tipo de entrega"
                      value={pedido.requiere_envio ? (pedido.entrega_mensajero ? "Mensajería externa" : "Nuestro equipo") : "Recoger en tienda"}
                    />
                    {pedido.requiere_envio && (
                      <Field label="Envío al cliente" value={pedido.envio_gratis ? "Gratis" : dinero(envio)} />
                    )}
                    {pedido.requiere_envio && <Field label="Costo real de entregar" value={costoEnvioConocido ? dinero(pedido.costo_envio_real) : "Sin registrar"} />}
                    <Field label="Descuento" value={dinero(descuento)} />
                    <Field
                      label="Responsable"
                      value={pedido.vendedor || "Sin asignar"}
                    />
                    <Field
                      label="Canal de origen"
                      value={CANALES_ORIGEN.find((canal) => canal.valor === (pedido.canal_origen || "Manual"))?.etiqueta || pedido.canal_origen || "Manual"}
                    />
                    <Field
                      label="Fecha de entrega"
                      value={fecha(pedido.fecha_entrega)}
                    />
                    <Field
                      label="Hora"
                      value={pedido.hora_entrega || "Por confirmar"}
                    />
                  </>
                )}
              </div>
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 px-5 py-5 sm:px-6">
                <SectionTitle
                  icon={<Package className="h-5 w-5" />}
                  title="Productos del pedido"
                  text={`${detalles.length} producto${detalles.length === 1 ? "" : "s"} registrados`}
                />
              </div>
              <div className="divide-y divide-slate-100">
                {editando && puedeEditarProductos && (
                  <div className="flex flex-col gap-2 bg-orange-50 px-5 py-4 sm:flex-row sm:items-end sm:px-6">
                    <label className="min-w-0 flex-1 text-xs font-bold text-slate-700">
                      Agregar producto
                      <select
                        value={productoAAgregar}
                        onChange={(event) => setProductoAAgregar(event.target.value)}
                        className={`${input} mt-1.5`}
                      >
                        <option value="">Selecciona un producto</option>
                        {productos.map((producto) => (
                          <option key={producto.id} value={producto.id}>
                            {producto.nombre || "Producto"} · {dinero(producto.precio_venta)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" checked={agregarCortesia} onChange={(event) => setAgregarCortesia(event.target.checked)} /> Cortesía (Q0)</label>
                    <button
                      type="button"
                      onClick={agregarProductoAlPedido}
                      disabled={!productoAAgregar}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      <Plus className="h-4 w-4" /> Agregar
                    </button>
                  </div>
                )}
                {detalles.map((detalle, indice) => (
                  <div
                    key={detalle.id || indice}
                    className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {detalle.productos?.nombre || "Producto"} {detalle.es_cortesia && <span className="text-emerald-700">· Cortesía</span>}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {detalle.cantidad || 0} × {dinero(detalle.precio)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {editando && puedeEditarProductos && (
                        <div className="flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white">
                          <button type="button" onClick={() => cambiarCantidadDetalle(indice, -1)} className="p-2 text-slate-600 hover:bg-slate-50" aria-label="Reducir cantidad"><Minus className="h-3.5 w-3.5" /></button>
                          <span className="w-8 text-center text-sm font-black text-slate-800">{detalle.cantidad || 0}</span>
                          <button type="button" onClick={() => cambiarCantidadDetalle(indice, 1)} className="p-2 text-slate-600 hover:bg-slate-50" aria-label="Aumentar cantidad"><Plus className="h-3.5 w-3.5" /></button>
                        </div>
                      )}
                      <p className="whitespace-nowrap text-base font-black text-slate-950">
                        {dinero(Number(detalle.precio || 0) * Number(detalle.cantidad || 0))}
                      </p>
                      {editando && puedeEditarProductos && (
                        <button type="button" onClick={() => quitarDetalle(indice)} disabled={detalles.length === 1} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:text-slate-300" aria-label="Quitar producto"><Trash2 className="h-4 w-4" /></button>
                      )}
                    </div>
                  </div>
                ))}
                {editando && !puedeEditarProductos && (
                  <p className="bg-amber-50 px-5 py-3 text-xs font-semibold text-amber-800 sm:px-6">
                    Los productos se bloquean al iniciar producción o después de facturar, para que el inventario y los costos no se alteren. El vendedor y los datos de entrega sí se pueden actualizar.
                  </p>
                )}
              </div>
              <div className="bg-slate-50 px-5 py-4 sm:px-6">
                <div className="ml-auto max-w-xs space-y-2 text-sm">
                  <Line label="Productos" value={dinero(subtotal)} />
                  {descuento > 0 && <Line label="Descuento" value={`−${dinero(descuento)}`} />}
                  {pedido.requiere_envio && <Line label="Envío" value={pedido.envio_gratis ? "Gratis" : dinero(envio)} />}
                  <div className="mt-3 flex justify-between border-t border-slate-200 pt-3 text-lg font-black text-slate-950">
                    <span>Total</span>
                    <span>{dinero(total)}</span>
                  </div>
                </div>
              </div>
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <SectionTitle
                icon={<ClipboardList className="h-5 w-5" />}
                title="Notas e indicaciones"
                text="Información para producción, reparto y atención."
              />
              {editando ? (
                <textarea
                  value={pedido.observaciones || ""}
                  onChange={(event) =>
                    actualizar("observaciones", event.target.value)
                  }
                  rows={5}
                  className={`${input} mt-5 resize-y`}
                  placeholder="Indicaciones especiales del pedido"
                />
              ) : (
                <p className="mt-5 whitespace-pre-wrap rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                  {pedido.observaciones || "Sin observaciones."}
                </p>
              )}
            </section>
          </div>
          <aside className="space-y-6 xl:sticky xl:top-6 xl:self-start">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="font-bold text-slate-950">Estado del pedido</h2>
              <p className="mt-1 text-xs text-slate-500">Actualiza la operación y el pago sin editar todo el pedido.</p>
              <div className="mt-4 space-y-3">
                {pedido.estado === "Cancelado" ? (
                  <div className="rounded-xl border border-orange-200 bg-orange-50 p-3">
                    <p className="text-xs font-bold text-orange-900">Pedido cancelado</p>
                    <p className="mt-1 text-xs leading-5 text-orange-800">Puedes devolverlo a Pendiente con entrega para hoy. El saldo se recalculará con los pagos registrados; luego podrás avanzar por las etapas normales.</p>
                    <button type="button" disabled={actualizandoEstado} onClick={() => void reactivarPedido()} className="mt-3 w-full rounded-lg bg-orange-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-60">{actualizandoEstado ? "Reactivando…" : "Reactivar como Pendiente"}</button>
                  </div>
                ) : <label className="block text-xs font-bold text-slate-600">Pedido<select value={pedido.estado || "Pendiente"} disabled={actualizandoEstado} onChange={(event) => void actualizarEstadoRapido("estado", event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800">{ESTADOS_PEDIDO.map((estado) => <option key={estado}>{estado}</option>)}</select></label>}
                <label className="block text-xs font-bold text-slate-600">Pago<select value={pedido.pago_estado || "Pendiente"} disabled={actualizandoEstado || pedido.estado === "Cancelado"} onChange={(event) => void actualizarEstadoRapido("pago_estado", event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 disabled:bg-slate-100">{ESTADOS_PAGO.map((estado) => <option key={estado}>{estado}</option>)}</select></label>
                {cobroPendiente && <div className="space-y-3 rounded-xl border border-orange-200 bg-orange-50 p-4">
                  <p className="text-sm font-bold text-slate-900">Registrar {cobroPendiente === "Pagado" ? "pago completo" : "abono"}</p>
                  <p className="text-xs text-slate-600">Saldo pendiente: {dinero(saldo)}</p>
                  {cobroPendiente === "Pago parcial" && <label className="block text-xs font-bold text-slate-700">Monto recibido<input type="number" min="0.01" max={saldo} step="0.01" value={montoCobro} onChange={(event) => setMontoCobro(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" /></label>}
                  <label className="block text-xs font-bold text-slate-700">Medio de pago<select required value={metodoCobro} onChange={(event) => setMetodoCobro(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"><option value="">Selecciona un medio</option>{METODOS_PAGO.map((metodo) => <option key={metodo} value={metodo}>{metodo}</option>)}</select></label>
                  <div className="flex gap-2"><button type="button" disabled={actualizandoEstado} onClick={() => void registrarCobroRapido()} className="rounded-xl bg-slate-950 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">{actualizandoEstado ? "Guardando…" : "Guardar pago"}</button><button type="button" disabled={actualizandoEstado} onClick={() => setCobroPendiente(null)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700">Cancelar</button></div>
                </div>}
              </div>
              {pedido.estado === "Cancelado" && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700">La emisión FEL sigue bloqueada hasta reactivar el pedido y confirmar su pago.</p>}
            </section>
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="bg-slate-950 p-5 text-white">
                <div className="flex items-center gap-2">
                  <WalletCards className="h-5 w-5 text-orange-400" />
                  <h2 className="font-bold">Cobro y pagos</h2>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Control de cuenta por cobrar.
                </p>
              </div>
              <div className="p-5">
                <div className="mb-4 flex items-center justify-between rounded-xl bg-rose-50 px-3 py-3">
                  <span className="text-xs font-bold text-rose-700">
                    {pedido.estado === "Cancelado" ? "Abonos históricos (antes de devoluciones)" : "Saldo pendiente"}
                  </span>
                  <b className="text-lg text-rose-700">{dinero(pedido.estado === "Cancelado" ? abonadoRegistrado : saldo)}</b>
                </div>
                {pedido.estado === "Cancelado" && pagos.length > 0 && (
                  <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                    <b>Devoluciones de pagos</b>
                    <p className="mt-1">Registra esto solo después de devolver el dinero. El pago original permanece en el historial y cada pago admite una sola devolución completa. Se usa la misma cuenta del cobro original.</p>
                    {errorMovimientosPago && <p className="mt-2 font-bold text-rose-700">No se pudo verificar la caja; las devoluciones están bloqueadas.</p>}
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <label>Fecha real de devolución<input type="date" value={fechaDevolucion} onChange={(event) => setFechaDevolucion(event.target.value)} className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2" /></label>
                      <label>Referencia o motivo<input value={referenciaDevolucion} onChange={(event) => setReferenciaDevolucion(event.target.value)} maxLength={180} placeholder="Ej. transferencia confirmada" className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2" /></label>
                    </div>
                  </div>
                )}
                {pagos.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">
                    Aún no hay pagos registrados.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {pagos.map((pago) => (
                      <div
                        key={pago.id}
                        className="rounded-xl border border-slate-100 p-3"
                      >
                        <div className="flex justify-between gap-3">
                          <b className="text-sm text-slate-900">
                            {dinero(pago.monto)}
                          </b>
                          <span className="text-xs text-slate-500">
                            {fecha(pago.fecha)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {pago.metodo || "Sin método"}
                          {pago.referencia ? ` · ${pago.referencia}` : ""}
                        </p>
                        {pedido.estado === "Cancelado" && (() => {
                          const devolucion = movimientosPago.find((movimiento) => movimiento.origen === "devolucion_pago" && movimiento.origen_id === pago.id);
                          const cobroEnCaja = movimientosPago.some((movimiento) => movimiento.origen === "pago" && movimiento.origen_id === pago.id);
                          return devolucion
                            ? <p className="mt-2 text-xs font-bold text-emerald-700">Devuelto {fecha(devolucion.fecha)} · {dinero(devolucion.monto)}</p>
                            : <button type="button" onClick={() => void registrarDevolucion(pago)} disabled={!cobroEnCaja || errorMovimientosPago || Boolean(devolviendoPagoId)} className="mt-2 rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50">{devolviendoPagoId === pago.id ? "Registrando…" : cobroEnCaja ? "Registrar devolución" : "Cobro sin conciliar"}</button>;
                        })()}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="bg-orange-600 p-5 text-white">
                <div className="flex items-center gap-2">
                  <FileText className="h-5 w-5" />
                  <h2 className="font-bold">Facturación FEL</h2>
                </div>
                <p className="mt-1 text-xs text-orange-100">
                  Estado documental del pedido.
                </p>
              </div>
              <div className="p-5">
                {factura ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-emerald-700">
                      <CheckCircle2 className="h-5 w-5" />
                      <b className="text-sm">
                        {factura.estado || "Factura registrada"}
                      </b>
                    </div>
                    <Field
                      label="Serie y número"
                      value={
                        [factura.serie, factura.numero]
                          .filter(Boolean)
                          .join("-") || "Pendiente"
                      }
                    />
                    <Field
                      label="UUID FEL"
                      value={factura.uuid_fel || "Pendiente"}
                    />
                    <Field
                      label="Emitida"
                      value={
                        factura.emitida_at
                          ? new Date(factura.emitida_at).toLocaleString("es-GT")
                          : "Pendiente"
                      }
                    />
                    {factura.error_fel && (
                      <p className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
                        {factura.error_fel}
                      </p>
                    )}
                  </div>
                ) : (
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      Pendiente de emitir
                    </p>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      Se emitirá aquí al conectar un certificador FEL
                      autorizado.
                    </p>
                    <div
                      className={`mt-4 rounded-xl p-3 text-xs font-semibold ${datosFiscalesCompletos ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}
                    >
                      <ShieldCheck className="mr-1 inline h-4 w-4" />{" "}
                      {datosFiscalesCompletos
                        ? "Datos fiscales listos para facturar."
                        : "Faltan NIT, razón social o dirección fiscal."}
                    </div>
                    <button onClick={() => void emitirFEL()} disabled={!pagoConfirmado || !datosFiscalesCompletos || facturando} className="mt-4 w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-bold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-slate-300">
                      {facturando ? "Preparando factura…" : pagoConfirmado ? "Confirmar y emitir FEL" : "Pendiente de pago"}
                    </button>
                    {pagoConfirmado && datosFiscalesCompletos && <p className="mt-2 text-center text-xs text-slate-500">Se solicitará confirmación antes de emitir el documento fiscal.</p>}
                  </div>
                )}
              </div>
            </section>
            <button
              onClick={enviarWhatsApp}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" /> Enviar por WhatsApp
            </button>
            <Link
              href="/pedidos/lista"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm font-bold text-slate-700 hover:border-orange-300 hover:text-orange-700"
            >
              Volver a pedidos <ChevronRight className="h-4 w-4" />
            </Link>
          </aside>
        </div>
      </div>
    </main>
  );
}

function SectionTitle({
  icon,
  title,
  text,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="rounded-xl bg-orange-50 p-2 text-orange-600">{icon}</div>
      <div>
        <h2 className="font-bold text-slate-950">{title}</h2>
        <p className="text-xs text-slate-500">{text}</p>
      </div>
    </div>
  );
}
function Metric({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
        {label === "Cobrado" ? "Pagado" : label}
      </p>
      <p className={`mt-2 text-xl font-black ${color}`}>{value}</p>
    </div>
  );
}
function Field({
  label,
  value,
  wide,
}: {
  label: string;
  value: string;
  wide?: boolean;
}) {
  return (
    <div className={wide ? "md:col-span-2" : ""}>
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
        {label}
      </p>
      <p className="mt-1 break-words text-sm font-semibold text-slate-800">
        {value}
      </p>
    </div>
  );
}
function Editable({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <label>
      <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-orange-400 focus:ring-4 focus:ring-orange-100"
      />
    </label>
  );
}
function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-slate-600">
      <span>{label}</span>
      <b className="text-slate-900">{value}</b>
    </div>
  );
}
