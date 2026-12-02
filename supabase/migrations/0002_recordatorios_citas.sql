-- Recordatorios al cliente: el enlace para agregar la cita a su calendario y los WhatsApp ya enviados.

-- Enlace secreto de cada cita. Quien no lo tiene no puede adivinarlo.
alter table public.citas add column enlace uuid not null default gen_random_uuid();
create unique index citas_enlace on public.citas (enlace);

-- Recordatorios por WhatsApp ya enviados u omitidos, como «60|1764684000000» (minutos antes | fecha de la cita).
alter table public.citas add column recordados text[] not null default '{}' check (cardinality(recordados) <= 30);

-- Lo que ve el cliente al abrir su enlace: solo la cita y los datos del taller, nunca su nombre ni su teléfono.
create function public.cita_publica(p_enlace uuid)
returns table (fecha timestamptz, motivo text, estado text, nombre_taller text, telefono_taller text, direccion text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.fecha, c.motivo, c.estado,
         coalesce(p.nombre_taller, 'repar.mecanic'), coalesce(p.telefono, ''), coalesce(p.direccion, '')
  from public.citas c
  left join public.perfiles p on p.user_id = c.user_id
  where c.enlace = p_enlace;
$$;
revoke execute on function public.cita_publica(uuid) from public;
grant execute on function public.cita_publica(uuid) to anon, authenticated;
