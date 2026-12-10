# UNITEE backup snapshot — 10 December 2026

## GitHub source snapshot

- Repository: `uniteestoreid-pixel/UNITEE` (public source repository)
- Backup branch: `backup/full-source-20261210`
- Captured source commit: `8bac2c6422fd2672687e3337dc9752422fead2dd`
- The branch preserves the repository tree and Git history reachable from that commit.

## Supabase database snapshot

- Project: `UNITEE-SPK` (`qiahijcbyzqvcadsacpx`)
- Snapshot stored in private schema table: `private.unitee_backup_snapshots`
- Snapshot ID: `9d41e46e-423a-443f-85ce-a71e5612cebc`
- Snapshot label: `UNITEE-FULL-DB-SNAPSHOT-2026-12-10`
- Payload SHA-256: `843d9d72d06c5520de3d914e4d964b34029a7ae71c0c58b9e852053eb168f71e`
- Exported table rows: **4,083** across 12 public application tables.
- Included schema metadata: columns, constraints, indexes, RLS policies, custom functions, extension metadata, Storage bucket metadata, Storage object manifest, and safe Auth user profile fields.
- Auth password hashes, sessions, refresh/recovery tokens, MFA secrets, and Vault secrets are intentionally not exported.

## Supabase Storage

- Original private bucket: `spk-files`
- Objects at snapshot time: **140**
- Total object size at snapshot time: **27,700,416 bytes**
- The database snapshot includes Storage object metadata and paths, but not copies of the binary file contents. The original files remain in the existing private `spk-files` bucket.

## Important restore note

The Supabase snapshot is stored inside the same Supabase project, so it is not an off-site disaster-recovery copy. Download the database snapshot and Storage objects to a secure location outside this project. The project is on the Free plan; Supabase documents automatic daily database backups for Pro, Team, and Enterprise plans, not Free.

