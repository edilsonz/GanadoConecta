FROM python:3.14.5-slim-trixie@sha256:c845af9399020c7e562969a13689e929074a10fd057acd1b1fad06a2fb068e97
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip pip install --requirement requirements.txt
COPY ganadoconecta_ia/ ./ganadoconecta_ia/
USER 10001:10001
EXPOSE 18081
CMD ["python", "-m", "uvicorn", "ganadoconecta_ia.api:crear_app", "--factory", "--host", "0.0.0.0", "--port", "18081", "--no-access-log"]
