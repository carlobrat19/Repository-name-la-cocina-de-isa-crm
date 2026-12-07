alter table public.pedidos
  add column if not exists fecha_pago_completo_origen text;

alter table public.pedidos
  add constraint pedidos_fecha_pago_completo_origen_check
  check (fecha_pago_completo_origen is null or fecha_pago_completo_origen = 'reconstruida');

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
    if not (tg_op = 'UPDATE'
      and old.fecha_pago_completo is null
      and new.fecha_pago_completo_origen = 'reconstruida'
      and new.fecha_pago_completo is not null
      and old.total is not distinct from new.total) then
      new.fecha_pago_completo := v_fecha;
    end if;
  else
    new.fecha_pago_completo := null;
    new.fecha_pago_completo_origen := null;
  end if;
  if tg_op = 'UPDATE' and old.total is distinct from new.total then
    new.fecha_pago_completo_origen := null;
  end if;
  return new;
end;
$$;

create or replace function private.actualizar_fecha_pago_completo_desde_pago()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.pedidos
      set fecha_pago_completo = null, fecha_pago_completo_origen = null
      where id = old.pedido_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.pedidos
      set fecha_pago_completo = null, fecha_pago_completo_origen = null
      where id = new.pedido_id;
  end if;
  return null;
end;
$$;

with candidatos as (
  select p.id, p.total, x.fecha
  from public.pedidos p
  join lateral (
    select avance.fecha
    from (
      select pg.fecha, pg.created_at, pg.id,
        sum(pg.monto) over (order by pg.created_at, pg.id) as acumulado
      from public.pagos pg where pg.pedido_id = p.id
    ) avance
    where avance.acumulado >= p.total
    order by avance.created_at, avance.id
    limit 1
  ) x on true
  where p.pago_estado = 'Pagado'
    and coalesce(p.saldo_pendiente, 0) <= 0
    and p.total > 0
    and p.fecha_pago_completo is null
)
update public.pedidos p
set fecha_pago_completo = candidatos.fecha,
    fecha_pago_completo_origen = 'reconstruida'
from candidatos
where p.id = candidatos.id;

comment on column public.pedidos.fecha_pago_completo_origen is
  'reconstruida cuando se infiere de pagos históricos; NULL para fechas capturadas automáticamente desde ahora.';
