import {memberIcon} from './member61-icons.js';

export const DESKTOP_WORKSPACE_QUERY = '(min-width: 1100px)';

/** Reuse the member navigation and the existing Home, search and compose controllers. */
export function installDesktopWorkspace({navigate, openComposer, doc = document, win = window} = {}) {
  const navigation = doc.querySelector('.mobile-nav');
  const home = doc.getElementById('stream-surface');
  if (!navigation || !home || doc.querySelector('.desktop-workspace-header')) return;

  function element(tag, className, label = '') {
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = label;
    return node;
  }

  function action(label, icon, run, className = '') {
    const button = element('button', className);
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.append(memberIcon(icon));
    button.onclick = run;
    return button;
  }

  function navLabel(button) {
    const label = element('span', 'desktop-navigation-label', button.getAttribute('aria-label'));
    label.setAttribute('aria-hidden', 'true');
    button.append(label);
    return label;
  }

  const header = element('header', 'desktop-workspace-header');
  const brand = doc.querySelector('.desktop-brand')?.cloneNode(true);
  if (brand) {
    brand.className = 'app-brand desktop-workspace-brand';
    header.append(brand);
  }

  const sidebar = element('aside', 'desktop-workspace-menu');
  sidebar.setAttribute('aria-label', 'Explore SautiLink');
  const search = element('form', 'desktop-workspace-search');
  search.setAttribute('role', 'search');
  const input = element('input', '');
  input.type = 'search';
  input.name = 'q';
  input.placeholder = 'Search SautiLink';
  input.setAttribute('aria-label', 'Search SautiLink');
  input.maxLength = 160;
  const submit = action('Search', 'search', null);
  submit.type = 'submit';
  search.append(submit, input);
  search.onsubmit = event => {
    event.preventDefault();
    const query = input.value.trim();
    navigate(query ? '/discover?q=' + encodeURIComponent(query) : '/discover');
  };

  const explore = element('section', 'desktop-explore');
  const title = element('h2', '', 'Explore SautiLink');
  const trending = action('Trending', 'analytics-0-1', async () => {
    if (home.hidden || !/^\/(?:home|app)\/?$/.test(win.location.pathname)) await navigate('/home');
    doc.querySelector('[data-home-feed-tab="trending"]')?.click();
  }, 'desktop-explore-link');
  trending.append(element('span', '', 'Trending'));
  const discover = action('Discover', 'search', () => navigate('/discover'), 'desktop-explore-link');
  discover.append(element('span', '', 'Discover'));
  const rooms = action('Rooms', 'rooms', () => navigate('/rooms'), 'desktop-explore-link');
  rooms.append(element('span', '', 'Rooms'));
  explore.append(title, trending, discover, rooms);

  const links = element('nav', 'desktop-information');
  links.setAttribute('aria-label', 'SautiLink information');
  for (const [label, href] of [
    ['Settings', '/settings'], ['Privacy', '/privacy'], ['Support', '/help'],
    ['About Us', '/about'], ['Terms', '/terms'],
  ]) {
    const link = element('a', '', label);
    link.href = href;
    links.append(link);
  }
  sidebar.append(search, explore, links);

  const saved = action('Saved', 'save', () => navigate('/saved'), 'desktop-navigation-extra');
  saved.dataset.memberView = 'saved';
  const more = action('Menu', 'menu', () => navigate('/menu'), 'desktop-navigation-extra');
  more.dataset.memberView = 'menu';
  const compose = action('Create Post', 'add-0-1', openComposer, 'desktop-navigation-extra desktop-create-post');
  const labels = [...navigation.querySelectorAll('button'), saved, more, compose].map(navLabel);
  navigation.append(saved, more, compose);

  const composerEntry = element('div', 'desktop-compose-entry');
  const prompt = action('Create a post', 'edit', openComposer, 'desktop-compose-prompt');
  prompt.append(element('span', '', "What's happening?"), element('span', 'desktop-compose-label', 'Create Post'));
  composerEntry.append(prompt);
  home.prepend(composerEntry);
  doc.body.append(header, sidebar);

  // Changing the viewport never remounts the feed or its players.
  const media = win.matchMedia(DESKTOP_WORKSPACE_QUERY);
  const change = () => {
    doc.documentElement.classList.toggle('member-desktop', media.matches);
    win.dispatchEvent(new Event('sautilink:routechange'));
  };
  media.addEventListener('change', change);
  change();
  return {
    destroy() {
      media.removeEventListener('change', change);
      for (const node of [header, sidebar, saved, more, compose, composerEntry, ...labels]) node.remove();
      doc.documentElement.classList.remove('member-desktop');
      win.dispatchEvent(new Event('sautilink:routechange'));
    },
  };
}
