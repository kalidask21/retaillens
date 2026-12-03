#!/usr/bin/env bash
set -euo pipefail
umask 077
export DEBIAN_FRONTEND=noninteractive
metadata() { curl --fail --silent --show-error --retry 5 -H 'Metadata-Flavor: Google' "http://metadata.google.internal/computeMetadata/v1/instance/attributes/$1"; }
revision="$(metadata retaillens-revision)"
mount_dir=/mnt/retaillens-data
device=/dev/disk/by-id/google-retaillens-data
mkdir -p "$mount_dir"
for attempt in $(seq 1 30); do [[ -e "$device" ]] && break; sleep 2; done
if ! blkid "$device" >/dev/null 2>&1; then mkfs.ext4 -F "$device"; fi
if ! mountpoint -q "$mount_dir"; then mount "$device" "$mount_dir"; fi
uuid="$(blkid -s UUID -o value "$device")"
if ! grep -q "$uuid" /etc/fstab; then printf 'UUID=%s %s ext4 defaults,nofail 0 2\n' "$uuid" "$mount_dir" >> /etc/fstab; fi
status_file="$mount_dir/deployment-status"
trap 'printf "failed\n" > "$status_file"' ERR
printf 'installing\n' > "$status_file"
apt-get update
apt-get install -y ca-certificates curl git python3
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian bookworm stable\n' "$(dpkg --print-architecture)" > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
# Keep Docker volumes on the separately retained data disk.
systemctl stop docker.service docker.socket || true
mkdir -p /etc/docker
printf '{"data-root":"/mnt/retaillens-data/docker","log-driver":"local","log-opts":{"max-size":"10m","max-file":"3"}}\n' > /etc/docker/daemon.json
mkdir -p /etc/systemd/system/docker.service.d
printf "[Unit]\nRequiresMountsFor=/mnt/retaillens-data\n" > /etc/systemd/system/docker.service.d/retaillens.conf
systemctl daemon-reload
systemctl enable docker
systemctl start docker
printf 'vm.max_map_count=262144\nnet.ipv4.ip_forward=1\n' > /etc/sysctl.d/99-z-retaillens.conf
sysctl --system
# Applying host sysctl defaults after Docker starts can reset forwarding to zero.
sysctl -w net.ipv4.ip_forward=1
# Fail quickly at the actual Docker-network seam instead of waiting for npm retries.
docker run --rm node:22.21.1-alpine3.22 wget -T 15 -q -O /dev/null https://registry.npmjs.org/fastify
if [[ ! -d /opt/retaillens/.git ]]; then git clone https://github.com/kalidask21/retaillens.git /opt/retaillens; fi
cd /opt/retaillens
git fetch origin "$revision"
git checkout --detach "$revision"
if [[ ! -f "$mount_dir/cloud.env" ]]; then
  python3 - <<'ENVGEN'
from pathlib import Path
import secrets
path = Path('/mnt/retaillens-data/cloud.env')
path.write_text('ELASTIC_PASSWORD='+secrets.token_hex(32)+'\nPOSTGRES_PASSWORD='+secrets.token_hex(32)+'\nAPI_BIND_IP=10.42.0.10\nELASTIC_HEAP=1g\n')
path.chmod(0o600)
ENVGEN
fi
compose=(docker compose --env-file "$mount_dir/cloud.env" -f deploy/gcp/compose.yaml)
printf 'building\n' > "$status_file"
"${compose[@]}" up -d --build --wait elasticsearch postgres search-service
# Seed only an empty cluster. Reboots and application updates preserve existing aliases.
if ! "${compose[@]}" exec -T elasticsearch sh -c 'curl -fsS -u "elastic:$ELASTIC_PASSWORD" http://localhost:9200/products-read/_count >/dev/null'; then
  printf 'seeding\n' > "$status_file"
  "${compose[@]}" run --rm data-pipeline generate --count 10000 --seed 42
  "${compose[@]}" run --rm data-pipeline ingest
fi
printf 'ready\n' > "$status_file"
