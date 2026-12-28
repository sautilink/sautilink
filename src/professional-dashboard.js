import { createLoadingSkeleton } from './non-home-skeleton.js';
import { postTextPlainText } from './post-text-formatting.js';

const ANALYTICS_TABLE = 'social_creator_daily_metrics';
const DASHBOARD_ID = 'professional-dashboard-surface';
const OWNER_ACTIONS_ID = 'profile-owner-dashboard-actions';
const DASHBOARD_BUTTON_ID = 'profile-dashboard-button';
const CSS_ID = 'sautilink-professional-dashboard-css';
const POLL_MS = 15000;
const DASHBOARD_WINDOWS = [[28, '28 days'], [7, '7 days'], [1, 'Today'], [90, '90 days']];
const ACTIVITY_RINGS = [
  ['posts', 'Posts', 'Posts in the last seven days', 7, ['M5 4.5h14v15H5z', 'M8 9h2m3 0h3m-8 4h8']],
  ['stories', 'Stories', 'Stories used from your daily allowance', 6, ['M12 6c-3-2-6-2-9-1v13c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1v13']],
  ['reception', 'Reception', 'Engagements in the last seven days', 10, ['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', 'M8 14c1.5 2.5 6.5 2.5 8 0M9 9h.01M15 9h.01']],
];

let installed = false;
let analyticsClient = null;
let getCurrentMemberId = () => '';
let activeWindow = 28;
let activeMetric = 'content_views';
let dashboardOpen = false;
let realtimeChannel = null;
let realtimeUserId = '';
let pollTimer = 0;
let refreshTimer = 0;
let lastSeries = [];
const recordedProfiles = new Set();
const dashboardPreviewUrls = new Map();
const dashboardPreviewRequests = new Set();
let dashboardOwnerId = '';
let dashboardRequest = 0;

function byId(id) {
  return document.getElementById(id);
}

function ensureStylesheet() {
  if (document.getElementById(CSS_ID)) return;
  const link = document.createElement('link');
  link.id = CSS_ID;
  link.rel = 'stylesheet';
  link.href = '/app/assets/professional-dashboard.css?v=20261118-activity1';
  document.head.append(link);
}

function icon(paths, className = '', animatedName = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  if (animatedName) svg.dataset.slIconName = animatedName;
  for (const d of paths) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function button(label, className = '') {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = className;
  node.textContent = label;
  return node;
}

function number(value) {
  return Math.max(0, Number(value) || 0);
}

function compact(value) {
  const amount = Math.abs(Number(value) || 0);
  if (amount < 1000) return new Intl.NumberFormat().format(amount);
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(amount);
}

function signedCompact(value) {
  const amount = Number(value) || 0;
  return `${amount < 0 ? '−' : ''}${compact(amount)}`;
}

function isoDay(date) {
  return date.toISOString().slice(0, 10);
}

function dayStart(daysAgo) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return isoDay(date);
}

function formatShortDate(value) {
  const date = new Date(`${value}T12:00:00`);
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date);
}

function profileIsOwner() {
  const surface = byId('profile-surface');
  const edit = byId('profile-edit-button');
  return Boolean(surface && !surface.hidden && edit && !edit.hidden);
}

function profileUsername() {
  return String(byId('profile-username')?.textContent || '').trim().replace(/^@/, '').toLowerCase();
}

async function recordProfileViewIfNeeded() {
  const surface = byId('profile-surface');
  const edit = byId('profile-edit-button');
  if (!analyticsClient || !surface || surface.hidden || !edit || !edit.hidden) return;
  const username = profileUsername();
  if (!username || recordedProfiles.has(username)) return;
  recordedProfiles.add(username);
  const { error } = await analyticsClient.rpc('record_social_profile_view', { target_username: username });
  if (error) recordedProfiles.delete(username);
}

function ensureOwnerActions() {
  const surface = byId('profile-surface');
  const card = byId('profile-card');
  const edit = byId('profile-edit-button');
  if (!surface || !card || !edit) return null;

  let row = byId(OWNER_ACTIONS_ID);
  if (!row) {
    row = document.createElement('div');
    row.id = OWNER_ACTIONS_ID;
    row.className = 'profile-owner-dashboard-actions';
    row.hidden = true;

    const dashboard = button('Dashboard', 'profile-dashboard-button');
    dashboard.id = DASHBOARD_BUTTON_ID;
    dashboard.prepend(icon(['M4 19V10', 'M10 19V5', 'M16 19v-7', 'M22 19V8']));
    dashboard.addEventListener('click', () => void openDashboard());

    const activity = byId('profile-activity-shell');
    if (activity?.parentNode === card.parentNode) card.parentNode.insertBefore(row, activity);
    else card.insertAdjacentElement('afterend', row);
    row.append(edit, dashboard);
  } else if (!row.contains(edit)) {
    row.prepend(edit);
  }

  edit.classList.add('profile-owner-action-button');
  const dashboard = byId(DASHBOARD_BUTTON_ID);
  if (dashboard) dashboard.hidden = edit.hidden;
  row.hidden = edit.hidden;
  return row;
}

function keepOwnerActionsBeforeActivity() {
  const row = byId(OWNER_ACTIONS_ID);
  const activity = byId('profile-activity-shell');
  if (row && activity && row.nextElementSibling !== activity && row.parentNode === activity.parentNode) {
    activity.parentNode.insertBefore(row, activity);
  }
}

function syncOwnerActions() {
  ensureOwnerActions();
  keepOwnerActionsBeforeActivity();
  const edit = byId('profile-edit-button');
  const row = byId(OWNER_ACTIONS_ID);
  const dashboard = byId(DASHBOARD_BUTTON_ID);
  if (!edit || !row || !dashboard) return;
  const owner = !edit.hidden;
  row.hidden = !owner;
  dashboard.hidden = !owner;
}

function createMetricCard(key, label, help, iconPaths) {
  const card = button('', 'professional-metric-card');
  card.dataset.metric = key;
  card.setAttribute('aria-pressed', key === activeMetric ? 'true' : 'false');

  const top = document.createElement('div');
  top.className = 'professional-metric-card-top';
  top.append(icon(iconPaths));
  const title = document.createElement('span');
  title.textContent = label;
  top.append(title);

  const value = document.createElement('strong');
  value.dataset.metricValue = key;
  value.textContent = '—';

  const delta = document.createElement('span');
  delta.className = 'professional-metric-delta';
  delta.dataset.metricDelta = key;
  delta.textContent = '—';

  const note = document.createElement('small');
  note.textContent = help;

  card.append(top, value, delta, note);
  card.addEventListener('click', () => {
    activeMetric = key;
    document.querySelectorAll('.professional-metric-card').forEach((item) => {
      item.setAttribute('aria-pressed', String(item.dataset.metric === activeMetric));
    });
    renderChart(lastSeries);
    openDashboardAnalytics();
  });
  return card;
}

function createActivityRings() {
  const group = document.createElement('div');
  group.className = 'professional-activity-rings';
  for (const [key, label, description, , paths] of ACTIVITY_RINGS) {
    const ring = document.createElement('div');
    ring.className = 'professional-activity-ring';
    ring.dataset.activityRing = key;
    ring.setAttribute('role', 'img');
    ring.setAttribute('aria-label', description);
    const track = document.createElement('div');
    track.className = 'professional-activity-track';
    const value = document.createElement('strong');
    value.textContent = '—';
    const mark = icon(paths);
    mark.dataset.slStaticIcon = key;
    track.append(mark, value);
    const title = document.createElement('span');
    title.textContent = label;
    ring.append(track, title);
    group.append(ring);
  }
  return group;
}

function updateActivityRings(values = {}) {
  for (const [key, , description, goal] of ACTIVITY_RINGS) {
    const ring = document.querySelector(`[data-activity-ring="${key}"]`);
    if (!ring) continue;
    const count = values[key];
    const available = Number.isFinite(count);
    ring.querySelector('strong').textContent = available ? `${compact(count)}/${goal}` : '—';
    ring.style.setProperty('--activity-progress', available ? `${Math.min(count / goal, 1)}turn` : '0turn');
    ring.setAttribute('aria-label', available ? `${description}: ${count} of ${goal}` : `${description}: unavailable`);
  }
}

function createEarningsBlock(className = 'professional-earnings-card') {
  const block = document.createElement(className === 'professional-zero-earnings' ? 'div' : 'article');
  block.className = className;

  if (className === 'professional-zero-earnings') {
    const label = document.createElement('span');
    label.textContent = 'Estimated earnings';
    const value = document.createElement('strong');
    value.textContent = '$0.00';
    const state = document.createElement('small');
    state.textContent = 'Monetisation inactive';
    block.append(label, value, state);
    return block;
  }

  const top = document.createElement('div');
  const label = document.createElement('span');
  label.textContent = 'Estimated earnings';
  const value = document.createElement('strong');
  value.textContent = '$0.00';
  top.append(label, value);
  const note = document.createElement('p');
  note.textContent = 'Monetisation is not yet available. No earnings or payout balance is being accrued.';
  block.append(top, note);
  return block;
}

function createDashboardSurface() {
  let surface = byId(DASHBOARD_ID);
  if (surface) return surface;

  const profileSurface = byId('profile-surface');
  if (!profileSurface?.parentNode) return null;

  surface = document.createElement('section');
  surface.id = DASHBOARD_ID;
  surface.className = 'professional-dashboard-surface';
  surface.hidden = true;
  surface.setAttribute('aria-label', 'Professional dashboard');

  const header = document.createElement('header');
  header.className = 'professional-dashboard-header';
  const back = button('', 'professional-dashboard-back');
  back.setAttribute('aria-label', 'Back to profile');
  back.append(icon(['m15 18-6-6 6-6']));
  back.addEventListener('click', () => { const money=surface.querySelector('[data-dashboard-panel=monetisation]'); if(money&&!money.hidden){money.hidden=true;surface.querySelector('[data-dashboard-panel=insights]').hidden=false;}else closeDashboard(); });
  const heading = document.createElement('div');
  const eyebrow = document.createElement('span');
  eyebrow.className = 'professional-dashboard-eyebrow';
  eyebrow.textContent = 'Profile performance';
  const title = document.createElement('h2');
  title.textContent = 'Dashboard';
  heading.append(eyebrow, title);
  const refresh=button('', 'professional-dashboard-back');refresh.setAttribute('aria-label','Refresh dashboard');refresh.append(icon(['M20 11a8 8 0 1 0-2.3 6M20 4v7h-7']));refresh.onclick=()=>void refreshDashboard();header.append(back, heading,refresh);

  const tabs = document.createElement('div');
  tabs.className = 'professional-dashboard-tabs';
  tabs.setAttribute('role', 'tablist');
  const insightsTab = button('Insights', 'professional-dashboard-tab active');
  insightsTab.dataset.dashboardTab = 'insights';
  insightsTab.setAttribute('role', 'tab');
  insightsTab.setAttribute('aria-selected', 'true');
  const moneyTab = button('Monetisation', 'professional-dashboard-tab');
  moneyTab.dataset.dashboardTab = 'monetisation';
  moneyTab.setAttribute('role', 'tab');
  moneyTab.setAttribute('aria-selected', 'false');
  const soon = document.createElement('span');
  soon.className = 'professional-coming-soon-pill';
  soon.textContent = 'Coming soon';
  moneyTab.append(soon);
  tabs.append(insightsTab, moneyTab);

  const insights = document.createElement('div');
  insights.className = 'professional-dashboard-panel';
  insights.dataset.dashboardPanel = 'insights';

  const summaryHead = document.createElement('div');
  summaryHead.className = 'professional-insights-heading';
  const copy = document.createElement('div');
  const h3 = document.createElement('h3');
  h3.textContent = 'Analytics';
  const intro = document.createElement('p');
  intro.textContent = 'See how your profile and content are performing with live SautiLink data.';
  const trackingNote = document.createElement('small');
  trackingNote.className = 'professional-tracking-note';
  trackingNote.textContent = 'Profile visits and follow-change history start from the launch of this analytics dashboard; older values are not estimated.';
  const info = document.createElement('details');
  info.className = 'professional-insights-info';
  const infoToggle = document.createElement('summary');
  infoToggle.setAttribute('aria-label', 'How profile visits and analytics are counted');
  infoToggle.append(icon(['M12 11v6M12 7h.01', 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0']));
  const visitDefinition = document.createElement('p');
  visitDefinition.textContent = 'Profile visits count unique signed-in members who open your profile each day. Your own visits do not count; repeated visits by the same member on the same day count once. A member returning on a different day can count again.';
  info.append(infoToggle, visitDefinition, trackingNote);
  copy.append(h3, intro, info);

  const controls = document.createElement('div');
  controls.className = 'professional-insights-controls';
  const live = document.createElement('span');
  live.className = 'professional-live-indicator';
  const liveDot = document.createElement('span');
  liveDot.setAttribute('aria-hidden', 'true');
  live.append(liveDot, document.createTextNode('Live'));
  const ranges = document.createElement('div');
  ranges.id = 'professional-dashboard-window';
  ranges.setAttribute('role', 'group');
  ranges.setAttribute('aria-label', 'Analytics date range');
  for (const [days, label] of DASHBOARD_WINDOWS) {
    const option = button(label);
    option.setAttribute('aria-pressed', String(days === activeWindow));
    option.addEventListener('click', () => {
      if (days === activeWindow) return;
      activeWindow = days;
      for (const item of ranges.children) item.setAttribute('aria-pressed', String(item === option));
      void refreshDashboard();
    });
    ranges.append(option);
  }
  controls.append(live);
  summaryHead.append(copy, controls);

  const cards = document.createElement('div');
  cards.className = 'professional-metric-grid';
  cards.append(
    createMetricCard('content_views', 'Views', 'Unique meaningful views of your posts.', ['M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z', 'M9.5 12a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0Z']),
    createMetricCard('engagements', 'Engagement', 'Reactions, reposts and replies to your content.', ['M4 5h16v11H8l-4 3V5Z', 'M8 9h8M8 12h5']),
    createMetricCard('net_follows', 'Net followers', 'Follows gained minus follows lost.', ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M19 8v6M16 11h6']),

  );

  const earnings=button('', 'professional-metric-card professional-earnings-tile');earnings.append(Object.assign(document.createElement('span'),{textContent:'Approximate earnings'}),Object.assign(document.createElement('strong'),{textContent:'—'}),Object.assign(document.createElement('small'),{textContent:'Coming soon'}));earnings.onclick=()=>moneyTab.click();cards.insertBefore(earnings,cards.children[1]);
  const chartCard = document.createElement('section');chartCard.hidden=true;chartCard.id='professional-analytics-panel';
  chartCard.className = 'professional-chart-card';
  const chartHead = document.createElement('div');
  chartHead.className = 'professional-chart-heading';
  const chartTitle = document.createElement('strong');
  chartTitle.id = 'professional-chart-title';
  chartTitle.textContent = 'Views';
  const updated = document.createElement('span');
  updated.id = 'professional-dashboard-updated';
  updated.textContent = 'Loading live data…';
  chartHead.append(chartTitle, updated);
  const chart = document.createElement('div');
  chart.id = 'professional-dashboard-chart';
  chart.className = 'professional-dashboard-chart';
  chartCard.append(chartHead, chart);

  const content = document.createElement('section');
  content.className = 'professional-top-content';
  const contentHead = document.createElement('div');
  const contentTitle = document.createElement('h3');
  contentTitle.textContent = 'Content';
  const contentHelp = document.createElement('p');
  contentHelp.textContent = 'Your posts ranked by genuine view and engagement totals.';
  contentHead.append(contentTitle, contentHelp);
  const contentList = document.createElement('div');
  contentList.id = 'professional-top-content-list';
  contentList.className = 'professional-top-content-list';
  content.append(contentHead, contentList);

  const status = document.createElement('p');
  status.id = 'professional-dashboard-status';
  status.className = 'professional-dashboard-status';
  status.hidden = true;

  const analytics=button('Analytics ›','professional-analytics-heading');analytics.onclick=()=>{activeMetric='content_views';renderChart(lastSeries);openDashboardAnalytics();};
  insights.append(createActivityRings(), analytics, ranges, cards, chartCard, content, status);

  const monetisation = document.createElement('div');
  monetisation.className = 'professional-dashboard-panel professional-monetisation-panel';
  monetisation.dataset.dashboardPanel = 'monetisation';
  monetisation.hidden = true;
  const moneyIcon = document.createElement('div');
  moneyIcon.className = 'professional-monetisation-icon';
  moneyIcon.append(icon(['M12 2v20', 'M17 6.5c-1-1-2.5-1.5-4.5-1.5C9.5 5 7 6.4 7 8.5s2 3 5 3.5 5 1.4 5 3.5S14.5 19 11.5 19C9.4 19 7.7 18.4 6.5 17']));
  const moneyTitle = document.createElement('h3');
  moneyTitle.textContent = 'Monetisation is coming soon';
  const moneyCopy = document.createElement('p');
  moneyCopy.textContent = 'We are preparing creator monetisation for SautiLink. Eligibility, payouts and earning tools are not active yet.';
  const programmes = document.createElement('div');
  programmes.className = 'professional-programmes';
  for (const [title, description, glyph, paths] of [
    ['Ads on Shorts', 'Short-video creator programme.', 'video-0-1', ['M3 6h12v12H3Z', 'm15 10 6-3v10l-6-3']],
    ['Ads on Stories', 'Story creator programme.', 'image-0-1', ['M3 3h18v18H3Z', 'm3 16 5-5 5 5 4-4 4 4', 'M7 7h.01']],
    ['Ads on Demand', 'Home photos, text posts and long videos.', 'play', ['M8 5v14l11-7Z']],
  ]) {
    const programme = document.createElement('article');
    programme.className = 'professional-programme';
    const graphic = document.createElement('span');
    graphic.className = 'professional-programme-icon';
    graphic.append(icon(paths, '', glyph));
    const text = document.createElement('div');
    const name = document.createElement('h4'); name.textContent = title;
    const note = document.createElement('p'); note.textContent = description;
    const state = document.createElement('span'); state.className = 'professional-programme-state';
    state.append(icon(['M7 10V7a5 5 0 0 1 10 0v3', 'M5 10h14v11H5Z'], '', 'lock-keyhole'), document.createTextNode('Not available yet'));
    text.append(name, note, state);
    const soon = document.createElement('span'); soon.className = 'professional-coming-soon-pill'; soon.textContent = 'Coming soon';
    programme.append(graphic, text, soon);
    programmes.append(programme);
  }
  monetisation.append(moneyIcon, moneyTitle, moneyCopy, programmes);

  for (const tab of [insightsTab, moneyTab]) {
    tab.addEventListener('click', () => {
      const target = tab.dataset.dashboardTab;
      for (const candidate of tabs.querySelectorAll('[data-dashboard-tab]')) {
        const active = candidate.dataset.dashboardTab === target;
        candidate.classList.toggle('active', active);
        candidate.setAttribute('aria-selected', String(active));
      }
      surface.querySelectorAll('[data-dashboard-panel]').forEach((panel) => {
        panel.hidden = panel.dataset.dashboardPanel !== target;
      });
    });
  }

  const loading = document.createElement('section');
  loading.className = 'professional-dashboard-loading';
  loading.hidden = true;
  loading.append(createLoadingSkeleton({ label: 'Loading dashboard…', heading: true, rows: 2 }));
  surface.append(header, loading, insights, monetisation);
  profileSurface.parentNode.insertBefore(surface, profileSurface.nextSibling);
  return surface;
}

function openDashboardAnalytics(){
 const panel=byId('professional-analytics-panel');if(!panel||!dashboardOpen||!lastSeries.length)return;
 const dialog=document.createElement('dialog');dialog.className='sauti-glass professional-analytics-dialog';dialog.setAttribute('aria-label','Analytics');
 const home=panel.parentNode,next=panel.nextSibling;const close=button('Close','professional-analytics-close');close.onclick=()=>dialog.close();dialog.append(panel,close);panel.hidden=false;document.body.append(dialog);dialog.addEventListener('close',()=>{panel.hidden=true;home.insertBefore(panel,next?.parentNode===home?next:null);dialog.remove();},{once:true});dialog.showModal();
}

function aggregate(rows, startIndex, endIndex) {
  const totals = { content_views: 0, engagements: 0, follows_gained: 0, follows_lost: 0, profile_views: 0, net_follows: 0 };
  for (let index = startIndex; index < endIndex; index += 1) {
    const row = rows[index];
    if (!row) continue;
    totals.content_views += number(row.content_views);
    totals.engagements += number(row.engagements);
    totals.follows_gained += number(row.follows_gained);
    totals.follows_lost += number(row.follows_lost);
    totals.profile_views += number(row.profile_views);
  }
  totals.net_follows = totals.follows_gained - totals.follows_lost;
  return totals;
}

function trend(current, previous) {
  if (previous === 0) return current === 0 ? { text: '0%', direction: 'neutral' } : { text: 'New', direction: current > 0 ? 'up' : 'down' };
  const percentage = Math.round(((current - previous) / Math.abs(previous)) * 100);
  return {
    text: `${percentage > 0 ? '+' : ''}${percentage}%`,
    direction: percentage > 0 ? 'up' : percentage < 0 ? 'down' : 'neutral',
  };
}

function fillSeries(rows) {
  const byDate = new Map((rows || []).map((row) => [String(row.metric_date), row]));
  const result = [];
  const totalDays = activeWindow * 2;
  for (let offset = totalDays - 1; offset >= 0; offset -= 1) {
    const date = dayStart(offset);
    const row = byDate.get(date) || {};
    result.push({
      metric_date: date,
      content_views: number(row.content_views),
      engagements: number(row.engagements),
      profile_views: number(row.profile_views),
      follows_gained: number(row.follows_gained),
      follows_lost: number(row.follows_lost),
      net_follows: number(row.follows_gained) - number(row.follows_lost),
    });
  }
  return result;
}

function updateMetricCards(series) {
  const split = activeWindow;
  const previous = aggregate(series, 0, split);
  const current = aggregate(series, split, split * 2);
  for (const key of ['content_views', 'engagements', 'net_follows', 'profile_views']) {
    const value = document.querySelector(`[data-metric-value="${key}"]`);
    const delta = document.querySelector(`[data-metric-delta="${key}"]`);
    if (value) value.textContent = key === 'net_follows' ? signedCompact(current[key]) : compact(current[key]);
    if (delta) {
      const change = trend(current[key], previous[key]);
      delta.textContent = change.text;
      delta.dataset.direction = change.direction;
    }
  }
}

function chartValues(series) {
  return series.slice(activeWindow).map((row) => ({ date: row.metric_date, value: Number(row[activeMetric]) || 0 }));
}

function metricLabel(key) {
  return ({ content_views: 'Views', engagements: 'Engagement', net_follows: 'Net follows', profile_views: 'Profile visits' })[key] || 'Views';
}

function renderChart(series) {
  const container = byId('professional-dashboard-chart');
  const title = byId('professional-chart-title');
  if (!container) return;
  if (title) title.textContent = metricLabel(activeMetric);
  container.replaceChildren();

  const values = chartValues(series);
  const width = 900;
  const height = 260;
  const pad = { left: 52, right: 18, top: 20, bottom: 38 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const minValue = Math.min(0, ...values.map((item) => item.value));
  const maxValue = Math.max(1, ...values.map((item) => item.value));
  const span = Math.max(1, maxValue - minValue);

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', activeWindow === 1 ? `${metricLabel(activeMetric)} today` : `${metricLabel(activeMetric)} over the last ${activeWindow} days`);

  for (let index = 0; index <= 4; index += 1) {
    const y = pad.top + (innerH * index / 4);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', String(pad.left));
    line.setAttribute('x2', String(width - pad.right));
    line.setAttribute('y1', String(y));
    line.setAttribute('y2', String(y));
    line.setAttribute('class', 'professional-chart-grid-line');
    svg.append(line);

    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', String(pad.left - 10));
    text.setAttribute('y', String(y + 4));
    text.setAttribute('text-anchor', 'end');
    text.setAttribute('class', 'professional-chart-axis-label');
    const axis = Math.round(maxValue - (span * index / 4));
    text.textContent = axis < 0 ? `−${compact(axis)}` : compact(axis);
    svg.append(text);
  }

  const points = values.map((item, index) => {
    const x = pad.left + (values.length <= 1 ? 0 : innerW * index / (values.length - 1));
    const y = pad.top + innerH - (innerH * (item.value - minValue) / span);
    return { ...item, x, y };
  });

  if (points.length) {
    const zeroY = pad.top + innerH - (innerH * (0 - minValue) / span);
    const area = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    area.setAttribute('d', [`M ${points[0].x} ${zeroY}`, ...points.map((point) => `L ${point.x} ${point.y}`), `L ${points.at(-1).x} ${zeroY}`, 'Z'].join(' '));
    area.setAttribute('class', 'professional-chart-area');
    svg.append(area);

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' '));
    path.setAttribute('class', 'professional-chart-line');
    svg.append(path);
  }

  const readout=document.createElement('output');readout.className='professional-chart-readout';readout.setAttribute('aria-live','polite');readout.textContent='Select a point to see its totals.';
  for(const point of points){
    const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');dot.setAttribute('cx',String(point.x));dot.setAttribute('cy',String(point.y));dot.setAttribute('r','7');dot.setAttribute('class','professional-chart-point');dot.setAttribute('tabindex','0');dot.setAttribute('role','button');dot.setAttribute('aria-label',`${point.date}: ${point.value} ${metricLabel(activeMetric)}`);
    const select=()=>{readout.textContent=`${point.date} · ${metricLabel(activeMetric)}: ${point.value.toLocaleString()}`;};dot.addEventListener('click',select);dot.addEventListener('focus',select);dot.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();select();}});svg.append(dot);
  }
  container.append(readout);
  const labelCount = Math.min(6, values.length);
  for (let index = 0; index < labelCount; index += 1) {
    const sourceIndex = labelCount === 1 ? 0 : Math.round(index * (values.length - 1) / (labelCount - 1));
    const item = points[sourceIndex];
    if (!item) continue;
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', String(item.x));
    text.setAttribute('y', String(height - 12));
    text.setAttribute('text-anchor', sourceIndex === 0 ? 'start' : sourceIndex === values.length - 1 ? 'end' : 'middle');
    text.setAttribute('class', 'professional-chart-axis-label');
    text.textContent = formatShortDate(item.date);
    svg.append(text);
  }

  container.append(svg);
}

function stat(label, value) {
  const node = document.createElement('span');
  const strong = document.createElement('b');
  strong.textContent = typeof value==='string'?value:compact(value);
  const caption=document.createElement('small');caption.className='professional-content-stat-label';caption.textContent=label;node.append(caption,strong);
  return node;
}

function clearDashboardPreviews() {
  dashboardPreviewRequests.forEach((controller) => controller.abort());
  dashboardPreviewRequests.clear();
  dashboardPreviewUrls.forEach((url) => URL.revokeObjectURL(url));
  dashboardPreviewUrls.clear();
}

async function hydrateDashboardPreview(media, host, userId) {
  if (!media?.id || !userId) return;
  const image = document.createElement('img');
  image.alt = media.alt_text || ''; image.loading = 'lazy'; image.decoding = 'async';
  const active = () => dashboardOpen && dashboardOwnerId === userId
    && String(getCurrentMemberId() || '') === userId && host.isConnected;
  const cached = dashboardPreviewUrls.get(media.id);
  if (cached && active()) { image.src = cached; host.replaceChildren(image); return; }
  const controller = new AbortController();
  dashboardPreviewRequests.add(controller);
  const timeout = window.setTimeout(() => controller.abort(), 10000);
  try {
    const { data } = await analyticsClient.auth.getSession();
    const token = data?.session?.access_token;
    if (!token || !active()) return;
    const suffix = media.media_kind === 'video' ? '?poster=1' : '?w=320';
    const response = await fetch(`/api/sauti-media/${encodeURIComponent(media.id)}${suffix}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
    });
    if (!response.ok) return;
    const blob = await response.blob();
    if (!active() || controller.signal.aborted) return;
    const url = URL.createObjectURL(blob);
    const previous = dashboardPreviewUrls.get(media.id);
    if (previous) URL.revokeObjectURL(previous);
    dashboardPreviewUrls.set(media.id, url);
    image.src = url; host.replaceChildren(image);
    if (media.media_kind === 'video') host.append(icon(['M8 5v14l11-7Z'], 'professional-preview-video', 'play'));
  } catch { /* Keep the real caption visible when a protected thumbnail is unavailable. */ }
  finally { window.clearTimeout(timeout); dashboardPreviewRequests.delete(controller); }
}

function renderTopPosts(posts) {
  const list = byId('professional-top-content-list');
  if (!list) return;
  dashboardPreviewRequests.forEach((controller) => controller.abort());
  dashboardPreviewRequests.clear();
  list.replaceChildren();
  if (!posts.length) {
    const empty = document.createElement('p');
    empty.className = 'professional-dashboard-empty';
    empty.textContent = 'Publish posts to start seeing content performance here.';
    list.append(empty);
    return;
  }

  for (const post of posts) {
    const card = document.createElement('article');
    card.className = 'professional-top-post';
    const content = document.createElement('a');
    content.className = 'professional-content-preview';
    content.href = `/post/${encodeURIComponent(post.id)}?view=post`;
    content.setAttribute('aria-label', 'Open this post');
    const preview = document.createElement('div');
    preview.className = 'professional-top-post-preview';
    const plainText = postTextPlainText(post.body).trim();
    preview.textContent = plainText.slice(0, 180) || (post.media?.media_kind === 'video' ? 'Video post' : 'Photo post');
    const text = document.createElement('div');
    text.className = 'professional-top-post-caption';
    const body = document.createElement('strong');
    body.textContent = postTextPlainText(post.body).trim().slice(0, 110) || 'Media post';
    const date = document.createElement('span');
    date.textContent = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(post.created_at));
    text.append(body, date);
    content.append(preview, text);

    const stats = document.createElement('div');
    stats.className = 'professional-top-post-stats';
    stats.append(stat('Views',post.views),stat('Engagement',post.engagement),stat('Likes \u00b7 Comments',`${number(post.like_count)} \u00b7 ${number(post.comment_count)}`));
    card.append(content, stats);
    list.append(card);
    if (post.media) void hydrateDashboardPreview(post.media, preview, dashboardOwnerId);
  }
}

function setStatus(message, error = false) {
  const node = byId('professional-dashboard-status');
  if (!node) return;
  node.textContent = message || '';
  node.hidden = !message;
  node.dataset.error = error ? 'true' : 'false';
}

async function loadTopPosts(userId) {
  const { data: posts, error } = await analyticsClient
    .from('social_posts')
    .select('id,body,created_at,like_count,comment_count,repost_count')
    .eq('author_id', userId)
    .is('parent_post_id', null)
    .is('circle_id', null)
    .eq('post_status', 'published')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error || !posts?.length) return [];

  const ids = posts.map((post) => post.id);
  const [{ data: metrics }, { data: mediaRows }] = await Promise.all([
    analyticsClient.from('social_post_metrics').select('post_id,view_count').in('post_id', ids),
    analyticsClient.from('social_post_media').select('id,post_id,media_kind,alt_text,position')
      .in('post_id', ids).eq('upload_status', 'attached').order('position', { ascending: true }),
  ]);
  const firstMedia = new Map();
  (mediaRows || []).forEach((media) => { if (!firstMedia.has(media.post_id)) firstMedia.set(media.post_id, media); });
  const views = new Map((metrics || []).map((row) => [String(row.post_id), number(row.view_count)]));

  return posts.map((post) => {
    const engagement = number(post.like_count) + number(post.comment_count) + number(post.repost_count);
    const viewCount = views.get(String(post.id)) || 0;
    return { ...post, media: firstMedia.get(post.id) || null, views: viewCount, engagement, score: viewCount + engagement };
  }).sort((a, b) => b.score - a.score || new Date(b.created_at) - new Date(a.created_at)).slice(0, 5);
}

async function refreshDashboard() {
  if (!dashboardOpen || !analyticsClient) return;
  const requestId = ++dashboardRequest;
  const surface = byId(DASHBOARD_ID);
  const loading = surface?.querySelector('.professional-dashboard-loading');
  const firstLoad = lastSeries.length === 0;
  if (firstLoad && surface && loading) {
    surface.dataset.loading = 'true';
    loading.hidden = false;
  }
  const userId = String(getCurrentMemberId() || '').trim();
  if (!userId) {
    setStatus('Your session could not be verified. Sign in again to view analytics.', true);
    if (surface && loading) { delete surface.dataset.loading; loading.hidden = true; }
    return;
  }
  if (dashboardOwnerId !== userId) {
    clearDashboardPreviews(); lastSeries = []; dashboardOwnerId = userId;
    updateActivityRings();
    byId('professional-top-content-list')?.replaceChildren();
  }
  const ownsRequest = () => requestId === dashboardRequest && dashboardOpen
    && dashboardOwnerId === userId && String(getCurrentMemberId() || '') === userId;
  setStatus('');

  const weekStart = dayStart(6);
  const start = dayStart(Math.max(activeWindow * 2 - 1, 6));
  const [{ data, error }, { count }, { data: stories }] = await Promise.all([
    analyticsClient.from(ANALYTICS_TABLE)
      .select('metric_date,profile_views,content_views,engagements,follows_gained,follows_lost,updated_at')
      .eq('user_id', userId).gte('metric_date', start).order('metric_date', { ascending: true }),
    analyticsClient.from('social_posts').select('id', { count: 'exact', head: true })
      .eq('author_id', userId).is('parent_post_id', null).is('circle_id', null)
      .eq('post_status', 'published').is('deleted_at', null).gte('created_at', `${weekStart}T00:00:00Z`),
    analyticsClient.rpc('stories_quota'),
  ]);

  if (!ownsRequest()) return;
  updateActivityRings({
    posts: count,
    stories: stories ? number(stories.images_used) + number(stories.videos_used) : null,
    reception: data?.reduce((total, row) => row.metric_date >= weekStart ? total + number(row.engagements) : total, 0),
  });
  if (error) {
    setStatus('Analytics could not be loaded right now. Your statistics have not been replaced with estimates.', true);
    if (surface && loading) { delete surface.dataset.loading; loading.hidden = true; }
    return;
  }

  lastSeries = fillSeries(data || []);
  updateMetricCards(lastSeries);
  renderChart(lastSeries);
  const posts = await loadTopPosts(userId);
  if (!ownsRequest()) return;
  const mediaIds = new Set(posts.map((post) => post.media?.id).filter(Boolean));
  for (const [id, url] of dashboardPreviewUrls) {
    if (!mediaIds.has(id)) { URL.revokeObjectURL(url); dashboardPreviewUrls.delete(id); }
  }
  renderTopPosts(posts);
  const updated = byId('professional-dashboard-updated');
  if (updated) updated.textContent = `Live · updated ${new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())}`;
  if (surface && loading) { delete surface.dataset.loading; loading.hidden = true; }
  subscribeRealtime(userId);
}

function scheduleRefresh(delay = 250) {
  window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => void refreshDashboard(), delay);
}

function subscribeRealtime(userId) {
  if (!dashboardOpen || !userId || !analyticsClient) return;
  if (realtimeChannel && realtimeUserId === userId) return;
  if (realtimeChannel) analyticsClient.removeChannel(realtimeChannel);
  realtimeUserId = userId;

  realtimeChannel = analyticsClient
    .channel(`creator-dashboard:${userId}`)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: ANALYTICS_TABLE,
      filter: `user_id=eq.${userId}`,
    }, () => scheduleRefresh(120))
    .subscribe();
}

function startPolling() {
  window.clearInterval(pollTimer);
  pollTimer = window.setInterval(() => {
    if (dashboardOpen && document.visibilityState === 'visible') void refreshDashboard();
  }, POLL_MS);
}

function stopLiveUpdates() {
  dashboardRequest += 1;
  clearDashboardPreviews();
  window.clearInterval(pollTimer);
  pollTimer = 0;
  window.clearTimeout(refreshTimer);
  refreshTimer = 0;
  realtimeUserId = '';
  if (realtimeChannel && analyticsClient) {
    analyticsClient.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
}

async function openDashboard() {
  if (!profileIsOwner()) return;
  const surface = createDashboardSurface();
  const profile = byId('profile-surface');
  if (!surface || !profile) return;
  if (dashboardOwnerId !== String(getCurrentMemberId() || '')) {
    clearDashboardPreviews(); lastSeries = [];
    document.querySelectorAll('[data-metric-value], [data-metric-delta]').forEach((node) => { node.textContent = '—'; });
    byId('professional-top-content-list')?.replaceChildren();
    byId('professional-dashboard-chart')?.replaceChildren();
  }

  dashboardOpen = true;
  profile.hidden = true;
  surface.hidden = false;
  const title = byId('view-title');
  if (title) title.hidden = true;
  window.scrollTo({ top: 0, behavior: 'auto' });
  startPolling();
  await refreshDashboard();
}

function closeDashboard() {
  const surface = byId(DASHBOARD_ID);
  const profile = byId('profile-surface');
  dashboardOpen = false;
  stopLiveUpdates();
  if (surface) surface.hidden = true;
  if (profile) profile.hidden = false;
  const title = byId('view-title');
  if (title) {
    title.hidden = false;
    title.textContent = 'Profile';
  }
  syncOwnerActions();
}

function observeProfile() {
  const surface = byId('profile-surface');
  const edit = byId('profile-edit-button');
  const username = byId('profile-username');
  const card = byId('profile-card');
  if (!surface || !edit || !card) return;

  const sync = () => {
    if (dashboardOpen) return;
    syncOwnerActions();
    void recordProfileViewIfNeeded();
  };

  new MutationObserver(sync).observe(surface, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(sync).observe(edit, { attributes: true, attributeFilter: ['hidden'] });
  if (username) new MutationObserver(sync).observe(username, { childList: true, subtree: true, characterData: true });
  new MutationObserver(sync).observe(card.parentNode, { childList: true });
  sync();
}

function installNavigationGuard() {
  document.addEventListener('click', (event) => {
    const nav = event.target.closest?.('[data-member-view]');
    if (!nav || !dashboardOpen) return;
    dashboardOpen = false;
    stopLiveUpdates();
    const surface = byId(DASHBOARD_ID);
    if (surface) surface.hidden = true;
    const title = byId('view-title');
    if (title) title.hidden = false;
  }, true);
}

export function installProfessionalDashboard(options = {}) {
  if (installed || typeof document === 'undefined' || !options.supabase) return;
  installed = true;
  analyticsClient = options.supabase;
  getCurrentMemberId = typeof options.getCurrentMemberId === 'function' ? options.getCurrentMemberId : () => '';
  ensureStylesheet();

  const start = () => {
    ensureOwnerActions();
    createDashboardSurface();
    observeProfile();
    installNavigationGuard();
    window.addEventListener('sautilink:member-account',()=>{const owner=String(getCurrentMemberId()||'');if(dashboardOwnerId&&dashboardOwnerId!==owner){dashboardRequest++;dashboardOpen=false;stopLiveUpdates();clearDashboardPreviews();lastSeries=[];dashboardOwnerId='';byId(DASHBOARD_ID)?.querySelector('#professional-top-content-list')?.replaceChildren();const surface=byId(DASHBOARD_ID);if(surface)surface.hidden=true;for(const dialog of document.querySelectorAll('.professional-analytics-dialog[open]'))dialog.close();}});
    document.addEventListener('visibilitychange', () => {
      if (dashboardOpen && document.visibilityState === 'visible') scheduleRefresh(80);
    });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else queueMicrotask(start);
}
