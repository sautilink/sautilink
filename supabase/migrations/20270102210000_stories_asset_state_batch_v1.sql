-- Reduce scheduled Stream inventory request amplification without changing
-- the existing worker-key, account, expiry, moderation or ownership checks.
create or replace function public.stories_asset_states_v1(p_worker_key text, p_jobs jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path to ''
as $$
declare
  job jsonb;
  result jsonb := '[]'::jsonb;
  kind text;
  asset_id uuid;
begin
  if p_jobs is null or jsonb_typeof(p_jobs) <> 'array' then
    raise exception 'INVALID_MEDIA_BATCH' using errcode = '22023';
  end if;
  if jsonb_array_length(p_jobs) not between 1 and 5 then
    raise exception 'INVALID_MEDIA_BATCH' using errcode = '22023';
  end if;
  for job in select value from jsonb_array_elements(p_jobs) loop
    kind := job->>'kind';
    asset_id := (job->>'id')::uuid;
    if kind is null or kind not in ('story','post') or asset_id is null then
      raise exception 'INVALID_MEDIA_BATCH' using errcode = '22023';
    end if;
    result := result || jsonb_build_array(jsonb_build_object(
      'kind',kind, 'id',asset_id, 'valid',
      public.stories_asset_state(p_worker_key,kind,asset_id)
    ));
  end loop;
  return result;
end;
$$;
revoke all on function public.stories_asset_states_v1(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.stories_asset_states_v1(text,jsonb) to anon, service_role;
