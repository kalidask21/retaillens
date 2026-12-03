#!/usr/bin/env bash
# Deploy into an existing, billing-enabled dedicated project.
set -euo pipefail
cd "$(dirname "$0")/../.."
project="${1:?Usage: deploy/gcp/deploy.sh PROJECT_ID}"
region="${REGION:-us-central1}"
zone="${ZONE:-us-central1-a}"
revision="$(git rev-parse HEAD)"
network=retaillens
subnet="retaillens-$region"
account_domain="$project.iam.gserviceaccount.com"

exists() { "$@" >/dev/null 2>&1; }
gcloud services enable compute.googleapis.com run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com iap.googleapis.com --project="$project"
if ! exists gcloud compute networks describe "$network" --project="$project"; then
  gcloud compute networks create "$network" --subnet-mode=custom --project="$project"
fi
if ! exists gcloud compute networks subnets describe "$subnet" --region="$region" --project="$project"; then
  gcloud compute networks subnets create "$subnet" --network="$network" --region="$region" --range=10.42.0.0/24 --enable-private-ip-google-access --project="$project"
fi
if ! exists gcloud compute firewall-rules describe retaillens-iap-ssh --project="$project"; then
  gcloud compute firewall-rules create retaillens-iap-ssh --network="$network" --allow=tcp:22 --source-ranges=35.235.240.0/20 --target-tags=retaillens-admin --project="$project"
fi
if ! exists gcloud compute firewall-rules describe retaillens-web-to-api --project="$project"; then
  gcloud compute firewall-rules create retaillens-web-to-api --network="$network" --allow=tcp:8080 --source-tags=retaillens-web --target-tags=retaillens-api --project="$project"
fi
for account in retaillens-build retaillens-web; do
  if ! exists gcloud iam service-accounts describe "$account@$account_domain" --project="$project"; then
    gcloud iam service-accounts create "$account" --project="$project"
  fi
done
gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:retaillens-build@$account_domain" --role=roles/cloudbuild.builds.builder --quiet >/dev/null
if ! exists gcloud artifacts repositories describe retaillens --location="$region" --project="$project"; then
  gcloud artifacts repositories create retaillens --repository-format=docker --location="$region" --project="$project"
fi
if ! exists gcloud compute disks describe retaillens-data --zone="$zone" --project="$project"; then
  gcloud compute disks create retaillens-data --size=50GB --type=pd-balanced --zone="$zone" --project="$project"
fi
if ! exists gcloud compute instances describe retaillens-backend --zone="$zone" --project="$project"; then
  gcloud compute instances create retaillens-backend --project="$project" --zone="$zone" \
    --machine-type=e2-standard-2 --image-family=debian-12 --image-project=debian-cloud \
    --boot-disk-size=20GB --boot-disk-type=pd-balanced \
    --disk=name=retaillens-data,device-name=retaillens-data,auto-delete=no \
    --network="$network" --subnet="$subnet" --private-network-ip=10.42.0.10 \
    --tags=retaillens-api,retaillens-admin --no-service-account --no-scopes \
    --shielded-secure-boot --shielded-vtpm --shielded-integrity-monitoring \
    --metadata="retaillens-revision=$revision" --metadata-from-file=startup-script=deploy/gcp/startup.sh \
    --labels=app=retaillens,environment=demo
else
  gcloud compute instances add-metadata retaillens-backend --project="$project" --zone="$zone" \
    --metadata="retaillens-revision=$revision" --metadata-from-file=startup-script=deploy/gcp/startup.sh
  gcloud compute ssh retaillens-backend --project="$project" --zone="$zone" --tunnel-through-iap --quiet \
    --command='sudo google_metadata_script_runner startup'
fi
gcloud builds submit . --project="$project" --config=deploy/gcp/cloudbuild.yaml \
  --substitutions="_REGION=$region,_IMAGE_TAG=$revision" --quiet
ready=false
for attempt in $(seq 1 90); do
  state="$(gcloud compute ssh retaillens-backend --project="$project" --zone="$zone" --tunnel-through-iap --quiet \
    --ssh-flag=-oConnectTimeout=5 --command='sudo cat /mnt/retaillens-data/deployment-status' 2>/dev/null || true)"
  if [[ "$state" == ready ]]; then ready=true; break; fi
  if [[ "$state" == failed ]]; then printf 'Backend startup failed; inspect the VM startup logs.\n' >&2; exit 1; fi
  printf 'Backend startup: %s (attempt %s/90)\n' "${state:-waiting for SSH}" "$attempt"
  sleep 10
done
if [[ "$ready" != true ]]; then printf 'Backend readiness timed out.\n' >&2; exit 1; fi
image="$region-docker.pkg.dev/$project/retaillens/web:$revision"
gcloud run deploy retaillens --project="$project" --region="$region" --image="$image" \
  --service-account="retaillens-web@$account_domain" --allow-unauthenticated \
  --network="$network" --subnet="$subnet" --network-tags=retaillens-web --vpc-egress=private-ranges-only \
  --cpu=1 --memory=512Mi --concurrency=40 --min-instances=0 --max-instances=2 --timeout=30 --port=8080 \
  --set-env-vars=SEARCH_API_HOST=10.42.0.10 --labels=app=retaillens,environment=demo --quiet
url="$(gcloud run services describe retaillens --project="$project" --region="$region" --format='value(status.url)')"
curl --fail --silent --show-error "$url/healthz"
curl --fail --silent --show-error "$url/api/v1/search?q=cilantro&retailer=walmart&limit=1"
printf '\nRetailLens deployed: %s\n' "$url"
