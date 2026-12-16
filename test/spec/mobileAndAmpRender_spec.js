import { renderAmpOrMobileAd } from 'src/mobileAndAmpRender';
import * as postscribeRender from 'src/postscribeRender'
import * as utils from 'src/utils';
import { expect } from 'chai';
import {writeAdHtml} from 'src/postscribeRender';

import { createMraid2Mock, createMraid3Mock } from 'test/helpers/mraid-mocks';

describe("renderingManager", function () {
  describe("mobile creative", function () {
    let sandbox;
    let writeHtmlSpy;
    let sendRequestStub;
    let requestCallbacks;

    beforeEach(function () {
      sandbox = sinon.createSandbox();
      requestCallbacks = [];
      writeHtmlSpy = sandbox.spy(postscribeRender, "writeAdHtml");
      sendRequestStub = sandbox.stub(utils, "sendRequest").callsFake((url, callback) => {
        requestCallbacks.push(callback);
      });
      sandbox.spy(utils, "triggerPixel");
    });

    afterEach(function () {
      sandbox.restore();
    });

    it("should render mobile app creative", function () {
      let ucTagData = {
        cacheHost: "example.com",
        cachePath: "/path",
        uuid: "123",
        size: "300x250",
      };

      renderAmpOrMobileAd(ucTagData, true);

      let response = {
        width: 300,
        height: 250,
        crid: 123,
        adm: "ad-markup",
        wurl: "https://test.prebidcache.wurl",
      };
      requestCallbacks[0](JSON.stringify(response));
      expect(writeHtmlSpy.callCount).to.equal(1);
      expect(sendRequestStub.args[0][0]).to.equal(
        "https://example.com/path?uuid=123"
      );
    });

    it("should render mobile app creative with missing cache wurl", function () {
      let ucTagData = {
        cacheHost: "example.com",
        cachePath: "/path",
        uuid: "123",
        size: "300x250",
      };

      renderAmpOrMobileAd(ucTagData, true);

      let response = {
        width: 300,
        height: 250,
        crid: 123,
        adm: "ad-markup",
      };
      requestCallbacks[0](JSON.stringify(response));
      expect(writeHtmlSpy.callCount).to.equal(1);
      expect(sendRequestStub.args[0][0]).to.equal(
        "https://example.com/path?uuid=123"
      );
    });

    it("should render mobile app creative using default cacheHost and cachePath", function () {
      let ucTagData = {
        uuid: "123",
        size: "300x250",
      };
      renderAmpOrMobileAd(ucTagData, true);

      let response = {
        width: 300,
        height: 250,
        crid: 123,
        adm: "ad-markup",
        // Immediate write of html happens only if burl is present.
        // Without burl ad markup write waits until MRAID-visible.
        burl: 'https://127.0.0.1/burl'
      };
      requestCallbacks[0](JSON.stringify(response));
      expect(writeHtmlSpy.callCount).to.equal(1);
      expect(sendRequestStub.args[0][0]).to.equal(
        "https://prebid.adnxs.com/pbc/v1/cache?uuid=123"
      );
    });

    describe("bids without burl", () => {
      const ucTagData = {
        cacheHost: "example.com",
        cachePath: "/path",
        uuid: "123",
        size: "300x250",
        env: "mobile-app",
        hb_cache_region: "us-east-1"
      };

      const response = {
        width: 300,
        height: 250,
        crid: 123,
        adm: "ad-markup",
        // No billing url "burl" property.
      };

      let mraidMock;
      let loadScriptStub;
      beforeEach(() => {
        loadScriptStub = sinon.stub(utils, "loadScript");
      });
      afterEach(() => {
        if (loadScriptStub.restore) {
          loadScriptStub.restore();
        }
        if (mraidMock) {
          mraidMock.cleanup();
        }
      });

      describe('MRAID 2 - not initially ready, not visible until later', () => {
        it('should writeHtml only after MRAID visible', function () {
          renderAmpOrMobileAd(ucTagData, true);

          requests[0].respond(200, {}, JSON.stringify(response));
          expect(writeHtmlSpy.callCount).to.equal(0);

          // Simulate mraid.js being loaded.
          expect(loadScriptStub.callCount).to.equal(1);

          let loadMraidScriptCallback = loadScriptStub.getCall(0).args[2];

          mraidMock = createMraid2Mock({isReady: false, isViewable: false});

          // Not ready at time of script load callback.
          loadMraidScriptCallback();

          // Now ready, but not yet visible.
          mraidMock.setReady(true);

          expect(writeHtmlSpy.callCount).to.equal(0);

          // Now make it visible.
          mraidMock.setViewable(true);

          expect(writeHtmlSpy.callCount).to.equal(1);
        });
      });

      describe('MRAID 2 - not initially ready, visible when ready', () => {
        it('should writeHtml only after MRAID visible happens', function () {
          renderAmpOrMobileAd(ucTagData, true);

          requests[0].respond(200, {}, JSON.stringify(response));
          expect(writeHtmlSpy.callCount).to.equal(0);

          // Simulate mraid.js being loaded.
          expect(loadScriptStub.callCount).to.equal(1);

          let loadMraidScriptCallback = loadScriptStub.getCall(0).args[2];

          mraidMock = createMraid2Mock({isReady: false, isViewable: false});

          // Not ready at time of script load callback.
          loadMraidScriptCallback();

          expect(writeHtmlSpy.callCount).to.equal(0);

          mraidMock.setViewable(true);

          // Ready and visible.
          mraidMock.setReady(true);

          expect(writeHtmlSpy.callCount).to.equal(1);
        });
      });

      describe('MRAID 2 - initially ready, not visible until later', () => {
        it('should writeHtml only after MRAID visible', function () {
          renderAmpOrMobileAd(ucTagData, true);

          requests[0].respond(200, {}, JSON.stringify(response));
          expect(writeHtmlSpy.callCount).to.equal(0);

          // Simulate mraid.js being loaded.
          expect(loadScriptStub.callCount).to.equal(1);

          let loadMraidScriptCallback = loadScriptStub.getCall(0).args[2];

          mraidMock = createMraid2Mock({isReady: false, isViewable: false});

          mraidMock.setReady(true);

          // Ready initially, but not yet visible.
          loadMraidScriptCallback();

          expect(writeHtmlSpy.callCount).to.equal(0);

          // Now make it visible.
          mraidMock.setViewable(true);

          expect(writeHtmlSpy.callCount).to.equal(1);
        });
      });

      describe('MRAID 2 - initially ready and visible', () => {
        it('should writeHtml only after MRAID visible', function () {
          renderAmpOrMobileAd(ucTagData, true);

          requests[0].respond(200, {}, JSON.stringify(response));
          expect(writeHtmlSpy.callCount).to.equal(0);

          // Simulate mraid.js being loaded.
          expect(loadScriptStub.callCount).to.equal(1);

          let loadMraidScriptCallback = loadScriptStub.getCall(0).args[2];

          mraidMock = createMraid2Mock({isReady: false, isViewable: false});

          expect(writeHtmlSpy.callCount).to.equal(0);

          mraidMock.setViewable(true);
          mraidMock.setReady(true);

          // Ready and visible at the time of script load callback.
          loadMraidScriptCallback();

          expect(writeHtmlSpy.callCount).to.equal(1);
        });
      });

      describe('MRAID 3 - not initially ready, not visible until later', () => {
        it('should writeHtml only after MRAID visible', function () {
          renderAmpOrMobileAd(ucTagData, true);

          requests[0].respond(200, {}, JSON.stringify(response));
          expect(writeHtmlSpy.callCount).to.equal(0);

          // Simulate mraid.js being loaded.
          expect(loadScriptStub.callCount).to.equal(1);

          let loadMraidScriptCallback = loadScriptStub.getCall(0).args[2];

          mraidMock = createMraid3Mock({isReady: false, isViewable: false});

          // Not ready at time of script load callback.
          loadMraidScriptCallback();

          // Now ready, but not yet visible.
          mraidMock.setReady(true);

          expect(writeHtmlSpy.callCount).to.equal(0);

          // Now make it visible.
          mraidMock.setViewable(true);

          expect(writeHtmlSpy.callCount).to.equal(1);
        });
      });

      describe('MRAID 3 - not initially ready, visible when ready', () => {
        it('should writeHtml only after MRAID visible', function () {
          renderAmpOrMobileAd(ucTagData, true);

          requests[0].respond(200, {}, JSON.stringify(response));
          expect(writeHtmlSpy.callCount).to.equal(0);

          // Simulate mraid.js being loaded.
          expect(loadScriptStub.callCount).to.equal(1);

          let loadMraidScriptCallback = loadScriptStub.getCall(0).args[2];

          mraidMock = createMraid3Mock({isReady: false, isViewable: false});

          // Not ready at time of script load callback.
          loadMraidScriptCallback();

          expect(writeHtmlSpy.callCount).to.equal(0);

          mraidMock.setViewable(true);

          // Ready and visible.
          mraidMock.setReady(true);

          expect(writeHtmlSpy.callCount).to.equal(1);
        });
      });

      describe('MRAID 3 - initially ready, not visible', () => {
        it('should writeHtml only after MRAID visible', function () {
          renderAmpOrMobileAd(ucTagData, true);

          requests[0].respond(200, {}, JSON.stringify(response));
          expect(writeHtmlSpy.callCount).to.equal(0);

          // Simulate mraid.js being loaded.
          expect(loadScriptStub.callCount).to.equal(1);

          let loadMraidScriptCallback = loadScriptStub.getCall(0).args[2];

          mraidMock = createMraid3Mock({isReady: false, isViewable: false});

          mraidMock.setReady(true);

          // Ready initially, but not yet visible.
          loadMraidScriptCallback();

          expect(writeHtmlSpy.callCount).to.equal(0);

          // Now make it visible.
          mraidMock.setViewable(true);

          expect(writeHtmlSpy.callCount).to.equal(1);
        });
      });

      describe('MRAID 3 - initially ready and visible', () => {
        it('should writeHtml only after MRAID visible', function () {
          renderAmpOrMobileAd(ucTagData, true);

          requests[0].respond(200, {}, JSON.stringify(response));
          expect(writeHtmlSpy.callCount).to.equal(0);

          // Simulate mraid.js being loaded.
          expect(loadScriptStub.callCount).to.equal(1);

          let loadMraidScriptCallback = loadScriptStub.getCall(0).args[2];

          mraidMock = createMraid3Mock({isReady: false, isViewable: false});

          expect(writeHtmlSpy.callCount).to.equal(0);

          mraidMock.setViewable(true);
          mraidMock.setReady(true);

          // Ready and visible at the time of script load callback.
          loadMraidScriptCallback();

          expect(writeHtmlSpy.callCount).to.equal(1);
        });
      });
    });

  //   it('should catch errors from creative', function (done) {
  //     window.addEventListener('error', e => {
  //       done(e.error);
  //     });

  //     const consoleErrorSpy = sinon.spy(console, 'error');

  //     let ucTagData = {
  //       cacheHost: 'example.com',
  //       cachePath: '/path',
  //       uuid: '123',
  //       size: '300x250'
  //     };

  //     renderAmpOrMobileAd(ucTagData, true);

  //     let response = {
  //       width: 300,
  //       height: 250,
  //       crid: 123,
  //       adm: '<script src="notExistingScript.js"></script>'
  //     };
  //     requestCallbacks[0](JSON.stringify(response));

  //     setTimeout(() => {
  //       expect(consoleErrorSpy.callCount).to.equal(1);
  //       done();
  //     }, 10);
  //   });
  });

  describe("amp creative", function () {
    let sandbox;
    let writeHtmlSpy;
    let sendRequestSpy;
    let triggerPixelSpy;
    let ucTagData;
    let response;
    let requestCallbacks;

    beforeEach(function () {
      sandbox = sinon.createSandbox();
      requestCallbacks = [];
      writeHtmlSpy = sandbox.spy(postscribeRender, "writeAdHtml");
      sendRequestSpy = sandbox.stub(utils, "sendRequest").callsFake((url, callback) => {
        requestCallbacks.push(callback);
      });
      triggerPixelSpy = sandbox.spy(utils, "triggerPixel");
      ucTagData = {
        cacheHost: "example.com",
        cachePath: "/path",
        uuid: "123",
        size: "300x250",
      };
      response = {
        width: 300,
        height: 250,
        crid: 123,
        adm: "ad-markup${AUCTION_PRICE}",
        wurl: "https://test.prebidcache.wurl",
      };
    });



    afterEach(function () {
      sandbox.restore();
    });

    it('should send embed-resize message', () => {
      sandbox.spy(window.parent, 'postMessage');
      ucTagData.size = '400x500'
      renderAmpOrMobileAd(ucTagData);
      requestCallbacks[0](JSON.stringify(response));
      sinon.assert.calledWith(window.parent.postMessage, {
        sentinel: "amp",
        type: "embed-size",
        width: 400,
        height: 500,
      });
    });

    it("should render amp creative", function () {
      ucTagData.hbPb = "10.00";
      renderAmpOrMobileAd(ucTagData);


      requestCallbacks[0](JSON.stringify(response));
      expect(writeHtmlSpy.args[0][0]).to.equal(
        "<!--Creative 123 served by Prebid.js Header Bidding-->ad-markup10.00"
      );
      expect(sendRequestSpy.args[0][0]).to.equal(
        "https://example.com/path?uuid=123"
      );
      expect(triggerPixelSpy.args[0][0]).to.equal(
        "https://test.prebidcache.wurl"
      );
    });

    it("should replace AUCTION_PRICE with response.price over hbPb", function () {
      renderAmpOrMobileAd(ucTagData);
      response.price = 12.5;
      requestCallbacks[0](JSON.stringify(response));
      expect(writeHtmlSpy.args[0][0]).to.equal(
        "<!--Creative 123 served by Prebid.js Header Bidding-->ad-markup12.5"
      );
      expect(sendRequestSpy.args[0][0]).to.equal(
        "https://example.com/path?uuid=123"
      );
      expect(triggerPixelSpy.args[0][0]).to.equal(
        "https://test.prebidcache.wurl"
      );
    });

    it("should replace AUCTION_PRICE with with empty value when neither price nor hbPb exist", function () {
      renderAmpOrMobileAd(ucTagData);
      requestCallbacks[0](JSON.stringify(response));
      expect(writeHtmlSpy.args[0][0]).to.equal(
        "<!--Creative 123 served by Prebid.js Header Bidding-->ad-markup"
      );
      expect(sendRequestSpy.args[0][0]).to.equal(
        "https://example.com/path?uuid=123"
      );
      expect(triggerPixelSpy.args[0][0]).to.equal(
        "https://test.prebidcache.wurl"
      );
    });

    describe("AUCTION_PRICE macro substitution", function () {
      const PREFIX = "<!--Creative 123 served by Prebid.js Header Bidding-->";

      function renderWith(adm, price) {
        response.adm = adm;
        if (price !== undefined) {
          response.price = price;
        }
        renderAmpOrMobileAd(ucTagData);
        requestCallbacks[0](JSON.stringify(response));
        return writeHtmlSpy.args[0][0];
      }

      it("should replace a single occurrence", function () {
        expect(renderWith('<img src="https://tracker.example/imp?p=${AUCTION_PRICE}">', 1.23)).to.equal(
          PREFIX + '<img src="https://tracker.example/imp?p=1.23">'
        );
      });

      it("should replace every occurrence", function () {
        const adm = '<img src="https://ssp-a.example/imp?p=${AUCTION_PRICE}">' +
          '<img src="https://ssp-b.example/imp?price=${AUCTION_PRICE}">' +
          '<script>var p = "${AUCTION_PRICE}";</script>';
        const html = renderWith(adm, 2.5);
        expect(html).to.equal(
          PREFIX + '<img src="https://ssp-a.example/imp?p=2.5">' +
          '<img src="https://ssp-b.example/imp?price=2.5">' +
          '<script>var p = "2.5";</script>'
        );
        expect(html).to.not.contain("${AUCTION_PRICE}");
      });

      it("should leave markup without the macro unchanged", function () {
        expect(renderWith('<div>no macros here</div>', 3)).to.equal(
          PREFIX + '<div>no macros here</div>'
        );
      });

      it("should remove every occurrence when no auction price is available", function () {
        const html = renderWith('<img src="https://a.example/?p=${AUCTION_PRICE}"><img src="https://b.example/?p=${AUCTION_PRICE}">');
        expect(html).to.equal(
          PREFIX + '<img src="https://a.example/?p="><img src="https://b.example/?p=">'
        );
      });

      it("should preserve unrelated macros", function () {
        const adm = '<img src="https://a.example/?p=${AUCTION_PRICE}&id=${AUCTION_ID}&cur=${AUCTION_CURRENCY}&p2=${AUCTION_PRICE}">';
        expect(renderWith(adm, 4.2)).to.equal(
          PREFIX + '<img src="https://a.example/?p=4.2&id=${AUCTION_ID}&cur=${AUCTION_CURRENCY}&p2=4.2">'
        );
      });
    });
  });
});

describe('writeAdHtml', () => {

  afterEach(() => {
    window.testScriptExecuted = undefined;
  });

  it('removes DOCTYPE from markup', () => {
    const ps = sinon.stub();
    writeAdHtml('<!DOCTYPE html><div>mock-ad</div>', ps);
    sinon.assert.calledWith(ps, sinon.match.any, '<div>mock-ad</div>')
  });

  it('removes lowercase doctype from markup', () => {
    const ps = sinon.stub();
    writeAdHtml('<!doctype html><div>mock-ad</div>', ps);
    sinon.assert.calledWith(ps, sinon.match.any, '<div>mock-ad</div>')
  });

  it('removes XML declarations from markup', () => {
    const ps = sinon.stub();
    writeAdHtml('<?xml version="1.0" encoding="UTF-8"?><div>mock-ad</div>', ps);
    sinon.assert.calledWith(ps, sinon.match.any, '<div>mock-ad</div>')
  });

  it('removes malformed XML declarations from markup', () => {
    const ps = sinon.stub();
    writeAdHtml('<?xml version="1.0"><div>mock-ad</div>', ps);
    sinon.assert.calledWith(ps, sinon.match.any, '<div>mock-ad</div>')
  });

  it('removes doctype declarations with internal subsets from markup for postscribe compatibility (see postscribe issue 358)', () => {
    const ps = sinon.stub();
    writeAdHtml('<!DOCTYPE html [<!ENTITY nbsp "&#160;">]><div>mock-ad</div>', ps);
    sinon.assert.calledWith(ps, sinon.match.any, '<div>mock-ad</div>')
  });

  it('should execute script tag inserted into the body', () => {
    const markup = '<script>window.testScriptExecuted=true;</script>'
    writeAdHtml(markup);
    expect(window.testScriptExecuted).to.equal(true);
  });
})
