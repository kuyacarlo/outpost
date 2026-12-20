# outpost

## Function List
- Cluster orchestration and management tool
- Node health monitoring and status reporting
- Deployment pipeline coordination
- Resource allocation and scheduling
- Log aggregation across cluster nodes
- Gangway/access management for cluster nodes

## Tech Stack
- Language: Go
- Framework: Cobra, Viper
- Build/Deploy: Compiled binaries, Docker, Kubernetes
- DB/Storage: etcd, local filesystem
- Other: .git repo, SSH deploy keys, cluster config YAML, Prometheus metrics

## Current Status
- State: prototype — 2 git merges pending (granary→outpost, mage-databricks→outpost)
- Last known working: core orchestration functional; merge status pending per HANDOFF-SORT-PHASE-3
- Blockers: Merge resolution for granary and mage-databricks repos; documentation
- Repo ownership: kuyacarlo

## Location
- sorted/projects/outpost

## Dedup Candidate
- no — unique cluster orchestration tool

## Merge Target
- pending — granary and mage-databricks merges (see Phase 3 pending merges)