-- Se captura el costo vigente cuando se crea o modifica una línea.
-- Las ventas anteriores conservan NULL: no se inventa un desglose retroactivo.
alter table public.pedido_detalle
  add column if not exists desglose_costo jsonb;

-- Fecha efectiva del pago que completó el pedido. Los pedidos anteriores
-- permanecen NULL hasta tener un nuevo evento de pago o una edición de importe.
alter table public.pedidos
  add column if not exists fecha_pago_completo date;

create or replace function private.capturar_desglose_costo_pedido()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_producto public.productos%rowtype;
  v_receta public.recetas_estandar%rowtype;
  v_base numeric := 0;
  v_merma numeric := 0;
  v_otros numeric := 0;
  v_preparacion numeric := 0;
  v_merma_pct numeric := 0;
  v_preparacion_pct numeric := 0;
  v_iva_pct numeric := 0;
  v_comision_pct numeric := 0;
  v_fuente text := 'sin_desglose';
begin
  new.desglose_costo := null;
  select * into v_producto from public.productos where id = new.producto_id;
  if not found then return new; end if;

  if v_producto.tipo_producto = 'combo' and
     (exists (select 1 from public.combo_componentes where combo_id = v_producto.id)
      or exists (select 1 from public.combo_ingredientes where combo_id = v_producto.id)) then
    select coalesce(sum(c.cantidad * coalesce(p.costo, 0)), 0)
      into v_base from public.combo_componentes c
      join public.productos p on p.id = c.producto_id
      where c.combo_id = v_producto.id;
    select v_base + coalesce(sum(c.cantidad * coalesce(i.costo_referencia, 0)), 0)
      into v_base from public.combo_ingredientes c
      join public.ingredientes i on i.id = c.ingrediente_id
      where c.combo_id = v_producto.id;
    v_merma_pct := coalesce(v_producto.combo_merma_pct, 0);
    v_preparacion_pct := coalesce(v_producto.combo_indirectos_pct, 0);
    v_comision_pct := coalesce(v_producto.combo_comision_pct, 0);
    v_iva_pct := coalesce(v_producto.combo_iva_pct, 0);
    v_otros := coalesce(v_producto.costo_adicional_combo, 0);
    v_fuente := 'box';
  else
    select * into v_receta from public.recetas_estandar
      where producto_id = v_producto.id and activa = true
      order by updated_at desc nulls last, id desc limit 1;
    if found and coalesce(v_receta.rendimiento, 0) > 0 and
       exists (select 1 from public.receta_ingredientes where receta_id = v_receta.id) then
      select coalesce(sum(ri.cantidad * coalesce(i.costo_referencia, 0)), 0)
        / v_receta.rendimiento into v_base
        from public.receta_ingredientes ri
        join public.ingredientes i on i.id = ri.ingrediente_id
        where ri.receta_id = v_receta.id;
      v_merma_pct := coalesce(v_receta.merma_pct, 0);
      v_preparacion_pct := coalesce(v_receta.margen_pct, 0);
      v_comision_pct := coalesce(v_receta.comision_canal_pct, 0);
      v_iva_pct := coalesce(v_receta.iva_pct, 0);
      v_otros := coalesce(v_receta.costos_adicionales, 0) / v_receta.rendimiento;
      v_fuente := 'receta';
    elsif v_producto.tipo_producto = 'reventa' then
      v_base := coalesce(new.costo, 0);
      v_iva_pct := coalesce(v_producto.combo_iva_pct, 0);
      v_fuente := 'reventa';
    end if;
  end if;

  if v_fuente = 'sin_desglose' then return new; end if;
  v_merma := v_base * v_merma_pct;
  v_preparacion := (v_base + v_merma + v_otros) * v_preparacion_pct;
  new.desglose_costo := jsonb_build_object(
    'version', 1, 'fuente', v_fuente, 'capturado_en', now(),
    'base', round(v_base, 4), 'merma', round(v_merma, 4),
    'otros_directos', round(v_otros, 4), 'preparacion', round(v_preparacion, 4),
    'costo_completo_calculado', round(v_base + v_merma + v_otros + v_preparacion, 4),
    'costo_guardado', new.costo, 'precio_venta', new.precio,
    'merma_pct', v_merma_pct, 'preparacion_pct', v_preparacion_pct,
    'iva_pct', v_iva_pct, 'comision_pct', v_comision_pct,
    'iva_incluido', round(coalesce(new.precio, 0) - coalesce(new.precio, 0) / (1 + v_iva_pct), 4),
    'comision_estimada', round((coalesce(new.precio, 0) / (1 + v_iva_pct)) * v_comision_pct, 4)
  );
  return new;
end;
$$;

revoke all on function private.capturar_desglose_costo_pedido() from public, anon, authenticated;
drop trigger if exists pedido_detalle_captura_costos on public.pedido_detalle;
create trigger pedido_detalle_captura_costos
before insert or update of producto_id, cantidad, precio, costo, desglose_costo
on public.pedido_detalle for each row
execute function private.capturar_desglose_costo_pedido();

create or replace function private.fecha_pago_completo_pedido()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_pagado numeric;
  v_fecha date;
begin
  select coalesce(sum(monto), 0) into v_pagado
    from public.pagos where pedido_id = new.id;
  if coalesce(new.total, 0) > 0 and v_pagado >= new.total then
    select fecha into v_fecha from public.pagos
      where pedido_id = new.id
      order by created_at desc nulls last, id desc limit 1;
    new.fecha_pago_completo := v_fecha;
  else
    new.fecha_pago_completo := null;
  end if;
  return new;
end;
$$;

revoke all on function private.fecha_pago_completo_pedido() from public, anon, authenticated;
drop trigger if exists pedidos_fecha_pago_completo on public.pedidos;
create trigger pedidos_fecha_pago_completo
before insert or update of total, fecha_pago_completo, pago_estado, saldo_pendiente
on public.pedidos for each row
execute function private.fecha_pago_completo_pedido();

create or replace function private.actualizar_fecha_pago_completo_desde_pago()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.pedidos set fecha_pago_completo = null where id = old.pedido_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.pedidos set fecha_pago_completo = null where id = new.pedido_id;
  end if;
  return null;
end;
$$;

revoke all on function private.actualizar_fecha_pago_completo_desde_pago() from public, anon, authenticated;
drop trigger if exists pagos_actualizan_fecha_completa on public.pagos;
create trigger pagos_actualizan_fecha_completa
after insert or update of pedido_id, monto, fecha or delete
on public.pagos for each row
execute function private.actualizar_fecha_pago_completo_desde_pago();

comment on column public.pedido_detalle.desglose_costo is
  'Foto del costo y porcentajes vigentes al guardar la linea. NULL en ventas historicas sin captura.';
comment on column public.pedidos.fecha_pago_completo is
  'Fecha efectiva del ultimo pago que completo el total; NULL si no consta o falta saldo.';
