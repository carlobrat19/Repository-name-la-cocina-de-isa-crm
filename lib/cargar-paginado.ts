import { supabase } from "@/lib/supabase";
import { acumularPaginas } from "@/lib/paginacion";

type Filtro = { columna: string; valor: string };

/** Carga el historial completo en bloques, sin depender del límite por consulta de Supabase. */
export async function cargarPaginado(
  tabla: string,
  columnas: string,
  ordenarPor: string[],
  filtros: Filtro[] = [],
) {
  return acumularPaginas<Record<string, unknown>>(async (desde, hasta) => {
    let consulta = supabase.from(tabla).select(columnas);
    for (const filtro of filtros) consulta = consulta.eq(filtro.columna, filtro.valor);
    for (const columna of ordenarPor) consulta = consulta.order(columna, { ascending: false });
    const { data, error } = await consulta.range(desde, hasta);
    return { data: (data || []) as unknown as Record<string, unknown>[], error };
  });
}
