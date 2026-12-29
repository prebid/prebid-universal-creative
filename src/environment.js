/***************************************
 * Detect Environment Helper Functions
 ***************************************/

/**
 * Functions to detect below environments:
 *  Amp: google Accelerate Mobile Pages ampproject.org
 *  SafeFrame: SafeFrame
 *  CrossDomain: An iframe that can't get to the top window
 *  Mobile App: function to detect mobile app environment
 */

/**
 * @param {String} uuid key value from auction, contains the cache id of the winning bid stored in prebid cache
 * @returns true if there is an AMP context object
 */
export function isAmp(uuid, win) {
  // TODO Use amp context once it is available in cross domain
  // https://github.com/ampproject/amphtml/issues/6829
  return typeof uuid === 'string' && uuid !== "" && isCrossDomain(win);
}

/**
 * @returns true if the environment is a SafeFrame.
 */
export function isSafeFrame(win) {
  return !!(win.$sf && win.$sf.ext);
}

/**
  * Return true if we are in an iframe and can't access the top window.
  * @returns true if the environment is a Cross Domain
  */
export function isCrossDomain(win) {
  return win.top !== win && !canInspectWindow(win);
}

/**
 * Returns true if win's properties can be accessed and win is defined.
 * This functioned is used to determine if a window is cross-domained
 * from the perspective of the current window.
 * @param {!Window} win
 * @return {boolean}
 */
export function canInspectWindow(win) {
  try {
    // force an exception in x-domain environments. #1509
    win.top.location.toString();
    return true;
  } catch (e) {
    return false;
  }
}

// An ancestor can be cross-origin, or a registered property can have a throwing getter.
function readGlobal(win, name) {
  try {
    return win[name];
  } catch (e) {
    return undefined;
  }
}

/**
 * Find a directly accessible banner renderer. Prebid.js registers its global
 * names in _pbjsGlobals, but only the bid owner should receive renderAd.
 * Return undefined to use the existing messaging path.
 */
export function findPrebid(win, adId) {
  const instances = [];
  let configured;
  for (let frame = win.parent; frame; frame = frame.parent) {
    const names = readGlobal(frame, '_pbjsGlobals');
    const add = (name) => {
      if (typeof name !== 'string') return;
      const api = readGlobal(frame, name);
      if (api && typeof readGlobal(api, 'renderAd') === 'function') {
        if (!configured && name === '$$PREBID_GLOBAL$$') configured = api;
        if (instances.indexOf(api) === -1) instances.push(api);
      }
    };
    add('$$PREBID_GLOBAL$$');
    if (Array.isArray(names)) names.forEach(add);
    if (frame === win.top || frame === frame.parent) break;
  }

  // Keep the common single-instance path free of extra bid lookups.
  if (configured && instances.length === 1) return configured;

  let owner;
  for (let i = 0; i < instances.length; i++) {
    const api = instances[i];
    let bid;
    try {
      // Prebid.js 11.6+. Omit markAsUsed so only renderAd records the win.
      if (typeof api.getBidResponseByAdId === 'function') bid = api.getBidResponseByAdId(adId);
    } catch (e) {
      continue;
    }
    if (bid && bid.adId === adId) {
      if (owner) throw new Error('Multiple Prebid instances own ad ' + adId);
      owner = api;
    }
  }
  if (owner) return owner;
  // Older builds have no lookup API. Preserve their configured global.
  if (configured && typeof readGlobal(configured, 'getBidResponseByAdId') !== 'function') return configured;
}

/**
 * @param {String} env key value from auction, indicates the environment where tag is served
 * @returns true if env exists and is equal to the string 'mobile-app'
 */
export function isMobileApp(env) {
  return env && env === 'mobile-app';
}
