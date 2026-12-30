import {stageStickerAssets} from './stage-sticker-assets.mjs';
import {browserEntrySource} from './browser-entry-source.mjs';
import { build } from 'esbuild';
import { transformTotpMfaSource } from './totp-mfa-source-transform.mjs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformAndroidPushSource } from './android-push-source-transform.mjs';
import { transformAuthSessionStabilitySource } from './auth-session-stability-source-transform.mjs';
import { transformBootstrapResilienceSource } from './bootstrap-resilience-source-transform.mjs';
import { transformMediaPerformanceSource } from './media-performance-source-transform.mjs';
import { transformMemberBootstrapResilienceSource } from './member-bootstrap-resilience-source-transform.mjs';
import { transformMemberDialogSource } from './member-dialog-source-transform.mjs';
import { transformMemberShareSource } from './member-share-source-transform.mjs';
import { transformMentionNotificationSource } from './mention-notification-source-transform.mjs';
import { transformMessagesDurableRealtimeSource } from './messages-durable-realtime-source-transform.mjs';
import { transformMessagesMediaSource } from './messages-media-source-transform.mjs';
import { transformMessagesReplySource } from './messages-reply-source-transform.mjs';
import { transformPostMediaSource } from './post-media-source-transform.mjs';
import { transformPostViewMetricsSource } from './post-view-metrics-source-transform.mjs';
import { transformProfileTabIconsSource } from './profile-tab-icons-source-transform.mjs';
import { transformRoomCoverPerformanceSource } from './room-cover-performance-source-transform.mjs';
import { transformRoomOpenPerformanceSource } from './room-open-performance-source-transform.mjs';
import { transformRoomPreviewCoverStabilitySource } from './room-preview-cover-stability-source-transform.mjs';
import { transformRoomsStartupIsolationSource } from './rooms-startup-isolation-source-transform.mjs';
import { transformRuntimePerformanceSource } from './runtime-performance-source-transform.mjs';
import { transformVideoPlayerSource } from './video-player-source-transform.mjs';
import { transformWhatsAppOtpSource } from './whatsapp-otp-source-transform.mjs';
import { stageStreamHlsRuntime } from './stage-stream-hls-runtime.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
await stageStickerAssets(projectRoot);
await stageStreamHlsRuntime(projectRoot);
const appSourcePath = resolve(projectRoot, 'src/app.js');
const baseAppSource = transformMessagesReplySource(appSourcePath, transformRoomOpenPerformanceSource(
  appSourcePath,
    transformAuthSessionStabilitySource(
      appSourcePath,
      transformPostViewMetricsSource(
        appSourcePath,
        transformRuntimePerformanceSource(
          appSourcePath,
          transformAndroidPushSource(
            appSourcePath,
            transformMessagesDurableRealtimeSource(
              appSourcePath,
              transformMessagesMediaSource(
                appSourcePath,
                transformMemberBootstrapResilienceSource(
                  appSourcePath,
                  transformBootstrapResilienceSource(
                    appSourcePath,
                    transformWhatsAppOtpSource(
                      appSourcePath,
                      transformVideoPlayerSource(
                        appSourcePath,
                        transformMentionNotificationSource(
                          appSourcePath,
                          transformMediaPerformanceSource(
                            appSourcePath,
                            transformPostMediaSource(appSourcePath, await readFile(appSourcePath, 'utf8')),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
));
const appSource = transformTotpMfaSource(appSourcePath, transformMemberShareSource(appSourcePath, transformMemberDialogSource(appSourcePath, baseAppSource)));


const profileTabIconsPlugin = {
  name: 'profile-tab-icons',
  setup(buildApi) {
    buildApi.onLoad({ filter: /profile-activity\.js$/ }, async ({ path }) => ({
      contents: transformProfileTabIconsSource(path, await readFile(path, 'utf8')),
      loader: 'js',
    }));
  },
};

const roomsStartupIsolationPlugin = {
  name: 'rooms-startup-isolation',
  setup(buildApi) {
    buildApi.onLoad({ filter: /rooms-(?:platform|facebook-ui)\.js$/ }, async ({ path }) => ({
      contents: transformMemberShareSource(path, transformMemberDialogSource(path, transformRoomPreviewCoverStabilitySource(
        path,
        transformRoomCoverPerformanceSource(
          path,
          transformRoomOpenPerformanceSource(
            path,
            transformRoomsStartupIsolationSource(path, await readFile(path, 'utf8')),
          ),
        ),
      ))),
      loader: 'js',
    }));
  },
};

const browserControllers = [
    resolve(projectRoot, 'src/overlay-scroll-lock.js'),
    resolve(projectRoot, 'src/language-preference.js'),
    resolve(projectRoot, 'src/post-caption-placement.js'),
    resolve(projectRoot, 'src/member-notices.js'),
    resolve(projectRoot, 'src/birth-date-controls.js'),
    resolve(projectRoot, 'src/caption-entities.js'),
    resolve(projectRoot, 'src/composer-formats.js'),
    resolve(projectRoot, 'src/username-login.js'),
    resolve(projectRoot, 'src/verified-identity-controls.js'),
    resolve(projectRoot, 'src/profile-activity.js'),
    resolve(projectRoot, 'src/profile-route-states.js'),
    resolve(projectRoot, 'src/profile-controls.js'),
    resolve(projectRoot, 'src/professional-profile-category.js'),
    resolve(projectRoot, 'src/profile-media-upload-icons.js'),
    resolve(projectRoot, 'src/home-feed-author-profile-links.js'),
    resolve(projectRoot, 'src/messages-whatsapp-ui.js'),
    resolve(projectRoot, 'src/messages-media-ui.js'),
    resolve(projectRoot, 'src/messages-durable-realtime.js'),
    resolve(projectRoot, 'src/messages-reply-ui.js'),
    resolve(projectRoot, 'src/rooms-platform.js'),
    resolve(projectRoot, 'src/room-post-images.js'),
    resolve(projectRoot, 'src/rooms-invitations-style.js'),
    resolve(projectRoot, 'src/rooms-invitations.js'),
    resolve(projectRoot, 'src/rooms-facebook-ui.js'),
    resolve(projectRoot, 'src/rooms-transient-surfaces.js'),


    resolve(projectRoot, 'src/post-media-carousel.js'),
    resolve(projectRoot, 'src/post-view-metrics.js'),
    resolve(projectRoot, 'src/conversation-replies-ui.js'),
    resolve(projectRoot, 'src/video-quality-preference.js'),
    resolve(projectRoot, 'src/short-videos-feed.js'),
    resolve(projectRoot, 'src/social-oauth-auth.js'),
    resolve(projectRoot, 'src/whatsapp-otp-auth.js'),
    resolve(projectRoot, 'src/sautilink-video-player.js'),
    resolve(projectRoot, 'src/android-push-notifications.js'),
    resolve(projectRoot, 'src/web-push-notifications.js'),
    resolve(projectRoot, 'src/member-builtin-dialogs.js'),
  ];

await build({
  stdin: {
    contents: browserEntrySource(appSource,browserControllers),
    resolveDir: resolve(projectRoot, 'src'),
    sourcefile: 'src/app.js',
    loader: 'js',
  },

  plugins: [profileTabIconsPlugin, roomsStartupIsolationPlugin],
  outfile: resolve(projectRoot, 'app/assets/app.js'),
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  sourcemap: false,
  logLevel: 'info',
});

await build({
  entryPoints: [resolve(projectRoot, 'src/post-edit.js')],
  outfile: resolve(projectRoot, 'app/assets/post-edit.js'),
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  sourcemap: false,
});

// Approved native icon geometry is bundled synchronously in member61-icons.js.
await import('./build-member-controls.mjs');
