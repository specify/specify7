#!/bin/sh
# Run inside the development NGINX container with both TLS overlays enabled.
set -eu
nginx -t

check_protocol() {
    result=$(curl -sS --max-time 10 --cacert /etc/nginx/tls/fullchain.pem \
        "$1" -o /dev/null -w '%{response_code} HTTP/%{http_version}' \
        https://localhost/static/config/icons.xml)
    if [ "$result" != "200 HTTP/$2" ]; then
        echo "Expected 200 HTTP/$2, got $result" >&2
        exit 1
    fi
    echo "$result"
}

check_protocol --http1.1 1.1
check_protocol --http2 2
check_protocol --http3-only 3
