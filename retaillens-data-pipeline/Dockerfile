FROM python:3.12.12-slim-bookworm
WORKDIR /app
COPY pyproject.toml ./
COPY retaillens ./retaillens
RUN pip install --no-cache-dir .
ENV DATA_DIR=/data PYTHONUNBUFFERED=1
ENTRYPOINT ["python", "-m", "retaillens"]
