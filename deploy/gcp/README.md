# RetailLens on GCP

The developer selected a dedicated GCP project and an entirely GCP deployment. Wrangler/Cloudflare are not required for this configuration. Phase 1 remains accepted; this deployment does not introduce semantic search or LLM calls.

## Layout

- Cloud Run serves the frontend container over managed HTTPS. Nginx proxies only `/api/v1/` to the private backend, so browser requests stay on the same origin.
- Direct VPC egress uses the `retaillens` network and `retaillens-us-central1` subnet. The frontend has network tag `retaillens-web`.
- Compute Engine runs Fastify, Elasticsearch and PostgreSQL in Docker Compose on `retaillens-backend`, an `e2-standard-2` VM in `us-central1-a`.
- Only the private address `10.42.0.10:8080` publishes the API. Its firewall rule accepts the frontend's network tag. SSH is restricted to IAP's source range. The VM has an external IP for outbound package/image downloads but no public application ingress rule.
- Elasticsearch authentication is enabled and PostgreSQL gets a generated password. Both run only on the VM's Docker network, with no published database ports. Database traffic is unencrypted within this single-host Docker network; public browser traffic uses Cloud Run HTTPS.
- A 50 GB balanced Persistent Disk stores Docker volumes, generated pipeline data and root-readable cloud environment settings. It is retained if the VM is deleted. The boot disk is separate. Disk retention is not a backup; create snapshots before maintenance.
- VM has no service account. Frontend runtime uses a dedicated service account without project roles; builds use a separate identity with the Cloud Build builder role.
- Frontend scales to zero and is capped at two instances. The backend VM runs continuously. VM, disk, build, registry and network charges apply; check billing before leaving the demo running for an extended period.

## Deploy

The project must already exist and have billing enabled. Run from a committed, pushed checkout so the VM can fetch the exact revision. The script does not alter your default gcloud project.

```bash
# Authenticate first if necessary:
gcloud auth login
# Deploy or update:
deploy/gcp/deploy.sh retaillens-lab-kk-20261203
```

The script enables APIs, ensures networking/registry/identities, creates the VM or updates its startup revision, builds the frontend in Cloud Build, waits for the backend and deploys Cloud Run. Startup explicitly preserves IPv4 forwarding and probes registry access inside Docker before building dependencies. The initial dataset is 10k deterministic synthetic products. Startup skips seeding when the catalog alias already exists. Secrets are generated on the VM and never embedded in source, image builds or browser configuration.

The frontend image uses `Dockerfile.gcp`, which bakes `/api/v1` as its public API URL. `nginx.gcp.conf.template` receives the private backend host/port at runtime. The local Dockerfiles and localhost Compose stack remain independently runnable.

## Inspect and maintain

```bash
gcloud run services describe retaillens --project=retaillens-lab-kk-20261203 --region=us-central1 --format='value(status.url)'
gcloud compute ssh retaillens-backend --project=retaillens-lab-kk-20261203 --zone=us-central1-a --tunnel-through-iap
# Inside VM, without printing cloud.env:
sudo cat /mnt/retaillens-data/deployment-status
cd /opt/retaillens
sudo docker compose --env-file /mnt/retaillens-data/cloud.env -f deploy/gcp/compose.yaml ps
sudo docker compose --env-file /mnt/retaillens-data/cloud.env -f deploy/gcp/compose.yaml run --rm data-pipeline status
```

To refresh, use the same Compose command followed by `run --rm data-pipeline refresh --source synthetic`. Old versioned indices remain for rollback; remove obsolete concrete index pairs only after active cursors expire. Cloud credentials and the generated environment file must stay out of Git and logs.

To pause compute costs, stop the backend VM and remove Cloud Run traffic/service as appropriate; disk/registry storage charges continue. To remove the entire isolated deployment, review and shut down the dedicated project in GCP. These destructive operations are deliberately not part of the deploy script.

The public frontend check is `/health`; avoid `/healthz` because Cloud Run reserves some paths ending in `z`. See [Cloud Run reserved paths](https://docs.cloud.google.com/run/docs/known-issues#reserved_url_paths).

## Design references

- [Cloud Run Direct VPC egress and network tags](https://docs.cloud.google.com/run/docs/configuring/vpc-direct-vpc)
- [Compute Engine container deployment using startup scripts](https://docs.cloud.google.com/compute/docs/containers/deploying-containers)
- [Persistent disk retention](https://docs.cloud.google.com/compute/docs/disks/modify-persistent-disk)
- [Cloud Build with a user-managed service account](https://docs.cloud.google.com/build/docs/securing-builds/configure-user-specified-service-accounts)
- [Docker's official Debian installation](https://docs.docker.com/engine/install/debian/)

## Live deployment — December 3, 2026

[Open RetailLens](https://retaillens-3j37f4neca-uc.a.run.app).

Cloud Run revision `retaillens-00002-l4w` serves the frontend image built from `c3e7893`. The backend runs application revision `6e0324c`. The public validation summary is in [deployment.json](deployment.json). Detailed resource coordinates are retained in an ignored local deployment record.

Verified public `/health` returns 200; retailer totals are Walmart 3,334, Amazon 3,333 and Target 3,333 (10,000 overall). Walmart cilantro returns 558 matches. All five live Playwright tests pass, covering search/count/images/scroll/isolation/theme, cursor expiry, mobile keyboard access, profile persistence/deletion, anonymous restoration, autocomplete and chat search. Elasticsearch returns 401 without credentials. The data disk is mounted and has `autoDelete=false`; the VM has no service account. [CI passed](https://github.com/kalidask21/retaillens/actions/runs/47090198346).

Two deployment issues were resolved: host sysctl defaults reset Docker forwarding, which broke container DNS; startup now explicitly enables forwarding and tests registry connectivity. Cloud Run also reserves `/healthz`; the public check now uses `/health`. Temporary local validation containers/volumes were removed. The original local demo remains available independently.

This is a single-VM educational deployment, not a high-availability production service. Snapshots, production authentication, monitoring alerts and load-capacity testing are separate follow-up work.
