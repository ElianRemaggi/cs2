FROM node:24-bookworm-slim
WORKDIR /workspace/galeria-cs2
COPY server.js parser-images.js ./
COPY public/ ./public/
ENV HOST=0.0.0.0 PORT=4173
USER node
EXPOSE 4173
CMD ["node", "server.js"]
