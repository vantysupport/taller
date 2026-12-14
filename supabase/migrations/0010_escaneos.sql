-- Escáner automotriz: los códigos de falla y datos en vivo leídos del informe del escáner, con su análisis.
-- Se conserva aunque se borre el vehículo o la visita: guarda su propia marca, modelo y año.
create table public.escaneos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  vehiculo_id uuid references public.vehiculos (id) on delete set null,
  orden_id uuid references public.ordenes (id) on delete set null,
  marca text check (char_length(marca) <= 40),
  modelo text check (char_length(modelo) <= 60),
  anio integer check (anio between 1950 and 2100),
  km integer check (km between 0 and 9999999),
  -- [{ "codigo": "P0301", "descripcion": "...", "modulo": "Motor", "estado": "actual" }]
  codigos jsonb not null default '[]' check (jsonb_typeof(codigos) = 'array' and jsonb_array_length(codigos) <= 40),
  -- [{ "nombre": "...", "valor": "...", "unidad": "°C", "modulo": "Motor" }]
  parametros jsonb not null default '[]' check (jsonb_typeof(parametros) = 'array' and jsonb_array_length(parametros) <= 80),
  analisis jsonb check (analisis is null or jsonb_typeof(analisis) = 'object'),
  creado_en timestamptz not null default now(),
  check (pg_column_size(codigos) + pg_column_size(parametros) + coalesce(pg_column_size(analisis), 0) <= 200000)
);
create index escaneos_taller on public.escaneos (user_id, creado_en);
create index escaneos_vehiculo on public.escaneos (vehiculo_id);
create index escaneos_orden on public.escaneos (orden_id);

alter table public.escaneos enable row level security;
revoke all on public.escaneos from anon;
grant select, insert, update, delete on public.escaneos to authenticated;
create policy "Solo el propio taller" on public.escaneos for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
