import { newNativeTrackerManager } from 'src/nativeTrackerManager';
import { expect } from 'chai';
import { mocks } from 'test/helpers/mocks';
import { merge } from 'lodash';
import * as utils from 'src/utils';
import * as domHelper from 'src/domHelper';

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

    // JS trackers are real scripts, so that the tests can tell how many times the browser executes them.
    // They may run in the ad's window or in an iframe.
    const TRACKER = `(window.${TRACKER_CALLBACK}||parent.${TRACKER_CALLBACK})`;

    function trackerCode(name) {
      return `${TRACKER}('${name}')`;
    }

    function jsTrackerUrl(name) {
      return `data:text/javascript,${trackerCode(name)}`;
    }

    function scriptTag(url) {
      return `<script src="${url}"></script>`;
    }

    function jsEventTracker(url) {
      return { event: 1, method: 2, url };
    }

    function startTrackers(markup) {
      sandbox.stub(utils, 'sendRequest').callsFake((url, callback) => {
        callback(JSON.stringify({
          adm: JSON.stringify({
            assets: [{ id: 1, title: { text: 'Ad title' } }],
            link: { url: 'https://example.com/landing', clicktrackers: ['https://tracker.com/click'] },
            ...markup
          })
        }));
      });
      newNativeTrackerManager(window).startTrackers(tagData);
    }

    // resolves if exactly these scripts run, each as many times as it's listed
    function expectScripts(...names) {
      return new Promise((resolve) => {
        const start = Date.now();
        (function check() {
          if (scriptsRun.length >= names.length || Date.now() - start > 1000) {
            setTimeout(resolve, 100); // leave time for unexpected ones
          } else {
            setTimeout(check, 10);
          }
        })();
      }).then(() => expect(scriptsRun.slice().sort()).to.eql(names.slice().sort()));
    }

    function expectAdToWork() {
      const link = document.querySelector('.pb-click');
      expect(link.textContent).to.equal('Ad title');
      expect(link.getAttribute('href')).to.equal('https://example.com/landing');
      const { left, top, width, height } = link.getBoundingClientRect();
      expect(document.elementFromPoint(left + width / 2, top + height / 2)).to.equal(link);
      expect(document.body.innerText.trim()).to.equal('Ad title'); // nothing else is visible

      utils.triggerPixel.resetHistory();
      link.dispatchEvent(new Event('pointerdown'));
      expect(pixelsFired()).to.eql(['https://tracker.com/click']);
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
          jsEventTracker(jsTrackerUrl('event-js')),
          { event: 2, method: 1, url: 'https://tracker.com/viewable-img' },
          { event: 2, method: 2, url: jsTrackerUrl('viewable-js') }
        ]
      });

      expect(pixelsFired()).to.eql(['https://tracker.com/event-img']);
      return expectScripts('event-js').then(expectAdToWork);
    });

    it('should run external and inline scripts from jstracker', function () {
      startTrackers({
        eventtrackers: [{ event: 1, method: 1, url: 'https://tracker.com/event-img' }],
        jstracker: `<script async="true" src="${jsTrackerUrl('async')}"></script>` +
          scriptTag(jsTrackerUrl('external')) +
          `<script>${trackerCode('inline')}</script>`
      });

      expect(pixelsFired()).to.eql(['https://tracker.com/event-img']);
      return expectScripts('async', 'external', 'inline').then(expectAdToWork);
    });

    it('should run inline scripts from jstracker after the external scripts before them', function () {
      startTrackers({
        jstracker: scriptTag(`data:text/javascript,window.trackerLib='lib'`) +
          `<script>${trackerCode("'+window.trackerLib+'")}</script>`
      });

      return expectScripts('lib');
    });

    Object.entries({
      'missing': {},
      'null': { eventtrackers: null },
      'not an array': { eventtrackers: {} }
    }).forEach(([t, eventtrackers]) => {
      it(`should fire imptrackers and jstracker when eventtrackers is ${t}`, function () {
        startTrackers({
          imptrackers: ['https://tracker.com/imp'],
          jstracker: scriptTag(jsTrackerUrl('jstracker')),
          ...eventtrackers
        });

        expect(pixelsFired()).to.eql(['https://tracker.com/imp']);
        return expectScripts('jstracker').then(expectAdToWork);
      });
    });

    it('should skip eventtrackers that are null or have no usable URL', function () {
      const loadScript = sandbox.spy(utils, 'loadScript');
      const unusable = [undefined, null, '', ' ', 5, {}];
      startTrackers({
        eventtrackers: [
          null,
          ...unusable.map(url => ({ event: 1, method: 1, url })),
          ...unusable.map(jsEventTracker),
          { event: 1, method: 1, url: 'https://tracker.com/event-img' },
          jsEventTracker(jsTrackerUrl('event-js'))
        ],
        jstracker: scriptTag(jsTrackerUrl('jstracker'))
      });

      expect(pixelsFired()).to.eql(['https://tracker.com/event-img']);
      expect(loadScript.args.map(([, url]) => url)).to.eql([jsTrackerUrl('event-js')]);
      return expectScripts('event-js', 'jstracker').then(expectAdToWork);
    });

    [null, '', 5, {}].forEach((jstracker) => {
      it(`should ignore jstracker when it is ${JSON.stringify(jstracker)}`, function () {
        startTrackers({ jstracker, eventtrackers: [jsEventTracker(jsTrackerUrl('event-js'))] });

        return expectScripts('event-js').then(expectAdToWork);
      });
    });

    describe('when the same script is in the bid more than once', function () {
      it('should run it once if it is in both eventtrackers and jstracker', function () {
        startTrackers({
          eventtrackers: [jsEventTracker(jsTrackerUrl('same')), jsEventTracker(jsTrackerUrl('event-js'))],
          jstracker: scriptTag(jsTrackerUrl('same')) +
            scriptTag(jsTrackerUrl('other')) +
            `<script>${trackerCode('inline')}</script>`
        });

        return expectScripts('same', 'event-js', 'other', 'inline').then(expectAdToWork);
      });

      it('should run it in jstracker, where other scripts may need it', function () {
        const library = `data:text/javascript,window.vendor={record:function(name){${TRACKER}(name)}};${trackerCode('library')}`;
        startTrackers({
          eventtrackers: [jsEventTracker(library)],
          jstracker: scriptTag(library) + `<script>vendor.record('recorded')</script>`
        });
        const errors = [];
        document.querySelector('iframe').contentWindow.addEventListener('error', ({ message }) => errors.push(message));

        return expectScripts('library', 'recorded').then(() => {
          expect(errors).to.eql([]);
          expectAdToWork();
        });
      });

      it('should run it once if it is repeated in eventtrackers', function () {
        startTrackers({
          eventtrackers: [jsEventTracker(jsTrackerUrl('event-js')), jsEventTracker(jsTrackerUrl('event-js'))]
        });

        return expectScripts('event-js');
      });

      it('should not change jstracker if it is repeated there', function () {
        startTrackers({
          eventtrackers: [jsEventTracker(jsTrackerUrl('same'))],
          jstracker: scriptTag(jsTrackerUrl('same')).repeat(2)
        });

        return expectScripts('same', 'same');
      });

      it('should compare the URLs that the browser would load', function () {
        const url = jsTrackerUrl('same') + '//?a=1&b=2&copy'; // without escaping, `&copy` is a character reference
        startTrackers({
          eventtrackers: [jsEventTracker(url)],
          jstracker: `<script src=" ${url.replace('data:', 'DATA:').replace(/&/g, '&amp;')} "></script>`
        });

        return expectScripts('same');
      });

      it('should run both if the URLs are different', function () {
        const url = jsTrackerUrl('query') + '//?id=';
        startTrackers({
          eventtrackers: [jsEventTracker(url + 1), jsEventTracker(url + 2)],
          jstracker: scriptTag(url + 3)
        });

        return expectScripts('query', 'query', 'query');
      });

      describe('and jstracker contains a <base>', function () {
        let baseUrl;

        beforeEach(function () {
          // a base that needs no server; the only relative URLs that it can resolve are fragments
          baseUrl = URL.createObjectURL(new Blob([trackerCode('same')], { type: 'text/javascript' }));
        });

        afterEach(function () {
          URL.revokeObjectURL(baseUrl);
        });

        it('should resolve the scripts after it', function () {
          startTrackers({
            eventtrackers: [jsEventTracker(baseUrl + '#tracker')],
            jstracker: `<base target="_top"><base href="${baseUrl}"><base href="https://example.com">` + scriptTag('#tracker')
          });

          return expectScripts('same');
        });

        it('should not resolve the scripts before it', function () {
          startTrackers({
            eventtrackers: [jsEventTracker(baseUrl + '#tracker')],
            jstracker: scriptTag('#tracker') + `<base href="${baseUrl}">`
          });

          return expectScripts('same');
        });
      });

      it('should run it if a script that is not executable has the same URL', function () {
        const url = jsTrackerUrl('same');
        startTrackers({
          jstracker: `<script type="application/json" src="${url}"></script>` + scriptTag(url)
        });

        return expectScripts('same');
      });

      Object.entries({
        'has another type': url => `<script type="application/json" src="${url}"></script>`,
        'is for browsers without modules': url => `<script nomodule src="${url}"></script>`,
        'is in a <template>': url => `<template>${scriptTag(url)}</template>`,
        'is in a <noscript>': url => `<noscript>${scriptTag(url)}</noscript>`,
        'is in a comment': url => `<!-- ${scriptTag(url)} -->`
      }).forEach(([t, getMarkup]) => {
        it(`should run the one from eventtrackers if the one in jstracker ${t}`, function () {
          startTrackers({
            eventtrackers: [jsEventTracker(jsTrackerUrl('same'))],
            jstracker: getMarkup(jsTrackerUrl('same')) + `<script>${trackerCode('inline')}</script>`
          });

          return expectScripts('same', 'inline');
        });
      });

      Object.entries({
        'runs': [
          'type=""',
          'type="text/javascript"',
          'type=" Application/X-JavaScript "',
          'type="module"',
          'type="MODULE"',
          'type="Module"',
          'language=""',
          'language="JavaScript"',
          'type="text/javascript" language="vbscript"',
          'type="" language="vbscript"'
        ],
        'does not run': [
          'type="  "',
          'type=" module "',
          'type="&nbsp;text/javascript"',
          'type="  " language="JavaScript"',
          'language="vbscript"',
          'language=" "',
          'language="JavaScript "',
          'language="module"'
        ]
      }).forEach(([t, attributes]) => attributes.forEach((attributes) => {
        it(`should run it once if jstracker has it with ${attributes}, which the browser ${t}`, function () {
          startTrackers({
            eventtrackers: [jsEventTracker(jsTrackerUrl('same'))],
            jstracker: `<script ${attributes} src="${jsTrackerUrl('same')}"></script>`
          });

          return expectScripts('same');
        });
      }));
    });

    it('should not let jstracker write to the document of the ad', function () {
      // stubbed, because the real one would erase the test page
      sandbox.stub(document, 'write');
      startTrackers({
        jstracker: `<script>document.write('<script>${trackerCode('written').replace(/'/g, '"')}</' + 'script>')</script>` +
          `<script>setTimeout(function () { document.write('late'); ${trackerCode('late')} })</script>`
      });

      return expectScripts('written', 'late').then(() => {
        sinon.assert.notCalled(document.write);
        expectAdToWork();
      });
    });

    it('should not let markup and styles from jstracker hide the ad', function () {
      startTrackers({
        jstracker: `<style>.pb-click { display: none !important }</style>` +
          `<div style="position: fixed; top: 0; left: 0; width: 100%; height: 100%; z-index: 99">overlay</div>` +
          scriptTag(jsTrackerUrl('jstracker'))
      });

      return expectScripts('jstracker').then(expectAdToWork);
    });

    it('should run all JS eventtrackers when the iframe for jstracker is not accessible', function () {
      // as when the ad is in a sandboxed iframe without allow-same-origin
      const makeIframe = domHelper.makeIframe;
      sandbox.stub(domHelper, 'makeIframe').callsFake((...args) => {
        const iframe = makeIframe(...args);
        iframe.setAttribute('sandbox', 'allow-scripts');
        return iframe;
      });
      startTrackers({
        eventtrackers: [jsEventTracker(jsTrackerUrl('same')), jsEventTracker(jsTrackerUrl('event-js'))],
        jstracker: scriptTag(jsTrackerUrl('same'))
      });

      return expectScripts('same', 'event-js').then(expectAdToWork);
    });

    it('should let scripts from jstracker reach the ad', function () {
      startTrackers({
        jstracker: `<script>
          var ad = document.querySelector('.pb-click') || parent.document.querySelector('.pb-click');
          ${trackerCode("'+ad.textContent+'")}
        </script>`
      });

      return expectScripts('Ad title');
    });

    it('should render and fire trackers when pubUrl is missing', function () {
      delete tagData.pubUrl;
      startTrackers({
        eventtrackers: [{ event: 1, method: 1, url: 'https://tracker.com/event-img' }]
      });

      expect(pixelsFired()).to.eql(['https://tracker.com/event-img']);
      expectAdToWork();
    });
  });
});
