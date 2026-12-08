ALTER TABLE identidad.sesion_dispositivo
    ADD COLUMN dispositivo VARCHAR(160),
    ADD COLUMN actividad_en TIMESTAMPTZ;

CREATE TABLE identidad.cambio_correo (
    id UUID PRIMARY KEY,
    usuario_id UUID NOT NULL REFERENCES identidad.usuario(id),
    version_seguridad BIGINT NOT NULL CHECK (version_seguridad >= 0),
    anterior VARCHAR(254) NOT NULL,
    nuevo VARCHAR(254) NOT NULL CHECK (anterior <> nuevo),
    creado_en TIMESTAMPTZ NOT NULL,
    vence_en TIMESTAMPTZ NOT NULL CHECK (vence_en > creado_en),
    anterior_confirmado_en TIMESTAMPTZ,
    nuevo_confirmado_en TIMESTAMPTZ,
    cerrado_en TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_cambio_correo_abierto ON identidad.cambio_correo (usuario_id) WHERE cerrado_en IS NULL;
