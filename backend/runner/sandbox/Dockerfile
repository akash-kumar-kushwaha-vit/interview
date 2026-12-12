FROM python:3.12-slim

COPY entrypoint.py /opt/intelliview/entrypoint.py

USER 65532:65532
ENTRYPOINT ["python", "-I", "/opt/intelliview/entrypoint.py"]
