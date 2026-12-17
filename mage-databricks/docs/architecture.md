# Authentik-Inspired Architecture Specification

`mage-databricks` mirrors the split-engine architectural model of **Authentik**:

```
+-------------------------------------------------------------+
|                      Client / Browser / CLI                 |
+-------------------------------------------------------------+
                               |
                               v
+-------------------------------------------------------------+
|               Go Core (Fast Gateway & Dispatcher)           |
|  - High-performance reverse proxy & API gateway             |
|  - Authentication, rate limiting, and static asset server   |
|  - Task queue producer (Redis / Unix domain socket)         |
|  - Container lifecycle & Podman Quadlet supervisor          |
+-------------------------------------------------------------+
                               |
                               | (Dispatches execution tasks)
                               v
+-------------------------------------------------------------+
|         Python Engine / Worker (Heavy Business Logic)       |
|  - Complex data pipelines (Pandas, Polars, DuckDB)          |
|  - Dynamic task code evaluation & DAG assembly              |
|  - Rich data connectors (PostgreSQL, MinIO/S3, Kafka)       |
|  - Low-concurrency, deep analytical transformations         |
+-------------------------------------------------------------+
```

## Architectural Parity with Authentik

| Component | Authentik Pattern | `mage-databricks` Pattern |
| :--- | :--- | :--- |
| **Edge / Proxy Server** | Go Proxy (`server/`) | Go Core Gateway (`cmd/server`) |
| **Worker / Engine** | Python Celery/Worker (`lifecycle/worker.py`) | Python Task Engine (`pkg/worker/`) |
| **Communication** | Redis Task Broker | Redis / Socket Task Queue |
| **Task Isolation** | Out-of-process containerized execution | Ephemeral Podman rootless tasks |
