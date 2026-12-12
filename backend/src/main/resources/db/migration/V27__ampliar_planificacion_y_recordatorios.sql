ALTER TABLE sanidad.actividad_agenda
    ADD COLUMN cancelado_por UUID REFERENCES identidad.usuario(id),
    ADD COLUMN cancelado_en TIMESTAMPTZ,
    DROP CONSTRAINT ck_agenda_estado,
    DROP CONSTRAINT ck_agenda_version,
    DROP CONSTRAINT ck_agenda_completada,
    ADD CONSTRAINT ck_agenda_version CHECK (version >= 1),
    ADD CONSTRAINT ck_agenda_estado CHECK (
        (estado = 'PENDIENTE' AND completado_por IS NULL AND completado_en IS NULL
            AND cancelado_por IS NULL AND cancelado_en IS NULL)
        OR (estado = 'COMPLETADA' AND version >= 2 AND completado_por IS NOT NULL AND completado_en IS NOT NULL
            AND cancelado_por IS NULL AND cancelado_en IS NULL)
        OR (estado = 'CANCELADA' AND version >= 2 AND completado_por IS NULL AND completado_en IS NULL
            AND cancelado_por IS NOT NULL AND cancelado_en IS NOT NULL)
    );

CREATE INDEX ix_agenda_ganaderia_periodo ON sanidad.actividad_agenda(ganaderia_id, fecha_prevista, id);

CREATE TABLE sanidad.preferencia_recordatorio (
    usuario_id UUID REFERENCES identidad.usuario(id),
    ganaderia_id UUID REFERENCES identidad.ganaderia(id),
    dias SMALLINT NOT NULL CHECK (dias BETWEEN 0 AND 30),
    PRIMARY KEY(usuario_id, ganaderia_id)
);
