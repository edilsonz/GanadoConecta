# SPEC-07 — Calendario, recordatorios y campañas

RF04/RF07/RF22 → HU04/HU07/HU23 → AC04/AC05. ACT01 con membresía activa consulta; PROPIETARIO y EDITOR gestionan.

- El calendario conserva las actividades individuales de SPEC-02 y agrega actividades sanitarias, reproductivas y productivas con uno o varios animales. Al consultar se muestran las programadas (futuras), pendientes (hoy), vencidas y realizadas.
- Una campaña es una actividad explícita de vacunación, desparasitación o baño antiparasitario. La confirmación selecciona los animales realmente atendidos, registra la fecha realizada hasta hoy y exige nombre de vacuna si corresponde. Se cierra la campaña una vez y se conserva la lista de participantes y atendidos. Una actividad común puede marcarse realizada sin crear hechos clínicos.
- La interfaz muestra avisos internos para hoy, fechas próximas según la anticipación personal y actividades vencidas. La entrega externa y las campañas offline quedan pendientes.

| Criterio | Verificación |
|---|---|
| CA07-01 | Calendario cronológico, roles vigentes, filtro por participante y estados. |
| CA07-02 | Solo el subconjunto seleccionado recibe hechos sanitarios, con cierre atómico. |
| CA07-03 | Reintento idéntico conserva el resultado y un cambio de selección tras cerrar entra en conflicto. |
| CA07-04 | Avisos internos disponibles sin IA y con anticipación individual por ganadería. EXT01 queda como puerto sin proveedor. |
| CA07-05 | Agenda, semana y mes consultan el período y filtros elegidos. Una actividad solo se edita o cancela con versión vigente y permiso de escritura. |

Límites técnicos del incremento. Hasta 100 participantes por actividad. La fecha de negocio usa America/Lima. No se infieren dosis, tratamientos ni fechas.


## Ampliación de la Etapa 5

Calendario mensual, semanal (lunes a domingo) y agenda, con filtros por actividad y animal. Propietario y editor pueden editar fecha, descripción y observaciones de una actividad pendiente mediante su versión; cancelar conserva el historial y nunca registra hechos clínicos. Cada miembro activo puede elegir de 0 a 30 días de anticipación por ganadería. Los avisos se derivan de la fecha actual de la actividad en America/Lima, sin entregas externas. Las actividades completadas o canceladas dejan de generar avisos.


## Refinamiento para el cierre

La vista mensual muestra hasta dos actividades por día y el total adicional, incluidos los días adyacentes para completar semanas. La vista semanal y la selección de un día en Lima conservan acceso a las acciones en la agenda. Los recordatorios personales incluyen atrasadas, de hoy y próximas, y se calculan independientemente de los filtros y del período visible. Editar, completar o cancelar refresca ambos resultados. La ficha de campaña distingue participantes, atenciones y fecha efectiva.

## Vista de análisis en Etapa 6
Análisis y alertas consulta la misma agenda y respeta la anticipación personal de cuenta y ganadería. Vencimientos, actividades de hoy y próximas mantienen su identificador y fecha de origen. Consultar estas proyecciones no crea avisos nuevos y funciona aunque el servicio IA esté detenido.
