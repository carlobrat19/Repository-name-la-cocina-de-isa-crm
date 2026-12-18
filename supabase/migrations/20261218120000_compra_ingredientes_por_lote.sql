-- Registra una compra de mercado completa en una sola transacción.
-- Reutiliza la función individual, sus permisos y el movimiento de caja por línea.
create function public.registrar_compras_ingredientes_lote(
  p_lineas jsonb,
  p_proveedor_id uuid,
  p_fecha_compra date,
  p_categoria text,
  p_nota text,
  p_metodo_pago text,
  p_cuenta_id uuid
)
returns uuid[] language plpgsql security invoker set search_path = public, private as $$
declare
  v_linea jsonb;
  v_ids uuid[] := '{}';
  v_ingrediente_id uuid;
  v_cantidad numeric;
  v_total numeric;
begin
  if jsonb_typeof(p_lineas) is distinct from 'array' or jsonb_array_length(p_lineas) < 1 or jsonb_array_length(p_lineas) > 100 then
    raise exception 'Agrega entre 1 y 100 ingredientes a la compra';
  end if;
  for v_linea in select value from jsonb_array_elements(p_lineas) as linea(value) loop
    if jsonb_typeof(v_linea) is distinct from 'object' then
      raise exception 'Línea de compra no válida';
    end if;
    v_ingrediente_id := nullif(v_linea->>'ingrediente_id', '')::uuid;
    v_cantidad := nullif(v_linea->>'cantidad', '')::numeric;
    v_total := nullif(v_linea->>'total', '')::numeric;
    v_ids := array_append(v_ids, public.registrar_compra_ingrediente_detallada(
      v_ingrediente_id, v_cantidad, v_total, p_proveedor_id, p_fecha_compra,
      p_categoria, p_nota, p_metodo_pago, p_cuenta_id
    ));
  end loop;
  return v_ids;
end;
$$;

revoke all on function public.registrar_compras_ingredientes_lote(jsonb,uuid,date,text,text,text,uuid) from public, anon;
grant execute on function public.registrar_compras_ingredientes_lote(jsonb,uuid,date,text,text,text,uuid) to authenticated;
