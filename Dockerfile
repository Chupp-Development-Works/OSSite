FROM node:22-alpine
WORKDIR /app
COPY . .
# Sites are folders of yours, so their files should belong to you. Compose sets your user.
RUN mkdir /site /sites /data && chown node:node /site /sites /data
USER node
ENV OSSITE_BIND=0.0.0.0 OSSITE_SITE=/site OSSITE_SITES=/sites OSSITE_DATA=/data OSSITE_DOCKER=1
EXPOSE 4400
CMD ["node", "src/index.js"]
