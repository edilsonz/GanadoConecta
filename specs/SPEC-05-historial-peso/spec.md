# SPEC-05 — Control de peso

ACT01 → HU03/HU06 → RF03/RF06 (parciales) → AC04/AC05, ADR-04/ADR-13.

La ficha privada admite mediciones de peso en kg con fecha y observaciones opcionales. Propietario/editor vigentes registran y los tres roles activos consultan. La medición se asocia a un animal de la misma ganadería. El control solo registra datos informados por el usuario.

Decisiones técnicas. UUIDv4 como identidad de la medición e idempotencia por coincidencia de actor, ámbito y datos. El peso decimal es positivo, con hasta tres decimales y nueve cifras enteras. Fecha obligatoria hasta el día actual en Lima. Observaciones de hasta 2000 caracteres. En orden cronológico, las mediciones del mismo día se ordenan por recepción y UUID.

| Criterio | Resultado |
|---|---|
| PE01 | Alta válida, reenvío sin duplicado y conflicto si el UUID ya representa otro contenido. |
| PE02 | Peso no positivo, escala no admitida y fecha inválida se rechazan. |
| PE03 | Lectura y escritura respetan membresía vigente, rol y aislamiento. |
| PE04 | Historial, último peso y diferencia en kg frente a la medición anterior. El gráfico sitúa las mediciones según fecha. Se distinguen vacío y fallo. |

Sin indicadores adicionales, reglas clínicas, edición de mediciones ni protocolo offline nuevo.

### Pesajes offline de fichas preparadas

Un usuario con autorización de escritura vigente puede guardar peso, fecha de negocio en America/Lima y observaciones para un bovino activo incluido en la copia preparada. El UUIDv4 de medición es la identidad de la operación, de acuerdo con la idempotencia del contrato online. La versión local es 1 y el tipo queda autenticado. Se mantienen kilos positivos con hasta tres decimales, hasta nueve cifras enteras y observaciones opcionales. Durante este incremento el selector exige una ficha ya confirmada. Un alta provisional no aparece como destino de pesajes.

La medición local participa en el mismo motor de sincronización que las altas y sanidad. El historial confirmado y los reportes continúan consultando PostgreSQL. El recibo exacto se consulta por POST a la ruta de pesos más `/recibo`. La respuesta incluye el UUID de medición, `REPROCESADO` y el instante de registro original. Requiere sesión vigente, escritura en la ganadería y coincidencia de animal, actor y datos normalizados. Un recibo ausente o distinto devuelve 404.
