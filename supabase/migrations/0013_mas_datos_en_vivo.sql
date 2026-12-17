-- El escáner ahora lee todos los datos en vivo que el auto ofrece (antes eran 22 fijos).
alter table public.escaneos drop constraint escaneos_parametros_check;
alter table public.escaneos add constraint escaneos_parametros_check
  check (jsonb_typeof(parametros) = 'array' and jsonb_array_length(parametros) <= 180);
