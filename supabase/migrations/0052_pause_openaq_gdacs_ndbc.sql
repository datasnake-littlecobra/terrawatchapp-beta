-- TerraWatch — capture three cron pauses already applied live via
-- execute_sql earlier in the infra audit, never committed to git until now.
--
-- ingest-openaq-hourly: paused outright (air-quality ingester, not needed
--   for the tornado-first vertical).
-- ingest-gdacs-hourly:  paused — GDACS's own API has been returning
--   400 Bad Request on every call (external API issue, not our code).
-- ingest-ndbc-hourly:   paused — connection-level failure (status_code
--   null, no response at all); zero rows ever landed in sensors/
--   measurements for source='ndbc'. Also the reason Ocean Monitoring
--   is hidden from nav (Phase 7a) rather than fixed right now.
--
-- Idempotent: safe to apply even though all three were already
-- unscheduled live (cron.unschedule raises if the job name doesn't
-- exist, so this mirrors migration 0015's guarded pattern).

do $$
begin
  perform cron.unschedule(jobname)
    from cron.job
    where jobname in (
      'ingest-openaq-hourly',
      'ingest-gdacs-hourly',
      'ingest-ndbc-hourly'
    );
exception when others then
  null;
end $$;
