-- Fichas de datos técnicos: los datos que el mecánico confirma desde internet, con su fuente.
alter table public.guias drop constraint if exists guias_categoria_check;
alter table public.guias add constraint guias_categoria_check check (categoria in ('mantencion','motor','inyeccion','refrigeracion','transmision','frenos','suspension','direccion','electricidad','aire','carroceria','datos','otro'));
