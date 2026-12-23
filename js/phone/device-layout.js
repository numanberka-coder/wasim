import { state } from '../state.js';

// Web rail is scene context, not a second conversation editor. It is rebuilt
// only when titles or selection change, and never changes project data.
export function syncDeviceLayout(phone) {
  if (!phone) return;
  const previous = phone.querySelector(':scope > .device-web-rail');
  if (phone.dataset.deviceProfile !== 'web') {
    previous?.remove();
    return;
  }
  const conversations = state.get('conversations');
  const activeId = conversations?.activeId;
  const group = state.get('group') || {};
  const items = conversations?.items?.length
    ? conversations.items.map(item => ({
        title: String((item.id === activeId ? group.title : item.title) || 'Sohbet'),
        active: item.id === activeId,
      }))
    : [{ title: String(group.title || 'Sohbet'), active: true }];
  const signature = JSON.stringify(items);
  if (previous?.dataset.signature === signature) return;

  const rail = document.createElement('aside');
  rail.className = 'device-web-rail';
  rail.dataset.signature = signature;
  rail.setAttribute('aria-label', 'Sohbetler');
  const heading = document.createElement('strong');
  heading.className = 'device-web-heading';
  heading.textContent = 'Sohbetler';
  const list = document.createElement('ul');
  list.className = 'device-web-list';
  for (const { title, active } of items) {
    const row = document.createElement('li');
    if (active) row.setAttribute('aria-current', 'true');
    const avatar = document.createElement('span');
    avatar.className = 'device-web-initial';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = [...title.trim()][0]?.toLocaleUpperCase('tr-TR') || '?';
    const label = document.createElement('span');
    label.className = 'device-web-label';
    label.textContent = title;
    label.title = title;
    row.append(avatar, label);
    list.append(row);
  }
  rail.append(heading, list);
  if (previous) previous.replaceWith(rail);
  else phone.append(rail);
}

/** Copy immutable rail content along with the status bar and chat chrome. */
export function cloneDeviceRail(source, target) {
  if (source.dataset.deviceProfile !== 'web' || target.dataset.deviceProfile !== 'web') return;
  const rail = source.querySelector(':scope > .device-web-rail');
  if (rail) target.append(rail.cloneNode(true));
}
