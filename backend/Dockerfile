FROM python:3.12-slim

WORKDIR /app

COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

COPY backend/radar_backend /app/radar_backend
COPY songs.html /app/songs.html

ENV RADAR_DB_PATH=/app/data/radar.db \
    RADAR_SONGS_HTML=/app/songs.html \
    RADAR_SNAPSHOT_PATH=/app/data/radar-snapshot.json \
    PORT=8000

RUN mkdir -p /app/data

EXPOSE 8000

CMD ["sh", "-c", "uvicorn radar_backend.app:app --host 0.0.0.0 --port ${PORT}"]
