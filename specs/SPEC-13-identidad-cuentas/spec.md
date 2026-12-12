# SPEC-13 · Identidad y gestión de cuentas

**Estado** · Alcance aprobado e implementado en la rama de Etapa 2. La validación local y la activación de servicios externos se registran en [tareas](tasks.md). Base `106893b`.

## Objetivo y trazabilidad

Completar [RF01 y HU01](../../docs/MATRIZ-DE-TRAZABILIDAD.md) con Google, prueba de control del correo, recuperación de acceso y edición del perfil propio. La conservación del identificador interno y la validación al reconectar protegen RF21, HU22 y RF17. AC04 y AC05 se comprueban con aislamiento, integridad y pruebas de transacciones. Se amplía el contrato mínimo [AU01–AU08 de SPEC-01](../SPEC-01-registro-ganado-offline/spec.md#51-contrato-mínimo-dp01-aprobado-documentalmente-prerrequisito).

## Actores y alcance

| Actor | Acción y límite |
| --- | --- |
| Visitante | Alta si el entorno la permite, inicio de sesión, solicitud de verificación o recuperación y confirmación con el comprobante del propósito correspondiente. |
| Titular de sesión | Consulta y edita su propio perfil. Vinculación de Google y cambios de credenciales exigen comprobaciones adicionales. El backend deriva el usuario del JWT de GanadoConecta. |
| Titular de una cuenta heredada | Conserva su UUID y membresías. El acceso ordinario se mantiene hasta que vence la transición. Puede verificar el correo con la sesión vigente o demostrando que conoce su contraseña actual si ya no puede iniciar sesión. |
| Personal administrativo y miembros de ganadería | Conservan los permisos existentes. Las operaciones de esta SPEC se limitan a la cuenta propia. |

El centro de cuenta incluye datos personales, seguridad y sesiones del titular. Los cambios son online. La administración de cuentas ajenas, transferencia de roles, MFA y eliminación definitiva quedan fuera del alcance.

## Flujos y reglas de negocio

### Registro, verificación y reenvío

1. El alta por correo conserva la validación de 254 caracteres, normalización vigente, unicidad y contraseña de 15–128 puntos de código sin recorte ni normalización. El alta nueva queda pendiente de verificación y sigue sin otorgar sesión ni membresías. Contraseña correcta durante ese estado devuelve un error de correo pendiente. Credenciales incorrectas, ausencia e inactividad siguen bajo el mismo `401`.
2. El token dura 24 h y se liga al usuario, correo y propósito. Abrir el enlace muestra la pantalla. Solo un POST válido lo consume y muestra el acceso habitual sin otorgar sesión.
3. Cada reenvío permitido reemplaza los comprobantes anteriores. La solicitud pública para cuentas heredadas exige la contraseña vigente. Antes de activar el correo real se conserva el acceso heredado. Después de activarlo, la transición dura 30 días configurables y muestra un aviso. Aceptar invitaciones nuevas, recuperar la contraseña por correo, vincular Google y cambiar correo requieren verificación. Al vencer la transición, la API impide acceso privado y renovación para cuentas sin verificar. Los flujos públicos de verificación y recuperación siguen disponibles.
4. El intervalo inicial entre envíos es de 60 s. Los máximos por dirección son tres recuperaciones y cinco verificaciones por hora. Los límites por origen y titular son temporales y el enfriamiento aumenta con los intentos. Los valores son configurables según el [plan](plan.md).

### Acceso y vinculación con Google

1. El acceso normal usa exclusivamente `(GOOGLE, sub)` para buscar una cuenta vinculada. Una cuenta activa y verificada recibe la misma sesión de GanadoConecta que con contraseña. El correo enviado por Google puede cambiar y se conserva el correo local hasta completar su flujo propio.
2. El alta con Google es explícita, solo si el alta está habilitada en servidor. Si el `sub` o el correo ya están ocupados, se orienta al acceso original mediante una respuesta neutral. Para una cuenta nueva se necesita un correo válido con `email_verified=true` y además la verificación por GanadoConecta antes de habilitar el acceso. Esta regla se aplica también a direcciones de Gmail y Google Workspace.
3. Para vincular un Google a una cuenta existente, primero se entra con la cuenta original, se verifica su correo, se reautentica la sesión con la contraseña vigente y se confirma la vinculación. El backend comprueba el desafío vinculado a usuario y sesión y que el `sub` no pertenezca a otra cuenta. Se mantiene el UUID y todo su contexto. El correo coincidente por sí solo nunca concede acceso ni vincula cuentas.
4. Google indisponible o credencial inválida no rompe el acceso local. El cierre de sesión revoca la sesión de GanadoConecta y conserva la cuenta de Google en el navegador.
5. Desvincular Google exige una contraseña local válida y revoca las sesiones. Una cuenta solo Google puede definir su contraseña mediante una prueba de Google reciente y de un uso, o mediante el flujo complementario de correo descrito abajo cuando el entorno lo habilita. Google exige una aplicación publicada y verificada con las declaraciones adicionales habilitadas para proporcionar `auth_time`. La selección de cuenta no fuerza una nueva autenticación. [Security bundle de Google](https://developers.google.com/identity/siwg/security-bundle).

### Recuperación de contraseña

Se acepta la solicitud con respuesta uniforme para direcciones existentes, inexistentes, inactivas, pendientes o de cuentas solo Google. Se encola correo únicamente si la cuenta está activa, tiene contraseña local y ya verificó su correo. El token dura 30 min, es de un uso y se invalida al reemplazarlo. La confirmación valida la contraseña nueva y, en la misma transacción, consume el token, modifica el hash Argon2id, invalida comprobantes incompatibles y revoca todas las sesiones y sus renovaciones. El usuario vuelve a iniciar sesión. Las cuentas solo Google conservan ese canal de acceso. Una cuenta heredada sin verificación y sin contraseña conocida queda pendiente de un procedimiento de recuperación de titularidad aprobado.

### Perfil, cambio de correo y cambio de contraseña

- Los nombres y apellidos son opcionales, con un máximo de 80 puntos de código por campo tras NFC y recorte. El perfil privado muestra iniciales, teléfono opcional, correo y estado de verificación. El correo tiene su propio flujo de cambio.
- Cambiar el correo exige reautenticación, correo anterior verificado y confirmaciones independientes en ambas direcciones dentro de 24 h. Tras la segunda se revalida la unicidad, se aplica el cambio y se revocan las sesiones. Sin acceso al correo anterior no hay modificación por autoservicio.
- Cambiar una contraseña local exige comprobar la actual, validar la nueva, notificar al titular y revocar todas las sesiones y renovaciones en la misma transacción. La reautenticación Google para cambio de correo o alta de contraseña dura 5 min y exige probar la autenticación reciente con `auth_time`.
- El titular puede consultar y revocar sesiones propias, individualmente o todas. La pantalla identifica la sesión actual y la actividad registrada por el servidor. Si no se dispone de un dispositivo fiable, el dato se omite.

### Autorización por correo para establecer la primera contraseña

1. Solo está disponible para un titular con sesión vigente, cuenta activa, correo local previamente verificado, Google vinculado y sin contraseña local. Se solicita desde Seguridad. Se envía únicamente a la dirección verificada de la cuenta y el solicitante carece de un campo para cambiar el destino.
2. El comprobante dura 5 min, usa 32 bytes aleatorios y guarda solo una huella ligada al `subject` vinculado de Google y al propósito de contraseña inicial. Se guarda además el usuario, la sesión de origen, el correo verificado y la versión de seguridad. Un reenvío invalida el enlace anterior. El límite es de tres envíos por titular por hora con un intervalo inicial de 60 s, además del límite por IP.
3. Abrir el enlace carga el formulario con la misma sesión, incluso en otra pestaña del mismo perfil. Un POST explícito vuelve a verificar sesión, vínculo, correo, versión y caducidad. Consume el enlace al mismo tiempo que guarda el hash y revoca todas las sesiones y renovaciones. Conserva el vínculo Google. La prueba de correo caducada, usada o desvinculada de la sesión produce un error uniforme.
4. El control es una autorización específica de GanadoConecta basada en dos capacidades simultáneas, sesión y buzón verificado. El acceso al buzón puede depender del mismo proveedor, por lo que el flujo no acredita autenticación reciente ni MFA de Google. Mantener la opción deshabilitada por defecto y habilitarla explícitamente en la revisión local con Mailpit. El cambio de correo de cuentas solo Google mantiene su política de `auth_time`. El enlace carece de acceso a otros recursos, apertura de sesión y facultad de desvincular Google.

## Contratos API

El prefijo común es `/api/v1`. Operaciones de escritura por HTTPS y mismo origen, con CSRF. «Titular» exige JWT y sesión vigentes. Son entradas estrictas y respuestas `no-store`. Toda decisión sensible se aplica en servidor.

| Método y ruta | Entrada y acceso | Éxito |
| --- | --- | --- |
| POST `/auth/registro` y `/auth/login` | Contratos AU01/AU02 vigentes. Alta cerrable en servidor. | Conserva 201 para registro y 200 para sesión. Login con contraseña válida y verificación pendiente retorna 403 `CORREO_PENDIENTE`. |
| GET `/auth/capacidades` | Visitante. | 200 con `cuentas`, `registro`, `googleClientId` público o nulo, `correoDePrueba` y `claveInicialPorCorreo`. |
| POST `/auth/correo/verificacion/solicitar` | Visitante, `correo` y `contrasena` solo para cuentas heredadas. | 202 uniforme. |
| POST `/cuenta/correo/verificacion/solicitar` | Titular con correo actual no verificado, sin correo indicado por el cliente. | 202, incluidos duplicados durante enfriamiento. |
| POST `/auth/correo/verificacion/confirmar` | `token` de verificación, sin iniciar sesión. | 204. |
| POST `/auth/google/desafio` | `intencion` de iniciar sesión o alta. Para vincular, sesión, correo verificado y `contrasenaActual`. Para reautenticación de Google exclusivo, sesión y `proposito` permitido por servidor. | 201 con `intentoId`, `nonce` y `vigenciaSegundos`. Se emite cookie de correlación de corta vida. |
| POST `/auth/google` | `intentoId`, `credential` y correlación del navegador. Se usa la intención guardada. | 200 con contrato de login, 201 para alta pendiente o 204 al vincular. Una reautenticación válida devuelve una prueba opaca de un uso para la operación solicitada. |
| POST `/auth/contrasena/recuperar` | Visitante, `correo`. | 202 con mensaje fijo. |
| POST `/auth/contrasena/restablecer` | `token`, `nuevaContrasena`. | 204 y próximas solicitudes con sesión anterior rechazadas. |
| GET y PUT `/cuenta/perfil` | Titular. PUT recibe `nombres`, `apellidos` y `telefono`. | 200 con datos propios, estado de verificación, métodos de acceso y fecha de fin de transición si corresponde. |
| POST `/cuenta/correo/cambio` | Titular, `nuevoCorreo` y contraseña actual o comprobante reciente autorizado. | 202 con los avisos programados. |
| POST `/auth/correo/cambio/confirmar` | `token` y `lado` (`CORREO_ANTERIOR` o `CORREO_NUEVO`). | 200 con `estado` de la operación autorizada. `PENDIENTE_ANTERIOR` y `PENDIENTE_NUEVO` identifican el paso restante. `COMPLETADO` se devuelve tras aplicar el cambio y revocar las sesiones. |
| POST `/cuenta/contrasena/cambio` | Titular, `contrasenaActual`, `nuevaContrasena`. | 204, cookie de renovación expirada y nuevo acceso requerido. |
| POST `/cuenta/contrasena/establecer` | Titular Google exclusivo, `token` de reautenticación y `nuevaContrasena`. | 204 y revocación de las sesiones. |
| POST `/cuenta/contrasena/establecer/autorizar` | Titular Google exclusivo con sesión vigente y correo verificado. | 202. Se encola el enlace para la dirección propia. |
| POST `/cuenta/contrasena/establecer/confirmar-correo` | Titular Google exclusivo desde la sesión original, `token` del correo y `nuevaContrasena`. | 204. El consumo, guardado y cierre de sesiones son atómicos. |
| DELETE `/cuenta/google` | Titular, `contrasenaActual`. | 204 y revocación si se retiró el vínculo. |
| GET `/cuenta/sesiones` | Titular. | 200 con sesiones propias vigentes, vigencia, actividad y la marca de sesión actual. |
| DELETE `/cuenta/sesiones/{id}` y `/cuenta/sesiones` | Titular. | 204, revoca la sesión propia seleccionada o todas. |

Tokens vencidos, consumidos, de otro propósito o inválidos devuelven el mismo `400` y un mensaje de enlace inválido u obsoleto. Payload inválido devuelve `422`. La autenticación fallida usa `401`, protección CSRF/origen `403` y conflictos de identidad `409` sin datos de otra cuenta. El agotamiento por origen puede devolver `429` con `Retry-After`; los límites por correo en solicitudes públicas devuelven el mismo `202`. Un proveedor de identidad indisponible devuelve `503` sin emitir sesión. Una indisponibilidad general de persistencia usa una respuesta uniforme. El bloqueo de alta aplica a ambos métodos de registro.

El Mailpit local admite direcciones `.invalid` y destinatarios autorizados por coincidencia exacta de dirección normalizada. La lista se admite solo en el modo Mailpit con SMTP y URL pública en loopback. El alta con contraseña rechaza un destinatario ajeno antes de crear el usuario con `422 CORREO_ENTORNO_PRUEBA`. El alta con Google también exige un destinatario autorizado y revierte la transacción si no puede programar la verificación. Las solicitudes públicas de recuperación y reenvío conservan la respuesta uniforme. El transporte y el aviso en la interfaz no publican la lista de direcciones.

El correo de producción exige habilitación explícita, SMTP autenticado con STARTTLS obligatorio, verificación de certificado y nombre, remitente autorizado y origen HTTPS público configurado. Mailpit queda excluido del perfil de producción. Habilitar el transporte no activa la transición de cuentas heredadas. Una segunda decisión indica el inicio UTC de la transición después de validar la entrega en un buzón controlado.

La solicitud y el comprobante se guardan junto con la notificación cifrada en PostgreSQL. Las respuestas HTTP indican aceptación de la solicitud. El resultado SMTP solo significa aceptación por el servidor de correo. Cada pendiente pertenece a un canal de envío. Los reintentos conservan el comprobante, se limitan en número y terminan por vencimiento, revocación, consumo o error permanente. El sistema conserva las respuestas uniformes para solicitudes públicas.

El piloto real de Resend usa una base aislada y una única dirección privada autorizada. El arnés bloquea mensajes fuera de su conjunto de plantillas y repeticiones, aunque un intento carezca de acuse. El remitente de pruebas `onboarding@resend.dev` queda limitado al piloto. La aceptación SMTP de ese remitente no habilita el envío general ni la transición de cuentas heredadas. [Configuración y evidencia del piloto](../../infra/produccion/CORREO.md#piloto-real-con-resend).

El 8 de diciembre de 2026, el responsable confirmó la recepción de los cinco mensajes del piloto Resend en su bandeja. La entrega externa con dominio remitente propio corresponde a la Etapa 7.

Si una reautenticación de Google corresponde al titular vinculado pero el token carece de `auth_time` reciente, la operación se rechaza con `403 GOOGLE_REAUTENTICACION_NECESARIA`. La fecha de emisión del token no sustituye esa comprobación. La respuesta indica cuándo procede solicitar la alternativa por correo. El diagnóstico registra solo la categoría de la señal.

## Criterios de aceptación

| Criterio | Prueba observable |
| --- | --- |
| CI01 · Continuidad | Las cuentas previas conservan UUID, hash, acceso ordinario y roles. Nunca se marcan como verificadas por migración. Dos usuarios conservan el aislamiento de ganaderías y el permiso de plataforma. |
| CI02 · Verificación | Alta nueva pendiente sin sesión, 24 h de vigencia, reenvío invalida el anterior, apertura GET no consume y dos POST concurrentes solo confirman una vez. Alta cerrada bloquea correo y Google. |
| CI03 · Google | Firma, emisor, audiencia, tiempos y desafío verificados. Un `sub` vinculable entra únicamente en su cuenta. Correo coincidente sin vínculo no autentica y dos solicitudes concurrentes no duplican el vínculo ni conceden privilegios. |
| CI04 · Recuperación | Respuestas y tiempos de solicitud comparables en casos elegibles y no elegibles. Un único restablecimiento concurrente es efectivo. La contraseña anterior, el JWT y la renovación de dos sesiones previas dejan de funcionar. |
| CI05 · Perfil | Un titular actualiza solo su perfil. Cambiar correo exige dos confirmaciones válidas y unicidad, incluso ante una carrera. Cambiar contraseña exige la actual. Ambos cambios revocan sesiones. |
| CI06 · Resiliencia | Caída de SMTP permite reintento sin token adicional mientras siga vigente. Caída de Google no rompe login local. Respuestas sensibles y credenciales quedan fuera de cachés, registros y almacenamiento del navegador. |
| CI07 · PWA y permisos | Revocación efectiva online en la siguiente operación. Al recuperar conexión, volver a autenticar y validar membresía antes de sincronizar. Los pendientes de la cuenta quedan conservados. |
| CI08 · Primera contraseña | Ante `auth_time` ausente, antiguo o inválido, la vía Google devuelve 403. Si la vía de correo está habilitada, solo la sesión que solicitó el enlace puede usarlo para establecer la primera contraseña mientras coincidan correo verificado, identidad Google y versión de seguridad. El enlace vence, se consume una sola vez y su solicitud está limitada. Al confirmar se revocan las sesiones y renovaciones, y se conserva Google como método de acceso. |
| CI09 · Transporte | El arranque rechaza un modo SMTP externo incompleto y mantiene separados Mailpit y producción. Un fallo transitorio conserva el mensaje cifrado y puede recuperarse antes de vencer. Un error SMTP permanente cierra el pendiente. Los nuevos intentos respetan el máximo, la vigencia y la validez del comprobante. |

La autorización reforzada de [SPEC-10](../SPEC-10-administracion-usuarios/spec.md) y [SPEC-09](../SPEC-09-ventas-moderacion/spec.md) reutiliza la verificación Argon2id, los límites por IP y cuenta y las pruebas de un solo uso. Tiene un ámbito separado de `CLAVE` y `CORREO`. La contraseña actual produce una prueba opaca de cinco minutos, ligada a la versión de seguridad, la sesión y la operación. Se guarda su huella SHA-256 en PostgreSQL. Para una cuenta solo Google, las mutaciones privilegiadas quedan bloqueadas hasta establecer una contraseña mediante el flujo de primera contraseña aprobado. La sesión Google y `iat` carecen de valor de reautenticación para estas mutaciones.

El [plan técnico](plan.md) define persistencia, componentes y configuración. Las [tareas](tasks.md) registran la evidencia y las validaciones pendientes.
