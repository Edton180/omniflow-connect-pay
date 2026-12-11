# OmniFlow - Calculadora de Tributos da Receita Federal (regime regular)
#
# Monta a calculadora oficial da reforma tributária do consumo (CBS, IBS e
# Imposto Seletivo, LC 214/2025), publicada pela Receita Federal com licença MIT:
#   https://github.com/ReceitaFederal/calculadora-rtc-regime-regular
#
# O código é baixado da versão marcada em RTC_REF (uma tag do repositório oficial),
# o banco com as tabelas oficiais é gerado na construção da imagem e a API roda no
# perfil "offline": não precisa de internet depois de construída.
#
# Para atualizar quando a Receita publicar versão nova:
#   RTC_REF=<nova tag> docker compose --profile fiscal build calculadora-rtc
# Ver docs/pdv/reforma-tributaria.md.

ARG RTC_REF=1.7.3

FROM eclipse-temurin:25-jdk AS build
ARG RTC_REF
RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git clone --depth 1 --branch "${RTC_REF}" \
      https://github.com/ReceitaFederal/calculadora-rtc-regime-regular.git .
# 1) banco SQLite com as tabelas oficiais  2) o JAR da API
RUN chmod +x mvnw \
 && mkdir -p calculadora/db \
 && ./mvnw --batch-mode --errors flyway:migrate -Dflyway.configFiles=./flyway/flyway-pro.conf \
 && ./mvnw --batch-mode --errors -DskipTests package \
 && ls -lah calculadora/db/calculadora-pro.db target/api-regime-geral.jar

FROM eclipse-temurin:25-jre
ARG RTC_REF
LABEL org.opencontainers.image.title="calculadora-rtc-regime-regular" \
      org.opencontainers.image.source="https://github.com/ReceitaFederal/calculadora-rtc-regime-regular" \
      org.opencontainers.image.version="${RTC_REF}" \
      org.opencontainers.image.licenses="MIT"
WORKDIR /app
COPY --from=build /src/target/api-regime-geral.jar /app/api-regime-geral.jar
COPY --from=build /src/calculadora/db /app/calculadora/db
COPY --from=build /src/LICENSE /app/LICENSE
RUN useradd --system --uid 10001 rtc && chown -R rtc /app
USER rtc
EXPOSE 8080
# A JVM usa no máximo 75% da memória dada ao contêiner (ver mem_limit no compose)
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+UseSerialGC"
CMD ["java", "-Dspring.profiles.active=offline", "-jar", "/app/api-regime-geral.jar"]
