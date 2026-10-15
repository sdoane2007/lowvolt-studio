// Nightly housekeeping that runs once a day before the backup (see worker/index.ts).
import { ARCHIVE_AFTER_DAYS } from "./proposal-lifecycle";

/**
 * Archives bids that went nowhere: a proposal sent more than 30 days ago with no answer becomes Expired, and its
 * project moves to Stored, as does a project whose proposal was declined more than 30 days ago. Jobs that have an
 * install job are never touched. Each job is archived at most once, so a project someone restores stays active.
 */
export async function archiveStaleProposals(db: D1Database, now = Date.now()) {
  const cutoff = now - ARCHIVE_AFTER_DAYS * 86_400_000;
  const noInstall = "project_id NOT IN (SELECT project_id FROM install_jobs)";
  const [expired, declined] = await db.batch([
    db.prepare(`UPDATE project_proposals SET status = 'EXPIRED', decided_at = ?1, archived_at = ?1, updated_at = ?1
      WHERE status = 'SENT' AND sent_at IS NOT NULL AND sent_at < ?2 AND archived_at IS NULL AND ${noInstall} RETURNING project_id`).bind(now, cutoff),
    db.prepare(`UPDATE project_proposals SET archived_at = ?1
      WHERE status = 'DECLINED' AND decided_at IS NOT NULL AND decided_at < ?2 AND archived_at IS NULL AND ${noInstall} RETURNING project_id`).bind(now, cutoff),
  ]);
  const projectIds = [...(expired.results as { project_id: string }[]), ...(declined.results as { project_id: string }[])].map((row) => row.project_id);
  for (let start = 0; start < projectIds.length; start += 90) {
    const chunk = projectIds.slice(start, start + 90);
    await db.prepare(`UPDATE projects SET status = 'STORED', updated_at = ? WHERE status = 'ACTIVE' AND id IN (${chunk.map(() => "?").join(",")})`).bind(now, ...chunk).run();
  }
  return { expired: expired.results.length, declined: declined.results.length };
}
