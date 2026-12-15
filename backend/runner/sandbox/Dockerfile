FROM node:22-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 g++ openjdk-17-jdk-headless \
    && rm -rf /var/lib/apt/lists/*

COPY entrypoint.js /opt/intelliview/entrypoint.js
USER 65532:65532
ENTRYPOINT ["node", "/opt/intelliview/entrypoint.js"]
