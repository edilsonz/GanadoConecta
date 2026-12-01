# Archivos de la publicación

Lista de archivos nuevos y modificados de la preparación de producción sobre `develop` en `b866ca5`. El resto del código y las 19 migraciones ya versionadas siguen siendo parte de la publicación desde la rama base.

```text
.gitattributes
.gitignore
backend/.dockerignore
backend/Dockerfile
backend/pom.xml
backend/src/main/java/pe/ganadoconecta/infraestructura/persistencia/PostgresConfiguracion.java
backend/src/main/java/pe/ganadoconecta/modulos/analisis/adaptadores/salida/MotorAsistenteLocal.java
backend/src/main/java/pe/ganadoconecta/modulos/analisis/aplicacion/AlcanceAsistente.java
backend/src/main/java/pe/ganadoconecta/modulos/analisis/aplicacion/ConsultarAsistente.java
backend/src/main/java/pe/ganadoconecta/modulos/analisis/aplicacion/FuentesAsistente.java
backend/src/main/java/pe/ganadoconecta/modulos/analisis/configuracion/AsistenteConfiguracion.java
backend/src/main/resources/application-prod.yml
backend/src/main/resources/application.yml
backend/src/test/java/pe/ganadoconecta/AccesoFamiliarPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/AdministracionPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/AnalisisPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/ApiBaseIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/AsistentePostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/AutenticacionHttpPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/CatalogoPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/CatalogoRedisIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/ConsultarAnimalesHttpPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/CrearGanaderiaPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/CsrfIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/OpenApiPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/OpenApiProduccionIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/PostgresConectividadIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/RegistrarAnimalHttpPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/RegistroUsuarioCsrfPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/RegistroUsuarioPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/ReportesPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/ReproduccionPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/VacunacionesPostgresIntegrationTest.java
backend/src/test/java/pe/ganadoconecta/modulos/analisis/aplicacion/AlcanceAsistenteTest.java
frontend/.dockerignore
frontend/Dockerfile
infra/produccion/.dockerignore
infra/produccion/.env.example
infra/produccion/ARCHIVOS-PUBLICACION.md
infra/produccion/README.md
infra/produccion/RESPALDO-Y-RECUPERACION.md
infra/produccion/SEGURIDAD-IMAGENES.md
infra/produccion/VALIDACION.md
infra/produccion/compose.yaml
infra/produccion/inicializar-postgres.sh
infra/produccion/nginx.conf
infra/produccion/operar.sh
infra/produccion/postgres.Dockerfile
infra/produccion/redis.Dockerfile
infra/produccion/redis.sh
infra/produccion/respaldo.sh
servicio-ia/.dockerignore
servicio-ia/Dockerfile
servicio-ia/ganadoconecta_ia/api.py
servicio-ia/tests/test_api.py
specs/SPEC-12-analisis-alertas-asistente/spec.md
```

## Cambios locales que quedan fuera de este conjunto

- `README.md`
- `docs/07-sprint-2/DEMOSTRACION-INTEGRAL.md`
- `docs/07-sprint-2/GUIA-DE-SUSTENTACION.md`
- `tests/e2e/chrome.mjs`
- `tests/e2e/demostracion-integral-chrome.mjs`
- `tests/e2e/demostracion-integral.ps1`
- `.vscode/settings.json`

Mantener fuera del repositorio `.cache/`, secretos, certificados y claves privadas, archivos de entorno reales, copias de datos, fotografías privadas, modelos y productos de compilación. Consultar la [guía Linux](README.md) y la [evidencia de validación](VALIDACION.md).
