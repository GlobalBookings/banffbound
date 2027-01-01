import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from '@astrojs/compiler';
import { consentHarness, validConsent } from './lib/consent-harness.mjs';
const plain = value => JSON.parse(JSON.stringify(value));
const off = { analytics:false, advertising:false, affiliate:false };
const fresh = consentHarness({ initTracking:true });
assert.deepEqual(plain(fresh.api.getConsent()), off);
assert.equal(fresh.nodes.get('cookie-banner').hidden, false);
assert.equal(fresh.providerScripts.length, 0);
assert.deepEqual(fresh.commands[0].slice(0,2), ['consent','default']);
assert.ok(fresh.commands.filter(c=>c[0]==='consent').every(c=>Object.values(c[2]).every(v=>v==='denied')));
fresh.linkClick('https://www.expedia.ca/Hotel-Search?camref=1101l3MtWX&email=private@example.test#dates',{cta:true});
fresh.window.scrollY=1200;fresh.fire('window','scroll');fresh.advance(400000);fresh.flushTimeouts();fresh.tick();
assert.equal(fresh.commands.filter(c=>c[0]==='event'||c[0]==='config').length,0,'No pre-consent event/config queue or replay.');
assert.equal(fresh.api.hasConsent('constructor'),false);
for(const record of ['broken','{}','null','[]',validConsent({version:1}),validConsent({timestamp:0}),validConsent({analytics:'true'}),validConsent({timestamp:1793300000000+300001}),{...validConsent(),unexpected:true}]){
 const h=consentHarness({stored:record});assert.equal(h.nodes.get('cookie-banner').hidden,false);assert.equal(h.providerScripts.length,0);
}
for(const state of [off,{analytics:true,advertising:false,affiliate:false},{analytics:false,advertising:true,affiliate:false},{analytics:false,advertising:false,affiliate:true},{analytics:true,advertising:true,affiliate:true}]){
 const h=consentHarness({stored:validConsent(state),initTracking:true});assert.deepEqual(plain(h.api.getConsent()),state);assert.equal(h.nodes.get('cookie-banner').hidden,true);
 const sources=h.providerScripts.map(s=>s.src);assert.equal(sources.some(s=>s.includes('googletagmanager')),state.analytics||state.advertising);assert.equal(sources.some(s=>s.includes('googlesyndication')),state.advertising);
 h.linkClick('https://www.getyourguide.com/banff-l284/?partner_id=QW960HO&secret=never-send',{cta:true});
 assert.equal(h.commands.some(c=>c[1]==='affiliate_click'),state.analytics);assert.equal(h.commands.some(c=>c[1]==='conversion'),state.advertising);
 assert.ok(!JSON.stringify(h.commands).includes('secret=')&&!JSON.stringify(h.commands).includes('party=2'));
 assert.equal(h.commands.filter(c=>c[0]==='config'&&c[1]==='G-2DP7J42ZW0').length,state.analytics?1:0);
 assert.equal(h.commands.filter(c=>c[0]==='config'&&c[1]==='AW-17246982814').length,state.advertising?1:0);
 const count=h.providerScripts.length;h.api.initConsent();h.api.initTracking();h.fire('window','pageshow');assert.equal(h.providerScripts.length,count,'Repeated initialization must not duplicate providers.');
}
const appHomeUrl = 'https://apps.apple.com/app/apple-store/id6829106184?pt=129009564&ct=banffbound-home&mt=8';
const audioGuideUrl = 'https://apps.apple.com/ca/app/banff-audio-walk/id6831413559?pt=129009564&ct=banffbound-audio-apps-guide&mt=8';
const appEvents = harness => harness.commands.filter(command => command[1] === 'app_store_click');
const appPage = 'https://banffbound.com/banff-mobile-apps/?private=never-send';
fresh.linkClick(appHomeUrl);
assert.equal(appEvents(fresh).length, 0, 'No App Store event without analytics consent.');
const appHarness = consentHarness({ stored: validConsent({analytics:true, advertising:true}), pageHref: appPage, initTracking:true });
appHarness.linkClick('https://apps.apple.com/app/google-maps/id585027354');
appHarness.linkClick('https://apps.apple.com.example.test/app/apple-store/id6829106184');
appHarness.linkClick(appHomeUrl, {defaultPrevented:true});
assert.equal(appEvents(appHarness).length, 0, 'Unrelated stores and cancelled clicks do not count.');
const {link: appLink, prevented: appNavigationPrevented} = appHarness.linkClick(appHomeUrl + '&private=never-send');
assert.equal(appNavigationPrevented, 0, 'App Store navigation is native.');
appHarness.linkClick(audioGuideUrl, {metaKey:true});
assert.deepEqual(plain(appEvents(appHarness).map(([, , data]) => [
  data.app_store_app, data.app_store_campaign, data.page_path, data.link_url, data.send_to,
])), [
  ['BanffBound', 'banffbound-home', '/banff-mobile-apps/', 'https://apps.apple.com/app/apple-store/id6829106184', 'G-2DP7J42ZW0'],
  ['Banff Audio Walk', 'banffbound-audio-apps-guide', '/banff-mobile-apps/', 'https://apps.apple.com/ca/app/banff-audio-walk/id6831413559', 'G-2DP7J42ZW0'],
]);
appHarness.fire('document', 'auxclick', {target: appLink, button: 2});
assert.equal(appEvents(appHarness).length, 2);
appHarness.fire('document', 'auxclick', {target: appLink, button: 1});
assert.equal(appEvents(appHarness).length, 3);
appHarness.linkClick(audioGuideUrl.replace('banffbound-audio-apps-guide', 'arbitrary'));
assert.equal(appEvents(appHarness).at(-1)[2].app_store_campaign, undefined);
for (const campaign of ['banffbound-guide-banner', 'banffbound-planning-banner', 'banffbound-site-qr']) {
  const href = appHomeUrl.replace('banffbound-home', campaign);
  const denied = consentHarness({initTracking:true});
  denied.linkClick(href);
  assert.equal(appEvents(denied).length, 0);
  appHarness.linkClick(href);
  assert.equal(appEvents(appHarness).at(-1)[2].app_store_campaign, campaign);
}
assert.ok(!appHarness.commands.some(command => command[1] === 'affiliate_click' || command[1] === 'conversion'));

const paid=consentHarness({stored:validConsent({advertising:true,analytics:true}),paidLanding:true});assert.equal(paid.providerScripts.some(s=>s.src.includes('googletagmanager')),true);assert.equal(paid.providerScripts.some(s=>s.src.includes('googlesyndication')),false,'Paid booking pages keep display ads off while preserving chosen conversion measurement.');
const selected=consentHarness();selected.click('cookie-manage');assert.equal(selected.nodes.get('cookie-preferences').hidden,false);assert.ok(['analytics','advertising','affiliate'].every(k=>!selected.nodes.get('pref-'+k).checked));selected.nodes.get('pref-analytics').checked=true;selected.click('cookie-save');assert.equal(selected.api.hasConsent('analytics'),true);assert.equal(selected.api.hasConsent('advertising'),false);assert.equal(selected.providerScripts.length,1);
const returning=consentHarness({stored:selected.storage.get('bb-cookie-consent')});assert.equal(returning.api.hasConsent('analytics'),true);assert.equal(returning.nodes.get('cookie-banner').hidden,true);
const revoke=consentHarness({stored:validConsent({analytics:true,advertising:true,affiliate:true}),initTracking:true});let noticed;revoke.api.subscribeConsent(next=>noticed=next);revoke.click('cookie-reject');assert.deepEqual(plain(noticed),off);assert.equal(revoke.reloads,1);assert.equal(revoke.window['ga-disable-G-2DP7J42ZW0'],true);assert.ok(Object.values(revoke.commands.at(-1)[2]).every(v=>v==='denied'));const after=consentHarness({stored:revoke.storage.get('bb-cookie-consent')});assert.equal(after.providerScripts.length,0);assert.deepEqual(plain(after.api.getConsent()),off);
for(const blocks of [{blockRead:true,blockWrite:true},{blockWrite:true}]){const h=consentHarness(blocks);assert.equal(h.nodes.get('cookie-banner').hidden,false);assert.equal(h.providerScripts.length,0);h.click('cookie-accept');assert.equal(h.api.hasConsent('analytics'),true);assert.equal(h.api.hasConsent('affiliate'),true);assert.match(h.nodes.get('cookie-storage-status').textContent,/could not save/);assert.equal(h.nodes.get('cookie-banner').hidden,false);h.click('cookie-close');assert.equal(h.nodes.get('cookie-banner').hidden,true);}
// A failed durable write must not reload back into an old grant.
const failedRevoke=consentHarness({stored:validConsent({analytics:true,advertising:true,affiliate:true}),blockWrite:true});
failedRevoke.click('cookie-reject');assert.equal(failedRevoke.reloads,1);assert.deepEqual(plain(failedRevoke.api.getConsent()),off);
const fallbackReload=consentHarness({stored:failedRevoke.storage.get('bb-cookie-consent'),tabName:failedRevoke.window.name,blockWrite:true});assert.deepEqual(plain(fallbackReload.api.getConsent()),off);assert.equal(fallbackReload.providerScripts.length,0);
fallbackReload.fire('window','storage',{key:null,newValue:null,storageArea:{kind:'sessionStorage'}});assert.deepEqual(plain(fallbackReload.api.getConsent()),off);assert.equal(fallbackReload.providerScripts.length,0,'An unrelated sessionStorage clear cannot erase the tab denial.');
const cannotGrantByName=consentHarness({tabName:'banffbound-consent-v3:'+JSON.stringify({record:validConsent({analytics:true,advertising:true,affiliate:true}),previousName:''})});assert.deepEqual(plain(cannotGrantByName.api.getConsent()),off);assert.equal(cannotGrantByName.providerScripts.length,0);assert.equal(cannotGrantByName.nodes.get('cookie-banner').hidden,false,'A tab marker cannot grant permission or suppress a fresh choice.');
const restoredStorage=consentHarness({stored:failedRevoke.storage.get('bb-cookie-consent'),tabName:failedRevoke.window.name});restoredStorage.click('cookie-accept');assert.equal(restoredStorage.window.name,'');assert.equal(restoredStorage.api.hasConsent('analytics'),true);
const cannotClearName=consentHarness({stored:failedRevoke.storage.get('bb-cookie-consent'),tabName:failedRevoke.window.name,blockName:true});cannotClearName.click('cookie-accept');assert.equal(cannotClearName.api.hasConsent('analytics'),true,'A newer durable choice takes precedence even if an old tab marker cannot be cleared.');
const crossFallback=consentHarness({stored:validConsent({analytics:true}),blockWrite:true});crossFallback.api.saveConsent({analytics:true});crossFallback.storage.set('bb-cookie-consent',JSON.stringify({...validConsent(),timestamp:crossFallback.now+2}));crossFallback.fire('window','storage',{key:'bb-cookie-consent'});assert.equal(crossFallback.api.hasConsent('analytics'),false,'A newer cross-tab denial must override an older tab-only grant.');
const noPersistence=consentHarness({stored:validConsent({analytics:true,advertising:true}),blockWrite:true,blockName:true});noPersistence.click('cookie-reject');assert.equal(noPersistence.reloads,0,'Never automatically reload into a known stale grant when all persistence fails.');assert.equal(noPersistence.api.hasConsent('analytics'),false);assert.equal(noPersistence.providerScripts.length,0);assert.match(noPersistence.nodes.get('cookie-storage-status').textContent,/before reloading/);
const focus=consentHarness({stored:validConsent()});const footer=new focus.Element('footer-preferences');footer.dataset.openConsent='';focus.document.activeElement=footer;focus.fire('document','click',{target:footer});focus.document.activeElement=focus.nodes.get('cookie-save');focus.click('cookie-save');assert.equal(focus.document.activeElement,footer);focus.fire('document','click',{target:footer});focus.fire('document','keydown',{key:'Escape'});assert.equal(focus.document.activeElement,footer);focus.click('cookie-manage');focus.click('cookie-save');assert.equal(focus.document.activeElement,focus.nodes.get('main-content'));
const cross=consentHarness({stored:validConsent({analytics:true})});cross.storage.set('bb-cookie-consent',JSON.stringify(validConsent()));cross.fire('window','storage',{key:'bb-cookie-consent'});assert.equal(cross.reloads,1);assert.equal(cross.api.hasConsent('analytics'),false);
const expired=consentHarness({stored:validConsent({analytics:true})});expired.advance(expired.api.CONSENT_MAX_AGE_MS+1);expired.flushTimeouts();assert.equal(expired.reloads,1);assert.equal(expired.api.hasConsent('analytics'),false);assert.equal(expired.nodes.get('cookie-banner').hidden,false);
const storageEdit=consentHarness({stored:validConsent({analytics:true})});storageEdit.storage.set('bb-cookie-consent','invalid');storageEdit.fire('window','pageshow');assert.equal(storageEdit.reloads,1);assert.equal(storageEdit.nodes.get('cookie-banner').hidden,false);
const serviceError=consentHarness();serviceError.click('cookie-accept');const google=serviceError.providerScripts.find(s=>s.src.includes('googletagmanager'));google.onerror();serviceError.fire('window','pageshow');assert.equal(serviceError.providerScripts.filter(s=>s.src.includes('googletagmanager')).length,1);
const timer=consentHarness({initTracking:true});timer.advance(400000);timer.tick();timer.api.saveConsent({analytics:true});timer.advance(29000);timer.tick();assert.equal(timer.commands.filter(c=>c[1]==='time_on_page').length,0);timer.advance(1000);timer.tick();assert.equal(timer.commands.filter(c=>c[1]==='time_on_page').length,1);timer.document.hidden=true;timer.fire('document','visibilitychange');timer.advance(300000);timer.tick();assert.equal(timer.commands.filter(c=>c[1]==='time_on_page').length,1);timer.document.hidden=false;timer.fire('document','visibilitychange');timer.advance(30000);timer.tick();assert.equal(timer.commands.filter(c=>c[1]==='time_on_page').length,2);
assert.equal(timer.api.safeTrackingUrl('https://user:password@example.com/path?q=secret#x'),'https://example.com/path');assert.equal(timer.api.safeTrackingUrl(''),'');assert.equal(timer.api.safeTrackingUrl('mailto:person@example.com'),'');
const layout=await readFile('src/layouts/BaseLayout.astro','utf8');const compiled=await transform(layout,{filename:'BaseLayout.astro'});assert.deepEqual(compiled.diagnostics.filter(d=>d.severity===1),[]);assert.ok(!/<script[^>]+src=["'][^"']*(?:googletagmanager|googlesyndication)/i.test(layout));assert.ok(layout.includes('id="cookie-reject"')&&layout.includes('id="cookie-close"')&&layout.includes('initConsent();'));
for(const id of ['pref-analytics','pref-advertising','pref-affiliate'])assert.ok(!new RegExp('<input[^>]*id="'+id+'"[^>]*\\bchecked').test(layout));
console.log('Consent checks passed: fresh/declined/partial/returning/invalid/expired/blocked storage, provider gating/retry, synchronous revoke+reload, cross-tab/pageshow, no pre-consent replay, timer visibility, URL minimization and Astro contract.');
