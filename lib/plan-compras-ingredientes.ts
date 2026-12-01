export type InsumoInventario = {
  id: string;
  nombre: string;
  unidad_base: "g" | "ml" | "unidad";
  stock_actual: number | string;
  stock_minimo: number | string;
  costo_referencia: number | string;
  categoria_insumo: string;
  subcategoria_insumo: string;
};

export type LineaPedidoPendiente = { producto_id: string | null; cantidad: number | string | null };
export type PedidoPendiente = {
  id: string;
  estado: string | null;
  pedido_detalle: LineaPedidoPendiente[] | null;
};
export type ProductoPlan = { id: string; nombre: string; tipo_producto: string | null };
export type RecetaPlan = { id: string; producto_id: string; rendimiento: number | string; activa: boolean };
export type IngredienteRecetaPlan = { receta_id: string; ingrediente_id: string; cantidad: number | string };
export type ComponenteComboPlan = { combo_id: string; producto_id: string; cantidad: number | string };
export type InsumoComboPlan = { combo_id: string; ingrediente_id: string; cantidad: number | string };

export type FilaPlanCompra = InsumoInventario & {
  necesario: number;
  faltante: number;
  costo_faltante: number;
  reposicion: number;
  compra_total: number;
  costo_total: number;
  estado: "Sin existencia" | "Bajo mínimo" | "Disponible";
};

export function combinarNecesidadConInventario(
  ingredientes: InsumoInventario[],
  demanda: Map<string, number>,
): FilaPlanCompra[] {
  return ingredientes.map((ingrediente) => {
    const necesario = demanda.get(ingrediente.id) || 0;
    const stock = Number(ingrediente.stock_actual || 0);
    const minimo = Number(ingrediente.stock_minimo || 0);
    const faltante = Math.max(0, necesario - Math.max(0, stock));
    const reposicion = Math.max(0, minimo - Math.max(0, stock - necesario));
    const compra_total = faltante + reposicion;
    return {
      ...ingrediente, necesario, faltante, reposicion, compra_total,
      costo_faltante: faltante * Number(ingrediente.costo_referencia || 0),
      costo_total: compra_total * Number(ingrediente.costo_referencia || 0),
      estado: stock <= 0 ? "Sin existencia" as const : minimo > 0 && stock <= minimo ? "Bajo mínimo" as const : "Disponible" as const,
    };
  });
}
export function calcularPlanCompras({
  ingredientes, pedidos, productos, recetas, ingredientesReceta,
  componentesCombo, insumosCombo, pedidosConsumidos = [],
}: {
  ingredientes: InsumoInventario[];
  pedidos: PedidoPendiente[];
  productos: ProductoPlan[];
  recetas: RecetaPlan[];
  ingredientesReceta: IngredienteRecetaPlan[];
  componentesCombo: ComponenteComboPlan[];
  insumosCombo: InsumoComboPlan[];
  pedidosConsumidos?: string[];
}): { filas: FilaPlanCompra[]; sinReceta: string[]; pedidosConsiderados: number } {
  const productoPorId = new Map(productos.map((producto) => [producto.id, producto]));
  const recetaPorProducto = new Map(recetas.filter((receta) => receta.activa).map((receta) => [receta.producto_id, receta]));
  const lineasReceta = new Map<string, IngredienteRecetaPlan[]>();
  const componentesPorCombo = new Map<string, ComponenteComboPlan[]>();
  const insumosPorCombo = new Map<string, InsumoComboPlan[]>();
  for (const linea of ingredientesReceta) lineasReceta.set(linea.receta_id, [...(lineasReceta.get(linea.receta_id) || []), linea]);
  for (const linea of componentesCombo) componentesPorCombo.set(linea.combo_id, [...(componentesPorCombo.get(linea.combo_id) || []), linea]);
  for (const linea of insumosCombo) insumosPorCombo.set(linea.combo_id, [...(insumosPorCombo.get(linea.combo_id) || []), linea]);

  const consumidos = new Set(pedidosConsumidos);
  const pendientes = pedidos.filter((pedido) => pedido.estado === "Pendiente" && !consumidos.has(pedido.id));
  const demanda = new Map<string, number>();
  const sinReceta = new Set<string>();
  const sumar = (id: string, cantidad: number) => {
    if (Number.isFinite(cantidad) && cantidad > 0) demanda.set(id, (demanda.get(id) || 0) + cantidad);
  };
  const agregarProducto = (productoId: string, cantidad: number) => {
    const producto = productoPorId.get(productoId);
    if (!producto) { sinReceta.add(`Producto sin ficha (${productoId})`); return; }
    if (producto.tipo_producto === "reventa") return;
    const receta = recetaPorProducto.get(productoId);
    const rendimiento = Number(receta?.rendimiento || 0);
    if (!receta || rendimiento <= 0) { sinReceta.add(producto.nombre); return; }
    for (const linea of lineasReceta.get(receta.id) || []) sumar(linea.ingrediente_id, Number(linea.cantidad) * cantidad / rendimiento);
  };

  for (const pedido of pendientes) {
    for (const linea of pedido.pedido_detalle || []) {
      const cantidad = Number(linea.cantidad || 0);
      if (!linea.producto_id || !Number.isFinite(cantidad) || cantidad <= 0) continue;
      const producto = productoPorId.get(linea.producto_id);
      if (!producto) { sinReceta.add(`Producto sin ficha (${linea.producto_id})`); continue; }
      if (producto.tipo_producto === "combo") {
        for (const componente of componentesPorCombo.get(producto.id) || [])
          agregarProducto(componente.producto_id, cantidad * Number(componente.cantidad));
        for (const insumo of insumosPorCombo.get(producto.id) || [])
          sumar(insumo.ingrediente_id, cantidad * Number(insumo.cantidad));
      } else agregarProducto(producto.id, cantidad);
    }
  }

  return {
    filas: combinarNecesidadConInventario(ingredientes, demanda),
    sinReceta: [...sinReceta].sort((a, b) => a.localeCompare(b, "es")),
    pedidosConsiderados: pendientes.length,
  };
}
