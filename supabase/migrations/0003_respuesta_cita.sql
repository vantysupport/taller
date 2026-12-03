-- El cliente confirma que viene, o avisa que no podrá, desde el enlace de su cita y sin iniciar sesión.

alter table public.citas add column respuesta text check (respuesta in ('confirmada','no_viene'));
alter table public.citas add column respondida_en timestamptz;

-- Si el taller cambia el día o la hora, la respuesta anterior ya no vale.
create function public.citas_olvidar_respuesta()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.fecha is distinct from old.fecha then
    new.respuesta := null;
    new.respondida_en := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.citas_olvidar_respuesta() from public, anon;

create trigger citas_respuesta
before update of fecha on public.citas
for each row execute function public.citas_olvidar_respuesta();

-- La página del cliente también muestra lo que respondió.
drop function public.cita_publica(uuid);
create function public.cita_publica(p_enlace uuid)
returns table (fecha timestamptz, motivo text, estado text, respuesta text, nombre_taller text, telefono_taller text, direccion text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.fecha, c.motivo, c.estado, c.respuesta,
         coalesce(p.nombre_taller, 'repar.mecanic'), coalesce(p.telefono, ''), coalesce(p.direccion, '')
  from public.citas c
  left join public.perfiles p on p.user_id = c.user_id
  where c.enlace = p_enlace;
$$;
revoke execute on function public.cita_publica(uuid) from public;
grant execute on function public.cita_publica(uuid) to anon, authenticated;

-- Guarda la respuesta solo si la cita sigue pendiente y no ha pasado. Devuelve lo guardado, o null si no se pudo.
create function public.responder_cita(p_enlace uuid, p_respuesta text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  guardada text;
begin
  if p_respuesta is null or p_respuesta not in ('confirmada','no_viene') then
    return null;
  end if;
  update public.citas
     set respuesta = p_respuesta, respondida_en = now()
   where enlace = p_enlace and estado = 'pendiente' and fecha > now()
  returning respuesta into guardada;
  return guardada;
end;
$$;
revoke execute on function public.responder_cita(uuid, text) from public;
grant execute on function public.responder_cita(uuid, text) to anon, authenticated;
