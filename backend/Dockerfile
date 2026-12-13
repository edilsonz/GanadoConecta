FROM --platform=$BUILDPLATFORM maven:3.9.16-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml .
COPY src/ src/
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp -DskipTests package \
    && cp target/ganadoconecta-backend-*.jar /ganadoconecta.jar

FROM eclipse-temurin:21-jre-jammy AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends --only-upgrade libc6 libc-bin locales \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 ganadoconecta \
    && useradd --uid 10001 --gid 10001 --no-create-home ganadoconecta \
    && install -d -o 10001 -g 10001 -m 0750 /var/lib/ganadoconecta/fotos
WORKDIR /app
COPY --from=build /ganadoconecta.jar ./ganadoconecta.jar
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/ganadoconecta.jar"]
