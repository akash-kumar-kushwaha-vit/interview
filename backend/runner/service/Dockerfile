FROM node:22-slim

WORKDIR /app
COPY service/package.json /app/package.json
RUN npm install --omit=dev
COPY service/app.js /app/app.js
COPY sandbox /app/sandbox

CMD ["node", "app.js"]
