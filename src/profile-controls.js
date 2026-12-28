function placeProfileStatsBeforeBio() {
  const stats = document.querySelector('#profile-surface .profile-social-stats');
  const bio = document.getElementById('profile-bio');
  if (!stats || !bio || stats.parentElement !== bio.parentElement) return;
  if (bio.previousElementSibling !== stats) bio.before(stats);
}

function hideProfileSettingsShortcut() {
  const settings = document.getElementById('profile-settings-button');
  if (!settings) return;
  if (!settings.hidden) settings.hidden = true;
  if (settings.getAttribute('aria-hidden') !== 'true') settings.setAttribute('aria-hidden', 'true');
}

function syncProfileVisibilityPresentation() {
  const visibility = document.getElementById('profile-visibility');
  if (!visibility) return;

  const privateAccount = visibility.classList.contains('private');
  const label = visibility.querySelector('b');
  const nextLabel = privateAccount ? 'Private Account' : '';

  if (label && label.textContent !== nextLabel) label.textContent = nextLabel;
  if (visibility.hidden === privateAccount) visibility.hidden = !privateAccount;
  const ariaHidden = String(!privateAccount);
  if (visibility.getAttribute('aria-hidden') !== ariaHidden) visibility.setAttribute('aria-hidden', ariaHidden);
}

function syncProfileActivityPresentation() {
  const editButton = document.getElementById('profile-edit-button');
  if (!editButton) return;
  const owner = !editButton.hidden;

  const ownerActions = document.getElementById('profile-owner-dashboard-actions');
  if (ownerActions && !owner && !ownerActions.hidden) ownerActions.hidden = true;

  const tools = document.getElementById('profile-activity-tools');
  if (tools && !owner && !tools.hidden) tools.hidden = true;

  const privacy = document.getElementById('profile-activity-privacy');
  if (privacy && !owner && !privacy.hidden) privacy.hidden = true;
}

function placeProfileActionsBelowDetails() {
  const main = document.querySelector('#profile-card .profile-main');
  const actions = main?.querySelector('.profile-actions');
  if (actions && actions.parentElement !== main) main.append(actions);
  const owner = document.getElementById('profile-owner-dashboard-actions');
  if (owner && main && owner.parentElement !== main) main.append(owner);
}

function enforceProfilePresentation() {
  placeProfileActionsBelowDetails();
  placeProfileStatsBeforeBio();
  hideProfileSettingsShortcut();
  syncProfileVisibilityPresentation();
  syncProfileActivityPresentation();
}

function installProfilePresentationGuard(surface) {
  if (surface.dataset.profilePresentationGuardBound === 'true') return;
  surface.dataset.profilePresentationGuardBound = 'true';

  let scheduled = false;
  const scheduleSync = () => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      enforceProfilePresentation();
    });
  };

  const observer = new MutationObserver(scheduleSync);
  observer.observe(surface, {
    attributes: true,
    attributeFilter: ['class', 'hidden'],
    childList: true,
    subtree: true,
    characterData: true,
  });
}

function installProfileControls() {
  const surface = document.getElementById('profile-surface');
  if (!surface) return;
  surface.dataset.profilePresentation = 'native';
  enforceProfilePresentation();
  installProfilePresentationGuard(surface);

  const moreMenu = document.getElementById('profile-more-menu');
  const moreButton = document.getElementById('profile-more-button');
  const morePopover = document.getElementById('profile-more-popover');
  if (!moreMenu || !moreButton || !morePopover || moreMenu.dataset.bound === 'true') return;
  moreMenu.dataset.bound = 'true';

  const closeMoreMenu = ({ restoreFocus = false } = {}) => {
    morePopover.hidden = true;
    moreButton.setAttribute('aria-expanded', 'false');
    if (restoreFocus) moreButton.focus();
  };

  moreButton.addEventListener('click', (event) => {
    event.stopPropagation();
    if (moreMenu.hidden) return;
    const opening = morePopover.hidden;
    morePopover.hidden = !opening;
    moreButton.setAttribute('aria-expanded', String(opening));
  });
  morePopover.addEventListener('click', (event) => {
    if (event.target.closest('.profile-safety-button')) closeMoreMenu();
  });
  document.addEventListener('click', (event) => {
    if (!morePopover.hidden && !event.target.closest('#profile-more-menu')) closeMoreMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !morePopover.hidden) {
      event.preventDefault();
      closeMoreMenu({ restoreFocus: true });
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', installProfileControls, { once: true });
} else {
  installProfileControls();
}
