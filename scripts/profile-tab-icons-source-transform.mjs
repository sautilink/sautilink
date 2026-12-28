const PROFILE_ACTIVITY_SOURCE = /(?:^|\/)profile-activity\.js$/;

const TAB_ICON_MAP = `const PROFILE_ACTIVITY_TAB_ICONS = Object.freeze({
  posts: memberIcon('file-0-1').outerHTML.replace('<svg', '<svg data-profile-activity-tab-icon="posts"'),
  reposts: memberIcon('repost').outerHTML.replace('<svg', '<svg data-profile-activity-tab-icon="reposts"'),
  replies: memberIcon('comments').outerHTML.replace('<svg', '<svg data-profile-activity-tab-icon="replies"'),
  likes: memberIcon('like').outerHTML.replace('<svg', '<svg data-profile-activity-tab-icon="likes"'),
  saves: memberIcon('save').outerHTML.replace('<svg', '<svg data-profile-activity-tab-icon="saves"'),
  hashtags: memberIcon('lucide:hash').outerHTML.replace('<svg', '<svg data-profile-activity-tab-icon="hashtags"'),
});
const PROFILE_ACTIVITY_PRIVACY_ICON = memberIcon('shield-check').outerHTML.replace('<svg', '<svg data-profile-activity-privacy-icon="true"');
function profileActivityTabLabel(tab) {
  return tab === 'replies' ? 'Replies' : PROFILE_ACTIVITY_LABELS[tab];
}`;

export function transformProfileTabIconsSource(filePath, source) {
  const normalized = String(filePath || '').replaceAll('\\', '/');
  if (!PROFILE_ACTIVITY_SOURCE.test(normalized)) return source;
  if (source.includes('data-profile-activity-tab-icon="posts"')) return source;

  const badgesMarker = 'const PROFILE_ACTIVITY_LABELS = Object.freeze({';
  const tabRenderMarker = '${PROFILE_ACTIVITY_LABELS[tab]}</button>';
  const tabAttributesMarker = 'data-profile-activity-tab="${tab}" aria-selected="${tab === \'posts\'}">';
  const privacyRenderMarker = 'aria-expanded="false">Activity privacy</button>';

  if (!source.includes(badgesMarker)) {
    throw new Error('Profile tab icon transform could not find the label-map insertion point.');
  }
  if (!source.includes(tabRenderMarker)) {
    throw new Error('Profile tab icon transform could not find the profile activity tab renderer.');
  }
  if (!source.includes(tabAttributesMarker)) {
    throw new Error('Profile tab icon transform could not find the existing accessible tab attributes.');
  }
  if (!source.includes(privacyRenderMarker)) {
    throw new Error('Profile tab icon transform could not find the Activity privacy renderer.');
  }

  return source
    .replace(badgesMarker, `${TAB_ICON_MAP.replaceAll('</svg>&nbsp;', '</svg>')}\n\n${badgesMarker}`)
    .replace(tabAttributesMarker, 'data-profile-activity-tab="${tab}" aria-selected="${tab === \'posts\'}" aria-label="${profileActivityTabLabel(tab)}" title="${profileActivityTabLabel(tab)}">')
    .replace(tabRenderMarker, '${PROFILE_ACTIVITY_TAB_ICONS[tab] || \'\'}<span class="profile-activity-tab-label">${profileActivityTabLabel(tab)}</span></button>')
    .replace(privacyRenderMarker, 'aria-expanded="false" aria-label="Activity privacy">${PROFILE_ACTIVITY_PRIVACY_ICON}<span class="sr-only">Activity privacy</span></button>');
}
