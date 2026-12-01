export type LecturaOcr = { texto: string; paginas: number; confianza: number | null };

export async function leerComprobanteOcr(
  archivo: File,
  progreso?: (mensaje: string) => void,
): Promise<LecturaOcr> {
  const esPdf = archivo.type === "application/pdf" || archivo.name.toLowerCase().endsWith(".pdf");
  const imagenes: (File | HTMLCanvasElement)[] = [];
  let textoDigital = "";
  let paginas = 1;
  if (esPdf) {
    progreso?.("Abriendo PDF…");
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
    const tarea = pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) });
    try {
      const documento = await tarea.promise;
      paginas = documento.numPages;
      if (documento.numPages > 5) throw new Error("Para OCR, selecciona un PDF de hasta 5 páginas.");
      for (let numeroPagina = 1; numeroPagina <= documento.numPages; numeroPagina++) {
        const pagina = await documento.getPage(numeroPagina);
        const contenido = await pagina.getTextContent();
        const grupos: { y: number; partes: { x: number; texto: string }[] }[] = [];
        for (const item of contenido.items) {
          if (!("str" in item) || !item.str.trim()) continue;
          const y = item.transform[5];
          let grupo = grupos.find((fila) => Math.abs(fila.y - y) <= 2);
          if (!grupo) { grupo = { y, partes: [] }; grupos.push(grupo); }
          grupo.partes.push({ x: item.transform[4], texto: item.str.trim() });
        }
        const textoPagina = grupos.sort((a, b) => b.y - a.y)
          .map((fila) => fila.partes.sort((a, b) => a.x - b.x).map((parte) => parte.texto).join(" ")).join("\n");
        if (textoPagina.trim().length > 100) {
          textoDigital += `${textoPagina}\n`;
          continue;
        }
        progreso?.(`Preparando página ${numeroPagina} de ${documento.numPages}…`);
        const escala = Math.min(2.5, 2200 / pagina.getViewport({ scale: 1 }).width);
        const viewport = pagina.getViewport({ scale: escala });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const contexto = canvas.getContext("2d");
        if (!contexto) throw new Error("No se pudo preparar la página del PDF.");
        await pagina.render({ canvasContext: contexto, canvas, viewport }).promise;
        imagenes.push(canvas);
      }
    if (!imagenes.length) return { texto: textoDigital, paginas, confianza: null };
    } finally {
      await tarea.destroy();
    }
  } else {
    imagenes.push(archivo);
  }

  progreso?.("Cargando lector de imagen (puede tardar la primera vez)…");
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("spa");
  try {
    const textos = [textoDigital];
    const confianzas: number[] = [];
    for (let indice = 0; indice < imagenes.length; indice++) {
      progreso?.(`Leyendo ${esPdf ? "página" : "imagen"} ${indice + 1} de ${imagenes.length}…`);
      const resultado = await worker.recognize(imagenes[indice], { rotateAuto: true });
      textos.push(resultado.data.text);
      confianzas.push(resultado.data.confidence);
    }
    return {
      texto: textos.filter(Boolean).join("\n"),
      paginas,
      confianza: confianzas.length ? confianzas.reduce((suma, valor) => suma + valor, 0) / confianzas.length : null,
    };
  } finally {
    await worker.terminate();
  }
}
