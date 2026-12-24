FROM public-cn-beijing.cr.volces.com/public/node:20-alpine

WORKDIR /opt/application

COPY server/package.json server/douyin.js server/cloud.js ./

EXPOSE 8000

CMD ["node", "cloud.js"]
