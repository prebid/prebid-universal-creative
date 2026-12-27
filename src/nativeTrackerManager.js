/*
 * Script to handle firing impression and click trackers from native teamplates
 */
import { loadScript, triggerPixel, transformAuctionTargetingData } from './utils';
import { newNativeAssetManager } from './nativeAssetManager';
import {prebidMessenger} from './messaging.js';
import { makeIframe } from './domHelper';

const AD_ANCHOR_CLASS_NAME = 'pb-click';
const AD_DATA_ADID_ATTRIBUTE = 'pbAdId';
// https://mimesniff.spec.whatwg.org/#javascript-mime-type
const JS_MIME_TYPE = /^((application|text)\/(x-)?(java|ecma)script|text\/(javascript1\.[0-5]|jscript|livescript))$/i;

export function newNativeTrackerManager(win) {
  let sendMessage;

  function findAdElements(className) {
    let adElements = win.document.getElementsByClassName(className);
    return adElements || [];
  }

  function readAdIdFromElement(adElements) {
    let adId = (adElements.length > 0) &&
      adElements[0].attributes &&
      adElements[0].attributes[AD_DATA_ADID_ATTRIBUTE] &&
      adElements[0].attributes[AD_DATA_ADID_ATTRIBUTE].value;
    return adId || '';
  }

  function readAdIdFromSingleElement(adElement) {
    let adId =  adElement.attributes &&
      adElement.attributes[AD_DATA_ADID_ATTRIBUTE] &&
      adElement.attributes[AD_DATA_ADID_ATTRIBUTE].value;
    return adId || '';
  }

  function loadClickTrackers(event, adId) {
    fireTracker(adId, 'click');
  }

  function loadImpTrackers(adElements) {
      for(var i = 0; i < adElements.length; i++){
          let adId = readAdIdFromSingleElement(adElements[i]);
          fireTracker(adId, 'impression');
      }
  }

  function attachClickListeners(adElements, listener = loadClickTrackers) {
    adElements = adElements || findAdElements(AD_ANCHOR_CLASS_NAME);

    for (let i = 0; i < adElements.length; i++) {
      let adId = readAdIdFromSingleElement(adElements[i]);
      adElements[i].addEventListener('pointerdown', function(event) {
        listener(event, adId);
      }, true);
    }
  }

  function fireTracker(adId, action) {
    if (adId === '') {
      console.warn('Prebid tracking event was missing \'adId\'.  Was adId macro set in the HTML attribute ' + AD_DATA_ADID_ATTRIBUTE + 'on the ad\'s anchor element');
    } else {
      let message = { message: 'Prebid Native', adId: adId };

      // fires click trackers when called via link
      if (action === 'click') {
        message.action = 'click';
      }

      sendMessage(message);
    }
  }

  // method: 1 = image, 2 = JS
  function getImpressionTrackerUrls(eventtrackers, method) {
    return (Array.isArray(eventtrackers) ? eventtrackers : [])
      .filter(tracker => tracker && tracker.event === 1 && tracker.method === method)
      .map(tracker => tracker.url)
      .filter(url => typeof url === 'string' && url.trim());
  }

  /**
   * Runs JS impression trackers. If a script is in both parameters, only the one in `markup` runs,
   * because other scripts there may need it.
   * @param {string[]} urls script URLs from `eventtrackers`
   * @param {string} markup HTML from `jstracker`, already wrapped in <script> tags
   */
  function runJsTrackers(urls, markup) {
    let seen = [];
    if (typeof markup === 'string' && markup.trim()) {
      try {
        seen = writeHtmlIntoIframe(markup);
      } catch (e) {
        // the iframe is not accessible if the ad is in a sandboxed iframe without `allow-same-origin`
        console.warn('Unable to run jstracker', e);
      }
    }

    urls.forEach(url => {
      const resolvedUrl = resolveUrl(url, win.document.baseURI);
      if (!seen.includes(resolvedUrl)) {
        seen.push(resolvedUrl);
        loadScript(win, url);
      }
    });
  }

  // Prebid.js does the same with `jstracker`. In the document of the ad, `document.write`
  // would erase the ad, and other markup or styles could hide it.
  // Returns the URLs of the external scripts that the iframe runs.
  function writeHtmlIntoIframe(html) {
    const iframe = makeIframe(win.document, { width: 0, height: 0 });
    iframe.style.display = 'none';
    win.document.body.appendChild(iframe);
    const doc = iframe.contentWindow.document;
    doc.open();
    const scriptUrls = getScriptUrls(html, doc.baseURI);
    doc.write(html);
    doc.close();
    return scriptUrls;
  }

  function getScriptUrls(html, documentUrl) {
    // The parser would look for elements in <noscript>, because it doesn't run scripts. <noembed> is always text.
    const doc = new DOMParser().parseFromString(html.replace(/(<\/?)noscript\b/gi, '$1noembed'), 'text/html');
    const urls = [];
    let baseUrl;
    doc.querySelectorAll('base[href], script[src]').forEach(element => {
      if (element.matches('script')) {
        if (isExecutable(element)) urls.push(resolveUrl(element.getAttribute('src'), baseUrl || documentUrl));
      } else if (!baseUrl) { // only the first <base> counts, and only for the scripts after it
        baseUrl = resolveUrl(element.getAttribute('href'), documentUrl);
      }
    });
    return urls;
  }

  function isExecutable(script) {
    const type = script.type.trim();
    // browsers that support modules skip `nomodule` scripts; in the others, `noModule` is undefined
    return type === 'module' ? script.noModule !== undefined : (!type || JS_MIME_TYPE.test(type)) && !script.noModule;
  }

  function resolveUrl(url, baseUrl) {
    try {
      return new URL(url, baseUrl).href;
    } catch (e) {
      return url;
    }
  }

  // START OF MAIN CODE
  let startTrackers = function (dataObject) {
    const targetingData = transformAuctionTargetingData(dataObject);
    sendMessage = prebidMessenger(targetingData.pubUrl, win);

    if (targetingData && targetingData.env === 'mobile-app') {
      const nativeAssetManager = newNativeAssetManager(window, targetingData);

      let cb = function({clickTrackers, impTrackers, jsTracker, eventtrackers} = {}) {
        function loadMobileClickTrackers(clickTrackers) {
          (clickTrackers || []).forEach(triggerPixel);
        }
        const boundedLoadMobileClickTrackers = loadMobileClickTrackers.bind(null, clickTrackers);
        attachClickListeners(false, boundedLoadMobileClickTrackers);

        (impTrackers || []).forEach(triggerPixel);

        getImpressionTrackerUrls(eventtrackers, 1).forEach(triggerPixel);
        runJsTrackers(getImpressionTrackerUrls(eventtrackers, 2), jsTracker);
      }
      nativeAssetManager.loadMobileAssets(targetingData, cb);
    } else {
      // TODO: this should pass `targetingData` as well; without it, asset requests fail with 'Missing pubUrl'.
      // Doing only that would fire impression and click trackers twice: here, and in the asset manager.
      const nativeAssetManager = newNativeAssetManager(window, targetingData.pubUrl);

      let adElements = findAdElements(AD_ANCHOR_CLASS_NAME);

      nativeAssetManager.loadAssets(
        readAdIdFromElement(adElements),
        attachClickListeners
      );

      attachClickListeners(adElements, loadClickTrackers);

      // fires native impressions on creative load
      if (adElements.length > 0) {
        loadImpTrackers(adElements);
      }
    }
  }

  return {
    startTrackers
  }
}
