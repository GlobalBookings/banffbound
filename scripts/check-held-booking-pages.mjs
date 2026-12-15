import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {parse} from 'parse5';
import {consentHarness,validConsent} from './lib/consent-harness.mjs';

const b=await build({stdin:{contents:"export * from './src/data/hotelBookingDestinations.ts';export * from './src/data/hotelDirectory.ts';export * from './src/lib/expediaLinks.ts';export * from './src/data/banffExperiences.ts';",resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'esm',logLevel:'silent'});
const api=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
const reviews=JSON.parse(await readFile('src/data/hotelConversionReviews.json','utf8'));
const hotels=api.directoryHotels.filter(h=>h.bookingReview);
assert.equal(hotels.length,41);
assert.equal(hotels.filter(h=>h.bookingReview.mode==='property').length,24);
assert.equal(hotels.filter(h=>h.bookingReview.mode!=='property').length,17);
const ref='bbe1_'+'A'.repeat(22);
function checkReferral(href,id){
 const generated=api.expediaAffiliateHref(href),u=new URL(generated),destination=api.expediaDestination(generated);
 assert.equal(u.origin,'https://expedia.com');assert.equal(u.pathname,'/affiliate');
 assert.equal(u.searchParams.get('camref'),'1101l3MtWX');assert.equal(u.searchParams.get('creativeref'),'1011l87781');
 assert.match(destination.pathname,new RegExp('\\.h'+id+'\\.Hotel-Information$'));
 const attributed=api.expediaAttributionHref(generated,ref);
 assert.ok(attributed?.includes('/pubref:'+ref+'/'));
 assert.equal(api.expediaDestination(attributed).pathname,destination.pathname);
 return generated;
}
for(const h of hotels){
 const review=reviews[h.slug],r=h.bookingReview;
 assert.equal(r.checkedOn,'2026-12-14');assert.ok(api.isHotelDirectoryIndexable(h.slug));
 assert.equal(h.sourceStatus,review.scope==='location-only'?'location-only':'reviewed');
 assert.equal(h.checkedOn,review.facts.checkedOn);assert.equal(h.address,review.facts.address||h.address);
 assert.ok(h.image&&!h.image.includes('unsplash')&&h.sourceLinks.length&&h.overview.split(/\s+/).length>=40);
 assert.equal(h.reviewScore,undefined);assert.equal(h.reviewCount,undefined);
 if(r.mode==='property')checkReferral(h.expediaUrl,r.propertyId);
 else{
  assert.ok(r.notice&&r.officialUrl);
  const options=r.externalChoices||(r.alternatives||[]).map(slug=>api.directoryHotels.find(item=>item.slug===slug));
  assert.ok(options.length>=2);
  for(const option of options){
   assert.ok(option&&option.name&&option.address&&option.image);
   const href=option.url||api.hotelBookingDestinations[option.slug]||option.expediaUrl,id=api.expediaDestination(api.expediaAffiliateHref(href))?.pathname.match(/\.h(\d+)\./)?.[1];
   assert.ok(id,h.slug+': invalid alternative '+option.name+' '+href);checkReferral(href,id);
   assert.notEqual(option.slug||option.id,h.slug,'Alternative must identify the actual separate property');
  }
 }
}
assert.equal(api.directoryHotels.find(h=>h.slug==='banff-beaver-cabins').address,'220 Beaver Street, Banff, Alberta');
const gate=api.directoryHotels.find(h=>h.slug==='banff-gate-mountain-lodge');
assert.equal(gate.name,'Banff Gate Mountain Resort');assert.match(gate.address,/Dead Man/);
const golden=api.directoryHotels.find(h=>h.slug==='kicking-horse-mountain-lodge');
assert.equal(api.hotelDirectorySchema(golden)['@type'],'CollectionPage');
assert.equal(api.hotelDirectorySchema(golden).mainEntity.numberOfItems,3);
assert.match(golden.overview,/not ski-in\/ski-out/);
const wildlife=api.banffExperienceGroups.find(g=>g.id==='wildlife-tours');
assert.equal(wildlife.primaryProductId,'1498064');assert.equal(wildlife.primary.details.launchState,'ready');
assert.equal(wildlife.primary.details.checkedAt,'2026-12-14');
assert.match(api.experienceBookingTarget(wildlife).bookingUrl,/-t1498064\//);
assert.ok(wildlife.bookingChecks.some(c=>/under nine/.test(c)));
for(const analytics of [false,true]){
 const h=consentHarness({stored:validConsent({analytics}),initTracking:true,pageHref:'https://banffbound.com/hotel-directory/malcolm-hotel/?utm_source=google&utm_medium=cpc&utm_campaign=bb_ca_hotels_7_day_test'});
 h.linkClick('#booking-options',{landingId:'banff-hotels',contentId:'malcolm-hotel',placement:'property-mobile'});
 assert.ok(!h.commands.some(c=>c[1]==='affiliate_click'),'Internal option selection must not inflate outbound clicks');
}
if(process.argv.includes('--built')){
 const walk=n=>[n,...(n.childNodes||[]).flatMap(walk)],attr=(n,k)=>n.attrs?.find(a=>a.name===k)?.value;
 for(const h of hotels){
  const ns=walk(parse(await readFile('dist/hotel-directory/'+h.slug+'/index.html','utf8'))),r=h.bookingReview;
  assert.ok(!ns.some(n=>n.tagName==='meta'&&attr(n,'name')==='robots'&&/noindex/.test(attr(n,'content'))));
  assert.ok(ns.some(n=>n.tagName==='img'&&attr(n,'src')===h.image));
  for(const placement of ['property-top','property-sidebar','property-mobile']){
   const link=ns.find(n=>n.tagName==='a'&&attr(n,'data-landing-placement')===placement);assert.ok(link,h.slug+' '+placement);
   assert.equal(attr(link,'href'),r.mode==='property'?api.expediaAffiliateHref(h.expediaUrl):'#booking-options');
   assert.equal(attr(link,'data-offer-id'),r.mode==='property'?h.slug:undefined);
   assert.equal(attr(link,'data-content-id'),h.slug);
  }
  const options=ns.filter(n=>n.tagName==='a'&&attr(n,'data-landing-placement')==='property-alternative');
  assert.equal(options.length,r.mode==='property'?0:(r.externalChoices||r.alternatives).length);
  for(const option of options){assert.equal(attr(option,'data-content-id'),h.slug);assert.ok(attr(option,'data-offer-id'));assert.ok(api.expediaDestination(attr(option,'href')));}
 }
 const wildlifeHtml=await readFile('dist/experiences/banff-wildlife-morning-evening-tours/index.html','utf8');
 const ns=walk(parse(wildlifeHtml));
 const primary=ns.filter(n=>n.tagName==='a'&&['article-top','article-mobile'].includes(attr(n,'data-landing-placement')));
 assert.equal(primary.length,2);
 for(const link of primary){assert.equal(attr(link,'data-offer-id'),'gyg-1498064');assert.equal(attr(link,'href'),api.experienceBookingTarget(wildlife).bookingUrl);}
 assert.ok(ns.some(n=>attr(n,'data-activity-booking-mobile')!==undefined));
}
console.log('Held booking destinations passed: 24 direct hotels, 17 explicit comparisons, one winter wildlife primary; referrals, attribution and native CTAs checked.');
