"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { moneda } from "@/lib/crm";
import TendenciaProductos, { type DetalleParaTendencia, type PedidoParaTendencia } from "./tendencia-productos";

export type ProductoReporte = { clave: string; producto: string; categoria: string; cantidad: number; venta: number; costo: number };
type Metrica = "venta" | "ganancia" | "cantidad";

const metricas: { clave: Metrica; nombre: string; color: string }[] = [
  { clave: "venta", nombre: "Dinero que entra", color: "#f97316" },
  { clave: "ganancia", nombre: "Ganancia bruta", color: "#059669" },
  { clave: "cantidad", nombre: "Unidades vendidas", color: "#2563eb" },
];
const valorProducto = (producto: ProductoReporte, metrica: Metrica) => metrica === "ganancia" ? producto.venta - producto.costo : producto[metrica];

export default function ProductosReportes({ productos, pedidos, detalles, desde, hasta }: { productos: ProductoReporte[]; pedidos: PedidoParaTendencia[]; detalles: DetalleParaTendencia[]; desde: string; hasta: string }) {
  const [metrica, setMetrica] = useState<Metrica>("venta");
  const [busqueda, setBusqueda] = useState("");
  const [categoria, setCategoria] = useState("Todas");
  const categorias = useMemo(() => ["Todas", ...Array.from(new Set(productos.map((item) => item.categoria))).sort()], [productos]);
  const filtrados = useMemo(() => productos.filter((item) =>
    (categoria === "Todas" || item.categoria === categoria) &&
    `${item.producto} ${item.categoria}`.toLocaleLowerCase("es").includes(busqueda.trim().toLocaleLowerCase("es"))
  ), [productos, categoria, busqueda]);
  const ordenados = useMemo(() => [...filtrados].sort((a, b) => valorProducto(b, metrica) - valorProducto(a, metrica) || a.producto.localeCompare(b.producto, "es")), [filtrados, metrica]);
  const liderVentas = [...filtrados].sort((a, b) => b.venta - a.venta)[0];
  const liderGanancia = [...filtrados].sort((a, b) => (b.venta - b.costo) - (a.venta - a.costo))[0];
  const liderCantidad = [...filtrados].sort((a, b) => b.cantidad - a.cantidad)[0];
  const grafica = ordenados.slice(0, 10).map((item) => ({ nombre: item.producto, valor: valorProducto(item, metrica) }));
  const metricaActual = metricas.find((item) => item.clave === metrica)!;

  return <div className="space-y-6">
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-xl font-black text-slate-950">Resultados por producto</h2>
      <p className="mt-1 text-sm text-slate-600">Usa los filtros generales de Reportes. Los pedidos cancelados no se incluyen.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <input aria-label="Buscar producto" placeholder="Buscar producto o categoría" value={busqueda} onChange={(event) => setBusqueda(event.target.value)} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm"/>
        <select aria-label="Filtrar categoría de producto" value={categoria} onChange={(event) => setCategoria(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">{categorias.map((item) => <option key={item}>{item}</option>)}</select>
      </div>
    </section>
    <section className="grid gap-4 md:grid-cols-3" aria-label="Productos líderes">
      {[
        { titulo: "Más dinero que entra", item: liderVentas, valor: liderVentas?.venta, color: "bg-orange-50 text-orange-800" },
        { titulo: "Mayor ganancia bruta", item: liderGanancia, valor: liderGanancia ? liderGanancia.venta - liderGanancia.costo : null, color: "bg-emerald-50 text-emerald-800" },
        { titulo: "Mayor cantidad", item: liderCantidad, valor: liderCantidad?.cantidad, color: "bg-blue-50 text-blue-800" },
      ].map((lider) => <article key={lider.titulo} className={`rounded-2xl p-5 shadow-sm ${lider.color}`}><p className="text-xs font-bold uppercase tracking-wide">{lider.titulo}</p><p className="mt-3 text-lg font-black text-slate-950">{lider.item?.producto || "Sin datos"}</p><p className="mt-1 text-2xl font-black">{lider.valor === null || lider.valor === undefined ? "—" : lider.titulo === "Mayor cantidad" ? `${lider.valor} unidades` : moneda(lider.valor)}</p></article>)}
    </section>
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-black text-slate-950">Comparación gráfica</h2><p className="mt-1 text-sm text-slate-600">Los 10 productos principales por la medida elegida. La tabla inferior muestra todos.</p></div><div className="flex flex-wrap gap-2" aria-label="Medida de la gráfica">{metricas.map((item) => <button key={item.clave} type="button" onClick={() => setMetrica(item.clave)} aria-pressed={metrica === item.clave} className={`rounded-xl px-3 py-2 text-sm font-bold ${metrica === item.clave ? "bg-slate-950 text-white" : "border border-slate-200 text-slate-700"}`}>{item.nombre}</button>)}</div></div>
      {grafica.length ? <div className="mt-6 h-[440px] w-full"><ResponsiveContainer width="100%" height="100%"><BarChart data={grafica} layout="vertical" margin={{ top: 0, right: 20, bottom: 0, left: 15 }}><CartesianGrid strokeDasharray="3 3" horizontal={false}/><XAxis type="number" tickFormatter={(n: number) => metrica === "cantidad" ? String(n) : `Q${n.toLocaleString("es-GT")}`}/><YAxis dataKey="nombre" type="category" width={175} tick={{ fontSize: 11 }} tickFormatter={(nombre: string) => nombre.length > 25 ? `${nombre.slice(0, 23)}…` : nombre}/><Tooltip formatter={(n) => metrica === "cantidad" ? `${n} unidades` : moneda(Number(n))}/><Bar dataKey="valor" name={metricaActual.nombre} fill={metricaActual.color} radius={[0, 5, 5, 0]}/></BarChart></ResponsiveContainer></div> : <p className="mt-6 text-sm text-slate-500">No hay productos con estos filtros.</p>}
    </section>
    <TendenciaProductos pedidos={pedidos} detalles={detalles} desde={desde} hasta={hasta}/>
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-xl font-black text-slate-950">Tabla completa · {ordenados.length} productos</h2>
      <p className="mt-1 text-sm text-slate-600">Ordenada por {metricaActual.nombre.toLocaleLowerCase("es")}. Ganancia bruta = ventas del producto menos costo guardado en el pedido; no descuenta IVA, comisiones, envío ni gastos generales.</p>
      <div role="region" aria-label="Tabla desplazable de productos" tabIndex={0} className="mt-5 overflow-auto rounded-xl border border-slate-100 focus:outline-2 focus:outline-offset-2 focus:outline-orange-500"><table className="w-full min-w-[620px] text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="px-3 py-3">Producto</th><th className="px-3 py-3 text-right">Cantidad</th><th className="px-3 py-3 text-right">Ventas</th><th className="px-3 py-3 text-right">Ganancia bruta</th></tr></thead><tbody>{ordenados.map((producto) => <tr key={producto.clave} className="border-t border-slate-100"><td className="px-3 py-3"><p className="font-bold text-slate-900">{producto.producto}</p><p className="text-xs text-slate-500">{producto.categoria}</p></td><td className="px-3 py-3 text-right">{producto.cantidad}</td><td className="px-3 py-3 text-right font-bold">{moneda(producto.venta)}</td><td className="px-3 py-3 text-right font-bold text-emerald-700">{moneda(producto.venta - producto.costo)}</td></tr>)}{!ordenados.length && <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-500">No hay productos con estos filtros.</td></tr>}</tbody></table></div>
    </section>
  </div>;
}
