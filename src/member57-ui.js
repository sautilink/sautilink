/** Presentation only: ownership and safety actions remain in the app controller. */
export function installMember57Ui() {
  for (const brand of document.querySelectorAll('.mobile-header .app-brand, .desktop-brand')) {
    const label = brand.querySelector(':scope > span');
    if (!label) continue;
    label.classList.add('member57-wordmark'); label.textContent = '';
    for (const [theme, file] of [['light', 'dark'], ['dark', 'white']]) {
      const image = document.createElement('img'); image.alt = 'SautiLink';
      image.className = `member57-wordmark-${theme}`;
      image.src = `/app/assets/sautilink-wordmark-xmas-${file}.png`;
      label.append(image);
    }
  }
  const surface = document.getElementById('profile-surface');
  const banner = surface?.querySelector('.profile-banner');
  const more = document.getElementById('profile-more-menu');
  const popover = document.getElementById('profile-more-popover');
  if (banner && more && popover) {
    const actions = document.createElement('div'); actions.className = 'member57-cover-actions';
    const back = document.createElement('button'); back.type = 'button';
    back.className = 'member57-cover-back'; back.setAttribute('aria-label', 'Back');
    back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg>';
    back.addEventListener('click', () => {
      if (history.length > 1) history.back();
      else document.querySelector('[data-member-view="stream"]')?.click();
    });
    actions.append(back, more); banner.append(actions);
    for (const [action, label] of [['copy', 'Copy profile link'], ['share', 'Share profile']]) {
      const button = document.createElement('button'); button.type = 'button';
      button.className = 'profile-safety-button'; button.dataset.profileUtility = action;
      button.setAttribute('role', 'menuitem'); button.textContent = label;
      button.addEventListener('click', async () => {
        const username = document.getElementById('profile-username')?.textContent?.trim().replace(/^@/, '');
        if (!username) return;
        const url = `${location.origin}/u/${encodeURIComponent(username)}`;
        try {
          if (action === 'share' && navigator.share) await navigator.share({ title: 'SautiLink profile', url });
          else { await navigator.clipboard.writeText(url); announce('Profile link copied.'); }
          popover.hidden = true;
          document.getElementById('profile-more-button')?.setAttribute('aria-expanded', 'false');
        } catch (error) { if (error?.name !== 'AbortError') announce('Could not copy the link. Please try again.'); }
      });
      popover.prepend(button);
    }
  }
  const notice = document.createElement('aside'); notice.className = 'member57-offline';
  notice.setAttribute('role', 'status'); notice.hidden = navigator.onLine;
  notice.innerHTML = '<span aria-hidden="true">☁️</span><div><strong>You’re offline</strong><p>Check your connection. We’ll reconnect when you’re back online.</p></div><button type="button">Try again</button>';
  notice.querySelector('button').addEventListener('click', () => {
    if (navigator.onLine) { notice.hidden = true; window.dispatchEvent(new Event('online')); }
    else announce('Still offline. Check your Wi-Fi or mobile data.');
  });
  document.body.append(notice);
  window.addEventListener('offline', () => { notice.hidden = false; });
  window.addEventListener('online', () => { notice.hidden = true; });
}

function announce(message) {
  let region = document.getElementById('member57-announcement');
  if (!region) { region = document.createElement('p'); region.id = 'member57-announcement';
    region.className = 'sr-only'; region.setAttribute('role', 'status'); document.body.append(region); }
  region.textContent = message;
}
