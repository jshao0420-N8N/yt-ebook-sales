FROM node:18-alpine
WORKDIR /app
COPY . .
EXPOSE 3456
ENV PORT=3456
CMD ["node", "server.js"]
