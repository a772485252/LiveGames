FROM public-cn-beijing.cr.volces.com/public/node:18-alpine

WORKDIR /opt/application

COPY server/package.json server/douyin.js server/cloud.js ./

RUN printf '#!/bin/sh\nexec node /opt/application/cloud.js\n' > /opt/application/run.sh && chmod +x /opt/application/run.sh

EXPOSE 8000

CMD ["/opt/application/run.sh"]
