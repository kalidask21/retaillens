# Dependency compatibility

Verified against official documentation on December 3, 2026. Exact application dependency versions are in each package file and lockfile; exact container versions are in Compose and Dockerfiles.

- Elasticsearch and Kibana both use 8.19.26. [Elastic release notes](https://www.elastic.co/guide/en/elasticsearch/reference/8.19/release-notes-8.19.26.html).
- The official Elasticsearch JavaScript client uses the 8.19 branch against the 8.19 server. [Client installation and compatibility](https://www.elastic.co/guide/en/elasticsearch/client/javascript-api/8.19/installation.html).
- Fastify 5 uses supported Node.js LTS releases; the service container uses Node 22. [Fastify LTS policy](https://fastify.dev/docs/latest/Reference/LTS/).
- Vite 7 requires Node 20.19+ or 22.12+; both TypeScript applications use Node 22 containers. [Vite 7 migration](https://v7.vite.dev/guide/migration).
- PostgreSQL 17 uses its own named volume. [Official image](https://hub.docker.com/_/postgres).
- Python pipeline runtime is 3.12; runtime dependencies use the standard library. Build-time setuptools is pinned.

Patch upgrades are explicit. Run builds, dependency audits and real Elasticsearch tests after any upgrade. Container tags pin releases, not immutable digests; lock digests separately if bit-for-bit build provenance becomes a requirement.
