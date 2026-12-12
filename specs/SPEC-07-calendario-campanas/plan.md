# Plan — SPEC-07

Ampliar la tabla de agenda mediante V14 y añadir participantes con claves de ganadería compuestas. Reutilizar rutas, casos de uso, autorización y cronología. La confirmación escribe historial y resultado en la misma transacción de PostgreSQL; revalida rol y coteja los datos al reintentar. La ampliación no modifica el protocolo offline. MockMvc sobre PostgreSQL aislado y Vitest verifican CA07-01–04.


## Contrato de la Etapa 5

V27 añade cancelación, versiones positivas sin tope y preferencias personales con clave compuesta. La edición respeta participantes y tipo, bloquea la fila y compara la versión. Se conserva el cierre atómico. GET de agenda admite `desde`, `hasta` y `limite`; edición y cancelación se reciben en `POST /{actividadId}/cambio`; la anticipación se consulta y guarda en `GET/POST /recordatorio`.


## Refinamiento para el cierre

La vista mensual muestra hasta dos actividades por día y el total adicional, incluidos los días adyacentes para completar semanas. La vista semanal y la selección de un día en Lima conservan acceso a las acciones en la agenda. Los recordatorios personales incluyen atrasadas, de hoy y próximas, y se calculan independientemente de los filtros y del período visible. Editar, completar o cancelar refresca ambos resultados. La ficha de campaña distingue participantes, atenciones y fecha efectiva.
