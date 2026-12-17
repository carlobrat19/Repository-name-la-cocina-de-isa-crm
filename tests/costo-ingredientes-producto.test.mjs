import assert from "node:assert/strict";
import test from "node:test";
import { calcularCostoIngredientesProducto } from "../lib/costo-ingredientes-producto.ts";

const recetas = [{ producto_id: "pollo", rendimiento: 2, receta_ingredientes: [{ cantidad: 100, ingredientes: { costo_referencia: 0.1 } }] }];
const componentes = [{ combo_id: "box", producto_id: "pollo", cantidad: 2 }];
const insumos = [{ combo_id: "box", ingrediente_id: "caja", cantidad: 1 }];
const ingredientes = [{ id: "caja", costo_referencia: 3 }];

test("incluye recetas de componentes e insumos directos de la box", () => {
  assert.equal(calcularCostoIngredientesProducto("pollo", recetas, componentes, insumos, ingredientes), 5);
  assert.equal(calcularCostoIngredientesProducto("box", recetas, componentes, insumos, ingredientes), 13);
});

test("un componente sin receta o un insumo sin precio no se convierte en costo cero", () => {
  assert.equal(calcularCostoIngredientesProducto("box", recetas, [{ combo_id: "box", producto_id: "sin-receta", cantidad: 1 }], insumos, ingredientes), null);
  assert.equal(calcularCostoIngredientesProducto("box", recetas, componentes, insumos, [{ id: "caja", costo_referencia: null }]), null);
});

test("rechaza ciclos de boxes", () => {
  assert.equal(calcularCostoIngredientesProducto("box", recetas, [{ combo_id: "box", producto_id: "box", cantidad: 1 }], [], ingredientes), null);
});
