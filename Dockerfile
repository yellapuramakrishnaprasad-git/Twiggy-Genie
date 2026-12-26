FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json server.js commerce.js genie.js planner.js startup.js index.html ./
COPY twiggy_genie_v1/*.json ./twiggy_genie_v1/
ENV HOST=0.0.0.0 PORT=3000 DB_PATH=/data/twiggy.sqlite
RUN mkdir -p /data
EXPOSE 3000
CMD ["node","startup.js"]
