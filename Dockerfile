FROM node:22-alpine
WORKDIR /app
COPY . .
# The site is a folder of yours, so its files should belong to you. Compose sets your user.
RUN mkdir /site /data && chown node:node /site /data
USER node
ENV OSSITE_BIND=0.0.0.0 OSSITE_SITE=/site OSSITE_DATA=/data OSSITE_DOCKER=1
EXPOSE 4400
CMD ["node", "src/index.js"]
