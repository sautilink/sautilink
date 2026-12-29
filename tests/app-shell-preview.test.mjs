import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const memberAnimatedIconAssets = [
  'runtime.js', 'manifest.json', 'LICENSE', 'LICENSE-MOTION.md', 'NOTICE.md',
  'THIRD_PARTY_NOTICES.md',
].map((name) => `app/assets/huge-icons/${name}`);
const memberBuiltinAssets = ['controls', 'dialogs', 'color', 'files', 'media']
  .flatMap((name) => ['css', 'js'].map((extension) => `app/assets/member-builtin-${name}.${extension}`));
const postPreviewFontAssets = [
  'SautiLinkPostPreview-Regular.woff2', 'OFL-Inter.txt', 'OFL-NotoEmoji.txt',
  'NOTICE.md', 'provenance.json',
].map((name) => `app/assets/fonts/post-preview/${name}`);

test('preview is isolated, noindex and cannot connect to production services', async () => {
  const sourceHtml = await read('preview-src/app-shell/index.html');
  const builtHtml = await read('preview/app-shell/index.html');
  const headers = await read('_headers');

  assert.match(sourceHtml, /noindex, nofollow/);
  assert.match(sourceHtml, /connect-src 'none'/);
  assert.match(sourceHtml, /form-action 'none'/);
  assert.doesNotMatch(sourceHtml, /supabase\.co|sb_publishable_|service_role/i);
  assert.doesNotMatch(builtHtml, /<script[^>]+https?:\/\//i);
  assert.match(headers, /\/preview\/app-shell\/\*/);
  assert.match(headers, /connect-src 'none'/);
  assert.match(headers, /Cache-Control: no-store/);
});

test('preview carries the approved SautiLink product language and surfaces', async () => {
  const app = await read('preview-src/app-shell/App.jsx');
  for (const term of ['Home', 'Discover', 'Messages', 'Sautify', 'Notifications', 'Saved', 'Create Post']) {
    assert.match(app, new RegExp(term));
  }
  assert.match(app, /function MessagesScreen/);
  assert.match(app, /Skip to main content/);
  assert.match(app, /aria-modal="true"/);
  assert.match(app, /role="dialog" aria-modal="true" aria-label="Account menu"/);
  assert.match(app, /prefers-color-scheme/);
});

test('preview uses restrained design tokens with no decorative gradients', async () => {
  const css = await read('preview-src/app-shell/styles.css');
  assert.match(css, /--canvas:/);
  assert.match(css, /--accent:/);
  assert.match(css, /data-theme="dark"/);
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(css, /(linear|radial|conic)-gradient\(/i);
});

test('preview dependencies are pinned and build output stays inside its budget', async () => {
  const packageJson = JSON.parse(await read('package.json'));
  for (const name of ['react', 'react-dom', 'lucide-react']) {
    assert.match(packageJson.dependencies[name], /^\d+\.\d+\.\d+$/);
  }
  for (const name of ['vite', '@vitejs/plugin-react']) {
    assert.match(packageJson.devDependencies[name], /^\d+\.\d+\.\d+$/);
  }

  const assetDirectory = new URL('../preview/app-shell/assets/', import.meta.url);
  const assets = await readdir(assetDirectory);
  const javascript = assets.find((name) => name.endsWith('.js'));
  const stylesheet = assets.find((name) => name.endsWith('.css'));
  assert.ok(javascript, 'expected a built JavaScript asset');
  assert.ok(stylesheet, 'expected a built CSS asset');
  assert.ok((await stat(new URL(javascript, assetDirectory))).size < 310_000, 'JavaScript bundle exceeds 310 kB raw');
  assert.ok((await stat(new URL(stylesheet, assetDirectory))).size < 70_000, 'CSS bundle exceeds 70 kB raw');
});

test('seeded preview contains no live account identifiers or external media', async () => {
  const data = await read('preview-src/app-shell/data.js');
  const app = await read('preview-src/app-shell/App.jsx');
  assert.match(data, /SautiLink Member/);
  assert.match(data, /Seeded|Building meaningful connections|Platform foundation/);
  assert.match(data, /export const directMessageConversations/);
  assert.doesNotMatch(`${data}\n${app}`, /https?:\/\//i);
  assert.doesNotMatch(`${data}\n${app}`, /rggpyiterdbbugluejcs|sb_publishable_|service_role/i);
});

test('Cloudflare preview stage contains only allowlisted public assets', async () => {
  const root = new URL('../dist-preview-site/', import.meta.url);
  const walk = async (directory, prefix = '') => {
    const entries = await readdir(directory, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      const relative = `${prefix}${entry.name}`;
      if (entry.isDirectory()) {
        files.push(...await walk(new URL(`${entry.name}/`, directory), `${relative}/`));
      } else {
        files.push(relative);
      }
    }
    return files;
  };

  const files = await walk(root);
  assert.ok(files.includes('_headers'));
  assert.ok(files.includes('_redirects'));
  assert.ok(files.includes('sw.js'));
  assert.ok(files.includes('index.html'));
  assert.ok(files.includes('app/index.html'));
  assert.ok(files.includes('app/assets/app.css'));
  assert.ok(files.includes('app/assets/app.js'));
  for (const stickerAsset of [
    'app/assets/sticker-engine.css',
    'app/assets/sticker-engine.js',
    'app/assets/sticker-token-codec.js',
    'app/assets/vendor/lottie_light_canvas.min.js',
  ]) assert.ok(files.includes(stickerAsset), 'missing first-party sticker asset: ' + stickerAsset);
  assert.ok(files.includes('app/assets/non-home-loading-init.js'));
  assert.ok(files.includes('app/assets/self-xss-console-warning.js'));
  assert.ok(files.includes('app/assets/mfa-totp.css'));
  assert.equal(await read('app/assets/mfa-totp.css'), await read('dist-preview-site/app/assets/mfa-totp.css'));

  assert.equal(await read('app/assets/self-xss-console-warning.js'), await read('dist-preview-site/app/assets/self-xss-console-warning.js'));

  assert.ok(files.includes('app/assets/non-home-loading.css'));
  assert.ok(files.includes('app/assets/auth-entry-polish.css'));
  assert.ok(files.includes('app/assets/auth-flow-hardening.css'));
  assert.ok(files.includes('app/assets/caption-entities.css'));
  assert.ok(files.includes('app/assets/composer-formats.css'));
  assert.ok(files.includes('app/assets/conversation-replies-ui.css'));
  assert.ok(files.includes('app/assets/guest-entry-gate.css'));
  assert.ok(files.includes('app/assets/post-share-base.png'));
  assert.ok(files.includes('app/assets/messages-composer.css'));
  assert.ok(files.includes('app/assets/messages-header-polish.css'));
  assert.ok(files.includes('app/assets/messages-appearance.css'));
  assert.ok(files.includes('app/assets/messages-media.css'));
  assert.ok(files.includes('app/assets/messages-reply.css'));
  assert.ok(files.includes('app/assets/messages-whatsapp.css'));
  for (const asset of ['member-ui.css','member-comment-sheet.css','rooms-chat.css','download-logo.png','download-wordmark.png','sautilink-download-outro.mp4','announcements.css']) {
    assert.ok(files.includes(`app/assets/${asset}`));
  }
  for (const asset of memberAnimatedIconAssets) assert.ok(files.includes(asset), `staged animated icon asset is missing: ${asset}`);
  for (const asset of memberBuiltinAssets) assert.ok(files.includes(asset), `staged member control asset is missing: ${asset}`);
  for (const asset of postPreviewFontAssets) assert.ok(files.includes(asset), `staged post preview font asset is missing: ${asset}`);
  assert.ok(!files.includes('app/assets/mobile-nav-icon-style.css'), 'retired presentation must stay removed');
  assert.ok(!files.includes('app/assets/mobile-more-drawer.css'), 'retired presentation must stay removed');
  assert.ok(files.includes('app/assets/post-edit.css'));
  assert.ok(files.includes('app/assets/post-media-carousel.css'));
  assert.ok(files.includes('app/assets/short-videos-feed.css'));
  assert.ok(files.includes('app/assets/sautilink-video-player.css'));
  assert.ok(files.includes('app/assets/professional-profile-category.css'));
  assert.ok(files.includes('app/assets/professional-dashboard.css'));
  assert.ok(!files.includes('app/assets/profile-activity.css'), 'retired presentation must stay removed');
  assert.ok(!files.includes('app/assets/profile-activity-mobile-fix.css'), 'retired presentation must stay removed');
  assert.ok(files.includes('app/assets/profile-route-states.css'));
  assert.ok(!files.includes('app/assets/profile-social-stats-order.css'), 'retired presentation must stay removed');
  assert.ok(!files.includes('app/assets/profile-settings-ui.css'), 'retired presentation must stay removed');
  assert.ok(!files.includes('app/assets/profile-privacy-visibility.css'));
  assert.ok(!files.includes('app/assets/profile-x-ui.css'), 'retired presentation must stay removed');
  assert.ok(files.includes('app/assets/profile-media-editor.css'));
  assert.ok(files.includes('app/assets/rooms-chat.css'));
  assert.ok(!files.includes('app/assets/rooms.css'));
  assert.ok(!files.includes('app/assets/rooms-invitations.css'));
  assert.ok(files.includes('app/assets/room-post-images.css'));
  assert.ok(files.includes('app/assets/settings-light-theme-hotfix.css'), 'semantic status contrast is retained');
  assert.ok(files.includes('app/assets/username-prefix-fix.css'));
  assert.ok(files.includes('app/assets/verified-identity-controls.css'));
  assert.ok(files.includes('app/assets/theme-init.js'));
  assert.ok(files.includes('preview/app-shell/index.html'));
  assert.ok(files.includes('preview/app-shell/device-lab.html'));
  assert.ok(files.includes('preview/app-shell/device-lab.css'));
  assert.ok(files.includes('preview/identity/index.html'));
  assert.ok(files.includes('preview/identity/device-lab.html'));
  assert.ok(files.includes('preview/profiles/index.html'));
  assert.ok(files.includes('preview/profiles/device-lab.html'));
  assert.ok(files.includes('preview/share-stream/index.html'));
  assert.ok(files.includes('preview/share-stream/device-lab.html'));
  assert.ok(files.includes('preview/media/index.html'));
  assert.ok(files.includes('preview/media/device-lab.html'));
  assert.ok(files.includes('preview/conversations/index.html'));
  assert.ok(files.includes('preview/conversations/device-lab.html'));
  assert.ok(files.includes('preview/trust-safety/index.html'));
  assert.ok(files.includes('preview/trust-safety/device-lab.html'));
  assert.ok(files.includes('preview/mvp/index.html'));
  assert.ok(files.includes('preview/messages/index.html'));
  assert.ok(files.includes('preview/messages/device-lab.html'));
  assert.ok(files.includes('preview/settings/index.html'));
  assert.ok(files.includes('preview/settings/device-lab.html'));
  assert.ok(files.includes('preview/backend-foundation/index.html'));
  assert.ok(files.includes('preview/backend-foundation/device-lab.html'));
  for (const filename of ['index.html', 'font-lab.css', 'font-lab.js']) {
    assert.ok(files.includes(`preview/font-lab/${filename}`), `missing font lab: ${filename}`);
  }
  assert.ok(files.includes('logo.png'));
  assert.ok(files.includes('assets/brand/system.css'));
  assert.ok(files.includes('assets/development.css'));
  assert.ok(files.includes('preview/mvp/mvp.css'));
  assert.ok(files.includes('assets/brand/logo-compact.webp'));
  assert.ok(files.some((file) => /^preview\/app-shell\/assets\/index-.*\.js$/.test(file)));
  assert.ok(files.some((file) => /^preview\/app-shell\/assets\/index-.*\.css$/.test(file)));

  const exactAllowed = new Set([
    'app/assets/announcements.css',
    'app/assets/download-logo.png',
    'app/assets/download-wordmark.png',
    'app/assets/member-ui.css',
    'app/assets/native-icons-NOTICES.md',
    'app/assets/sautilink-download-outro.mp4',
    'app/assets/verification-facebook.svg',
    'app/assets/verification-instagram.svg',
    'app/assets/verification-tiktok.svg',
    'app/assets/verification-youtube.svg',
    'app/assets/fonts/native/SFProDisplay-Black.ttf',

    'app/assets/sounds/sautilink_activity.wav',
    'app/assets/sounds/sautilink_message.wav',
    'app/assets/app54.css',
    'app/assets/app57.css',
    'app/assets/sautilink-wordmark-xmas-white.png',
    'app/assets/sautilink-wordmark-xmas-dark.png',
    'app/assets/sticker-draft-editor.js',
    'app/assets/creator-fonts/poppins.woff2',
    'app/assets/creator-fonts/montserrat.woff2',
    'app/assets/creator-fonts/lora.woff2',
    'app/assets/creator-fonts/merriweather.woff2',
    'app/assets/creator-fonts/playfairdisplay.woff2',
    'app/assets/creator-fonts/oswald.woff2',
    'app/assets/creator-fonts/anton.woff2',
    'app/assets/creator-fonts/bebasneue.woff2',
    'app/assets/creator-fonts/abrilfatface.woff2',
    'app/assets/creator-fonts/lobster.woff2',
    'app/assets/creator-fonts/pacifico.woff2',
    'app/assets/creator-fonts/dancingscript.woff2',
    'app/assets/creator-fonts/caveat.woff2',
    'app/assets/creator-fonts/kalam.woff2',
    'app/assets/creator-fonts/spacemono.woff2',
    'app/assets/licenses/creator-fonts/poppins.txt',
    'app/assets/licenses/creator-fonts/montserrat.txt',
    'app/assets/licenses/creator-fonts/lora.txt',
    'app/assets/licenses/creator-fonts/merriweather.txt',
    'app/assets/licenses/creator-fonts/playfairdisplay.txt',
    'app/assets/licenses/creator-fonts/oswald.txt',
    'app/assets/licenses/creator-fonts/anton.txt',
    'app/assets/licenses/creator-fonts/bebasneue.txt',
    'app/assets/licenses/creator-fonts/abrilfatface.txt',
    'app/assets/licenses/creator-fonts/lobster.txt',
    'app/assets/licenses/creator-fonts/pacifico.txt',
    'app/assets/licenses/creator-fonts/dancingscript.txt',
    'app/assets/licenses/creator-fonts/caveat.txt',
    'app/assets/licenses/creator-fonts/kalam.txt',
    'app/assets/licenses/creator-fonts/spacemono.txt',
    'app/assets/licenses/phosphor.txt',
    'app/assets/licenses/pulso-repeat2.txt',

    ...memberAnimatedIconAssets,
    ...memberBuiltinAssets,
    ...postPreviewFontAssets,
    '_headers',
    '_redirects',
    'sw.js',
    'index.html',
    'app/index.html',
    'app/assets/app.css',
    'app/assets/app.js',
    'app/assets/sticker-engine.css',
    'app/assets/sticker-engine.js',
    'app/assets/sticker-token-codec.js',
    'app/assets/vendor/lottie_light_canvas.min.js',
    'app/assets/non-home-loading-init.js',
    'app/assets/self-xss-console-warning.js',
    'app/assets/mfa-totp.css',
    'app/assets/non-home-loading.css',
    'app/assets/auth-entry-polish.css',
    'app/assets/auth-flow-hardening.css',
    'app/assets/caption-entities.css',
    'app/assets/composer-formats.css',
    'app/assets/conversation-replies-ui.css',
    'app/assets/guest-entry-gate.css',
    'app/assets/post-share-base.png',
    'app/assets/messages-composer.css',
    'app/assets/messages-header-polish.css',
    'app/assets/messages-appearance.css',
    'app/assets/messages-media.css',
    'app/assets/messages-reply.css',
    'app/assets/messages-whatsapp.css',
    'app/assets/messages-native.css',
    'app/assets/rooms-chat.css',
    'app/assets/menu-native.css',
    'app/assets/member-native-parity.css',
    'app/assets/member-native-parity.js',
    'app/assets/composer-native.css',
    'app/assets/member-ios.css',
    'app/assets/member-ios-surfaces.css',
    'app/assets/member-ios-icons.css',
    'app/assets/member-animated-icons.css',
    'app/assets/member-animated-icons.js',
    'app/assets/member-profile-tabs.css',
    'app/assets/member-comment-sheet.css',
    'app/assets/mobile-nav-icon-style.css',
    'app/assets/mobile-more-drawer.css',
    'app/assets/post-edit.css',
    'app/assets/post-media-carousel.css',
    'app/assets/motion-foundation.css',
    'app/assets/short-videos-feed.css',
    'app/assets/sautilink-video-player.css',
    'app/assets/professional-profile-category.css',
    'app/assets/professional-dashboard.css',
    'app/assets/profile-activity.css',
    'app/assets/profile-activity-mobile-fix.css',
    'app/assets/profile-route-states.css',
    'app/assets/profile-social-stats-order.css',
    'app/assets/profile-settings-ui.css',
    'app/assets/profile-privacy-visibility.css',
    'app/assets/profile-x-ui.css',
    'app/assets/profile-media-editor.css',
    'app/assets/rooms-chat.css',
    'app/assets/room-post-images.css',
    'app/assets/settings-light-theme-hotfix.css',
    'app/assets/username-prefix-fix.css',
    'app/assets/verified-identity-controls.css',
    'app/assets/theme-init.js',
    'app/assets/vendor/hls-1.7.3.min.js',
    'app/assets/vendor/hls.worker-1.7.3.js',
    'app/assets/vendor/hls-1.7.3.LICENSE.txt',
    'logo.png',
    'assets/favicon.png',
    'assets/brand/system.css',
    'assets/development.css',
    'assets/brand/logo-compact.webp',
  ]);
  for(const name of ['dm-wallpaper-light.svg','dm-wallpaper-dark.svg']){
    const file='app/assets/'+name;exactAllowed.add(file);assert.ok(files.includes(file));
    const svg=await read(file);assert.equal(await read('dist-preview-site/'+file),svg);
    assert.doesNotMatch(svg,/<(?:script|foreignObject|image|use|animate|set)\b|\bon[a-z]+\s*=|\b(?:href|src)\s*=/i);
  }
  for (const file of ['sticker-catalog.js','stickers/catalog.json','stickers/integrity.json','stickers/ATTRIBUTION.md']) exactAllowed.add('app/assets/'+file);
  const stickerManifest=JSON.parse(await readFile(new URL('../app/assets/stickers/integrity.json',import.meta.url),'utf8'));
  for (const path of Object.keys(stickerManifest)) exactAllowed.add('app/assets/stickers'+path);
  const allowedPrefixes = [
    'assets/fonts/inter/',
    'preview/app-shell/',
    'preview/identity/',
    'preview/profiles/',
    'preview/share-stream/',
    'preview/media/',
    'preview/conversations/',
    'preview/trust-safety/',
    'preview/mvp/',
    'preview/messages/',
    'preview/settings/',
    'preview/backend-foundation/',
    'preview/font-lab/',
  ];
  const unexpected = files.find((file) => !exactAllowed.has(file) && !allowedPrefixes.some((prefix) => file.startsWith(prefix)));
  assert.equal(unexpected, undefined, `unexpected staged file: ${unexpected}`);
});
