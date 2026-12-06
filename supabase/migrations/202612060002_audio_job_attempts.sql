-- Edge TTS drops streams now and then; allow 5 attempts per job instead of 3
-- (the worker's backoff spaces them out). Mirrors MAX_ATTEMPTS in lib/audio/worker.ts.
create or replace function public.claim_audio_job() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare job public.audio_jobs;
begin
  perform pg_advisory_xact_lock(19092026);
  if (select count(*) from public.audio_jobs where state = 'running' and lease_until > now()) >= 2 then return null; end if;
  update public.audio_jobs set state = 'failed', error = 'Preparation timed out. Retry playback.'
    where state = 'running' and lease_until < now() and attempts >= 5;
  select j.* into job from public.audio_jobs j
    where ((j.state = 'queued' and j.available_at <= now()) or (j.state = 'running' and j.lease_until < now()))
      and j.attempts < 5
      and (
        (j.kind = 'prepare' and exists (select 1 from public.playback_sessions s where s.id = j.session_id and s.expires_at > now()))
        or (j.kind = 'synthesize' and exists (
          select 1 from public.session_chapters c join public.playback_sessions s on s.id = c.session_id
          where c.asset_id = j.payload->>'assetId' and s.expires_at > now()
        ))
      )
    order by (j.payload->>'ordinal')::integer nulls first, j.created_at, j.id
    limit 1 for update skip locked;
  if not found then return null; end if;
  update public.audio_jobs set state = 'running', attempts = attempts + 1,
    lease_until = now() + interval '90 seconds', lease_token = gen_random_uuid()
    where id = job.id returning * into job;
  return to_jsonb(job);
end $$;
