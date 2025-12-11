# Build stage to generate self-signed certificate covering localhost + LAN IP
FROM alpine:3.20 AS certs

ARG LAN_IP=192.168.1.100

RUN apk add --no-cache openssl && mkdir -p /certs

# Create OpenSSL config file
RUN printf '[req]\ndistinguished_name = req_distinguished_name\nx509_extensions = v3_req\nprompt = no\n\n[req_distinguished_name]\nCN = WebSerial Local\n\n[v3_req]\nkeyUsage = critical, digitalSignature, keyEncipherment\nextendedKeyUsage = serverAuth\nsubjectAltName = @alt_names\n\n[alt_names]\nDNS.1 = localhost\nIP.1 = 127.0.0.1\nIP.2 = %s\n' "${LAN_IP}" > /tmp/openssl.cnf

# Generate self-signed certificate
RUN openssl req -x509 -nodes -days 3650 \
        -newkey rsa:2048 \
        -keyout /certs/server.key \
        -out /certs/server.crt \
        -config /tmp/openssl.cnf

# Final stage with Nginx serving both HTTP and HTTPS
FROM nginx:stable-alpine

WORKDIR /usr/share/nginx/html

COPY index.html app.js ./

RUN mkdir -p /etc/nginx/certs
COPY --from=certs /certs/server.crt /etc/nginx/certs/server.crt
COPY --from=certs /certs/server.key /etc/nginx/certs/server.key

COPY nginx.conf /etc/nginx/nginx.conf

EXPOSE 80 443
