-- Las guías también guardan manuales y diagramas en PDF, en la misma carpeta privada de cada taller.
update storage.buckets
set allowed_mime_types = array['image/jpeg','video/mp4','video/webm','video/quicktime','application/pdf']
where id = 'fotos';

-- [{ "ruta": "…/guias/….pdf", "nombre": "Manual de taller.pdf" }]
alter table public.guias
  add column archivos jsonb not null default '[]'
  check (jsonb_typeof(archivos) = 'array' and jsonb_array_length(archivos) <= 10);
