-- Presupuesto mensual de reportes; no crea movimientos de caja ni altera cobros.
create table if not exists public.presupuestos_caja_mensuales (
  periodo date primary key check (extract(day from periodo) = 1),
  estado text not null default 'borrador' check (estado in ('borrador', 'aprobado')),
  ingredientes numeric(14,2) check (ingredientes >= 0),
  empaque numeric(14,2) check (empaque >= 0),
  entrega numeric(14,2) check (entrega >= 0),
  comisiones numeric(14,2) check (comisiones >= 0),
  gastos_fijos numeric(14,2) check (gastos_fijos >= 0),
  impuestos_pagados numeric(14,2) check (impuestos_pagados >= 0),
  pago_trabajo numeric(14,2) check (pago_trabajo >= 0),
  devoluciones numeric(14,2) check (devoluciones >= 0),
  otros numeric(14,2) check (otros >= 0),
  reserva_fiscal numeric(14,2) check (reserva_fiscal >= 0),
  reposicion numeric(14,2) check (reposicion >= 0),
  colchon numeric(14,2) check (colchon >= 0),
  notas text,
  actualizado_por uuid references auth.users(id) on delete set null,
  actualizado_en timestamptz not null default now(),
  aprobado_en timestamptz,
  constraint presupuesto_aprobado_con_valor check (estado <> 'aprobado' or num_nonnulls(ingredientes, empaque, entrega, comisiones, gastos_fijos, impuestos_pagados, pago_trabajo, devoluciones, otros, reserva_fiscal, reposicion, colchon) > 0)
);

alter table public.presupuestos_caja_mensuales enable row level security;
revoke all on public.presupuestos_caja_mensuales from anon;
grant select, insert, update on public.presupuestos_caja_mensuales to authenticated;

drop policy if exists "reportes consulta presupuestos" on public.presupuestos_caja_mensuales;
create policy "reportes consulta presupuestos" on public.presupuestos_caja_mensuales
  for select to authenticated using ((select private.tiene_modulo_crm('reportes')) or (select private.es_administrador_crm()));
drop policy if exists "administrador crea presupuestos" on public.presupuestos_caja_mensuales;
create policy "administrador crea presupuestos" on public.presupuestos_caja_mensuales
  for insert to authenticated with check ((select private.es_administrador_crm()) and actualizado_por = (select auth.uid()));
drop policy if exists "administrador actualiza presupuestos" on public.presupuestos_caja_mensuales;
create policy "administrador actualiza presupuestos" on public.presupuestos_caja_mensuales
  for update to authenticated using ((select private.es_administrador_crm()))
  with check ((select private.es_administrador_crm()) and actualizado_por = (select auth.uid()));
