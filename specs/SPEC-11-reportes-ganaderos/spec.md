# SPEC-11 — Reportes y estadísticas ganaderas

ACT01 · HU10 · RF10 con RF03–RF06. Propietario, editor y lector con membresía activa consultan `GET /api/v1/ganaderias/{id}/reportes`. Parámetros `desde` y `hasta` (inclusivos, ISO y fecha de negocio America/Lima), y `animalId` opcional. La interfaz ofrece períodos y un selector paginado de animales. El reporte de peso requiere elegir un animal para comparar pesajes de la misma ficha.

- Sanidad: cuenta cada fila de evento sanitario una vez y agrupa por tipo. Una atención de campaña registrada en el historial cuenta como un evento, incluso si la campaña tiene varios participantes.
- Reproducción: separa montas, inseminaciones y evaluaciones por resultado registrado. Partos y crías se agrupan por fecha de parto. El filtro por animal aplica a la madre en partos y a la ficha del evento reproductivo. Cada cría vinculada al parto se cuenta una vez.
- Peso: total en el período, último y hasta 50 mediciones recientes en orden cronológico para gráfico y tabla. Delta en kg respecto a la medición anterior dentro del período por fecha, instante de registro e ID. La primera medición sin anterior tiene delta nulo.
- Las vistas usan solo registros confirmados y conservan historiales de animales vendidos. Rango inválido devuelve 400. Ganadería o animal sin acceso devuelve 403 sin distinguir pertenencia o existencia.

| Criterio | Verificación |
|---|---|
| CA11-01 | Los agregados corresponden a los registros confirmados. Período inclusivo, ausencia de datos explícita y campañas sin duplicación. |
| CA11-02 | Los tres roles de una ganadería pueden consultar. Terceros y membresías revocadas quedan excluidos. |
| CA11-03 | Evolución y variaciones de peso con datos reales, unidades y alternativa tabular. |
| CA11-04 | Exportaciones autorizadas en PDF y XLSX, con los filtros del reporte, agregados equivalentes, serie de peso acotada y sin caché privada en el navegador o en Redis. |

## Resumen operativo para el tablero

`GET /api/v1/ganaderias/{ganaderiaId}/reportes/resumen` devuelve `totalBovinos`, `activos`, `vendidos`, `categorias` (pares `tipo`, `total`, con `SIN_CATEGORIA` para fichas sin categoría), `tieneSanidad` y `animalConPeso` (`animalId`, `nombre` y `areteFrente` del animal con la medición más reciente, o `null`). Hace una consulta agregada sin descargar fichas paginadas. El total histórico comprende todas las fichas de la ganadería. `activos` cuenta solo el estado `ACTIVO` y `vendidos` cuenta solo `VENDIDO`. La composición usa el total histórico como denominador y conserva la categoría de cada ficha vendida. Los tres roles activos pueden consultar el resumen. Respuesta `no-store`, `401` sin sesión y `403` sin membresía vigente. Los eventos sanitarios y las evaluaciones de gestación confirmadas cuentan registros de los últimos 30 días del reporte, incluyendo ambos extremos. La agenda conserva sus propios estados y el gráfico de peso utiliza únicamente las mediciones del animal elegido, espaciadas según sus fechas.

Las estadísticas no interpretan observaciones como diagnósticos ni emiten recomendaciones.


## Ampliación de la Etapa 5

Los agregados incluyen actividades y campañas por estado con las mismas fechas inclusivas y filtro por animal. Los eventos de sanidad se cuentan una vez desde su historial confirmado. PDF y XLSX reutilizan la consulta autorizada, los filtros y el límite visible de la serie de peso. Son descargas privadas en memoria, sin caché, temporales ni direcciones persistentes. Excel escribe valores de texto como tales, sin evaluarlos como fórmulas.


## Refinamiento para el cierre

La interfaz distingue la consulta aplicada del borrador de filtros y bloquea descargas con cambios sin aplicar. Jerarquiza el inventario actual y los datos históricos del período. PDF y Excel se generan en memoria a partir de la misma consulta autorizada. PDF incluye cabecera compacta, indicadores y pesajes por fechas reales. XLSX declara estilo Normal, conserva fechas y números tipados y contiene siete hojas. Ante cambios concurrentes en PostgreSQL, la descarga consulta los datos vigentes con el mismo ámbito y filtros; no se almacena una instantánea del reporte de la pantalla.
