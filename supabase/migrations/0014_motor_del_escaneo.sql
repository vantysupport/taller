-- El escaneo guarda también el motor y el combustible (los que eligió el mecánico o los que dio el VIN),
-- para que el análisis (en la app o en ChatGPT) sepa el motor exacto aunque el vehículo no esté registrado.
alter table public.escaneos add column if not exists motor text check (char_length(motor) <= 80);
alter table public.escaneos add column if not exists combustible text check (char_length(combustible) <= 20);
