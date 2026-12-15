-- Ubicación de piezas: guías con la zona del vehículo donde está la pieza, con fotos del propio taller.
alter table public.guias drop constraint if exists guias_categoria_check;
alter table public.guias add constraint guias_categoria_check check (categoria in ('mantencion','motor','inyeccion','refrigeracion','transmision','frenos','suspension','direccion','electricidad','aire','carroceria','datos','ubicacion','otro'));

alter table public.guias add column if not exists zona text check (zona in (
  'motor_adelante','motor_izquierda','motor_centro','motor_derecha','motor_fondo',
  'tablero_conductor','tablero_acompanante','consola','asiento_trasero','maleta',
  'bajo_motor','bajo_escape','bajo_tanque','ruedas_delanteras','ruedas_traseras'
));
