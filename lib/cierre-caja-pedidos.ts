export type MovimientoCierre = {
  id: string;
  tipo: string;
  categoria: string | null;
  monto: number | string;
  fecha: string | null;
  origen: string | null;
  origen_id: string | null;
  pedido_id: string | null;
};

export type PedidoCierre = {
  id: string;
  total: number | string | null;
  estado: string | null;
  fecha_entrega: string | null;
  fecha_pedido: string | null;
  fecha_creacion: string | null;
  entregado_en?: string | null;
};

const numero = (valor: number | string | null) => Number(valor || 0);
const fechaEntregaReal = (valor: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Guatemala", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(valor));

function grupoGasto(categoria: string | null) {
  const nombre = (categoria || "").toLowerCase();
  if (/ingrediente|materia prima|insumo/.test(nombre)) return "Ingredientes";
  if (/empaque|envase|caja/.test(nombre)) return "Empaque";
  if (/entrega|envío|envio|mensajer/.test(nombre)) return "Entrega";
  if (/comisi/.test(nombre)) return "Comisiones";
  if (/devoluci|reembolso/.test(nombre)) return "Devoluciones";
  if (/impuesto|\biva\b|\bisr\b|\bisql\b/.test(nombre)) return "Impuestos pagados";
  if (/nómina|nomina|salario|sueldo|trabajo/.test(nombre)) return "Pago por trabajo";
  if (/retiro|utilidad/.test(nombre)) return "Retiro de utilidades";
  if (/alquiler|local|luz|agua|internet|fijo|servicio/.test(nombre)) return "Gastos fijos";
  return "Otros sin clasificar";
}

export function calcularCierreCajaPedidos(movimientos: MovimientoCierre[], pedidos: PedidoCierre[], inicio: string, fin: string) {
  const dentro = (fecha: string | null) => Boolean(fecha && fecha.slice(0, 10) >= inicio && fecha.slice(0, 10) <= fin);
  const unicos = new Map<string, MovimientoCierre>();
  for (const item of movimientos.filter((movimiento) => dentro(movimiento.fecha))) {
    unicos.set(item.origen && item.origen_id ? `${item.origen}:${item.origen_id}` : item.id, item);
  }
  const filas = [...unicos.values()];
  const cobros = filas.filter((item) => item.tipo === "Ingreso" && item.origen === "pago");
  const devoluciones = filas.filter((item) => item.tipo === "Gasto" && item.origen === "devolucion_pago");
  const gastos = filas.filter((item) => item.tipo === "Gasto");
  const ingresos = filas.filter((item) => item.tipo === "Ingreso");
  const ventas = pedidos.filter((pedido) => dentro(pedido.fecha_pedido || pedido.fecha_creacion) && !/cancelado|anulado/i.test(pedido.estado || ""));
  const pedidosPorId = new Map(pedidos.map((pedido) => [pedido.id, pedido]));
  const porGrupo = new Map<string, number>();
  for (const gasto of gastos) {
    const grupo = grupoGasto(gasto.categoria);
    porGrupo.set(grupo, (porGrupo.get(grupo) || 0) + numero(gasto.monto));
  }
  const devueltoDelMesPorPago = new Map<string, number>();
  for (const devolucion of devoluciones) if (devolucion.origen_id) devueltoDelMesPorPago.set(devolucion.origen_id, (devueltoDelMesPorPago.get(devolucion.origen_id) || 0) + numero(devolucion.monto));
  const anticipos = cobros.reduce((suma, cobro) => {
    const pedido = cobro.pedido_id ? pedidosPorId.get(cobro.pedido_id) : null;
    if (pedido && /entregado/i.test(pedido.estado || "") && pedido.entregado_en && fechaEntregaReal(pedido.entregado_en) <= fin) return suma;
    return suma + numero(cobro.monto) - (cobro.origen_id ? devueltoDelMesPorPago.get(cobro.origen_id) || 0 : 0);
  }, 0);
  const cobradoPorPedido = new Map<string, number>();
  const movimientosHastaCierre = new Map<string, MovimientoCierre>();
  for (const item of movimientos) {
    if (!item.fecha || item.fecha.slice(0, 10) > fin || !["pago", "devolucion_pago"].includes(item.origen || "")) continue;
    movimientosHastaCierre.set(item.origen && item.origen_id ? `${item.origen}:${item.origen_id}` : item.id, item);
  }
  for (const item of movimientosHastaCierre.values()) {
    if (!item.pedido_id) continue;
    const signo = item.origen === "pago" && item.tipo === "Ingreso" ? 1 : item.origen === "devolucion_pago" && item.tipo === "Gasto" ? -1 : 0;
    cobradoPorPedido.set(item.pedido_id, (cobradoPorPedido.get(item.pedido_id) || 0) + signo * numero(item.monto));
  }
  return {
    ventas: ventas.reduce((suma, item) => suma + numero(item.total), 0),
    cantidad: ventas.length,
    pedidosSinTotal: ventas.filter((item) => item.total === null || !Number.isFinite(Number(item.total))).length,
    pendiente: ventas.reduce((suma, item) => suma + Math.max(0, numero(item.total) - (cobradoPorPedido.get(item.id) || 0)), 0),
    cobrado: cobros.reduce((suma, item) => suma + numero(item.monto), 0),
    devuelto: devoluciones.reduce((suma, item) => suma + numero(item.monto), 0),
    gastos: gastos.reduce((suma, item) => suma + numero(item.monto), 0),
    ingresosTotales: ingresos.reduce((suma, item) => suma + numero(item.monto), 0),
    gastosSinDevoluciones: gastos.filter((item) => item.origen !== "devolucion_pago").reduce((suma, item) => suma + numero(item.monto), 0),
    anticipos,
    porGrupo,
    ingresosSinVinculo: filas.filter((item) => item.tipo === "Ingreso" && item.origen !== "pago").reduce((suma, item) => suma + numero(item.monto), 0),
  };
}
