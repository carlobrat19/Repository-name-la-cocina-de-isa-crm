type Numero = number | string | null | undefined;

export type RecetaCosto = {
  producto_id?: string | null;
  rendimiento?: Numero;
  receta_ingredientes?: { cantidad?: Numero; ingredientes?: { costo_referencia?: Numero } | null }[];
};
export type ComponenteCosto = { combo_id: string; producto_id: string; cantidad: Numero };
export type InsumoCosto = { combo_id: string; ingrediente_id: string; cantidad: Numero };
export type IngredienteCosto = { id: string; costo_referencia: Numero };

/** Devuelve null si falta cualquier receta, precio o componente; nunca convierte datos faltantes en costo cero. */
export function calcularCostoIngredientesProducto(
  productoId: string,
  recetas: RecetaCosto[],
  componentes: ComponenteCosto[],
  insumos: InsumoCosto[],
  ingredientes: IngredienteCosto[],
  visitados = new Set<string>(),
): number | null {
  if (visitados.has(productoId)) return null;
  const siguientes = new Set(visitados).add(productoId);
  const receta = recetas.find((item) => item.producto_id === productoId);
  const partes = componentes.filter((item) => item.combo_id === productoId);
  const directos = insumos.filter((item) => item.combo_id === productoId);
  if (partes.length || directos.length) {
    let total = 0;
    for (const parte of partes) {
      const costo = calcularCostoIngredientesProducto(parte.producto_id, recetas, componentes, insumos, ingredientes, siguientes);
      const cantidad = Number(parte.cantidad);
      if (costo == null || !Number.isFinite(cantidad) || cantidad <= 0) return null;
      total += cantidad * costo;
    }
    for (const directo of directos) {
      const ingrediente = ingredientes.find((item) => item.id === directo.ingrediente_id);
      const cantidad = Number(directo.cantidad);
      const costo = Number(ingrediente?.costo_referencia);
      if (!ingrediente || ingrediente.costo_referencia == null || !Number.isFinite(cantidad) || cantidad <= 0 || !Number.isFinite(costo)) return null;
      total += cantidad * costo;
    }
    return total;
  }
  if (!receta?.receta_ingredientes?.length) return null;
  const rendimiento = Number(receta.rendimiento);
  if (!Number.isFinite(rendimiento) || rendimiento <= 0) return null;
  let total = 0;
  for (const linea of receta.receta_ingredientes) {
    const cantidad = Number(linea.cantidad);
    const costo = Number(linea.ingredientes?.costo_referencia);
    if (linea.cantidad == null || linea.ingredientes?.costo_referencia == null || !Number.isFinite(cantidad) || !Number.isFinite(costo) || cantidad <= 0) return null;
    total += cantidad * costo;
  }
  return total / rendimiento;
}
