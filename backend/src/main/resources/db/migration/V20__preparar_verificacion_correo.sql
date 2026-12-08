ALTER TABLE identidad.usuario
    ADD COLUMN nombres VARCHAR(80),
    ADD COLUMN apellidos VARCHAR(80),
    ADD COLUMN telefono VARCHAR(24),
    ADD COLUMN correo_verificado_en TIMESTAMPTZ,
    ADD COLUMN requiere_verificacion BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN version_seguridad BIGINT NOT NULL DEFAULT 0 CHECK (version_seguridad >= 0);

CREATE TABLE identidad.activacion_correo (
    unica BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (unica),
    activado_en TIMESTAMPTZ NOT NULL,
    transicion_vence_en TIMESTAMPTZ NOT NULL CHECK (transicion_vence_en > activado_en)
);

CREATE VIEW identidad.estado_acceso_cuenta AS
SELECT u.id, (
    u.estado = 'ACTIVO' AND
    (u.correo_verificado_en IS NOT NULL OR
      (NOT u.requiere_verificacion AND NOT EXISTS (
        SELECT 1 FROM identidad.activacion_correo a WHERE a.transicion_vence_en <= CURRENT_TIMESTAMP
      )))
) AS permitido
FROM identidad.usuario u;

CREATE TABLE identidad.prueba_cuenta (
    id UUID PRIMARY KEY,
    usuario_id UUID NOT NULL REFERENCES identidad.usuario(id),
    finalidad VARCHAR(32) NOT NULL CHECK (finalidad IN (
        'VERIFICAR', 'RECUPERAR', 'CORREO_ANTERIOR', 'CORREO_NUEVO', 'REAUTENTICAR'
    )),
    huella BYTEA NOT NULL UNIQUE CHECK (octet_length(huella) = 32),
    version_seguridad BIGINT NOT NULL CHECK (version_seguridad >= 0),
    correo VARCHAR(254),
    operacion_id UUID,
    creado_en TIMESTAMPTZ NOT NULL,
    vence_en TIMESTAMPTZ NOT NULL CHECK (vence_en > creado_en),
    consumido_en TIMESTAMPTZ,
    revocado_en TIMESTAMPTZ,
    CONSTRAINT ck_prueba_estado CHECK (
        (consumido_en IS NULL OR consumido_en >= creado_en) AND
        (revocado_en IS NULL OR revocado_en >= creado_en) AND
        (consumido_en IS NULL OR revocado_en IS NULL)
    )
);
CREATE INDEX ix_prueba_cuenta_usuario ON identidad.prueba_cuenta (usuario_id, finalidad, creado_en DESC);
CREATE INDEX ix_prueba_cuenta_vencimiento ON identidad.prueba_cuenta (vence_en);

CREATE TABLE identidad.limite_cuenta (
    operacion VARCHAR(32) NOT NULL,
    clave BYTEA NOT NULL CHECK (octet_length(clave) = 32),
    ventana TIMESTAMPTZ NOT NULL,
    envios INTEGER NOT NULL CHECK (envios > 0),
    ultimo_en TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (operacion, clave)
);
CREATE INDEX ix_limite_cuenta_ventana ON identidad.limite_cuenta (ventana);

CREATE TABLE identidad.correo_pendiente_entrega (
    id UUID PRIMARY KEY,
    prueba_id UUID REFERENCES identidad.prueba_cuenta(id) ON DELETE SET NULL,
    plantilla VARCHAR(32) NOT NULL,
    cifrado BYTEA NOT NULL,
    vence_en TIMESTAMPTZ NOT NULL,
    siguiente_en TIMESTAMPTZ NOT NULL,
    intentos INTEGER NOT NULL DEFAULT 0 CHECK (intentos >= 0)
);
CREATE INDEX ix_correo_pendiente_envio ON identidad.correo_pendiente_entrega (siguiente_en, id);
