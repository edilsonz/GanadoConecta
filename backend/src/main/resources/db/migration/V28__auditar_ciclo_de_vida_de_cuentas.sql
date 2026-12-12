CREATE TABLE identidad.auditoria_ciclo_cuenta (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id UUID NOT NULL REFERENCES identidad.usuario(id),
    usuario_id UUID NOT NULL REFERENCES identidad.usuario(id),
    accion VARCHAR(24) NOT NULL CHECK (accion IN ('SUSPENDER','REACTIVAR','CONCEDER_ADMIN','REVOCAR_ADMIN')),
    motivo VARCHAR(240) NOT NULL CHECK (length(btrim(motivo)) > 0),
    aplicado_en TIMESTAMPTZ NOT NULL
);

CREATE INDEX ix_auditoria_ciclo_cuenta_reciente
    ON identidad.auditoria_ciclo_cuenta(aplicado_en DESC, id DESC);
