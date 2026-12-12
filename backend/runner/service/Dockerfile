FROM python:3.12-slim

WORKDIR /app
COPY service/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt
COPY service/app.py /app/app.py
COPY sandbox /app/sandbox

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8090"]
