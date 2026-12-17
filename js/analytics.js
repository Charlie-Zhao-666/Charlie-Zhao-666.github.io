// Anonymous visible-page analytics. Visibility is an estimate of exposure, not attention.
// No keyboard, pointer, screen, canvas or browser fingerprint information is read.
const instances = new WeakMap();
const visitorKey = 'site.analytics.visitorId';
const preferenceKey = 'site.analytics.optout';
const navigationKey = 'site.analytics.nextNavigation';
const visitStateKey = 'siteAnalyticsVisit';
const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
const noop = Object.freeze({stop() {}, refresh() {}});

function uuid(crypto) {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function referrerOrigin(referrer) {
  try {
    const url = new URL(referrer);
    return /^https?:$/.test(url.protocol) ? url.origin : '';
  } catch {return '';}
}

function navigationURL(value, base) {
  const url = new URL(value, base);
  // The asset host may remove index.html / .html; local static servers may keep it.
  if (url.pathname === '/index.html') url.pathname = '/';
  if (url.pathname === '/nbody-lab' || url.pathname === '/nbody-lab/index.html') url.pathname = '/nbody-lab/';
  if (url.pathname === '/nbody-lab/preview.html') url.pathname = '/nbody-lab/preview';
  return url.href; // Origin, query and fragment remain part of the comparison.
}

// Labels use canonical English so changing display language does not split a view.
// Read only application modes, chapter index and the visible orbit heading.
export function getAnalyticsPage({mode, chapterIndex = 0, chapters = [], orbitName = '', orbits = []} = {}) {
  if (mode === 'simulation') return {key: 'home/simulation', label: 'Home · gravity simulation'};
  if (mode === 'journey') {
    const index = Math.max(0, Math.min(chapters.length - 1, Number.isInteger(chapterIndex) ? chapterIndex : 0));
    const title = (chapters[index]?.title?.[0] || `Chapter ${index + 1}`).replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    return {key: `journey/chapter-${index}`, label: `Journey · ${title}`};
  }
  if (mode === 'lab') {
    const name = String(orbitName).trim();
    const orbit = orbits.find(item => item.name === name);
    if (orbit && /^[a-zA-Z0-9_-]{1,109}$/.test(orbit.id)) return {key: `lab/n-body/${orbit.id}`, label: `N-body laboratory · ${orbit.name}`};
    // Random seeds are unnecessary for page analytics; aggregate by body count.
    const random = /^(?:Random system|随机系统)\s*·\s*([2-6])\s*·\s*\d+$/.exec(name);
    if (random) return {key: `lab/n-body/random-${random[1]}`, label: `N-body laboratory · random ${random[1]}-body system`};
    return {key: 'lab/n-body', label: 'N-body laboratory'};
  }
  if (mode === 'sph') return {key: 'lab/sph', label: 'Superbubble laboratory'};
  if (mode === 'white-dwarf') return {key: 'lab/white-dwarf', label: 'White-dwarf laboratory'};
  // The photograph-to-simulation camera transition belongs to the introduction.
  return {key: 'home/photo', label: 'Home · photograph & introduction'};
}

/**
 * getPage returns {key, label} from the application's explicit current view.
 * Repeated initialization in one window returns the existing instance.
 * Preference UI writes site.analytics.optout ('1' disables), then dispatches:
 * window.dispatchEvent(new CustomEvent('site-analytics-preference', {
 *   detail: {optOut: true} // false enables; works even if storage is blocked
 * }));
 * Cross-tab localStorage changes are handled through the storage event.
 * stop() disposes listeners and timers; a subsequent init can start afresh.
 */
export function initAnalytics({getPage, window: win = globalThis.window} = {}) {
  try {
    if (!win || typeof getPage !== 'function') return noop;
    if (instances.has(win)) return instances.get(win);
    const hostname = win.location.hostname.toLowerCase();
    if (!/^https?:$/.test(win.location.protocol) || hostname === 'localhost' || hostname.endsWith('.localhost') || /^127\./.test(hostname) || hostname === '[::1]' || hostname === '::1') return noop;
    const endpoint=hostname==='charlie-zhao-666.github.io'?'https://siheng-zhao-orbits.zsh13718187275.chatgpt.site/api/analytics/collect':new URL('/api/analytics/collect',win.location.href).href;
    return createTracker(win, getPage, endpoint);
  } catch {return noop;}
}

export function getTrafficSignals(win) {
  let development = false;
  try {
    const mode = new URL(win.location.href).searchParams.get('analytics');
    development = mode === 'development';
    if (mode === 'development') win.sessionStorage.setItem('site.analytics.development', '1');
    else if (mode === 'normal') win.sessionStorage.removeItem('site.analytics.development');
    else development = win.sessionStorage.getItem('site.analytics.development') === '1';
  } catch { /* Analytics stays optional when storage is blocked. */ }
  let webdriver = false; try { webdriver = win.navigator.webdriver === true; } catch {}
  return {development, webdriver};
}

function createTracker(win, getPage, endpoint) {
  const crossOrigin=new URL(endpoint).origin!==win.location.origin;
  const doc = win.document;
  const signals = getTrafficSignals(win);
  const referrer = referrerOrigin(doc.referrer);
  let visitorId, visitId, segment, since = null, timer = null, sequence = 0;
  let suspended = false, disposed = false, enabled = false, preferenceOverride;
  let pendingNavigation = null;
  const clock = () => win.performance.now();
  const visible = () => doc.visibilityState === 'visible';

  function optedOut() {
    if (typeof preferenceOverride === 'boolean') return preferenceOverride;
    try {return win.localStorage.getItem(preferenceKey) === '1';} catch {return false;}
  }

  function rememberVisit(value) {
    try {
      const state = win.history.state;
      if (state !== null && (typeof state !== 'object' || Array.isArray(state))) return;
      if (value && state?.[visitStateKey]?.visitorId === value.visitorId && state?.[visitStateKey]?.visitId === value.visitId) return;
      const next = {...state};
      if (value) next[visitStateKey] = value;
      else delete next[visitStateKey];
      win.history.replaceState(next, '');
    } catch {} // Analytics must not interfere with the website's history state.
  }

  function identify() {
    if (!visitorId) {
      try {
        const stored = win.localStorage.getItem(visitorKey);
        if (uuidPattern.test(stored || '')) visitorId = stored;
      } catch {}
      if (!visitorId) {
        visitorId = uuid(win.crypto);
        try {win.localStorage.setItem(visitorKey, visitorId);} catch {}
      }
    }
    if (!visitId) {
      // A one-use ticket only follows an explicit same-tab site navigation.
      // Reloads and independent entries keep the existing new-visit behavior.
      try {
        const raw = win.sessionStorage.getItem(navigationKey);
        win.sessionStorage.removeItem(navigationKey);
        const next = raw ? JSON.parse(raw) : null;
        const navigationType = win.performance.getEntriesByType('navigation')[0]?.type;
        const previous = win.history.state?.[visitStateKey];
        const age = Date.now() - next?.createdAt;
        if (navigationType === 'back_forward' && previous?.visitorId === visitorId && uuidPattern.test(previous.visitId || '')) visitId = previous.visitId;
        else if (next && navigationType === 'navigate' && age >= 0 && age <= 120000
          && navigationURL(next.destination, win.location.href) === navigationURL(win.location.href, win.location.href) && next.visitorId === visitorId
          && uuidPattern.test(next.visitId || '')) visitId = next.visitId;
      } catch {}
      if (!visitId) visitId = uuid(win.crypto);
    }
    rememberVisit({visitorId, visitId});
  }

  function readPage() {
    try {
      const page = getPage();
      if (!page || typeof page.key !== 'string' || !/^[a-zA-Z0-9/_-]{1,120}$/.test(page.key)) return null;
      const label = String(page.label || page.key).replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 160);
      return {key: page.key, label};
    } catch {return null;}
  }

  function account(now) {
    if (since !== null && segment) {
      segment.visibleMs = Math.min(86400000, segment.visibleMs + Math.max(0, now - since));
      since = now;
    }
  }

  function transmit(now) {
    if (!enabled || !segment) return;
    const visibleMs = Math.floor(segment.visibleMs);
    if (visibleMs === segment.sentMs) return;
    const body = JSON.stringify({visitorId, visitId, segmentId: segment.id, pageKey: segment.key, pageLabel: segment.label, visibleMs, sequence: ++sequence, referrer, signals});
    segment.sentMs = visibleMs;
    segment.lastReport = now;
    // text/plain avoids an unnecessary preflight. The server still validates Origin.
    try {
      if (!crossOrigin && win.navigator.sendBeacon(endpoint, new win.Blob([body], {type: 'text/plain;charset=UTF-8'}))) return;
    } catch {}
    try {
      Promise.resolve(win.fetch(endpoint, {method: 'POST', body, keepalive: true, credentials: crossOrigin ? 'omit' : 'same-origin', headers: {'Content-Type': 'text/plain;charset=UTF-8'}})).catch(() => {});
    } catch {}
  }

  function syncPage(now) {
    const page = readPage();
    if (!page || segment?.key === page.key) return;
    transmit(now);
    identify();
    segment = {...page, id: uuid(win.crypto), visibleMs: 0, sentMs: -1, lastReport: now};
    transmit(now);
  }

  function clearTimer() {
    if (timer !== null) win.clearInterval(timer);
    timer = null;
  }

  function sample() {
    if (!enabled || disposed || suspended || !visible()) return;
    try {
      const now = clock();
      account(now);
      syncPage(now);
      if (segment && since === null) since = now;
      if (segment && now - segment.lastReport >= 15000) transmit(now);
    } catch {disable();}
  }

  function resume() {
    if (!enabled || disposed || suspended || !visible()) return;
    const wasPaused = since === null;
    sample();
    // A hidden/BFCache wait does not advance the foreground heartbeat schedule.
    if (wasPaused && segment) segment.lastReport = clock();
    if (enabled && timer === null) timer = win.setInterval(sample, 250);
  }

  function pause() {
    clearTimer();
    if (!enabled) return;
    const now = clock();
    account(now);
    since = null;
    transmit(now);
  }

  function disable() {
    clearTimer();
    pendingNavigation = null;
    enabled = false;
    since = null;
    segment = null;
    try {win.sessionStorage.removeItem(navigationKey);} catch {}
    rememberVisit(null);
  }

  function applyPreference(event) {
    if (event?.type === 'storage') {
      if (event.key !== preferenceKey && event.key !== null) return;
      preferenceOverride = event.key === preferenceKey ? event.newValue === '1' : undefined;
    } else if (typeof event?.detail?.optOut === 'boolean') preferenceOverride = event.detail.optOut;
    else preferenceOverride = undefined;
    if (optedOut()) disable(); // Do not send a final event after opt-out.
    else if (!enabled) {
      enabled = true;
      // Consume the ticket now even if this document first opens in the background.
      // Visible time and network reports still start only when resume() can sample.
      try {identify(); resume();} catch {disable();}
    }
  }

  const onVisibility = () => {if (visible()) resume(); else pause();};
  const onPageHide = () => {
    if (pendingNavigation) {
      try {win.sessionStorage.setItem(navigationKey, JSON.stringify(pendingNavigation));} catch {}
      pendingNavigation = null;
    }
    pause();
    suspended = true;
  };
  const onNavigate = event => {
    if (!pendingNavigation) return;
    const pending = pendingNavigation;
    if (event.destination.url !== pending.destination) pendingNavigation = null;
    else event.signal.addEventListener('abort', () => {
      if (pendingNavigation === pending) pendingNavigation = null;
    }, {once: true});
  };
  const onPageShow = () => {suspended = false; resume();};
  const tracker = {
    refresh: sample,
    navigate(target) {
      let destination;
      try {destination = new URL(target, win.location.href);} catch {return false;}
      if (destination.origin !== win.location.origin) return false;
      try {win.sessionStorage.removeItem(navigationKey);} catch {}
      // Commit the handoff only when the source document actually leaves.
      pendingNavigation = enabled && visitorId && visitId
        ? {destination: destination.href, visitorId, visitId, createdAt: Date.now()} : null;
      try {win.location.assign(destination.href); return true;}
      catch {pendingNavigation = null; return false;}
    },
    stop() {
      if (disposed) return;
      disable(); disposed = true;
      doc.removeEventListener('visibilitychange', onVisibility);
      win.removeEventListener('pagehide', onPageHide);
      win.removeEventListener('pageshow', onPageShow);
      win.navigation?.removeEventListener('navigate', onNavigate);
      win.removeEventListener('site-analytics-preference', applyPreference);
      win.removeEventListener('storage', applyPreference);
      instances.delete(win);
    }
  };
  doc.addEventListener('visibilitychange', onVisibility);
  win.addEventListener('pagehide', onPageHide);
  win.addEventListener('pageshow', onPageShow);
  win.navigation?.addEventListener('navigate', onNavigate);
  win.addEventListener('site-analytics-preference', applyPreference);
  win.addEventListener('storage', applyPreference);
  instances.set(win, tracker);
  applyPreference();
  return tracker;
}
