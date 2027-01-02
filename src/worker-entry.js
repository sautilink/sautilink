import router from './asset-router.js';
import { withPublicEdgeCache } from './public-edge-cache.js';
import { handleMusicWebRequest } from './music-web-api.js';
import { handleDmRealtimeRequest } from './dm-realtime-api.js';
import { handleMaintenanceRequest } from './maintenance-premium-surface.js';
import { handlePublicIndexingRoutes } from './public-indexing-routes.js';
import { handleStoriesRequest, runStoriesAndStreamMaintenance } from './stories-api.js';
import { handlePlatformVisit } from './platform-analytics-api.js';

export { DmRealtimeHub } from './dm-realtime-hub.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if(url.pathname==='/api/platform-visit')return handlePlatformVisit(request,env);

    const maintenanceResponse = await handleMaintenanceRequest(request, url);
    if (maintenanceResponse) return maintenanceResponse;
    const musicResponse = await handleMusicWebRequest(request, env);
    if (musicResponse) return musicResponse;

    if (url.pathname.startsWith('/api/stories')) {
      const response = await handleStoriesRequest(request, env);
      if (response) return response;
    }

    if (url.pathname.startsWith('/api/dm-realtime/')) {
      const response = await handleDmRealtimeRequest(request, env);
      if (response) return response;
    }

    const indexingResponse = await handlePublicIndexingRoutes(request, env);
    if (indexingResponse) return indexingResponse;

    return withPublicEdgeCache(request, env, ctx, async () => {
      return router.fetch(request, env, ctx);
    });
  },
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runStoriesAndStreamMaintenance(env));
    // Announcement Engine owns its enable flags; process due campaigns on the existing cron.
    if (env.ANNOUNCEMENTS_ENGINE) {
      ctx.waitUntil(Promise.resolve().then(() => env.ANNOUNCEMENTS_ENGINE.tick()).catch(() => { console.error('announcements_scheduler_tick_failed'); }));
    }
    // Reuse the existing platform cron; no extra Cron Trigger slot.
    if(env.PRIVACY_SHARED_SCHEDULER_ENABLED==='true'&&env.PRIVACY_SCHEDULER&&Number.isFinite(_controller?.scheduledTime)&&Math.floor(_controller.scheduledTime/60000)%15===0){
      ctx.waitUntil(env.PRIVACY_SCHEDULER.tick().catch(()=>{console.error('privacy_scheduler_tick_failed');}));
    }
  },
};
