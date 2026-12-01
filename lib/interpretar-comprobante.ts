export type LineaLeida = { descripcion: string; cantidad: number; monto: number };
export type BorradorLeido = {
  proveedor: string;
  nit: string;
  numero: string;
  fecha: string;
  total: number | null;
  impuesto: number | null;
  lineas: LineaLeida[];
  advertencias: string[];
};

const monto = (valor: string) => Number(valor.replace(/Q\s*/gi, "").replace(/,/g, "").trim());

function fechaIso(texto: string): string {
  const numerica = texto.match(/\b(\d{1,2})[\/-](\d{1,2})[\/-](20\d{2})\b/);
  if (numerica) {
    const fecha = `${numerica[3]}-${numerica[2].padStart(2, "0")}-${numerica[1].padStart(2, "0")}`;
    return Number.isNaN(Date.parse(`${fecha}T12:00:00Z`)) ? "" : fecha;
  }
  const iso = texto.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  return iso && !Number.isNaN(Date.parse(`${iso[0]}T12:00:00Z`)) ? iso[0] : "";
}

export function interpretarComprobante(textoOcr: string): BorradorLeido {
  const filas = textoOcr.replace(/\r/g, "").split("\n").map((fila) => fila.replace(/\s+/g, " ").trim()).filter(Boolean);
  const texto = filas.join("\n");
  const cabecera = filas.slice(0, 18);
  const proveedor = cabecera.find((fila) => /[a-záéíóúñ]{3}/i.test(fila) &&
    !/^(factura|documento|tributario|electr[oó]nico|r[eé]gimen|nit|direcci[oó]n|fecha|serie|n[uú]mero|autorizaci[oó]n|cliente|tel[eé]fono|sujeto|p[aá]gina)\b/i.test(fila) &&
    !/\b(?:nit|zona|av(?:enida)?\.?|calle|guatemala,|tel[eé]fono)\b/i.test(fila) && fila.length <= 90) || "";
  const nit = texto.match(/\bNIT\s*(?:emisor|del\s+emisor)?\s*[:#]?\s*([0-9][0-9-]{4,12})/i)?.[1] || "";
  const serie = texto.match(/\bSerie\s*[:#]?\s*([A-Z0-9-]{4,})/i)?.[1] || "";
  const numero = texto.match(/\b(?:N[uú]mero\s*(?:de\s*)?(?:DTE|factura)?|No\.)\s*[:#]?\s*(\d{5,})\b/i)?.[1] || "";
  const fechaLinea = filas.find((fila) => /fecha\s*(?:de\s*)?(?:emisi[oó]n|factura)?\s*[:#]?/i.test(fila) && fechaIso(fila));
  const fecha = fechaIso(fechaLinea || texto);
  const totalFila = [...filas].reverse().find((fila) => /\btotal\b/i.test(fila) && !/\bsub\s*total\b|\biva\b|\bimpuesto\b/i.test(fila) && /\d+[.,]\d{2}/.test(fila));
  const totalCoincidencia = totalFila?.match(/(?:Q\s*)?\d[\d,]*\.\d{2}(?!.*\d[\d,]*\.\d{2})/);
  const total = totalCoincidencia ? monto(totalCoincidencia[0]) : null;
  const ivaFila = filas.find((fila) => /\bIVA\b/i.test(fila) && /\d+[.,]\d{2}/.test(fila));
  const ivaCoincidencia = ivaFila?.match(/(?:Q\s*)?\d[\d,]*\.\d{2}(?!.*\d[\d,]*\.\d{2})/);
  const impuesto = ivaCoincidencia ? monto(ivaCoincidencia[0]) : null;

  const lineas: LineaLeida[] = [];
  let enDetalle = false;
  for (const fila of filas) {
    if (/\b(?:descripci[oó]n|cant\.?\s*detalle|art[ií]culos|producto)\b/i.test(fila)) enDetalle = true;
    if (/\b(?:sub\s*total|totales|total\s*(?:tarjeta|factura)?|datos\s+del\s+certificador)\b/i.test(fila)) {
      if (enDetalle) break;
      continue;
    }
    if (!enDetalle && !fecha) continue;
    if (/\b(?:nit|serie|autorizaci[oó]n|fecha|cliente|emisor|direcci[oó]n|tel[eé]fono|impuesto|iva|descuento|cambio|pago|tarjeta|factura|certificaci[oó]n)\b/i.test(fila)) continue;
    const precio = fila.match(/(?:Q\s*)?(\d[\d,]*\.\d{2})\s*$/);
    if (!precio) continue;
    const valor = monto(precio[1]);
    if (!Number.isFinite(valor) || valor <= 0) continue;
    let descripcion = fila.slice(0, precio.index).trim();
    let cantidad = 1;
    const cantidadInicial = descripcion.match(/^(\d{1,3})(?:\s*[xX]\s*|\s+)(?=[A-Za-zÁÉÍÓÚáéíóú])/);
    if (cantidadInicial) {
      cantidad = Number(cantidadInicial[1]);
      descripcion = descripcion.slice(cantidadInicial[0].length).trim();
    }
    descripcion = descripcion.replace(/^\d{4,}\s+/, "").trim();
    if (!/[A-Za-zÁÉÍÓÚáéíóúñÑ]{3}/.test(descripcion) || descripcion.length > 130 || cantidad <= 0) continue;
    lineas.push({ descripcion, cantidad, monto: valor });
  }

  const advertencias: string[] = [];
  if (!proveedor || !nit) advertencias.push("Verifica el proveedor y su NIT.");
  if (!numero || !fecha || total === null) advertencias.push("Verifica número, fecha y total de la factura.");
  if (!lineas.length) advertencias.push("No se identificaron artículos con importe claro; agrégalos manualmente.");
  if (total !== null && lineas.length && Math.abs(lineas.reduce((suma, linea) => suma + linea.monto, 0) - total) > 0.05) {
    advertencias.push("La suma de artículos leídos no coincide con el total; revisa cantidades y líneas faltantes.");
  }
  return { proveedor, nit, numero: [serie, numero].filter(Boolean).join("-"), fecha, total, impuesto, lineas, advertencias };
}
