-- WhatsApp automático: un programa encendido en un servidor gratis (carpeta «bot») envía los recordatorios de las citas
-- desde el WhatsApp del taller, conectado como «dispositivo vinculado».
-- El programa se identifica con una clave que el taller crea en la app. Aquí solo se guarda su huella (sha256).
-- No usa la clave secreta de Supabase: todo pasa por las funciones de abajo, que solo tocan los datos de ese taller.

create table public.bots (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  clave_hash text not null unique,
  -- esperando: falta conectar el WhatsApp · vincular: el taller pidió el código · codigo: el código está listo
  -- conectado: envía solo · desconectado: WhatsApp cerró la sesión, hay que volver a conectar
  estado text not null default 'esperando' check (estado in ('esperando','vincular','codigo','conectado','desconectado')),
  telefono text not null default '' check (telefono ~ '^[0-9]{0,15}$'),
  codigo text not null default '' check (char_length(codigo) <= 20),
  -- Dirección del servidor, para despertarlo cada 10 minutos.
  url text not null default '' check (url = '' or url ~ '^https://[a-z0-9-]+\.onrender\.com$'),
  -- Última vez que el servidor dio señales de vida.
  visto_en timestamptz,
  -- Desde cuándo envía solo. Lo que tocaba antes queda para enviarlo a mano.
  conectado_en timestamptz,
  creado_en timestamptz not null default now()
);
alter table public.bots enable row level security;
create policy "bots: el taller ve el suyo" on public.bots for select to authenticated using (user_id = (select auth.uid()));

-- La sesión de WhatsApp del servidor. Nadie la lee desde la app: solo las funciones del servidor.
create table public.bot_claves (
  user_id uuid not null references public.bots (user_id) on delete cascade,
  nombre text not null check (char_length(nombre) between 1 and 200),
  valor text not null check (char_length(valor) <= 200000),
  primary key (user_id, nombre)
);
alter table public.bot_claves enable row level security;

-- ---------- Lo que hace el taller desde la app ----------

-- Crea (o cambia) la clave del servidor. Se muestra una sola vez. La sesión anterior de WhatsApp se borra.
create function public.bot_crear()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  clave text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if auth.uid() is null then
    raise exception 'Sin sesión';
  end if;
  insert into public.bots (user_id, clave_hash)
  values (auth.uid(), encode(extensions.digest(clave, 'sha256'), 'hex'))
  on conflict (user_id) do update
    set clave_hash = excluded.clave_hash, estado = 'esperando', telefono = '', codigo = '', url = '', visto_en = null, conectado_en = null;
  delete from public.bot_claves where user_id = auth.uid();
  return clave;
end;
$$;

-- Pide el código para conectar el WhatsApp de ese número. Empieza una sesión nueva.
create function public.bot_vincular(p_telefono text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  numero text := regexp_replace(coalesce(p_telefono, ''), '[^0-9]', '', 'g');
begin
  if auth.uid() is null or char_length(numero) not between 8 and 15 then
    return false;
  end if;
  update public.bots set estado = 'vincular', telefono = numero, codigo = '', conectado_en = null where user_id = auth.uid();
  delete from public.bot_claves where user_id = auth.uid();
  return found;
end;
$$;

-- Apaga el envío automático: el servidor cierra la sesión de WhatsApp al notarlo.
create function public.bot_apagar()
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.bots where user_id = auth.uid();
$$;

revoke execute on function public.bot_crear(), public.bot_vincular(text), public.bot_apagar() from public, anon;
grant execute on function public.bot_crear(), public.bot_vincular(text), public.bot_apagar() to authenticated;

-- ---------- Lo que hace el servidor con su clave ----------

create function public.bot_de(p_clave text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select user_id from public.bots where clave_hash = encode(extensions.digest(coalesce(p_clave, ''), 'sha256'), 'hex');
$$;
revoke execute on function public.bot_de(text) from public, anon, authenticated;

-- Señal de vida. Devuelve qué quiere el taller: {estado, telefono}, o null si la clave ya no vale.
-- Mientras el taller espera el código, el servidor no puede pisar ese pedido con un estado viejo.
create function public.bot_latido(p_clave text, p_estado text default null, p_codigo text default null, p_url text default null)
returns json
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  dueno uuid := public.bot_de(p_clave);
  fila public.bots;
  nuevo text := case when p_estado in ('codigo','conectado','desconectado') then p_estado end;
begin
  if dueno is null then
    return null;
  end if;
  update public.bots b
     set visto_en = now(),
         url = case when p_url ~ '^https://[a-z0-9-]+\.onrender\.com$' then p_url else b.url end,
         estado = case when nuevo is null or (b.estado = 'vincular' and nuevo <> 'codigo') then b.estado else nuevo end,
         codigo = case when nuevo = 'codigo' and b.estado in ('vincular','codigo') then left(coalesce(p_codigo, ''), 20)
                       when nuevo is null or (b.estado = 'vincular' and nuevo <> 'codigo') then b.codigo
                       else '' end,
         conectado_en = case when nuevo = 'conectado' and b.estado <> 'vincular' then coalesce(b.conectado_en, now()) else b.conectado_en end
   where b.user_id = dueno
  returning * into fila;
  return json_build_object('estado', fila.estado, 'telefono', fila.telefono);
end;
$$;

-- La sesión de WhatsApp: leer y guardar por nombre. Guardar null la borra.
create function public.bot_claves_leer(p_clave text, p_nombres text[])
returns table (nombre text, valor text)
language sql
stable
security definer
set search_path = ''
as $$
  select k.nombre, k.valor from public.bot_claves k
  where k.user_id = public.bot_de(p_clave) and k.nombre = any (p_nombres);
$$;

create function public.bot_claves_guardar(p_clave text, p_datos jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  dueno uuid := public.bot_de(p_clave);
begin
  if dueno is null or jsonb_typeof(p_datos) <> 'object' then
    return;
  end if;
  delete from public.bot_claves k
   using jsonb_each(p_datos) d
   where k.user_id = dueno and k.nombre = d.key and jsonb_typeof(d.value) = 'null';
  insert into public.bot_claves (user_id, nombre, valor)
  select dueno, d.key, d.value #>> '{}' from jsonb_each(p_datos) d where jsonb_typeof(d.value) = 'string'
  on conflict (user_id, nombre) do update set valor = excluded.valor;
end;
$$;

-- Lo que la app necesita para armar los mensajes: el taller y sus citas pendientes que aún no pasan.
create function public.bot_trabajo(p_clave text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with dueno as (
    select b.user_id, b.conectado_en from public.bots b
    where b.user_id = public.bot_de(p_clave) and b.estado = 'conectado'
  ),
  c as (
    select ci.* from public.citas ci join dueno d on d.user_id = ci.user_id
    where ci.estado = 'pendiente' and ci.fecha > now() and ci.fecha < now() + interval '120 days'
    order by ci.fecha
    limit 300
  )
  select json_build_object(
    'desde', d.conectado_en,
    'perfil', (select json_build_object('nombre_taller', p.nombre_taller, 'direccion', p.direccion, 'prefijo_pais', p.prefijo_pais)
               from public.perfiles p where p.user_id = d.user_id),
    'citas', coalesce((select json_agg(json_build_object(
                 'id', c.id, 'fecha', c.fecha, 'estado', c.estado, 'creado_en', c.creado_en, 'editado_en', c.editado_en,
                 'recordados', c.recordados, 'respuesta', c.respuesta, 'motivo', c.motivo, 'nombre', c.nombre, 'telefono', c.telefono,
                 'cliente_id', c.cliente_id, 'vehiculo_id', c.vehiculo_id, 'vehiculo', c.vehiculo, 'enlace', c.enlace)) from c), '[]'),
    'clientes', coalesce((select json_agg(json_build_object('id', cl.id, 'nombre', cl.nombre, 'telefono', cl.telefono))
                 from public.clientes cl where cl.user_id = d.user_id and cl.id in (select cliente_id from c)), '[]'),
    'vehiculos', coalesce((select json_agg(json_build_object('id', v.id, 'marca', v.marca, 'modelo', v.modelo, 'placa', v.placa))
                 from public.vehiculos v where v.user_id = d.user_id and v.id in (select vehiculo_id from c)), '[]')
  )
  from dueno d;
$$;

-- Anota el recordatorio enviado en la cita, igual que cuando se envía a mano.
create function public.bot_enviado(p_clave text, p_cita uuid, p_marca text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  dueno uuid := public.bot_de(p_clave);
begin
  if dueno is null or p_marca !~ '^(agendada|1440|60)\|[0-9]{10,15}$' then
    return false;
  end if;
  update public.citas
     set recordados = (recordados || p_marca)[greatest(1, cardinality(recordados) - 28):]
   where id = p_cita and user_id = dueno and not (p_marca = any (recordados));
  return true;
end;
$$;

revoke execute on function public.bot_latido(text, text, text, text), public.bot_claves_leer(text, text[]), public.bot_claves_guardar(text, jsonb),
  public.bot_trabajo(text), public.bot_enviado(text, uuid, text) from public;
grant execute on function public.bot_latido(text, text, text, text), public.bot_claves_leer(text, text[]), public.bot_claves_guardar(text, jsonb),
  public.bot_trabajo(text), public.bot_enviado(text, uuid, text) to anon, authenticated;

-- ---------- Mantener despierto el servidor gratis ----------
-- Render apaga el servidor gratis si pasa 15 minutos sin visitas. La base lo visita cada 10 minutos.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'despertar-bots',
  '*/10 * * * *',
  $$ select net.http_get(url := b.url || '/despierta', timeout_milliseconds := 60000)
     from public.bots b
     where b.url ~ '^https://[a-z0-9-]+\.onrender\.com$' $$
);
