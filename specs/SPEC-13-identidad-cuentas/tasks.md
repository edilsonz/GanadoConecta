# Tareas · SPEC-13

**Estado** · Cierre técnico local de la Etapa 2 en `feat/etapa-2-identidad-cuentas`. Integración a develop y operación de producción pendientes. [Especificación](spec.md) · [Plan y arranque](plan.md).

| Orden | Entregable | Criterios | Evidencia |
| --- | --- | --- | --- |
| ID2-01 | Política de transición, alta cerrable, plazos y límites. | CI01–CI07 | Decisiones aprobadas incorporadas en la especificación. |
| ID2-02 | V20–V22 aditivas y control de la transición. | CI01, CI02 | PostgreSQL 17.12 aislado desde V19. Se conservaron UUID, hash Argon2id, membresía PROPIETARIO y animal sintético. Probados acceso antes y durante la transición, bloqueo al vencer y recuperación del acceso al verificar. |
| ID2-03 | Alta y verificación con Mailpit. | CI01, CI02, CI06 | Chrome HTTPS, alta React, rechazo del login antes de verificar, confirmación de enlace de un uso y acceso React posterior. El reenvío tras el enfriamiento invalidó el enlace anterior y el nuevo verificó el correo. |
| ID2-04 | Recuperación, cambio de clave y revocación. | CI04, CI06, CI07 | Chrome, respuesta HTTP uniforme, rechazo de solicitud sin CSRF, recuperación por Mailpit, revocación de dos JWT y renovación anterior, rechazo de contraseña anterior y consumo único bajo dos restablecimientos concurrentes. |
| ID2-05 | Centro de cuenta, cambio de correo y sesiones. | CI05, CI07 | Centro de cuenta visible a 390 px. API real para edición del perfil, confirmaciones de ambas direcciones, cambio de contraseña, sesión actual y revocación individual. |
| ID2-06 | Adaptador GIS, desafío, vinculación y credenciales asociadas. | CI03, CI05, CI06 | Pruebas locales con claves y tokens de prueba para firma, emisor, audiencia, expiración, nonce, desafío consumido, correo coincidente, vínculo y sesión vigente. El titular confirmó el acceso con Google real. La clasificación de `auth_time` recién incorporada se probó con tokens de ensayo. |
| ID2-07 | Revisión final dirigida. | CI01–CI07 | 44 pruebas backend dirigidas, incluidas la migración y las pruebas Google en ejecuciones separadas. 31 pruebas frontend, TypeScript y build PWA. Arnés [identidad-etapa2.mjs](../../tests/e2e/identidad-etapa2.mjs) con Chrome, Spring Boot, PostgreSQL y Mailpit. |
| ID2-08 | Diagnóstico de autenticación reciente y autorización por correo de la primera contraseña. | CI03, CI06, CI08 | Pruebas dirigidas con tokens de ensayo, PostgreSQL aislado, Mailpit y componentes React. El recorrido con la cuenta Google del titular queda pendiente. |
| ID2-09 | Configuración SMTP y cola por canal mediante V24. | CI02, CI04, CI06, CI08, CI09 | PostgreSQL aislado, SMTP de ensayo, Mailpit y Chrome HTTPS. El complemento Compose se validó sin desplegar ni enviar correo externo. |
| ID2-10 | Regresión integral y cierre técnico. | CI01–CI09 | Maven Verify con JaCoCo, PostgreSQL, Redis, OpenAPI y Chrome; Vitest, Jest, TypeScript, PWA, IA y Compose. Queda el recorrido posterior a primera contraseña con una identidad Google real dedicada. |

La captura sintética del 6 de diciembre se conserva como `00-centro-cuenta-historico-390.png` dentro de `.cache/etapa2-local/galeria-consolidacion/`. Su índice y las evidencias de prueba quedan fuera de Git. El entorno de la Etapa 1, sus datos y sus procesos quedaron separados.

## Consolidación visual y funcional

- La interfaz de cuenta reutiliza el logo, las imágenes ya aprobadas y la tipografía de marca. Login y registro conservan la composición lateral. El éxito del alta retira los campos de contraseña. La primera entrada ofrece creación e invitación sobre los flujos existentes.
- El centro de cuenta muestra datos personales editables, tarjetas de seguridad y sesiones vigentes. Los cierres de sesión se confirman antes de enviar. Las pantallas de cambio de correo muestran el progreso devuelto por el servidor tras consumir un enlace válido.
- Los mensajes aplican una única estructura HTML y texto alternativo. El símbolo oficial se adjunta como CID y la caducidad usa el vencimiento persistido.
- La regresión de la intervención cubrió 18 casos backend con PostgreSQL aislado y 40 casos frontend dirigidos, más TypeScript y compilación PWA. Las pruebas de navegación y correo se ejecutaron sobre el entorno local, con datos sintéticos.
- En Chrome HTTPS se verificaron el alta, el rechazo explícito de una dirección fuera de `.invalid`, el enlace de un uso, el acceso por teclado al control de contraseña, la primera entrada, la persistencia del perfil al recargar y la conservación de la ganadería tras cambiar de correo. También se probaron recuperación y cambio de contraseña, rechazo de la clave anterior, ambas confirmaciones de correo, enlace vencido, revocación individual y cierre de todas las sesiones.
- Se comprobó desbordamiento en pantallas de la aplicación a 390, 768 y 1440 px y se validaron las siete plantillas HTML y texto en Mailpit, incluido el logo CID a 360 y 1440 px. Se guardaron nueve capturas representativas y su índice en `.cache/etapa2-local/galeria-consolidacion/`, fuera de Git.

## Activación local de Google

Con el cliente web autorizado, Chrome cargó los botones oficiales de acceso y registro y abrió la ventana HTTPS de Google. Se verificaron TLS, CSP, COOP y los atributos de la cookie de correlación. La consulta de JWKS desde Java devolvió HTTP 200 con el almacén de confianza de Windows. Pasaron siete pruebas backend dirigidas, 33 frontend, TypeScript y build PWA. El arnés termina antes de seleccionar una cuenta. La prueba de `auth_time` ausente, antiguo y reciente usa únicamente datos de ensayo.

El titular confirmó la vinculación y el inicio de sesión con su cuenta Google real. Para el alta de una segunda cuenta se incorporó una lista privada local de destinatarios. El ensayo dirigido confirmó que llegan a Mailpit tanto una dirección `.invalid` como una dirección reservada autorizada, y que la dirección no incluida recibe 422 y queda sin mensaje. La reautenticación prepara el botón oficial al abrir la operación. Vincular desde una cuenta con contraseña sigue requiriendo enviarla mediante una acción explícita.

## Primera contraseña desde una cuenta solo Google

- El titular confirmó el alta con su segunda cuenta Google y la verificación de correo. El rechazo observado al intentar configurar la primera contraseña usaba un mensaje común para las distintas condiciones de `auth_time`.
- Con V23 pasaron 16 pruebas backend dirigidas, incluidas las de esquema y el recorrido HTTP con PostgreSQL aislado y Mailpit real. Se comprobaron la sesión de origen, el propósito, el vínculo Google, el vencimiento, el límite de emisión, el rechazo de reutilización, la revocación de sesiones y el acceso posterior con contraseña. También pasaron 13 pruebas frontend, TypeScript y la compilación PWA.
- El entorno de revisión sirve la opción por HTTPS. Para repetirla, abre **Mi cuenta → Seguridad → Configurar contraseña → Enviar enlace a mi correo verificado**. Abre Mailpit en el mismo perfil de Chrome, sigue el enlace y establece la contraseña. La sesión actual se cierra y se puede volver a iniciar sesión por ambos métodos.
- La validación dirigida posterior usó cuentas sintéticas en `ganadoconecta_etapa2_pruebas`. El [arnés de Chrome HTTPS](../../tests/e2e/clave-inicial-etapa2.mjs) confirmó el envío a Mailpit, el rechazo en otra sesión, la primera contraseña y el nuevo acceso con perfil conservado. La integración verificó caducidad, uso único, revocación, conservación de la membresía y del animal, y desvinculación de Google solo con otra credencial válida. Probó el acceso por Google después de configurar la contraseña con un verificador de ensayo. Chrome cargó el botón oficial de Google en acceso y registro. El intento sin interfaz gráfica llegó al botón y quedó pendiente la apertura del selector para esta revisión.

## Preparación SMTP

- Se verificaron 24 casos backend dirigidos en ejecuciones separadas. Los casos de SMTP probaron rollback antes del envío, persistencia cifrada, 451 y recuperación, 550 permanente, límite de intentos, caducidad, timeout, dos despachadores y rechazo de conexión sin STARTTLS. Se comprobó el manejo de credenciales SMTP inválidas con el servidor de ensayo. V24 se validó en PostgreSQL aislado y se aplicó en la revisión local.
- Chrome HTTPS con datos sintéticos comprobó alta y recepción en Mailpit, reenvío e invalidación del anterior, recuperación uniforme, primera contraseña, cambio de correo con ambas confirmaciones, conservación de perfil y revocación de sesiones. Se respetó el tiempo indicado por el límite de solicitudes. No se generaron capturas nuevas.
- Pasaron 19 pruebas frontend dirigidas, TypeScript, build PWA y validación de los dos Compose. Los flujos de identidad conservaron CSRF, correlación por nonce y subject, Argon2id, uso único y revocación. El Service Worker precarga la interfaz y excluye la API del fallback. Las rutas de correo limpian el fragmento con el token y solicitan la confirmación explícita.
- El responsable confirmó el 8 de diciembre de 2026 que recibió en su bandeja los cinco correos de Resend. Se distingue el acuse SMTP `250`, la validación funcional en Chrome con cuenta sintética y la recepción efectiva confirmada. El piloto quedó detenido y la revisión sigue en Mailpit. [Evidencia del piloto](../../infra/produccion/CORREO.md#piloto-real-con-resend).

## Validación de cierre

El responsable aprobó la Etapa 2 sobre la regresión local consolidada de 500 pruebas. La integración queda condicionada a los controles del pull request en GitHub.

| Comprobación | Resultado real |
| --- | --- |
| Maven Verify y PostgreSQL/Redis | 219 pruebas aprobadas, cero fallos y cero omitidas. Incluye OpenAPI, seguridad, aislamiento de ganaderías, SMTP de ensayo y primera contraseña en Chrome. El informe JaCoCo se generó usando un archivo nuevo. Surefire emitió un aviso de demora al cerrar su JVM tras completar las pruebas. |
| Flyway | V1 a V24 en una base vacía. V19 a V24 en una segunda base, preservando el identificador, hash Argon2id, membresía y animal sintéticos. Se comprobó la transición en una transacción de ensayo. La revisión no tiene transición activa. |
| Frontend | 262 pruebas Vitest y 11 Jest aprobadas, con cobertura. TypeScript y build PWA correctos. |
| IA y configuración | 8 pruebas Python aprobadas con el entorno existente, dependencias consistentes y OpenAPI de IA válido. Compose de desarrollo, producción y complemento SMTP válidos con configuración de ejemplo. |
| Chrome HTTPS y Mailpit | Alta, bloqueo antes de verificar, reenvío e invalidación del anterior, inicio y cierre de sesión, recuperación, cambio de correo con doble confirmación, perfil persistente, revocación y enlace vencido o consumido. Se verificaron teclado, dirección larga a 320, 768 y 1440 px, texto del perfil escapado y caché de API vacía durante el recorrido. |

Se completó el catálogo OpenAPI de SPEC-13 con los requisitos de seguridad y respuestas de cuenta. Se corrigió el descubrimiento de Jest en worktrees de Windows. En autenticación se aplazan los avisos promocionales de PWA y se conservan los avisos operativos. El enlace de correo se descarta al salir de su vista y la verificación con sesión activa vuelve a Mi cuenta.

Durante la reapertura, el iniciador de revisión detectó dos líneas inválidas en la lista privada de Mailpit. Se ajustó para advertir los números de línea y cargar solo direcciones válidas. El archivo original y el filtro cerrado de destinatarios del backend se conservaron.

En la revisión reabierta, Chrome cargó los botones oficiales de inicio y alta, verificó la cookie de correlación y abrió la ventana HTTPS de Google. El recorrido se detuvo antes de seleccionar una cuenta. La coincidencia de UUID después de configurar la primera contraseña se confirmó únicamente con el verificador de ensayo.

El índice local `.cache/etapa2-local/galeria-consolidacion/index.html` reúne 11 capturas sintéticas, incluida la inspección del perfil a 320 px. Informes reproducibles en `backend/target/site/jacoco/`, `frontend/coverage/vitest/` y `frontend/coverage/jest/`. Se liberaron 55,8 MiB al retirar compilados y logs obsoletos del piloto y la copia temporal del JAR. Se conservaron las configuraciones privadas y las fuentes del arnés de evidencia.

## Pendientes de activación y verificación operativa

- Confirmar la categoría devuelta por Google con una nueva selección real para la prueba de `auth_time` y repetir el recorrido del enlace en el perfil Chrome del titular. Validar rotación e indisponibilidad del proveedor.
- En Etapa 7, configurar dominio DNS, remitente y credencial autorizados. Validar entrega desde el dominio de producción, rebotes y seguimiento desactivado. Aprobar por separado el envío externo y la transición. Consultar la [guía SMTP](../../infra/produccion/CORREO.md).
- Ampliar la revisión de teclado y lectores de pantalla y volver a comprobar la reconexión PWA en otros dispositivos. La regresión registrada fue dirigida a identidad.
- Resolver con un procedimiento de titularidad aprobado las cuentas previas sin acceso al correo ni contraseña conocida.
