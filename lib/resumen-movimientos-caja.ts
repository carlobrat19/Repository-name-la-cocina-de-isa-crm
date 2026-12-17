type Monto = number | string | null;
export type MovimientoCajaResumen = { tipo: string | null; monto: Monto; fecha: string | null };

/** Resume movimientos registrados por fecha de caja; las transferencias no son ingreso ni gasto. */
export function resumirMovimientosCaja(movimientos: MovimientoCajaResumen[], desde = "", hasta = "") {
  let ingresos = 0;
  let gastos = 0;
  let ingresosSinMonto = 0;
  let gastosSinMonto = 0;
  let cantidadIngresos = 0;
  let cantidadGastos = 0;
  for (const movimiento of movimientos) {
    const fecha = movimiento.fecha?.slice(0, 10);
    if (!fecha || (desde && fecha < desde) || (hasta && fecha > hasta)) continue;
    const tipo = movimiento.tipo?.trim().toLowerCase();
    if (tipo !== "ingreso" && tipo !== "gasto" && tipo !== "egreso") continue;
    const esIngreso = tipo === "ingreso";
    if (esIngreso) cantidadIngresos++;
    else cantidadGastos++;
    const monto = movimiento.monto == null ? NaN : Number(movimiento.monto);
    if (!Number.isFinite(monto)) {
      if (esIngreso) ingresosSinMonto++;
      else gastosSinMonto++;
      continue;
    }
    if (esIngreso) ingresos += monto;
    else gastos += monto;
  }
  return {
    ingresos: ingresosSinMonto ? null : ingresos,
    gastos: gastosSinMonto ? null : gastos,
    neto: ingresosSinMonto || gastosSinMonto ? null : ingresos - gastos,
    cantidadIngresos,
    cantidadGastos,
    ingresosSinMonto,
    gastosSinMonto,
  };
}
