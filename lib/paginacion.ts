/** Reúne bloques completos y descarta resultados parciales si alguna página falla. */
export async function acumularPaginas<T>(
  consultar: (desde: number, hasta: number) => Promise<{ data: T[] | null; error: { message: string } | null }>,
  tamano = 500,
) {
  const filas: T[] = [];
  for (let pagina = 0; ; pagina += 1) {
    const { data, error } = await consultar(pagina * tamano, (pagina + 1) * tamano - 1);
    if (error) return { data: [] as T[], error };
    filas.push(...(data || []));
    if (!data || data.length < tamano) return { data: filas, error: null };
  }
}
