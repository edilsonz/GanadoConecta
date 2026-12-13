\set ON_ERROR_STOP on
-- Solo para bases aisladas. Los nombres comparados no se guardan en el esquema.
SELECT current_setting('server_version') AS postgres, pg_encoding_to_char(encoding) AS encoding,
       datlocprovider AS proveedor, datcollate AS colacion, datctype AS ctype,
       datcollversion AS version_registrada, pg_database_collation_actual_version(oid) AS version_real
  FROM pg_database WHERE datname = current_database();
SELECT extname, extversion FROM pg_extension ORDER BY extname;
SELECT count(*) AS flyway, count(*) FILTER (WHERE NOT success) AS errores_flyway FROM flyway_schema_history;
SELECT count(*) FILTER (WHERE NOT indisvalid) AS indices_invalidos
  FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname IN ('ganado', 'identidad', 'catalogo');
SELECT count(*) AS fks_o_checks_sin_validar
  FROM pg_constraint WHERE connamespace IN ('ganado'::regnamespace, 'identidad'::regnamespace, 'catalogo'::regnamespace)
    AND contype IN ('f', 'c') AND NOT convalidated;

BEGIN;
CREATE TEMP TABLE orden_etapa7 (id integer PRIMARY KEY, nombre text NOT NULL);
CREATE UNIQUE INDEX ON orden_etapa7 (lower(nombre), id);
INSERT INTO orden_etapa7 VALUES
    (1, 'Ágata'), (2, 'agata'), (3, 'Ñusta'), (4, 'Nube'), (5, 'nube'),
    (6, 'Órbita'), (7, 'Inti'), (8, 'Ébano'), (9, U&'E\0301bano'), (10, 'Killa'),
    (11, 'Wayra'), (12, 'Sumaq'), (13, 'Peña'), (14, 'Pena');
SELECT string_agg(id::text, ',' ORDER BY lower(nombre), id) AS orden_minusculas
  FROM orden_etapa7;
SELECT string_agg(id::text, ',' ORDER BY nombre, id) AS orden_collate
  FROM orden_etapa7;
SELECT string_agg(id::text, ',' ORDER BY id) AS busqueda_ilike
  FROM orden_etapa7 WHERE nombre ILIKE '%nub%' OR nombre ILIKE '%ñ%';
SELECT normalize((SELECT nombre FROM orden_etapa7 WHERE id = 8)) =
       normalize((SELECT nombre FROM orden_etapa7 WHERE id = 9)) AS unicode_nfc_equivalente;
SELECT id, nombre FROM orden_etapa7 ORDER BY nombre, id LIMIT 5;
SELECT id, nombre FROM orden_etapa7 WHERE (nombre,id) >
    (SELECT nombre,id FROM orden_etapa7 ORDER BY nombre,id OFFSET 4 LIMIT 1)
    ORDER BY nombre,id LIMIT 5;
CREATE TEMP TABLE unicidad_etapa7 (nombre text);
CREATE UNIQUE INDEX ON unicidad_etapa7 (lower(nombre));
INSERT INTO unicidad_etapa7 VALUES ('ÑUSTA'), ('ñusta') ON CONFLICT DO NOTHING;
SELECT count(*) AS filas_tras_conflicto FROM unicidad_etapa7;
ROLLBACK;
