export type LineaCierre = { pedido_id: string; producto_id: string | null; cantidad: number | string | null; precio: number | string | null; costo: number | string | null; desglose_costo: Record<string, unknown> | null };
export type ProductoCosto = { id: string; tipo_producto: string | null; costo: number | string | null; combo_merma_pct: number | string | null; combo_indirectos_pct: number | string | null; combo_comision_pct: number | string | null; combo_iva_pct: number | string | null; costo_adicional_combo: number | string | null };
export type RecetaCosto = { producto_id: string | null; rendimiento: number | string | null; merma_pct: number | string | null; margen_pct: number | string | null; iva_pct: number | string | null; comision_canal_pct: number | string | null; costos_adicionales: number | string | null; receta_ingredientes: { cantidad: number | string | null; ingredientes: { costo_referencia: number | string | null } | null }[] };
export type ComponenteCosto = { combo_id: string; producto_id: string; cantidad: number | string };
export type InsumoCosto = { combo_id: string; ingrediente_id: string; cantidad: number | string };
export type IngredienteCosto = { id: string; costo_referencia: number | string | null };
type Perfil = { base: number; merma: number; otros: number; preparacion: number; completo: number; ivaPct: number; comisionPct: number };
const num = (valor: unknown): number | null => valor === null || valor === undefined || valor === "" || !Number.isFinite(Number(valor)) ? null : Number(valor);
const noNegativo = (valor: unknown) => { const n = num(valor); return n !== null && n >= 0 ? n : null; };
const pct = (valor: unknown) => noNegativo(valor) ?? 0;

export function perfilesActuales(productos: ProductoCosto[], recetas: RecetaCosto[], componentes: ComponenteCosto[], insumos: InsumoCosto[], ingredientes: IngredienteCosto[]) {
  const productosId = new Map(productos.map((p) => [p.id, p]));
  const recetasId = new Map(recetas.filter((r) => r.producto_id).map((r) => [r.producto_id, r]));
  const costos = new Map(ingredientes.map((i) => [i.id, noNegativo(i.costo_referencia)]));
  const resultado = new Map<string, Perfil>();
  for (const producto of productos) {
    let base: number | null = null; let mermaPct = 0; let preparacionPct = 0; let otros = 0; let ivaPct = 0; let comisionPct = 0;
    if (producto.tipo_producto === "combo") {
      const partes = componentes.filter((c) => c.combo_id === producto.id);
      const directos = insumos.filter((i) => i.combo_id === producto.id);
      if (!partes.length && !directos.length) continue;
      if (partes.some((c) => noNegativo(c.cantidad) === null || noNegativo(productosId.get(c.producto_id)?.costo) === null)
        || directos.some((i) => noNegativo(i.cantidad) === null || costos.get(i.ingrediente_id) == null)) continue;
      base = partes.reduce((s, c) => s + Number(c.cantidad) * Number(productosId.get(c.producto_id)?.costo), 0)
        + directos.reduce((s, i) => s + Number(i.cantidad) * Number(costos.get(i.ingrediente_id)), 0);
      mermaPct = pct(producto.combo_merma_pct); preparacionPct = pct(producto.combo_indirectos_pct);
      otros = pct(producto.costo_adicional_combo); ivaPct = pct(producto.combo_iva_pct); comisionPct = pct(producto.combo_comision_pct);
    } else {
      const receta = recetasId.get(producto.id);
      if (receta?.receta_ingredientes.length) {
        const rendimiento = noNegativo(receta.rendimiento);
        if (!rendimiento || receta.receta_ingredientes.some((i) => noNegativo(i.cantidad) === null || noNegativo(i.ingredientes?.costo_referencia) === null)) continue;
        base = receta.receta_ingredientes.reduce((s, i) => s + Number(i.cantidad) * Number(i.ingredientes?.costo_referencia), 0) / rendimiento;
        mermaPct = pct(receta.merma_pct); preparacionPct = pct(receta.margen_pct); otros = pct(receta.costos_adicionales) / rendimiento;
        ivaPct = pct(receta.iva_pct); comisionPct = pct(receta.comision_canal_pct);
      } else if (producto.tipo_producto === "reventa") {
        base = noNegativo(producto.costo); ivaPct = pct(producto.combo_iva_pct);
      }
    }
    if (base === null) continue;
    const merma = base * mermaPct; const preparacion = (base + merma + otros) * preparacionPct;
    resultado.set(producto.id, { base, merma, otros, preparacion, completo: base + merma + otros + preparacion, ivaPct, comisionPct });
  }
  return resultado;
}

export function calcularCostosCierre(lineas: LineaCierre[], idsPedidos: Set<string>, perfiles: Map<string, Perfil>) {
  const total = { lineas: 0, fotos: 0, estimadas: 0, sinDesglose: 0, venta: 0, ventaCubierta: 0, base: 0, merma: 0, otros: 0, preparacion: 0, costoCompleto: 0, iva: 0, comision: 0, gananciaEstimada: 0 };
  for (const linea of lineas) {
    if (!idsPedidos.has(linea.pedido_id)) continue;
    total.lineas++;
    const cantidad = noNegativo(linea.cantidad); const precio = noNegativo(linea.precio);
    if (cantidad === null || precio === null) { total.sinDesglose++; continue; }
    const venta = cantidad * precio; total.venta += venta;
    const foto = linea.desglose_costo?.version === 1 ? linea.desglose_costo : null;
    let perfil: Perfil | undefined;
    let ivaUnitario: number | null = null; let comisionUnitaria: number | null = null;
    if (foto) {
      const valores = ["base", "merma", "otros_directos", "preparacion", "costo_completo_calculado", "iva_incluido", "comision_estimada"].map((campo) => noNegativo(foto[campo]));
      if (valores.every((valor) => valor !== null)) {
        perfil = { base: valores[0]!, merma: valores[1]!, otros: valores[2]!, preparacion: valores[3]!, completo: valores[4]!, ivaPct: 0, comisionPct: 0 };
        ivaUnitario = valores[5]!; comisionUnitaria = valores[6]!;
      }
    } else if (linea.producto_id) {
      perfil = perfiles.get(linea.producto_id);
      if (perfil) { ivaUnitario = precio - precio / (1 + perfil.ivaPct); comisionUnitaria = (precio - ivaUnitario) * perfil.comisionPct; }
    }
    if (!perfil || ivaUnitario === null || comisionUnitaria === null) { total.sinDesglose++; continue; }
    if (foto) total.fotos++; else total.estimadas++;
    total.ventaCubierta += venta; total.base += perfil.base * cantidad; total.merma += perfil.merma * cantidad;
    total.otros += perfil.otros * cantidad; total.preparacion += perfil.preparacion * cantidad; total.costoCompleto += perfil.completo * cantidad;
    total.iva += ivaUnitario * cantidad; total.comision += comisionUnitaria * cantidad;
    total.gananciaEstimada += venta - (perfil.completo + ivaUnitario + comisionUnitaria) * cantidad;
  }
  return total;
}
