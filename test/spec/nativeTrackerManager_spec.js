import { newNativeTrackerManager } from 'src/nativeTrackerManager';
import { expect } from 'chai';
import { mocks } from 'test/helpers/mocks';
import { merge } from 'lodash';
import * as utils from 'src/utils';

const renderingMocks = {
  getWindowObject: function() {
    return {
      document: {},
      parent: {
        postMessage: sinon.spy()
      }
    }
  }
};

function trimPort(url) {
  return ((/:\d+/).test(url)) ? url.substring(0, url.lastIndexOf(':')) : url;
}

describe('nativeTrackerManager', function () {
  describe('load startTrackers', function () {
    let mockWin;
    let consoleWarn;

    let tagData = {
      pubUrl: 'http://example.com'
    };


    beforeEach(function () {
      mockWin = merge(mocks.createFakeWindow(tagData.pubUrl), renderingMocks.getWindowObject());
      consoleWarn = sinon.stub(console, 'warn');
    });

    afterEach(function () {
      consoleWarn.restore();
    });

    it('should verify the postMessage for impression trackers was executed', function() {
      mockWin.document.getElementsByClassName = () => [{
        attributes: {
          pbAdId: {
            value: 'ad123'
          }
        },
        addEventListener: () => {
        },
      }];

      let nativeTracker = new newNativeTrackerManager(mockWin);
      nativeTracker.startTrackers(tagData);

      expect(mockWin.parent.postMessage.callCount).to.equal(1);
      let postMessageTargetDomain = mockWin.parent.postMessage.args[0][1];
      let postMessageContents = mockWin.parent.postMessage.args[0][0];
      let rawPostMessage = JSON.parse(postMessageContents);

      expect(rawPostMessage.message).to.exist.and.to.equal("Prebid Native");
      expect(rawPostMessage.adId).to.exist.and.to.equal("ad123");
      expect(rawPostMessage.action).to.not.exist;
      expect(trimPort(postMessageTargetDomain)).to.equal(tagData.pubUrl);
    });

    it('should verify the postMessages for the impression and click trackers were executed', function() {
      mockWin.document.getElementsByClassName = () => [{
        attributes: {
          pbAdId: {
            value: 'ad123'
          }
        },
        addEventListener: ((type, listener) => {
          listener({
          })
        })
      }];

      let nativeTracker = new newNativeTrackerManager(mockWin);
      nativeTracker.startTrackers(tagData);

      expect(mockWin.parent.postMessage.callCount).to.equal(2);

      let postMessageTargetDomain = mockWin.parent.postMessage.args[0][1];
      let postMessageContents = mockWin.parent.postMessage.args[0][0];
      let rawPostMessage = JSON.parse(postMessageContents);

      expect(rawPostMessage.message).to.exist.and.to.equal("Prebid Native");
      expect(rawPostMessage.adId).to.exist.and.to.equal("ad123");
      expect(rawPostMessage.action).to.exist.and.to.equal('click');
      expect(trimPort(postMessageTargetDomain)).to.equal(tagData.pubUrl);
    });

    it('should verify 2 warning messages (one for impression, one for click) was executed', function() {
      mockWin.document.getElementsByClassName = () => [{
        addEventListener: ((type, listener) => {
          listener({
          })
        })
      }];

      let nativeTracker = new newNativeTrackerManager(mockWin);
      nativeTracker.startTrackers(tagData);

      expect(consoleWarn.callCount).to.equal(2);
    });
  });

  describe('startTrackers in a mobile app', function () {
    const TRACKER_CALLBACK = 'nativeTrackerManagerSpecCallback';
    let sandbox, originalBody, originalNativeData, scriptsRun, tagData;

    // JS trackers are real scripts, so that the tests can tell if the browser executes them
    function jsTrackerUrl(name) {
      return `data:text/javascript,window.${TRACKER_CALLBACK}('${name}')`;
    }

    function startTrackers(markup) {
      sandbox.stub(utils, 'sendRequest').callsFake((url, callback) => {
        callback(JSON.stringify({
          adm: JSON.stringify({
            assets: [{ id: 1, title: { text: 'Ad title' } }],
            link: { url: 'https://example.com/landing' },
            ...markup
          })
        }));
      });
      newNativeTrackerManager(window).startTrackers(tagData);
    }

    function waitForScripts(...names) {
      return new Promise((resolve, reject) => {
        const start = Date.now();
        (function check() {
          if (names.every(name => scriptsRun.includes(name))) {
            resolve();
          } else if (Date.now() - start > 1500) {
            reject(new Error(`Expected scripts to run: ${names}; got: ${scriptsRun}`));
          } else {
            setTimeout(check, 10);
          }
        })();
      });
    }

    function pixelsFired() {
      return utils.triggerPixel.args.map(([url]) => url);
    }

    beforeEach(function () {
      sandbox = sinon.createSandbox();
      sandbox.stub(utils, 'triggerPixel');
      scriptsRun = [];
      window[TRACKER_CALLBACK] = (name) => scriptsRun.push(name);
      // set by nativeRenderManager; when present, placeholders are expected to look like ##hb_native_title##
      originalNativeData = window.pbNativeData;
      delete window.pbNativeData;
      originalBody = document.body.innerHTML;
      document.body.innerHTML = '<a class="pb-click" href="hb_native_linkurl">hb_native_title</a>';
      tagData = {
        pubUrl: 'http://example.com',
        env: 'mobile-app',
        uuid: '123'
      };
    });

    afterEach(function () {
      sandbox.restore();
      document.body.innerHTML = originalBody;
      if (originalNativeData !== undefined) window.pbNativeData = originalNativeData;
      document.querySelectorAll(`script[src*="${TRACKER_CALLBACK}"]`).forEach(script => script.remove());
      delete window[TRACKER_CALLBACK];
    });

    it('should fire image and JS impression eventtrackers', function () {
      startTrackers({
        eventtrackers: [
          { event: 1, method: 1, url: 'https://tracker.com/event-img' },
          { event: 1, method: 2, url: jsTrackerUrl('event-js') },
          { event: 2, method: 1, url: 'https://tracker.com/viewable-img' }
        ]
      });

      expect(pixelsFired()).to.eql(['https://tracker.com/event-img']);
      return waitForScripts('event-js');
    });

    it('should run jstracker', function () {
      startTrackers({
        eventtrackers: [{ event: 1, method: 1, url: 'https://tracker.com/event-img' }],
        jstracker: `<script async="true" src="${jsTrackerUrl('jstracker')}"></script>` +
          `<script>window.${TRACKER_CALLBACK}('inline')</script>`
      });

      expect(pixelsFired()).to.eql(['https://tracker.com/event-img']);
      return waitForScripts('jstracker', 'inline');
    });

    Object.entries({
      'missing': {},
      'null': { eventtrackers: null }
    }).forEach(([t, eventtrackers]) => {
      it(`should fire imptrackers and jstracker when eventtrackers is ${t}`, function () {
        startTrackers({
          imptrackers: ['https://tracker.com/imp'],
          jstracker: `<script src="${jsTrackerUrl('jstracker')}"></script>`,
          ...eventtrackers
        });

        expect(pixelsFired()).to.eql(['https://tracker.com/imp']);
        return waitForScripts('jstracker');
      });
    });

    it('should render and fire trackers when pubUrl is missing', function () {
      delete tagData.pubUrl;
      startTrackers({
        eventtrackers: [{ event: 1, method: 1, url: 'https://tracker.com/event-img' }]
      });

      const link = document.querySelector('.pb-click');
      expect(link.textContent).to.equal('Ad title');
      expect(link.getAttribute('href')).to.equal('https://example.com/landing');
      expect(pixelsFired()).to.eql(['https://tracker.com/event-img']);
    });
  });
});
