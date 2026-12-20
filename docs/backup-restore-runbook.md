# Backup & Restore Runbook

## Overview

This runbook documents the backup and restore procedures for the Outpost application. It ensures data durability and provides a verified path to recover from data loss.

## Backup Procedure

### Create a New Backup

```bash
# From the project root
node scripts/backup-restore.mjs backup
```

**What gets backed up:**
- `.readiness/` directory — contains checks.yaml.draft, project.yaml.draft, and error log state
- `package.json` — project dependencies and scripts configuration

**Backup file format:**
- Compressed tar archive: `backup-YYYY-MM-DD_HH-MM-SS.tar.gz`
- Stored in: `.readiness/backups/`
- Maximum retained backups: 10 (oldest automatically pruned)

**When to run:**
- Before any major deployment
- After significant data changes
- Weekly as part of routine maintenance
- Before running destructive operations

## Restore Procedure

### Restore from a Backup

```bash
# From the project root
node scripts/backup-restore.mjs restore <backup-path>
```

**Example:**
```bash
node scripts/backup-restore.mjs restore .readiness/backups/backup-2026-12-21_04-54-12.tar.gz
```

**What gets restored:**
- `.readiness/` directory structure and contents
- Project configuration files

**Verification after restore:**
1. Check that `.readiness/checks.yaml.draft` exists and is valid
2. Check that `.readiness/project.yaml.draft` exists and is valid
3. Verify error log entries are intact
4. Confirm application starts without errors

### Runbook: Execute Restore Verification

After restoring a backup, run the following verification steps:

```bash
# 1. Verify readiness checks configuration
cat .readiness/checks.yaml.draft

# 2. Verify project configuration
cat .readiness/project.yaml.draft

# 3. List available backups
node scripts/backup-restore.mjs list

# 4. Test that the application can start
# (Run the health check or start the server)
pnpm run dev
```

**Expected outcomes:**
- All readiness check configurations are preserved
- Project settings (display name, password hash format, etc.) are intact
- Error log has entries from before the backup point
- Application starts successfully

## Error Log Management

### Rotate Error Log

```bash
# Rotate/cap the error log to keep only N entries
node apps/api/server.mjs error-log rotate --max-entries 100
```

Or via API:
```http
POST /api/settings/error-log/rotate
{
  "maxEntries": 100
}
```

### Export Error Log

```bash
# Export the current error log entries
node apps/api/server.mjs error-log export
```

Or via API:
```http
GET /api/settings/error-log/export
```

**Response format:**
```json
{
  "ok": true,
  "entries": [...]
}
```

## Restoration from Verified Backup

When restoring from a verified backup:

1. **Stop the application** if running
2. **Run the restore command** as shown above
3. **Run verification steps** from the runbook
4. **Start the application** and confirm normal operation
5. **Create a new backup** immediately after successful restore

## Troubleshooting

| Issue | Resolution |
|-------|------------|
| No backups available | Ensure `scripts/backup-restore.mjs backup` has been run at least once |
| Restore fails (checksum mismatch) | Delete the corrupted backup and create a fresh one, then retry |
| Backup pruned unexpectedly | This is expected — only the 10 most recent backups are retained |
| Error log not capping | Ensure the `error-log rotate` endpoint is called with appropriate `maxEntries` |

## Notes

- Backup files are **not** tracked in git — they live in `.readiness/backups/` which is gitignored
- The runbook should be reviewed and updated quarterly
- For production deployments, consider off-site backup storage and automated scheduling