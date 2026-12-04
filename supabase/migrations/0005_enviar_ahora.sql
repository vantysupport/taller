-- «Enviar ahora»: el taller pide que el servidor envíe ya el WhatsApp de una cita, sin esperar su hora.

create table public.bot_pedidos (
  cita_id uuid primary key references public.citas (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tipo text not null check (tipo in ('agendada','1440','60')),
  pedido_en timestamptz not null default now()
);
alter table public.bot_pedidos enable row level security;
create policy "bot_pedidos: el taller ve los suyos" on public.bot_pedidos for select to authenticated using (user_id = (select auth.uid()));

-- Solo citas propias, pendientes y que aún no pasan. Pedirlo otra vez reemplaza el pedido anterior.
create function public.bot_pedir_envio(p_cita uuid, p_tipo text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or p_tipo not in ('agendada','1440','60') then
    return false;
  end if;
  if not exists (select 1 from public.citas where id = p_cita and user_id = auth.uid() and estado = 'pendiente' and fecha > now()) then
    return false;
  end if;
  insert into public.bot_pedidos (cita_id, user_id, tipo) values (p_cita, auth.uid(), p_tipo)
  on conflict (cita_id) do update set tipo = excluded.tipo, pedido_en = now();
  return true;
end;
$$;
revoke execute on function public.bot_pedir_envio(uuid, text) from public, anon;
grant execute on function public.bot_pedir_envio(uuid, text) to authenticated;

-- El servidor recibe también los pedidos.
create or replace function public.bot_trabajo(p_clave text)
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
                 from public.vehiculos v where v.user_id = d.user_id and v.id in (select vehiculo_id from c)), '[]'),
    'pedidos', coalesce((select json_agg(json_build_object('cita', bp.cita_id, 'tipo', bp.tipo) order by bp.pedido_en)
                 from public.bot_pedidos bp where bp.user_id = d.user_id and bp.cita_id in (select id from c)), '[]')
  )
  from dueno d;
$$;

-- Al enviarlo, el pedido se cumple.
create or replace function public.bot_enviado(p_clave text, p_cita uuid, p_marca text)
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
  delete from public.bot_pedidos where cita_id = p_cita and user_id = dueno;
  return true;
end;
$$;
