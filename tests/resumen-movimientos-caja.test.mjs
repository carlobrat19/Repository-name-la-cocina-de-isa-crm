import assert from "node:assert/strict";
import test from "node:test";
import { resumirMovimientosCaja } from "../lib/resumen-movimientos-caja.ts";

test("separa ingresos, gastos y transferencias por fecha del movimiento", () => {
  const movimientos = [
    { tipo: "Ingreso", fecha: "2026-12-30", monto: 100 },
    { tipo: "Ingreso", fecha: "2027-01-02", monto: 200 },
    { tipo: "Gasto", fecha: "2026-12-31", monto: 40 },
    { tipo: "Transferencia", fecha: "2026-12-31", monto: 500 },
  ];
  assert.deepEqual(resumirMovimientosCaja(movimientos, "2026-12-01", "2026-12-31"), {
    ingresos: 100, gastos: 40, neto: 60, cantidadIngresos: 1, cantidadGastos: 1, ingresosSinMonto: 0, gastosSinMonto: 0,
  });
});

test("no presenta como cero un ingreso sin monto", () => {
  const resumen = resumirMovimientosCaja([{ tipo: "Ingreso", fecha: "2026-12-17", monto: null }]);
  assert.equal(resumen.ingresos, null);
  assert.equal(resumen.neto, null);
});
