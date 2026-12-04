-- Cómo es el cliente para el taller: bueno, regular o malo. Vacío: sin calificar.
alter table public.clientes add column calificacion text check (calificacion in ('bueno','regular','malo'));
