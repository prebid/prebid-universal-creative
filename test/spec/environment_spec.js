import { expect } from 'chai';
import * as env from 'src/environment';
import { mocks } from 'test/helpers/mocks';
import { merge } from 'lodash';

const envMocks = {
  getWindowObject: function() {
    return {
      $sf: {
        ext: {}
      }
    }
  }
}

describe('environment module', function() {
  
  it('should return env object with proper public api', function() {
    expect(env.isMobileApp).to.exist;
    expect(env.isCrossDomain).to.exist;
    expect(env.isSafeFrame).to.exist;
    expect(env.isAmp).to.exist;
  });

  it('should detect safeframe', function() {
    const mockWin = merge(mocks.createFakeWindow('http://appnexus.com'), envMocks.getWindowObject());
    expect(env.isSafeFrame(mockWin)).to.equal(true);
  });

  it('should detect amp', function() {
		let localWindow = {
			top: {
				location: {
					toString: () => { throw new Error('error')}
				}
			}
		}
    const mockWin = merge(mocks.createFakeWindow('http://appnexus.com'), envMocks.getWindowObject(), localWindow);
    expect(env.isAmp('some-uuid', mockWin)).to.equal(true);
	});
	
  describe('findPrebid', function() {
    const id = 'bid-id';
    let owner;
    let top;
    let win;

    beforeEach(function() {
      owner = {renderAd: sinon.spy(), getBidResponseByAdId: sinon.stub().returns({adId: id})};
      top = {_pbjsGlobals: ['custom'], custom: owner};
      win = {parent: {parent: top}, top};
    });

    it('finds a renamed instance in an ancestor beyond an inaccessible frame', function() {
      const inaccessible = {parent: top};
      for (const key of ['_pbjsGlobals', '$$PREBID_GLOBAL$$']) {
        Object.defineProperty(inaccessible, key, {get() { throw new Error('cross-origin'); }});
      }
      win.parent = inaccessible;
      expect(env.findPrebid(win, id)).to.equal(owner);
    });

    it('skips stale, malformed and throwing entries and checks aliases only once', function() {
      top._pbjsGlobals = [null, 'gone', 'bad', 'broken', 'custom', 'alias'];
      Object.defineProperty(top, 'bad', {get() { throw new Error('bad getter'); }});
      top.broken = {renderAd() {}, getBidResponseByAdId() { throw new Error('unavailable'); }};
      top.alias = owner;
      expect(env.findPrebid(win, id)).to.equal(owner);
      sinon.assert.calledOnceWithExactly(owner.getBidResponseByAdId, id);
    });

    it('does not pick an unrelated configured instance in a nearer frame', function() {
      win.parent.$$PREBID_GLOBAL$$ = {renderAd() {}, getBidResponseByAdId() { return null; }};
      expect(env.findPrebid(win, id)).to.equal(owner);
    });

    it('keeps the configured instance without a lookup for the common case', function() {
      top.$$PREBID_GLOBAL$$ = owner;
      expect(env.findPrebid(win, id)).to.equal(owner);
      sinon.assert.notCalled(owner.getBidResponseByAdId);
    });

    it('leaves unverified custom globals to messaging', function() {
      delete owner.getBidResponseByAdId;
      expect(env.findPrebid(win, id)).to.equal(undefined);
    });

    it('leaves unmatched bids to messaging when neither modern instance owns them', function() {
      top.$$PREBID_GLOBAL$$ = {renderAd() {}, getBidResponseByAdId() { return null; }};
      expect(env.findPrebid(win, 'another-id')).to.equal(undefined);
    });

    it('keeps the older configured global when no registered instance matches', function() {
      const legacy = top.$$PREBID_GLOBAL$$ = {renderAd() {}};
      expect(env.findPrebid(win, 'another-id')).to.equal(legacy);
      expect(env.findPrebid(win, id)).to.equal(owner);
    });

    it('does not render twice when two instances claim the same bid', function() {
      top.$$PREBID_GLOBAL$$ = {renderAd() {}, getBidResponseByAdId() { return {adId: id}; }};
      expect(() => env.findPrebid(win, id)).to.throw('Multiple Prebid instances');
      sinon.assert.notCalled(owner.renderAd);
    });
  });

  it('should detect mobile app', function() {
    expect(env.isMobileApp('mobile-app')).to.equal(true);
  });
});


