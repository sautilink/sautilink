import {stageStickerAssets} from './stage-sticker-assets.mjs';
import {browserEntrySource} from './browser-entry-source.mjs';
import { build } from 'esbuild';
import { transformTotpMfaSource } from './totp-mfa-source-transform.mjs';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformAndroidPushSource } from './android-push-source-transform.mjs';
import { transformAuthSessionStabilitySource } from './auth-session-stability-source-transform.mjs';
import { transformBootstrapResilienceSource } from './bootstrap-resilience-source-transform.mjs';
import { transformLoginBootSource } from './login-boot-source-transform.mjs';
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
// Approved native icon geometry is bundled synchronously in member61-icons.js.
await import('./build-member-controls.mjs');
const workerRoot = resolve(projectRoot, 'dist-production-worker');
const workerSource = resolve(workerRoot, 'src');
const productionAppSource = resolve(workerSource, 'app.js');
const siteRoot = resolve(projectRoot, 'dist-production-site');

const PRODUCTION_REF = 'rggpyiterdbbugluejcs';
const PRODUCTION_URL = `https://${PRODUCTION_REF}.supabase.co`;
const APP_JS_RELEASE = '20260930-swala-otp2';
const APP_JS_FEATURE_RELEASE = '20260919-mobilesettings1';
const APP_JS_BIRTH_DATE_RELEASE = '20260920-birthdate1';
const PWA_RELEASE = '20261228-app-install2';
const POST_ACTION_ICON_CSS_RELEASE = '20260914-instagram2';
const SETTINGS_LIGHT_THEME_CSS_RELEASE = '20260917-settings1';

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

function productionText(input) {
  return input
    .replaceAll('/assets/brand/logo-compact.webp', '/logo.png')
    .replaceAll(
      'We will send the required confirmation email before the address changes.',
      'We will send an 8-digit verification code before the address changes.',
    )
    .replaceAll('>Send confirmation</button>', '>Send verification code</button>')
    .replaceAll(
      'Confirmation email sent. Follow the SautiLink confirmation link to finish changing your email address.',
      'Verification code sent. Enter the 8-digit code below to finish changing your email address.',
    );
}

function wireProductionPwa(input) {
  let output = input;
  if (!output.includes('<link rel="manifest" href="/manifest.json">')) {
    const pwaHead = [
      '  <meta name="mobile-web-app-capable" content="yes">',
      '  <meta name="apple-mobile-web-app-capable" content="yes">',
      '  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
      '  <meta name="apple-mobile-web-app-title" content="SautiLink">',
      '  <link rel="manifest" href="/manifest.json">',
      '  <link rel="apple-touch-icon" href="/assets/favicon.png">',
    ].join('\n');
    output = output.replace(/(\s*<meta name="theme-color"[^>]*>\s*)/i, `$1\n${pwaHead}\n`);
  }
  const postActionIconStylesheet = `/app/assets/post-media-carousel.css?v=${POST_ACTION_ICON_CSS_RELEASE}`;
  if (!output.includes('/app/assets/post-media-carousel.css')) {
    output = output.replace('</head>', `  <link rel="stylesheet" href="${postActionIconStylesheet}">\n</head>`);
  }
  const settingsLightThemeStylesheet = `/app/assets/settings-light-theme-hotfix.css?v=${SETTINGS_LIGHT_THEME_CSS_RELEASE}`;
  if (!output.includes(settingsLightThemeStylesheet)) {
    output = output.replace('</head>', `  <link rel="stylesheet" href="${settingsLightThemeStylesheet}">\n</head>`);
  }
  if (!output.includes(`/assets/pwa.js?v=${PWA_RELEASE}`)) {
    output = output.replace('</body>', `  <script src="/assets/pwa.js?v=${PWA_RELEASE}" defer></script>\n</body>`);
  }
  return output;
}

await rm(workerRoot, { recursive: true, force: true });
await rm(siteRoot, { recursive: true, force: true });
await mkdir(workerRoot, { recursive: true });
await mkdir(siteRoot, { recursive: true });

await cp(resolve(projectRoot, 'src'), workerSource, { recursive: true });
await cp(resolve(projectRoot, 'app'), resolve(siteRoot, 'app'), { recursive: true });
await cp(resolve(projectRoot, 'verify.html'), resolve(siteRoot, 'verify.html'));
await cp(resolve(projectRoot, 'manifest.json'), resolve(siteRoot, 'manifest.json'));
await cp(resolve(projectRoot, 'sw.js'), resolve(siteRoot, 'sw.js'));
await mkdir(resolve(siteRoot, 'assets'), { recursive: true });
await cp(resolve(projectRoot, 'assets/pwa.js'), resolve(siteRoot, 'assets/pwa.js'));
// Ship both theme-adaptive wordmarks and shared brand CSS with the production Worker.
// Public Pages continues to own all other marketing assets.
await cp(resolve(projectRoot, 'assets/brand'), resolve(siteRoot, 'assets/brand'), { recursive: true });

for (const file of await walk(workerSource)) {
  if (extname(file) !== '.js' && extname(file) !== '.ts') continue;
  const source = await readFile(file, 'utf8');
  let output = transformAuthSessionStabilitySource(
    file,
    transformPostViewMetricsSource(
      file,
      transformRuntimePerformanceSource(
        file,
        transformAndroidPushSource(
          file,
          transformMessagesDurableRealtimeSource(
            file,
            transformMessagesMediaSource(
              file,
              transformProfileTabIconsSource(
                file,
                transformRoomsStartupIsolationSource(
                  file,
                  transformMemberBootstrapResilienceSource(
                    file,
                    transformBootstrapResilienceSource(
                      file,
                      transformLoginBootSource(
                        file,
                        transformWhatsAppOtpSource(
                          file,
                          transformVideoPlayerSource(
                            file,
                            transformMentionNotificationSource(
                              file,
                              transformMediaPerformanceSource(
                                file,
                                transformPostMediaSource(file, productionText(source)),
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
      ),
    ),
  );
  output = transformMessagesReplySource(file, output);
  output = transformRoomOpenPerformanceSource(file, output);
  output = transformRoomCoverPerformanceSource(file, output);
  output = transformRoomPreviewCoverStabilitySource(file, output);
  output = transformMemberDialogSource(file, output);
  output = transformMemberShareSource(file, output);
  if (file === productionAppSource) {
    output = transformTotpMfaSource(file, output);
  }
  if (file.endsWith('asset-router.js')) {
    output = output.replace(
      "environment: isStaging(url) ? 'staging' : 'unknown',",
      "environment: isStaging(url) ? 'staging' : 'production',",
    );
  }
  await writeFile(file, output);
}

const appHtmlPath = resolve(siteRoot, 'app/index.html');
let appHtml = productionText(await readFile(appHtmlPath, 'utf8'));
appHtml = appHtml
  .replace(/\s*<meta name="robots" content="noindex, nofollow">\s*/i, '\n')
  .replace("img-src 'self' https://music.sautilink.com data: blob:; script-src", "img-src 'self' https://music.sautilink.com data: blob:; media-src 'self' https://music.sautilink.com blob:; script-src")
  .replace(
    /app\.js\?v=[^"']+/g,
    `app.js?v=${APP_JS_RELEASE}&feature=${APP_JS_FEATURE_RELEASE}&birthdate=${APP_JS_BIRTH_DATE_RELEASE}&signup=20261003-phone2&messages=20261020-native1&rooms=20261020-native2&menu=20261020-native1&thread=20261003-thread1&profile=20261007-video-poster1&profileui=20261020-compact1&verification=20261020-remove1&native=20261020-v1112&repost=20261020-direct1&comments=20261019-sheet1&postpreview=20261019-post2&video=20261021-stream-session1&other=20261009-skeleton1`,
  );
appHtml = wireProductionPwa(appHtml);
await writeFile(appHtmlPath, appHtml);

const appCssPath = resolve(siteRoot, 'app/assets/app.css');
await writeFile(appCssPath, productionText(await readFile(appCssPath, 'utf8')));

const browserControllers = [
    resolve(workerSource, 'overlay-scroll-lock.js'),
    resolve(workerSource, 'language-preference.js'),
    resolve(workerSource, 'post-caption-placement.js'),
    resolve(workerSource, 'birth-date-controls.js'),
    resolve(workerSource, 'caption-entities.js'),
    resolve(workerSource, 'composer-formats.js'),
    resolve(workerSource, 'username-login.js'),
    resolve(workerSource, 'verified-identity-controls.js'),
    resolve(workerSource, 'profile-activity.js'),
    resolve(workerSource, 'profile-route-states.js'),
    resolve(workerSource, 'profile-controls.js'),
    resolve(workerSource, 'professional-profile-category.js'),
    resolve(workerSource, 'profile-media-upload-icons.js'),
    resolve(workerSource, 'home-feed-author-profile-links.js'),
    resolve(workerSource, 'messages-whatsapp-ui.js'),
    resolve(workerSource, 'messages-media-ui.js'),
    resolve(workerSource, 'messages-durable-realtime.js'),
    resolve(workerSource, 'messages-reply-ui.js'),


    resolve(workerSource, 'post-media-carousel.js'),
    resolve(workerSource, 'post-view-metrics.js'),
    resolve(workerSource, 'conversation-replies-ui.js'),
    resolve(workerSource, 'video-quality-preference.js'),
    resolve(workerSource, 'short-videos-feed.js'),
    resolve(workerSource, 'social-oauth-auth.js'),
    resolve(workerSource, 'whatsapp-otp-auth.js'),
    resolve(workerSource, 'sautilink-video-player.js'),
    resolve(workerSource, 'rooms-platform.js'),
    resolve(workerSource, 'room-post-images.js'),
    resolve(workerSource, 'rooms-invitations-style.js'),
    resolve(workerSource, 'rooms-invitations.js'),
    resolve(workerSource, 'rooms-facebook-ui.js'),
    resolve(workerSource, 'rooms-transient-surfaces.js'),
    resolve(workerSource, 'android-push-notifications.js'),
    resolve(workerSource, 'web-push-notifications.js'),
    resolve(workerSource, 'member-builtin-dialogs.js'),
  ];

await build({
  stdin: {contents:browserEntrySource(await readFile(productionAppSource,'utf8'),browserControllers),resolveDir:workerSource,sourcefile:productionAppSource,loader:'js'},

  outfile: resolve(siteRoot, 'app/assets/app.js'),
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  sourcemap: false,
  logLevel: 'info',
});

await build({
  entryPoints: [resolve(workerSource, 'post-edit.js')],
  outfile: resolve(siteRoot, 'app/assets/post-edit.js'),
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  sourcemap: false,
});

const productionHeaders = `/app/*
  Cache-Control: no-store, max-age=0
  Content-Security-Policy: default-src 'self'; connect-src 'self' https://music.sautilink.com wss://sautilink.com wss://www.sautilink.com ${PRODUCTION_URL} https://${PRODUCTION_REF}.storage.supabase.co https://upload.cloudflarestream.com https://upload.videodelivery.net wss://${PRODUCTION_REF}.supabase.co; font-src 'self'; img-src 'self' https://music.sautilink.com data: blob:; media-src 'self' https://music.sautilink.com blob:; script-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: camera=(self), microphone=(self), geolocation=(), payment=(), usb=()
  Referrer-Policy: strict-origin-when-cross-origin
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY

/api/*
  Cache-Control: no-store, max-age=0
  X-Content-Type-Options: nosniff
`;
await writeFile(resolve(siteRoot, '_headers'), productionHeaders);

console.log('Built production-isolated SautiLink app/Worker artifacts.');
