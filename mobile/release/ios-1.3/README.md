# BanffBound for iPhone, version 1.3.0

The four release priorities ship together in one TestFlight candidate. The app keeps the original bundle ID and version 1 trip storage. Build 12 failed Apple validation under ITMS-90683. Apple cleared build 13, but its main bundle selected the non-iOS widget fallback. Build 14 restores widget updates. Public App Review and the live App Store version are separate decisions.

## What to try

| Priority | Visitor journey | Verification |
| --- | --- | --- |
| 1.0.1 | Search for a washroom, WC or toilet. Plan a summer visit and check admission for a mixed party. | The same 132 facilities match. Off-season, complete, partial and mixed eligibility cases are covered. Two retired property links lead to clearly labelled Lake Louise alternatives. Ten obsolete tour entries are suppressed. |
| 1.1 | Find The Bison on Map, open its menu details and put it on day two. Switch tabs, close the app and reopen My Trip. | The place ID and dinner persist. Check the current query and filters before relaunch. Parking and facilities can be supporting stops. Search offers official lake transport before commercial options. |
| 1.2 | Change the starting town, driving option, ticket and date, then compare the suggested pickup and return. | Compare Roam 8X with a qualifying Super Pass, Parks Canada, Alpine Start and a tour voucher. Verify accessibility and family options. Check official operations on the travel date. |
| 1.3 | Save a lake day and reopen the saved copy. Share with another browser and import a copy into a trip. Enable the widget and try a meeting time. | The diagram is original BanffBound work. Only a date and public stop codes travel in the shared link. Booking titles and notes stay out of the widget and calendar draft. Verify that an import adds a day only after confirmation. |

The phone preview was tested at widths of 320, 375 and 430 points. Tests exercise version 1 migration, redaction, withdrawal rules, booking times, widget timeline generation, calendar dates and offline readback. A browser re-open does not establish physical airplane-mode operation.

## Editorial checks

The bundled corrections are in `src/data/corrections.json`. The [live catalogue](https://banffbound.com/visitor/catalogue.json) can correct titles, withdraw entries or pause all commercial offers. Use a strictly higher integer version for every change. Preserve prior withdrawals unless an editor deliberately restores a rechecked item. The twelve retired partner URLs are also blocked in the handoff code. New provider links require a reviewed app build.

Run from `mobile` to check the public catalogue and compare with the last successful observation.

```sh
node --import tsx release/ios-1.3/check-catalogue.mjs
```

The report goes under `research/private/banffbound-ios-13/catalogue-history` in the project root. For fixture checks, point `BB_REPORT_DIR` at a disposable directory and pass the JSON file as the first argument. Treat expired data, rollback, changed contents at the same version and malformed input as editorial issues. The app retains the last valid correction set and hides stale paid links.

The initial release audit covers 1,195 items and 1,793 links. GetYourGuide uses static platform and placement tags such as `bb_ios_tours` and `bb_ios_lakes`. Expedia and Vrbo keep their existing approved references. The report makes no provider requests. Validate bookings, cancellations and payable commission separately in provider reporting. A link opening cannot prove any of them.

## Reproduction and limits

Use the website content and commerce revisions specified by the reviewed source manifests in `mobile/release`. The current website can move independently of those inputs. Run TypeScript, the mobile tests with the pinned input files, the service worker suite and native simulator tests. Use `python3 release/ios-1.3/check-purpose.py PATH_TO_BANFFBOUND_APP_INFO_PLIST` against the compiled application. The main app and its WidgetKit extension must have matching version and build numbers and the same app group. The iOS implementation and the generic widget fallback must share the .tsx extension so Metro chooses the iOS implementation. Run `node --import tsx release/ios-1.3/check-widget.mjs MAIN_JSBUNDLE EXTENSION_RUNTIME` on the compiled app and its extension’s nested ExpoWidgets.bundle file. This verifies the actual serialized layout and 20 examples, including light and dark appearance, both widget sizes, placeholder, off, planned, timed and finished states.

The public viewer lives at [banffbound.com/visitor/](https://banffbound.com/visitor/). Regenerate a local comparison in a temporary output directory with `node --import tsx scripts/visitor.ts OUTPUT_DIRECTORY`. The existing web app, store screenshots and product pages were left in place.

Before public release, check a physical iPhone with location and notifications denied and granted, add the widget to the Home Screen, inspect a calendar draft and reopen a saved day in airplane mode. Check VoiceOver and large text, both Duo displays where available, and the provider browser with and without its companion app installed. Field-check boarding locations before claiming surveyed accuracy. The app links current [Parks Canada access information](https://parks.canada.ca/pn-np/ab/banff/visit/parkbus/louise), [reservation dates](https://parks.canada.ca/voyage-travel/reserve) and [Roam 8X information](https://roamtransit.com/schedules-routes/lake-louise-banff-express-route-8x/). Refresh the dated guidance before promoting the next season.
