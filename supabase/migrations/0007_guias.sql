-- Guías de reparación: los apuntes del taller sobre cómo hacer cada trabajo.
-- El vehículo es opcional: una guía puede servir para una marca, un modelo, una carrocería o para todos.
create table public.guias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 160),
  categoria text check (categoria in ('mantencion','motor','inyeccion','refrigeracion','transmision','frenos','suspension','direccion','electricidad','aire','carroceria','otro')),
  marca text check (char_length(marca) <= 60),
  modelo text check (char_length(modelo) <= 80),
  anio_desde integer check (anio_desde between 1950 and 2100),
  anio_hasta integer check (anio_hasta between 1950 and 2100),
  tipo text check (char_length(tipo) <= 30),
  motor text check (char_length(motor) <= 60),
  -- Un paso por línea.
  pasos text not null default '' check (char_length(pasos) <= 20000),
  -- Torques, capacidades y medidas: [{ "nombre": "Aceite", "valor": "4,2 L 5W-30" }].
  datos jsonb not null default '[]' check (jsonb_typeof(datos) = 'array' and jsonb_array_length(datos) <= 40),
  repuestos text check (char_length(repuestos) <= 2000),
  herramientas text check (char_length(herramientas) <= 2000),
  tiempo_min integer check (tiempo_min between 1 and 10000),
  -- Rutas de las fotos en la carpeta privada del taller.
  fotos text[] not null default '{}' check (cardinality(fotos) <= 20),
  fijada boolean not null default false,
  creado_en timestamptz not null default now(),
  editado_en timestamptz,
  check (anio_desde is null or anio_hasta is null or anio_desde <= anio_hasta)
);
create index guias_taller on public.guias (user_id, creado_en);

alter table public.guias enable row level security;
revoke all on public.guias from anon;
grant select, insert, update, delete on public.guias to authenticated;
create policy "Solo el propio taller" on public.guias for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
