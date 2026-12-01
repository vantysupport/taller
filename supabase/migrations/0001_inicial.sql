-- repar.mecanic: esquema inicial.
-- Cada cuenta es un taller y solo puede ver y modificar sus propios datos (RLS).
-- Las llaves foráneas incluyen user_id para que un registro nunca apunte a datos de otro taller.

create table public.perfiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  nombre_taller text not null default 'repar.mecanic' check (char_length(nombre_taller) between 1 and 120),
  telefono text not null default '' check (char_length(telefono) <= 40),
  direccion text not null default '' check (char_length(direccion) <= 200),
  moneda text not null default '$' check (char_length(moneda) between 1 and 5),
  decimales smallint not null default 0 check (decimales between 0 and 2),
  prefijo_pais text not null default '56' check (prefijo_pais ~ '^[0-9]{1,4}$')
);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  telefono text not null check (char_length(btrim(telefono)) between 1 and 40),
  -- Vacío: la app lo calcula según las visitas.
  tipo text check (tipo in ('nuevo','antiguo')),
  correo text,
  documento text,
  notas text,
  creado_en timestamptz not null default now(),
  unique (id, user_id)
);

create table public.vehiculos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cliente_id uuid not null,
  tipo text not null check (tipo in (
    'sedan','hatchback','station','coupe','convertible','suv','todoterreno','pickup','minivan','furgon','van','camion','tracto','bus'
  )),
  marca text not null check (char_length(btrim(marca)) between 1 and 60),
  modelo text not null check (char_length(btrim(modelo)) between 1 and 80),
  version text,
  codigo_sii text,
  anio smallint check (anio between 1900 and 2100),
  placa text check (char_length(placa) <= 10),
  vin text check (char_length(vin) <= 25),
  color text,
  km integer check (km >= 0),
  puertas smallint check (puertas between 0 and 10),
  combustible text,
  transmision text,
  traccion text,
  motor text,
  cilindros smallint check (cilindros between 0 and 24),
  potencia text,
  aceite text,
  refrigerante text,
  neumaticos text,
  bateria text,
  -- Foto de una orden usada como portada. Si se borra, la app vuelve a la foto referencial.
  foto uuid,
  notas text,
  -- Resumen de la IA y la huella de los datos con que se hizo.
  resumen text check (char_length(resumen) <= 2000),
  resumen_clave text,
  resumen_en timestamptz,
  creado_en timestamptz not null default now(),
  unique (id, user_id),
  foreign key (cliente_id, user_id) references public.clientes (id, user_id) on delete cascade
);
-- Una misma patente no puede repetirse dentro del taller.
create unique index vehiculos_placa_unica on public.vehiculos (user_id, placa) where placa is not null;
create index vehiculos_cliente on public.vehiculos (cliente_id, user_id);

create table public.ordenes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  numero integer not null default 0,
  cliente_id uuid not null,
  vehiculo_id uuid not null,
  estado text not null default 'recibido'
    check (estado in ('recibido','terminado','cancelado')),
  motivo text,
  diagnostico text,
  notas text,
  km_ingreso integer check (km_ingreso >= 0),
  nivel_combustible smallint check (nivel_combustible between 0 and 4),
  fecha_prometida date,
  -- Valor acordado. Vacío: la app suma los trabajos.
  valor numeric(14,2) check (valor >= 0),
  iniciado_en timestamptz,
  terminado_en timestamptz,
  entregado_en timestamptz,
  creado_en timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, numero),
  foreign key (cliente_id, user_id) references public.clientes (id, user_id) on delete cascade,
  foreign key (vehiculo_id, user_id) references public.vehiculos (id, user_id) on delete cascade
);
create index ordenes_vehiculo on public.ordenes (vehiculo_id, user_id);
create index ordenes_cliente on public.ordenes (cliente_id, user_id);

create table public.trabajos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  orden_id uuid not null,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 300),
  detalle text,
  piezas text[] not null default '{}',
  estado text not null default 'pendiente' check (estado in ('pendiente','en_proceso','hecho')),
  urgente boolean not null default false,
  mano_obra numeric(14,2) not null default 0 check (mano_obra >= 0),
  repuestos numeric(14,2) not null default 0 check (repuestos >= 0),
  iniciado_en timestamptz,
  hecho_en timestamptz,
  creado_en timestamptz not null default now(),
  unique (id, orden_id, user_id),
  foreign key (orden_id, user_id) references public.ordenes (id, user_id) on delete cascade
);
create index trabajos_orden on public.trabajos (orden_id, user_id);

create table public.eventos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  orden_id uuid not null,
  tipo text not null default 'cambio' check (tipo in ('nota','trabajo','cobro','voz','cambio')),
  texto text not null check (char_length(texto) between 1 and 2000),
  creado_en timestamptz not null default now(),
  -- Se llena al corregir el registro a mano.
  editado_en timestamptz,
  -- Precio adicional: se suma al total de la orden.
  precio numeric(14,2) check (precio > 0),
  -- Comentario de otro registro de la misma orden.
  padre_id uuid check (padre_id <> id),
  -- Avance de un trabajo de la misma orden. Si se borra el trabajo, el avance se conserva.
  trabajo_id uuid,
  unique (id, orden_id, user_id),
  foreign key (orden_id, user_id) references public.ordenes (id, user_id) on delete cascade,
  foreign key (padre_id, orden_id, user_id) references public.eventos (id, orden_id, user_id) on delete cascade,
  foreign key (trabajo_id, orden_id, user_id) references public.trabajos (id, orden_id, user_id) on delete set null (trabajo_id)
);
create index eventos_trabajo on public.eventos (trabajo_id) where trabajo_id is not null;
create index eventos_padre on public.eventos (padre_id) where padre_id is not null;
create index eventos_orden on public.eventos (orden_id, user_id);

create table public.fotos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  orden_id uuid not null,
  ruta text not null,
  descripcion text,
  tipo text not null default 'foto' check (tipo in ('foto','video')),
  -- La nota o el comentario donde se publicó. Vacío: es una foto de la visita.
  evento_id uuid,
  creado_en timestamptz not null default now(),
  foreign key (orden_id, user_id) references public.ordenes (id, user_id) on delete cascade,
  foreign key (evento_id, orden_id, user_id) references public.eventos (id, orden_id, user_id) on delete cascade
);
create index fotos_evento on public.fotos (evento_id) where evento_id is not null;
create index fotos_orden on public.fotos (orden_id, user_id);

create table public.pagos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  orden_id uuid not null,
  monto numeric(14,2) not null check (monto > 0),
  metodo text not null default 'otro' check (metodo in ('efectivo','transferencia','tarjeta','otro')),
  nota text check (char_length(nota) <= 300),
  creado_en timestamptz not null default now(),
  foreign key (orden_id, user_id) references public.ordenes (id, user_id) on delete cascade
);
create index pagos_orden on public.pagos (orden_id, user_id);

-- Lo que gasta el taller. Si se borra la orden, el gasto se conserva sin ella.
create table public.gastos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  orden_id uuid,
  monto numeric(14,2) not null check (monto > 0),
  categoria text not null default 'otro' check (categoria in ('repuestos','insumos','herramientas','arriendo','servicios','sueldos','otro')),
  detalle text not null check (char_length(btrim(detalle)) between 1 and 300),
  creado_en timestamptz not null default now(),
  foreign key (orden_id, user_id) references public.ordenes (id, user_id) on delete set null (orden_id)
);
create index gastos_orden on public.gastos (orden_id, user_id) where orden_id is not null;
create index gastos_fecha on public.gastos (user_id, creado_en);

-- Visitas programadas. Se borran con su cliente. Si solo se borra el vehículo, la cita se conserva.
create table public.citas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cliente_id uuid,
  vehiculo_id uuid,
  fecha timestamptz not null,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  telefono text not null default '' check (char_length(telefono) <= 40),
  vehiculo text not null default '' check (char_length(vehiculo) <= 160),
  motivo text not null default '' check (char_length(motivo) <= 300),
  -- Minutos antes de la cita. Vacío: sin aviso.
  aviso_min integer default 60 check (aviso_min between 0 and 10080),
  estado text not null default 'pendiente' check (estado in ('pendiente','atendida','cancelada')),
  creado_en timestamptz not null default now(),
  editado_en timestamptz,
  foreign key (cliente_id, user_id) references public.clientes (id, user_id) on delete cascade,
  foreign key (vehiculo_id, user_id) references public.vehiculos (id, user_id) on delete set null (vehiculo_id)
);
create index citas_fecha on public.citas (user_id, fecha);
create index citas_cliente on public.citas (cliente_id, user_id) where cliente_id is not null;
create index citas_vehiculo on public.citas (vehiculo_id, user_id) where vehiculo_id is not null;

-- Numeración correlativa por taller. El candado evita números repetidos si dos equipos guardan a la vez.
create function public.asignar_numero_orden()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  select coalesce(max(o.numero), 0) + 1 into new.numero
  from public.ordenes o
  where o.user_id = new.user_id;
  return new;
end;
$$;
revoke execute on function public.asignar_numero_orden() from public, anon;

create trigger ordenes_numero
before insert on public.ordenes
for each row execute function public.asignar_numero_orden();

-- Guarda un ingreso completo o nada: cliente, vehículo, orden, trabajos y primer evento.
-- Usa los permisos de quien llama, así que RLS se aplica igual.
create function public.registrar_ingreso(
  p_cliente jsonb,
  p_vehiculo jsonb,
  p_orden jsonb,
  p_trabajos jsonb,
  p_evento jsonb
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_c public.clientes := jsonb_populate_record(null::public.clientes, p_cliente);
  v_v public.vehiculos := jsonb_populate_record(null::public.vehiculos, p_vehiculo);
  v_o public.ordenes := jsonb_populate_record(null::public.ordenes, p_orden);
  v_numero integer;
begin
  insert into public.clientes (id, nombre, telefono, tipo)
  values (v_c.id, v_c.nombre, v_c.telefono, v_c.tipo)
  on conflict (id) do update set nombre = excluded.nombre, telefono = excluded.telefono, tipo = excluded.tipo;

  insert into public.vehiculos (
    id, cliente_id, tipo, marca, modelo, version, codigo_sii, anio, placa, vin, color, km, puertas,
    combustible, transmision, traccion, motor, cilindros, potencia
  )
  values (
    v_v.id, v_v.cliente_id, v_v.tipo, v_v.marca, v_v.modelo, v_v.version, v_v.codigo_sii, v_v.anio, v_v.placa, v_v.vin,
    v_v.color, v_v.km, v_v.puertas, v_v.combustible, v_v.transmision, v_v.traccion, v_v.motor, v_v.cilindros, v_v.potencia
  )
  on conflict (id) do update set
    cliente_id = excluded.cliente_id, tipo = excluded.tipo, marca = excluded.marca, modelo = excluded.modelo,
    version = excluded.version, codigo_sii = excluded.codigo_sii, anio = excluded.anio, placa = excluded.placa,
    vin = excluded.vin, color = excluded.color, km = excluded.km, puertas = excluded.puertas,
    combustible = excluded.combustible, transmision = excluded.transmision, traccion = excluded.traccion,
    motor = excluded.motor, cilindros = excluded.cilindros, potencia = excluded.potencia;

  insert into public.ordenes (id, cliente_id, vehiculo_id, motivo, km_ingreso, nivel_combustible, fecha_prometida)
  values (v_o.id, v_o.cliente_id, v_o.vehiculo_id, v_o.motivo, v_o.km_ingreso, v_o.nivel_combustible, v_o.fecha_prometida)
  returning numero into v_numero;

  insert into public.trabajos (id, orden_id, titulo, detalle, piezas, urgente)
  select t.id, v_o.id, t.titulo, t.detalle, coalesce(t.piezas, '{}'), coalesce(t.urgente, false)
  from jsonb_populate_recordset(null::public.trabajos, p_trabajos) as t;

  insert into public.eventos (id, orden_id, texto)
  values ((p_evento ->> 'id')::uuid, v_o.id, p_evento ->> 'texto');

  return v_numero;
end;
$$;
revoke execute on function public.registrar_ingreso(jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.registrar_ingreso(jsonb, jsonb, jsonb, jsonb, jsonb) to authenticated;

-- Seguridad por filas: la misma regla en todas las tablas.
do $$
declare
  t text;
begin
  foreach t in array array['perfiles','clientes','vehiculos','ordenes','trabajos','eventos','fotos','pagos','gastos','citas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy "Solo el propio taller" on public.%I for all to authenticated
         using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end;
$$;

-- Fotos y videos, de hasta 50 MB cada uno: carpeta privada. Cada taller solo entra a la carpeta con su propio id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 52428800, array['image/jpeg','video/mp4','video/webm','video/quicktime']);

create policy "Ver fotos propias" on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Subir fotos propias" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Borrar fotos propias" on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
