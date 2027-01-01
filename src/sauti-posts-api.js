import { runScopedProviderWrite, rootProviderEnv, isProviderWriteUnavailable } from './provider-write-scope-v2.js';
import { validatePostAudio, PostAudioError } from './post-audio.js';
import { sautiMediaObjectKeys } from './sauti-media-api.js';
import { POST_BODY_LIMIT } from './post-text-formatting.js';
import { maybeQueueRoomPost, heldRoomMedia, roomPostSubmissionRoute } from './room-post-approval-api.js';
import { deleteSautiStreamVideo, prepareSautiStreamVideo } from './sauti-stream-lifecycle.js';
import { cleanupMediaChunks } from './sauti-media-chunks.js';
import { POST_IMAGE_LIMIT, POST_VIDEO_LIMIT, POST_VIDEO_DURATION_MS } from './post-media-policy.js';
import { recoverCollaborativePost, publishCollaborativePost } from './post-collaborations-api.js';
import { recoverOriginalMediaPost, publishOriginalMediaPost } from './original-media-post-publication.js';

const SUPABASE_URL = 'https://rggpyiterdbbugluejcs.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_omJ-5Mem-K4vgm6WLXRzJQ_jeGs65ca';

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function apiError(status, code, message) {
  return json(status, { ok: false, error: { code, message } });
}

function authorization(request) {
  const value = request.headers.get('Authorization') || '';
  return /^Bearer\s+[^\s]+$/i.test(value) ? value : '';
}

function supabaseHeaders(auth = '') {
  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Accept: 'application/json',
  };
  if (auth) headers.Authorization = auth;
  return headers;
}

async function authenticate(request) {
  const auth = authorization(request);
  if (!auth) return null;

  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: supabaseHeaders(auth),
  });
  if (!response.ok) return null;

  const user = await response.json().catch(() => null);
  return user?.id ? { auth, user } : null;
}

function normalizeBody(value) {
  return String(value ?? '').trim();
}

function uuid(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(normalized)
    ? normalized
    : '';
}

function replyAccess(value) {
  const normalized = String(value || 'everyone').trim().toLowerCase();
  return ['everyone', 'following', 'mentioned'].includes(normalized) ? normalized : '';
}

function audienceVisibility(value) {
  const normalized = String(value || 'public').trim().toLowerCase();
  return ['public', 'followers'].includes(normalized) ? normalized : '';
}

function hasMentionToken(value) {
  return /(^|[^a-z0-9._])@[a-z0-9][a-z0-9._]{2,29}(?=$|[^a-z0-9._])/i.test(String(value || ''));
}

async function consumeLimit(binding, key) {
  if (!binding?.limit) return { ready: false, allowed: false };
  const result = await binding.limit({ key });
  return { ready: true, allowed: Boolean(result?.success) };
}

async function createSauti(request, env, ctx = null) {
  const session = await authenticate(request);
  if (!session) return apiError(401, 'AUTH_REQUIRED', 'Sign in before creating a post.');
  return runScopedProviderWrite(env, session.user.id, 'post_upload', async env => {

  const limited = await consumeLimit(env.SAUTI_CREATE_LIMITER, session.user.id);
  if (!limited.ready) return apiError(503, 'RATE_LIMIT_NOT_READY', 'Posting is not ready yet.');
  if (!limited.allowed) return apiError(429, 'RATE_LIMITED', 'You are sharing too quickly. Try again shortly.');

  const contentLength = Number(request.headers.get('Content-Length') || '0');
  if (contentLength > 16384) return apiError(413, 'BODY_TOO_LARGE', 'This post request is too large.');

  const payload = await request.json().catch(() => null);
  const body = normalizeBody(payload?.body);
  const requestedCircle = payload?.circle_id == null || payload.circle_id === '' ? '' : uuid(payload.circle_id);
  const requestedQuote = payload?.quote_post_id == null || payload.quote_post_id === '' ? '' : uuid(payload.quote_post_id);
  const roomReply = payload?.room_reply_to_id == null ? '' : uuid(payload.room_reply_to_id);
  const requestedReplyAccess = replyAccess(payload?.reply_access);
  const requestedVisibility = requestedCircle ? 'circle' : audienceVisibility(payload?.visibility);
  const requestedMedia = Array.isArray(payload?.media) ? payload.media : [];
  const suppliedRequestId = payload?.client_request_id == null ? '' : uuid(payload.client_request_id);
  const collaboratorId = payload?.collaborator_id == null ? '' : uuid(payload.collaborator_id);
  if (payload?.collaborator_id != null && (!collaboratorId || !suppliedRequestId || requestedCircle || requestedQuote || roomReply))
    return apiError(400, 'INVALID_COLLABORATION', 'Invite one collaborator to an original feed post with a stable request identifier.');
  if (payload?.client_request_id != null && !suppliedRequestId) return apiError(400, 'INVALID_REQUEST_ID', 'Retry this draft with a valid request identifier.');

  if (payload?.circle_id && !requestedCircle) return apiError(400, 'INVALID_CIRCLE', 'This Sautify is unavailable.');
  if (payload?.quote_post_id && !requestedQuote) return apiError(400, 'INVALID_QUOTE', 'The quoted post is unavailable.');
  if (payload?.room_reply_to_id != null && (!roomReply || !requestedCircle || requestedQuote
    || requestedReplyAccess !== 'everyone' || requestedMedia.length > 5 || payload?.poll_options?.length)) {
    return apiError(400, 'INVALID_ROOM_REPLY', 'Reply to an available message in this Room with up to five attachments.');
  }
  if (!requestedReplyAccess) return apiError(400, 'INVALID_REPLY_ACCESS', 'Choose who can comment on this post.');
  if (!requestedVisibility) return apiError(400, 'INVALID_AUDIENCE', 'Choose a valid post audience.');
  if (requestedMedia.length > 10) return apiError(400, 'MEDIA_LIMIT', 'A post can include up to ten media items.');
  if (!body && !requestedQuote && !requestedMedia.length && payload?.audio == null) {
    return apiError(400, 'BODY_REQUIRED', 'Write something or add media before sharing.');
  }
  if (body.length > POST_BODY_LIMIT) return apiError(400, 'BODY_TOO_LONG', `Post text must be ${POST_BODY_LIMIT} characters or fewer.`);
  if (requestedReplyAccess === 'mentioned' && !hasMentionToken(body)) {
    return apiError(400, 'MENTION_REQUIRED', 'Mention at least one SautiLink username or change who can comment.');
  }

  let audio = null;
  if (payload?.audio != null) {
    if (requestedCircle) return apiError(400, 'ROOM_AUDIO_UNSUPPORTED', 'Choose audio in the main post composer.');
    try {
      const musicFetch = env.SAUTILINK_MUSIC?.fetch
        ? (url, options) => env.SAUTILINK_MUSIC.fetch(new Request(url, { ...options, cf: request.cf }))
        : fetch;
      audio = await validatePostAudio(payload.audio, request.cf?.country || 'ZZ', musicFetch);
    }
    catch (error) {
      if (error instanceof PostAudioError) return apiError(error.status, 'AUDIO_UNAVAILABLE', error.message);
      console.warn('post_audio_verification_failed', error?.name, String(error?.message || '').slice(0, 180));
      return apiError(503, 'AUDIO_UNAVAILABLE', 'Music could not be verified. Please try again.');
    }
  }

  // Older native clients do not send a draft key for ordinary posts. The first
  // owned upload has one publication lifetime and supplies a stable retry key.
  const atomicOriginalMedia = request.headers.get('X-SautiLink-Publish-Protocol') === 'atomic-media-v1'
    && !requestedCircle && !requestedQuote && !collaboratorId && requestedMedia.length > 0;
  const clientRequestId = suppliedRequestId || (atomicOriginalMedia ? uuid(requestedMedia[0]?.id) : '') || crypto.randomUUID();
  if (atomicOriginalMedia) {
    const retryIds = requestedMedia.map((item) => uuid(item?.id));
    if (retryIds.some((id) => !id) || new Set(retryIds).size !== retryIds.length
      || requestedMedia.some((item) => String(item?.alt_text || '').trim().length > 1000))
      return apiError(400, 'INVALID_MEDIA', 'One or more media items are invalid.');
    const recovered = await recoverOriginalMediaPost(session, { requestId: clientRequestId, body,
      visibility: requestedVisibility, replyAccess: requestedReplyAccess, media: requestedMedia, audio });
    if (recovered.error) return recovered.error;
    if (recovered.post) return json(201, { ok: true, data: { post: recovered.post } });
  }
  if (collaboratorId) {
    const recovered = await recoverCollaborativePost(session, { requestId: clientRequestId, collaboratorId,
      body, visibility: requestedVisibility, replyAccess: requestedReplyAccess, media: requestedMedia, audio });
    if (recovered.error) return recovered.error;
    if (recovered.post) return json(201, { ok: true, data: { post: recovered.post } });
  }
  const roomRoute = requestedCircle ? await roomPostSubmissionRoute(session, requestedCircle, clientRequestId) : null;
  if (roomReply && !roomRoute.missing && (!roomRoute.ok || roomRoute.value?.requires_review || roomRoute.value?.existing_submission)) {
    return apiError(409, 'ROOM_REPLY_REVIEW_REQUIRED', 'This Room reviews new posts. Clear the quote to submit your message for review.');
  }
  if (requestedCircle && roomRoute?.value?.existing_submission === true) {
    const retryMedia = requestedMedia.map((item) => ({ id: uuid(item?.id), alt_text: String(item?.alt_text || '').trim() }));
    if (retryMedia.some((item) => !item.id || item.alt_text.length > 1000) || new Set(retryMedia.map((item) => item.id)).size !== retryMedia.length) {
      return apiError(400, 'INVALID_MEDIA', 'One or more media items are invalid.');
    }
    return maybeQueueRoomPost(session, { roomId: requestedCircle, requestId: clientRequestId, body,
      replyAccess: requestedReplyAccess, quoteId: requestedQuote, media: retryMedia, route: roomRoute, resumeOnly: true,
      hasPoll: Array.isArray(payload?.poll_options) && payload.poll_options.length > 0 });
  }

  const media = [];
  const seen = new Set();
  for (let position = 0; position < requestedMedia.length; position += 1) {
    const item = requestedMedia[position] || {};
    const id = uuid(item.id);
    if (!id || seen.has(id)) return apiError(400, 'INVALID_MEDIA', 'One or more media items are invalid.');
    seen.add(id);
    const altText = String(item.alt_text || '').trim();
    if (altText.length > 1000) return apiError(400, 'ALT_TEXT_TOO_LONG', 'Alternative text must be 1,000 characters or fewer.');

    const params = new URLSearchParams({
      id: `eq.${id}`,
      owner_id: `eq.${session.user.id}`,
      upload_status: roomReply ? 'in.(ready,attached)' : 'eq.ready',
      select: 'id,owner_id,object_key,media_kind,content_type,size_bytes,width,height,duration_ms',
      limit: '1',
    });
    if (!roomReply) params.set('post_id', 'is.null');
    const mediaResponse = await fetch(`${SUPABASE_URL}/rest/v1/social_post_media?${params}`, {
      headers: supabaseHeaders(session.auth),
    });
    if (!mediaResponse.ok) return apiError(409, 'MEDIA_LOOKUP_FAILED', 'The selected media could not be verified.');
    const rows = await mediaResponse.json().catch(() => []);
    const row = Array.isArray(rows) ? rows[0] || null : null;
    if (!row || !env.SAUTI_MEDIA) return apiError(409, 'MEDIA_NOT_READY', 'Upload the media again before sharing.');
    if (!Number.isSafeInteger(Number(row.size_bytes))
      || (row.media_kind === 'image' && (Number(row.size_bytes) < 1 || Number(row.size_bytes) > POST_IMAGE_LIMIT))
      || (row.media_kind === 'video' && (Number(row.size_bytes) < 1 || Number(row.size_bytes) > POST_VIDEO_LIMIT
        || !Number.isSafeInteger(Number(row.duration_ms)) || Number(row.duration_ms) < 1 || Number(row.duration_ms) > POST_VIDEO_DURATION_MS))) {
      return apiError(413, 'MEDIA_POLICY_LIMIT', 'Use images up to 5 MiB or videos up to 250 MiB and 3 minutes.');
    }

    const object = await env.SAUTI_MEDIA.head(row.object_key);
    if (
      !object ||
      object.size !== Number(row.size_bytes) ||
      object.customMetadata?.ownerId !== session.user.id ||
      object.customMetadata?.mediaId !== id ||
      object.customMetadata?.validated !== 'true'
    ) {
      return apiError(409, 'MEDIA_VALIDATION_FAILED', 'One or more media items failed storage validation.');
    }
    media.push({ ...row, alt_text: altText, position });
  }

  if (requestedCircle && !roomReply) {
    const queued = await maybeQueueRoomPost(session, {
      roomId: requestedCircle, requestId: clientRequestId, body, replyAccess: requestedReplyAccess,
      quoteId: requestedQuote, media, hasPoll: Array.isArray(payload?.poll_options) && payload.poll_options.length > 0,
      route: roomRoute,
    });
    if (queued) return queued;
  }
  // A pending Room upload cannot be reused by another published post. Keep this
  // check after the queue branch so a lost202 retry can resume its own hold.
  if (media.length) {
    const held = await heldRoomMedia(session, media.map((item) => item.id));
    if (held.response) return held.response;
    if (held.ids.length) return apiError(409, 'MEDIA_HELD_FOR_ROOM_REVIEW', 'This media belongs to a Room post awaiting review.');
  }
  if (collaboratorId) {
    const published = await publishCollaborativePost(session, env, { requestId: clientRequestId, collaboratorId,
      body, visibility: requestedVisibility, replyAccess: requestedReplyAccess, media, audio });
    if (published.error) return published.error;
    const preparation = Promise.all(media.filter((item) => item.media_kind === 'video').map((item) =>
      prepareSautiStreamVideo(rootProviderEnv(env), { ...item, post_id: published.post.id, upload_status: 'attached' }).catch(() => null)));
    if (ctx?.waitUntil) ctx.waitUntil(preparation);
    else await preparation;
    return json(201, { ok: true, data: { post: published.post, media: media.map((item) => item.id) } });
  }
  if (atomicOriginalMedia) {
    const published = await publishOriginalMediaPost(session, env, { requestId: clientRequestId, body,
      visibility: requestedVisibility, replyAccess: requestedReplyAccess, media, audio });
    if (published.error) return published.error;
    const preparation = Promise.all(media.filter((item) => item.media_kind === 'video').map((item) =>
      prepareSautiStreamVideo(env, { ...item, post_id: published.post.id, upload_status: 'attached' }).catch(() => null)));
    if (ctx?.waitUntil) ctx.waitUntil(preparation); else await preparation;
    return json(201, { ok: true, data: { post: published.post, media: media.map((item) => item.id) } });
  }
  if (roomReply) {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/publish_room_message_v1`, {
      method: 'POST',
      headers: { ...supabaseHeaders(session.auth), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_room_id: requestedCircle,
        p_request_id: clientRequestId,
        p_body: body,
        p_reply_id: roomReply,
        p_media: media.map(({ id, alt_text }) => ({ id, alt_text })),
      }),
    });
    const post = await response.json().catch(() => null);
    if (response.ok && uuid(post?.id)) return json(201, { ok: true, data: { post } });
    if (post?.message === 'ROOM_REPLY_TARGET_UNAVAILABLE') {
      return apiError(409, 'ROOM_REPLY_UNAVAILABLE', 'This message is unavailable in the Room.');
    }
    return apiError(409, 'ROOM_REPLY_FAILED', 'The reply could not be sent. Check your Room access and try again.');
  }
  const response = await fetch(`${SUPABASE_URL}/rest/v1/social_posts?select=id,author_id,circle_id,visibility,reply_access,quote_post_id,body,media_count,created_at`, {
    method: 'POST',
    headers: {
      ...supabaseHeaders(session.auth),
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      author_id: session.user.id,
      body,
      visibility: requestedVisibility,
      post_status: 'published',
      circle_id: requestedCircle || null,
      reply_access: requestedReplyAccess,
      quote_post_id: requestedQuote || null,
      client_request_id: clientRequestId,
      media_count: media.length,
      ...(audio && { audio_selection: audio }),
    }),
  });

  if (!response.ok) {
    const databaseError = await response.json().catch(() => null);
    const detail = String(databaseError?.message || databaseError?.details || '');
    if (detail.includes('PHASE25_QUOTE_TARGET_UNAVAILABLE')) {
      return apiError(409, 'QUOTE_UNAVAILABLE', 'Only an available public post can be quoted.');
    }
    const message = requestedCircle
      ? 'This Sautify post could not be published. Confirm that you are still a Sautify member.'
      : requestedVisibility === 'followers'
        ? 'This followers-only post could not be published. Try again.'
        : 'Your post could not be published. Try again.';
    return apiError(409, 'SAUTI_CREATE_FAILED', message);
  }

  const rows = await response.json().catch(() => []);
  const post = Array.isArray(rows) ? rows[0] || null : null;
  if (!post) return apiError(409, 'SAUTI_CREATE_FAILED', 'Your post could not be published. Try again.');

  const attached = [];
  try {
    for (const item of media) {
      const params = new URLSearchParams({
        id: `eq.${item.id}`,
        owner_id: `eq.${session.user.id}`,
        post_id: 'is.null',
        upload_status: 'eq.ready',
        select: 'id',
      });
      const attachResponse = await fetch(`${SUPABASE_URL}/rest/v1/social_post_media?${params}`, {
        method: 'PATCH',
        headers: {
          ...supabaseHeaders(session.auth),
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({
          post_id: post.id,
          position: item.position,
          alt_text: item.alt_text,
          upload_status: 'attached',
          attached_at: new Date().toISOString(),
        }),
      });
      if (!attachResponse.ok) throw new Error('MEDIA_ATTACH_FAILED');
      const attachedRows = await attachResponse.json().catch(() => []);
      if (!Array.isArray(attachedRows) || !attachedRows[0]?.id) throw new Error('MEDIA_ATTACH_FAILED');
      attached.push(item);
    }
  } catch {
    const deleteParams = new URLSearchParams({ id: `eq.${post.id}`, author_id: `eq.${session.user.id}` });
    const rollback = await fetch(`${SUPABASE_URL}/rest/v1/social_posts?${deleteParams}`, {
      method: 'DELETE',
      headers: { ...supabaseHeaders(session.auth), Prefer: 'return=representation' },
    }).catch(() => null);
    const removedPosts = rollback?.ok ? await rollback.json().catch(() => []) : [];
    const removedPost = Array.isArray(removedPosts) && removedPosts.some((row) => row.id === post.id);
    for (const item of media) {
      // A concurrent review submission may reserve an upload after our preflight.
      // The DB hold guard must succeed BEFORE any unattached R2 bytes are removed.
      const params = new URLSearchParams({ id: `eq.${item.id}`, owner_id: `eq.${session.user.id}`, post_id: 'is.null', select: 'id' });
      const removal = await fetch(`${SUPABASE_URL}/rest/v1/social_post_media?${params}`, {
        method: 'DELETE', headers: { ...supabaseHeaders(session.auth), Prefer: 'return=representation' },
      }).catch(() => null);
      const rows = removal?.ok ? await removal.json().catch(() => []) : [];
      let removable = Array.isArray(rows) && rows.some((row) => row.id === item.id);
      if (!removable && removedPost) {
        // The earlier attached[] log can be stale: an owner may detach/requeue
        // the row before rollback. Confirm actual cascade absence instead.
        params.delete('post_id');
        const lookup = await fetch(`${SUPABASE_URL}/rest/v1/social_post_media?${params}`, {
          headers: supabaseHeaders(session.auth),
        }).catch(() => null);
        const current = lookup?.ok ? await lookup.json().catch(() => null) : null;
        removable = Array.isArray(current) && current.length === 0;
      }
      if (removable) {
        await deleteSautiStreamVideo(env, item).catch(() => false);
        await cleanupMediaChunks(env.SAUTI_MEDIA, item).catch(() => {});
        await Promise.all(sautiMediaObjectKeys(item).map((key) => env.SAUTI_MEDIA.delete(key).catch(() => {})));
      }
    }
    return apiError(409, 'MEDIA_ATTACH_FAILED', 'The post was not published because its media could not be attached safely.');
  }

  const preparation = Promise.all(attached.filter((item) => item.media_kind === 'video').map((item) =>
    prepareSautiStreamVideo(env, { ...item, post_id: post.id, upload_status: 'attached' }).catch(() => null)));
  if (ctx?.waitUntil) ctx.waitUntil(preparation);
  else await preparation;
  return json(201, { ok: true, data: { post, media: attached.map((item) => item.id) } });
  }).catch(error => { if (isProviderWriteUnavailable(error)) return apiError(error.code === 'ACCOUNT_WRITE_UNAVAILABLE' ? 409 : 503, error.code, 'Post changes are temporarily unavailable.'); throw error; });
}

function postIdFromPath(pathname) {
  const match = pathname.match(/^\/api\/sauti\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  return match?.[1]?.toLowerCase() || '';
}

async function editSauti(request, postId) {
  const session = await authenticate(request);
  if (!session) return apiError(401, 'AUTH_REQUIRED', 'Sign in before editing a post.');

  const contentLength = Number(request.headers.get('Content-Length') || '0');
  if (contentLength > 16384) return apiError(413, 'BODY_TOO_LARGE', 'This edit request is too large.');

  const payload = await request.json().catch(() => null);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return apiError(400, 'INVALID_EDIT', 'Enter the updated post text.');
  }
  const keys = Object.keys(payload);
  if (keys.length !== 1 || keys[0] !== 'body') {
    return apiError(400, 'EDIT_TEXT_ONLY', 'Only the post text can be edited. Attached media and other post settings stay unchanged.');
  }

  const body = normalizeBody(payload.body);
  if (body.length > POST_BODY_LIMIT) return apiError(400, 'BODY_TOO_LONG', `Post text must be ${POST_BODY_LIMIT} characters or fewer.`);

  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/edit_social_post_once`, {
    method: 'POST',
    headers: {
      ...supabaseHeaders(session.auth),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_post_id: postId, p_body: body }),
  });

  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = String(result?.message || result?.details || result?.hint || '');
    if (detail.includes('POST_ALREADY_EDITED')) {
      return apiError(409, 'POST_ALREADY_EDITED', 'This post has already used its one edit.');
    }
    if (detail.includes('POST_EDIT_CAPTION_REQUIRED')) {
      return apiError(409, 'POST_EDIT_CAPTION_REQUIRED', 'This post has no caption to edit.');
    }
    if (detail.includes('POST_EDIT_BODY_TOO_LONG')) {
      return apiError(400, 'BODY_TOO_LONG', `Post text must be ${POST_BODY_LIMIT} characters or fewer.`);
    }
    if (detail.includes('POST_EDIT_BODY_REQUIRED')) {
      return apiError(400, 'BODY_REQUIRED', 'This post needs text because it has no attached media or quoted post.');
    }
    if (detail.includes('POST_EDIT_MENTION_REQUIRED')) {
      return apiError(400, 'MENTION_REQUIRED', 'Keep at least one mentioned SautiLink username because comments are limited to mentioned people.');
    }
    if (detail.includes('POST_EDIT_AUTH_REQUIRED')) {
      return apiError(401, 'AUTH_REQUIRED', 'Sign in before editing a post.');
    }
    if (detail.includes('POST_EDIT_UNAVAILABLE')) {
      return apiError(404, 'POST_EDIT_UNAVAILABLE', 'This post cannot be edited by this account.');
    }
    return apiError(409, 'POST_EDIT_FAILED', 'This post could not be edited.');
  }

  const rows = Array.isArray(result) ? result : [];
  const post = rows[0] || null;
  if (!post?.id) return apiError(409, 'POST_EDIT_FAILED', 'This post could not be edited.');
  return json(200, { ok: true, data: { post } });
}

async function deleteSauti(request, env, postId) {
  const session = await authenticate(request);
  if (!session) return apiError(401, 'AUTH_REQUIRED', 'Sign in before deleting a post.');
  return runScopedProviderWrite(env, session.user.id, 'post_upload', async env => {

  const limited = await consumeLimit(env.SAUTI_DELETE_LIMITER, session.user.id);
  if (!limited.ready) return apiError(503, 'RATE_LIMIT_NOT_READY', 'Post deletion is not ready yet.');
  if (!limited.allowed) return apiError(429, 'RATE_LIMITED', 'You are making changes too quickly. Try again shortly.');

  let mediaObjects = [];
  let streamMedia = [];
  if (env.SAUTI_MEDIA) {
    const mediaParams = new URLSearchParams({
      post_id: `eq.${postId}`,
      owner_id: `eq.${session.user.id}`,
      select: 'id,owner_id,object_key,media_kind',
    });
    const mediaResponse = await fetch(`${SUPABASE_URL}/rest/v1/social_post_media?${mediaParams}`, {
      headers: supabaseHeaders(session.auth),
    });
    if (mediaResponse.ok) {
      const mediaRows = await mediaResponse.json().catch(() => []);
      mediaObjects = Array.isArray(mediaRows) ? mediaRows.flatMap((row) => sautiMediaObjectKeys(row)) : [];
      streamMedia = Array.isArray(mediaRows) ? mediaRows.filter((row) => row.media_kind === 'video') : [];
    }
  }

  const params = new URLSearchParams({
    id: `eq.${postId}`,
    author_id: `eq.${session.user.id}`,
    select: 'id',
  });

  const response = await fetch(`${SUPABASE_URL}/rest/v1/social_posts?${params}`, {
    method: 'DELETE',
    headers: {
      ...supabaseHeaders(session.auth),
      Prefer: 'return=representation',
    },
  });

  if (!response.ok) return apiError(409, 'SAUTI_DELETE_FAILED', 'This post could not be deleted.');

  const rows = await response.json().catch(() => []);
  if (!Array.isArray(rows) || !rows[0]?.id) {
    return apiError(404, 'SAUTI_NOT_FOUND', 'This post is unavailable.');
  }

  if (env.SAUTI_MEDIA && mediaObjects.length) {
    await Promise.all(streamMedia.map((row) => deleteSautiStreamVideo(env, row).catch(() => false)));
    await Promise.all(streamMedia.map((row) => cleanupMediaChunks(env.SAUTI_MEDIA, row).catch(() => {})));
    await Promise.all(mediaObjects.map((key) => env.SAUTI_MEDIA.delete(key).catch(() => {})));
  }

  return json(200, { ok: true, data: { id: rows[0].id } });
  }).catch(error => { if (isProviderWriteUnavailable(error)) return apiError(error.code === 'ACCOUNT_WRITE_UNAVAILABLE' ? 409 : 503, error.code, 'Post changes are temporarily unavailable.'); throw error; });
}

export async function handleSautiRequest(request, env, ctx = null) {
  const url = new URL(request.url);

  if (url.pathname === '/api/sauti' && request.method === 'POST') {
    return createSauti(request, env, ctx);
  }

  const postId = postIdFromPath(url.pathname);
  if (postId && request.method === 'PATCH') {
    return editSauti(request, postId);
  }
  if (postId && request.method === 'DELETE') {
    return deleteSauti(request, env, postId);
  }

  return null;
}

