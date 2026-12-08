ALTER TABLE identidad.correo_pendiente_entrega
    ADD COLUMN canal VARCHAR(10) NOT NULL DEFAULT 'mailpit',
    ADD CONSTRAINT ck_correo_pendiente_canal CHECK (canal IN ('mailpit', 'produccion'));

ALTER TABLE identidad.correo_pendiente_entrega ALTER COLUMN canal DROP DEFAULT;

CREATE INDEX ix_correo_pendiente_canal_envio
    ON identidad.correo_pendiente_entrega (canal, siguiente_en, id);
