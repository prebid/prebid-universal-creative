import { renderAmpOrMobileAd } from 'src/mobileAndAmpRender';
import * as postscribeRender from 'src/postscribeRender'
import * as utils from 'src/utils';
import { expect } from 'chai';
import {writeAdHtml} from 'src/postscribeRender';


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
      };
      requestCallbacks[0](JSON.stringify(response));
      expect(writeHtmlSpy.callCount).to.equal(1);
      expect(sendRequestStub.args[0][0]).to.equal(
        "https://prebid.adnxs.com/pbc/v1/cache?uuid=123"
      );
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

describe("AUCTION_PRICE macro in nurl and burl", function () {
  let sandbox;
  let writeHtmlSpy;
  let triggerPixelStub;
  let loadScriptStub;
  let writeAdUrlStub;
  let requestCallbacks;
  let ucTagData;

  beforeEach(function () {
    sandbox = sinon.createSandbox();
    requestCallbacks = [];
    writeHtmlSpy = sandbox.stub(postscribeRender, "writeAdHtml");
    sandbox.stub(utils, "sendRequest").callsFake((url, callback) => {
      requestCallbacks.push(callback);
    });
    triggerPixelStub = sandbox.stub(utils, "triggerPixel");
    // calls the error callback, as when mraid.js is unavailable
    loadScriptStub = sandbox.stub(utils, "loadScript").callsFake((win, src, onLoad, onError) => {
      if (onError) {
        onError();
      }
      return document.createElement("script");
    });
    writeAdUrlStub = sandbox.stub(utils, "writeAdUrl");
    ucTagData = {
      cacheHost: "example.com",
      cachePath: "/path",
      uuid: "123",
      size: "300x250",
    };
  });

  afterEach(function () {
    sandbox.restore();
  });

  function render(bid, env) {
    if (env) {
      ucTagData.env = env;
    }
    renderAmpOrMobileAd(ucTagData);
    requestCallbacks[0](JSON.stringify(Object.assign({ width: 300, height: 250, crid: 123 }, bid)));
  }

  describe("with adm", function () {
    it("should replace the macro in the nurl tracking pixel", function () {
      render({ adm: "ad", nurl: "https://ssp.example/win?p=${AUCTION_PRICE}", price: 1.5 });
      expect(writeHtmlSpy.args[0][0]).to.contain('<img src="https://ssp.example/win?p=1.5">');
    });

    it("should replace a URL-encoded macro in the nurl tracking pixel", function () {
      render({ adm: "ad", nurl: "https://ssp.example/win?p=%24%7BAUCTION_PRICE%7D", price: 1.5 });
      expect(writeHtmlSpy.args[0][0]).to.contain('<img src="https://ssp.example/win?p=1.5">');
    });

    it("should replace the macro when encodeURI is applied to the whole nurl", function () {
      const nurl = encodeURI("https://ssp.example/win?p=${AUCTION_PRICE}");
      render({ adm: "ad", nurl, price: 1.5 });
      expect(writeHtmlSpy.args[0][0]).to.contain('<img src="https://ssp.example/win?p=1.5">');
    });

    it("should replace the macro when encodeURI is applied to the whole burl", function () {
      const burl = encodeURI("https://ssp.example/bill?p=${AUCTION_PRICE}");
      render({ adm: "ad", burl, price: 1.5 });
      sinon.assert.calledWith(triggerPixelStub, "https://ssp.example/bill?p=1.5");
    });

    it("should replace the macro in burl on AMP", function () {
      render({ adm: "ad", burl: "https://ssp.example/bill?p=${AUCTION_PRICE}", price: 2 });
      sinon.assert.calledWith(triggerPixelStub, "https://ssp.example/bill?p=2");
    });

    it("should replace the macro in burl on mobile", function () {
      render({ adm: "ad", burl: "https://ssp.example/bill?p=${AUCTION_PRICE}", price: 2 }, "mobile-app");
      sinon.assert.calledWith(triggerPixelStub, "https://ssp.example/bill?p=2");
    });

    it("should replace every occurrence, literal and URL-encoded", function () {
      ucTagData.hbPb = "3.00";
      render({
        adm: "ad",
        burl: "https://ssp.example/bill?p=${AUCTION_PRICE}&r=https%3A%2F%2Fdsp.example%2F%3Fp%3D%24%7bAUCTION_PRICE%7d&q=${AUCTION_PRICE}"
      });
      sinon.assert.calledWith(triggerPixelStub, "https://ssp.example/bill?p=3.00&r=https%3A%2F%2Fdsp.example%2F%3Fp%3D3.00&q=3.00");
    });

    it("should remove the macro when no auction price is available", function () {
      render({
        adm: "ad",
        nurl: "https://ssp.example/win?p=${AUCTION_PRICE}&q=${AUCTION_PRICE}",
        burl: "https://ssp.example/bill?p=${AUCTION_PRICE}"
      });
      expect(writeHtmlSpy.args[0][0]).to.contain('<img src="https://ssp.example/win?p=&q=">');
      sinon.assert.calledWith(triggerPixelStub, "https://ssp.example/bill?p=");
    });

    it("should leave other macros unchanged", function () {
      render({ adm: "ad", burl: "https://ssp.example/bill?p=${AUCTION_PRICE}&id=${AUCTION_ID}", price: 2 });
      sinon.assert.calledWith(triggerPixelStub, "https://ssp.example/bill?p=2&id=${AUCTION_ID}");
    });
  });

  describe("without adm", function () {
    it("should replace the macro in the nurl script src on mobile", function () {
      render({ nurl: "https://ssp.example/ad?p=${AUCTION_PRICE}&q=${AUCTION_PRICE}", price: 4.2 }, "mobile-app");
      sinon.assert.calledWith(loadScriptStub, window, "https://ssp.example/ad?p=4.2&q=4.2");
    });

    it("should replace the macro in the nurl ad URL on AMP", function () {
      render({ nurl: "https://ssp.example/ad?p=%24%7BAUCTION_PRICE%7D&q=${AUCTION_PRICE}", price: 4.2 });
      sinon.assert.calledWith(writeAdUrlStub, "https://ssp.example/ad?p=4.2&q=4.2", 300, 250);
    });

    it("should remove the macro from the nurl ad URL when no auction price is available", function () {
      render({ nurl: "https://ssp.example/ad?p=${AUCTION_PRICE}" });
      sinon.assert.calledWith(writeAdUrlStub, "https://ssp.example/ad?p=", 300, 250);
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
