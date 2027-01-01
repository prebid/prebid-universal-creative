import { renderAmpOrMobileAd } from 'src/mobileAndAmpRender';
import * as postscribeRender from 'src/postscribeRender'
import * as utils from 'src/utils';
import { expect } from 'chai';
import { writeAdHtml } from 'src/postscribeRender';


describe("renderingManager", function () {
  describe("mobile creative", function () {
    let sandbox;
    let writeHtmlSpy;
    let sendRequestStub;
    let requestCallbacks;
    let triggerPixelStub;

    beforeEach(function () {
      sandbox = sinon.createSandbox();
      requestCallbacks = [];
      writeHtmlSpy = sandbox.spy(postscribeRender, "writeAdHtml");
      sendRequestStub = sandbox.stub(utils, "sendRequest").callsFake((url, callback) => {
        requestCallbacks.push(callback);
      });
      triggerPixelStub = sandbox.stub(utils, "triggerPixel");
    });

    afterEach(function () {
      sandbox.restore();
    });

    it("should wrap mobile markup and trigger the decoded cache wurl once", function () {
      let ucTagData = {
        env: "mobile-app",
        cacheHost: "example.com",
        cachePath: "/path",
        uuid: "123",
        size: "300x250",
      };

      renderAmpOrMobileAd(ucTagData);

      const wurl = "https://tracker.example/win?id=123&price=1.25";
      let response = {
        width: 300,
        height: 250,
        crid: 123,
        adm: "<span>ad-markup</span>",
        wurl: encodeURIComponent(wurl),
      };
      requestCallbacks[0](JSON.stringify(response));
      expect(writeHtmlSpy.callCount).to.equal(1);
      const creative = document.createElement("div");
      creative.innerHTML = writeHtmlSpy.firstCall.args[0];
      const ad = creative.querySelector("span");
      expect(ad).to.exist;
      expect(ad.parentElement.style.width).to.equal("300px");
      expect(ad.parentElement.style.height).to.equal("250px");
      sinon.assert.calledOnceWithExactly(triggerPixelStub, wurl);
      expect(sendRequestStub.args[0][0]).to.equal(
        "https://example.com/path?uuid=123"
      );
    });

    it("should render mobile app creative with missing cache wurl", function () {
      let ucTagData = {
        env: "mobile-app",
        cacheHost: "example.com",
        cachePath: "/path",
        uuid: "123",
        size: "300x250",
      };

      renderAmpOrMobileAd(ucTagData);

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
      sinon.assert.notCalled(triggerPixelStub);
    });

    it("should render mobile app creative using default cacheHost and cachePath", function () {
      let ucTagData = {
        env: "mobile-app",
        uuid: "123",
        size: "300x250",
      };
      renderAmpOrMobileAd(ucTagData);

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
    let triggerPixelStub;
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
      triggerPixelStub = sandbox.stub(utils, "triggerPixel");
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
      sinon.assert.calledOnceWithExactly(triggerPixelStub, response.wurl);
    });

    it("should prefer response.price over hbPb for AUCTION_PRICE", function () {
      ucTagData.hbPb = "10.00";
      renderAmpOrMobileAd(ucTagData);
      response.price = 12.5;
      requestCallbacks[0](JSON.stringify(response));
      expect(writeHtmlSpy.args[0][0]).to.equal(
        "<!--Creative 123 served by Prebid.js Header Bidding-->ad-markup12.5"
      );
      expect(sendRequestSpy.args[0][0]).to.equal(
        "https://example.com/path?uuid=123"
      );
      sinon.assert.calledOnceWithExactly(triggerPixelStub, response.wurl);
    });

    it("should remove AUCTION_PRICE when both price and hbPb are absent", function () {
      renderAmpOrMobileAd(ucTagData);
      requestCallbacks[0](JSON.stringify(response));
      expect(writeHtmlSpy.args[0][0]).to.equal(
        "<!--Creative 123 served by Prebid.js Header Bidding-->ad-markup"
      );
      expect(sendRequestSpy.args[0][0]).to.equal(
        "https://example.com/path?uuid=123"
      );
      sinon.assert.calledOnceWithExactly(triggerPixelStub, response.wurl);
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

  const scriptMarkup = '<script id="puc-inline-script">document.currentScript.dataset.executed = "true";</script>';

  it('passes inline scripts to postscribe unchanged', () => {
    const ps = sinon.stub();
    writeAdHtml(scriptMarkup, ps);
    sinon.assert.calledOnceWithExactly(ps, document.body, scriptMarkup, sinon.match.object);
  });

  it('executes inline scripts inserted into the body by postscribe', () => {
    try {
      writeAdHtml(scriptMarkup);
      const script = document.body.querySelector('#puc-inline-script');
      expect(script).to.exist;
      expect(script.dataset.executed).to.equal('true');
    } finally {
      document.getElementById('puc-inline-script')?.remove();
    }
  });
});
