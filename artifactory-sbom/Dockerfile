FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Ship the application code (the "src" folder) inside the image.
COPY src/ ./src/

ENTRYPOINT ["python", "src/list_xray_indexing.py"]
