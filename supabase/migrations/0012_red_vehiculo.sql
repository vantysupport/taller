-- Lectura directa con ELM327: la red del vehículo y los módulos que contestaron.
-- { "protocolo": "6", "nombreRed": "CAN 11 bits, 500 kbps", "modulos": [{ "direccion": "7E0", "nombre": "Motor", "fallas": 1, ... }] }
alter table public.escaneos
  add column red jsonb check (red is null or (jsonb_typeof(red) = 'object' and pg_column_size(red) <= 30000));
