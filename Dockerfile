# Backend (FastAPI + simulyatsiya) — Render, Railway, Fly.io kabi WebSocket'ni qo'llaydigan hostingga.
# Tayyor sayt (frontend/dist) ham shu konteynerdan ochiladi.
FROM python:3.11-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONIOENCODING=utf-8 PORT=8000

COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY backend backend
COPY frontend/dist frontend/dist

EXPOSE 8000
CMD ["python", "backend/run.py"]
