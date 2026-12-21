import assert from "node:assert/strict";
import test from "node:test";
import { calcularCostosCierre, perfilesActuales } from "../lib/cierre-caja-costos.ts";

const linea = (pedido_id, producto_id, desglose_costo = null) => ({ pedido_id, producto_id, cantidad: 1, precio: 300, costo: 150, desglose_costo });
const producto = { id: "tamal", tipo_producto: "reventa", costo: 150, combo_iva_pct: 0.12, combo_merma_pct: null, combo_indirectos_pct: null, combo_comision_pct: null, costo_adicional_combo: null };

test("la foto histórica manda sobre el costo actual y el anticipo no cambia el costo económico", () => {
  const foto = { version: 1, base: 100, merma: 20, otros_directos: 5, preparacion: 35, costo_completo_calculado: 160, iva_incluido: 30, comision_estimada: 3 };
  const perfiles = perfilesActuales([producto], [], [], [], []);
  const cierre = calcularCostosCierre([linea("pedido-dic", "tamal", foto)], new Set(["pedido-dic"]), perfiles);
  assert.equal(cierre.fotos, 1);
  assert.equal(cierre.base, 100);
  assert.equal(cierre.merma, 20);
  assert.equal(cierre.preparacion, 35);
  assert.equal(cierre.iva, 30);
  assert.equal(cierre.gananciaEstimada, 107);
});

test("línea antigua se estima con receta actual y marca fuente", () => {
  const receta = { producto_id: "tamal", rendimiento: 2, merma_pct: 0.2, margen_pct: 0.35, iva_pct: 0.12, comision_canal_pct: 0, costos_adicionales: 0, receta_ingredientes: [{ cantidad: 4, ingredientes: { costo_referencia: 10 } }] };
  const perfiles = perfilesActuales([producto], [receta], [], [], []);
  const cierre = calcularCostosCierre([linea("pedido-dic", "tamal")], new Set(["pedido-dic"]), perfiles);
  assert.equal(cierre.estimadas, 1);
  assert.equal(cierre.base, 20);
  assert.equal(cierre.merma, 4);
  assert.ok(Math.abs(cierre.preparacion - 8.4) < 0.000001);
});

test("costo faltante no se convierte en cero ni en ganancia completa", () => {
  const productoPreparado = { ...producto, tipo_producto: "preparado" };
  const receta = { producto_id: "tamal", rendimiento: 1, merma_pct: 0.2, margen_pct: 0.35, iva_pct: 0.12, comision_canal_pct: 0, costos_adicionales: 0, receta_ingredientes: [{ cantidad: 1, ingredientes: { costo_referencia: null } }] };
  const perfiles = perfilesActuales([productoPreparado], [receta], [], [], []);
  const cierre = calcularCostosCierre([linea("pedido-dic", "tamal")], new Set(["pedido-dic"]), perfiles);
  assert.equal(cierre.sinDesglose, 1);
  assert.equal(cierre.ventaCubierta, 0);
  assert.equal(cierre.gananciaEstimada, 0);
});
