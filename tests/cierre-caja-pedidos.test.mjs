import assert from "node:assert/strict";
import test from "node:test";
import { calcularCierreCajaPedidos } from "../lib/cierre-caja-pedidos.ts";

const pedido = (id, total, fecha_pedido, fecha_entrega, estado, entregado_en = null) => ({ id, total, fecha_pedido, fecha_creacion: `${fecha_pedido}T10:00:00`, fecha_entrega, estado, entregado_en });
const movimiento = (id, tipo, monto, fecha, origen, origen_id, pedido_id, categoria = null) => ({ id, tipo, monto, fecha, origen, origen_id, pedido_id, categoria });

test("anticipo de diciembre y saldo de enero pertenecen a un solo pedido", () => {
  const pedidos = [pedido("p1", 300, "2026-12-30", "2027-01-02", "Entregado", "2027-01-02T12:00:00Z")];
  const movimientos = [
    movimiento("c1", "Ingreso", 100, "2026-12-30", "pago", "a1", "p1"),
    movimiento("c2", "Ingreso", 200, "2027-01-02", "pago", "a2", "p1"),
  ];
  const diciembre = calcularCierreCajaPedidos(movimientos, pedidos, "2026-12-01", "2026-12-31");
  const enero = calcularCierreCajaPedidos(movimientos, pedidos, "2027-01-01", "2027-01-31");
  assert.equal(diciembre.cantidad, 1);
  assert.equal(diciembre.ventas, 300);
  assert.equal(diciembre.cobrado, 100);
  assert.equal(diciembre.anticipos, 100);
  assert.equal(diciembre.pendiente, 200);
  assert.equal(enero.cantidad, 0);
  assert.equal(enero.cobrado, 200);
  assert.equal(enero.anticipos, 0);
});

test("la fecha programada no sustituye la entrega real", () => {
  const pedidos = [pedido("p3", 100, "2026-12-15", "2026-12-30", "Entregado", "2027-01-03T11:00:00Z")];
  const movimientos = [movimiento("c4", "Ingreso", 100, "2026-12-15", "pago", "a4", "p3")];
  const diciembre = calcularCierreCajaPedidos(movimientos, pedidos, "2026-12-01", "2026-12-31");
  assert.equal(diciembre.anticipos, 100);
});

test("sin historial verificable la entrega no libera el anticipo", () => {
  const pedidos = [pedido("p4", 100, "2026-12-15", "2026-12-20", "Entregado")];
  const movimientos = [movimiento("c5", "Ingreso", 100, "2026-12-15", "pago", "a5", "p4")];
  const diciembre = calcularCierreCajaPedidos(movimientos, pedidos, "2026-12-01", "2026-12-31");
  assert.equal(diciembre.anticipos, 100);
});

test("devolución ligada a un pago no duplica gasto y deja historial bruto", () => {
  const pedidos = [pedido("p2", 50, "2026-12-20", "2026-12-21", "Cancelado")];
  const movimientos = [
    movimiento("c3", "Ingreso", 50, "2026-12-20", "pago", "a3", "p2"),
    movimiento("d1", "Gasto", 50, "2026-12-22", "devolucion_pago", "a3", "p2", "Devolución de pedido"),
    movimiento("d1-repetido", "Gasto", 50, "2026-12-22", "devolucion_pago", "a3", "p2", "Devolución de pedido"),
  ];
  const diciembre = calcularCierreCajaPedidos(movimientos, pedidos, "2026-12-01", "2026-12-31");
  assert.equal(diciembre.cantidad, 0);
  assert.equal(diciembre.cobrado, 50);
  assert.equal(diciembre.devuelto, 50);
  assert.equal(diciembre.porGrupo.get("Devoluciones"), 50);
  assert.equal(diciembre.anticipos, 0);
});
