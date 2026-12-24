# The document reader: bank statements and receipts in, rows out. No database access.
# Build from the repo root:  docker build -f Backend/parser/Dockerfile .

FROM ubuntu:24.04 AS base
# libgl1 and libglib2.0-0t64: needed by OpenCV, which the OCR engine loads.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates python3.12 libgl1 libglib2.0-0t64 \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app/Backend/parser

FROM base AS deps
COPY --from=astral/uv:0.9 /uv /usr/local/bin/uv
ENV UV_PYTHON=/usr/bin/python3.12 UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1
COPY Backend/parser/pyproject.toml Backend/parser/uv.lock ./
RUN uv sync --frozen --no-dev --extra ocr --no-install-project --no-cache

FROM base
ENV PATH=/app/Backend/parser/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1
COPY --from=deps /app/Backend/parser/.venv .venv
COPY Backend/parser/app app
COPY packages/shared/fixtures /app/packages/shared/fixtures

# Same user id as the API, which writes the files this service reads.
RUN useradd --uid 10001 --create-home app
USER app
EXPOSE 8100
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://127.0.0.1:8100/health', timeout=4)"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8100"]
