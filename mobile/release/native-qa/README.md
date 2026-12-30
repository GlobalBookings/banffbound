# Native iOS simulator QA

The `Native iOS Simulator QA` GitHub Actions workflow compiles the existing Expo
app as an unsigned **Release** simulator application, with embedded JavaScript.
It generates an isolated XCTest UI target in the temporary prebuilt iOS project;
it does not edit or commit app source, native runtime configuration or EAS settings.
No Apple/Expo credentials, paid runners, external device service or new plan is used.

The release workflow selects iPhone 17 Pro only with `PHONE_ONLY=1`, using
the runner's installed iOS 26 simulators and pinned Xcode 26.6. Build and test
explicitly target arm64; this standard Apple Silicon runner does not need an
x86_64 build. Each destination
must execute and pass nine real UI tests: navigation/capture of Today, Explore,
My Trip and Essentials; saving Lake Louise and verifying it after process
relaunch; changing the synthetic adult count to three and verifying it after
another process relaunch; adding the precise Lake Louise venue to day one and
verifying that association after relaunch; and saving a native offline pack,
reopening its saved status and reading a bundled guide after relaunch; searching
the tour catalogue, reading its provider/disclosure and opening and dismissing
the actual native Safari controller; and searching hotels plus a specific online
guide outside the original bundled guide set; selecting The Bison Restaurant's
actual WebView marker after search and Fit results, then verifying its native
detail, cuisine and reviewed menu action; and selecting multiple map categories,
an area and a sourced toilet, reading facilities and source details, closing the
detail, checking an invalid search and resetting all filters. The nine flows
retain their public queries and expected venue/content assertions. The map
tab must host the actual native WebView; external provider availability is not
claimed. The four original store captures precede these mutations. The three
commercial captures show the unfiltered Tours, Stays and Guides catalogues;
their trip header may reflect only the earlier synthetic test state.
Two further captures show the unfiltered map and the restaurant detail reached
from its genuine document marker. The toilet flow selects the actual native
List control and verifies its selected state before using the result list for
the precise Public Washrooms record in Lake Louise. The marker
flow cannot fall back to that result list. Reset requires all 982 bundled map
places and an observed native search value that is either empty or exactly its
observed placeholder. The receipt retains `resetSearchFieldEmpty`,
`resetFieldValue` and `resetFieldPlaceholder`; the always-present Clear button is
not used as a proxy for an empty field. Neither map flow requests location
permission or opens a menu, makes a booking or claims tile-provider availability.

After XCTest, the runner reads the actual app-created offline file from each
simulator sandbox and verifies exact canonical guide/place content plus the
UI-edited party, saved place and first-day venue. Only its hash/counts/result
are retained; the personal pack contents are not uploaded.

The phone artifact requires nine unedited native store-screen PNGs, a native
browser-handoff screenshot, a source commit and
fingerprint comparison, embedded bundle SHA-256, XCTest counts and bounded log
tails. On a test failure it also retains at most one diagnostic screenshot and
one bounded accessibility tree per device, plus bounded attachment manifests.
The extractor requires the nine named store captures from each device at the
actual expected iPhone dimensions (1206 × 2622), successful xcodebuild
exits, exactly nine passed tests per device, all nine named flow identities
in the actual result attachment manifest, and zero failures/skips/expected
failures. A separate two-device run is required for the combined screenshot pack.
Each browser capture also requires a small
executed-test observation verifying its
Done control, WebView presence and return to the BanffBound detail. Two executed
map observations per device must establish the document-marker bridge and the
actual selected List view, preserved query and filters through List → Map → List,
and facility/filter/empty-state/reset assertions, while
preserving network and permission limits.

Input evidence adds twelve bounded stages per device:
before/after pairs for the map queries `Bison`, `Public Washrooms` and the invalid
query `zzzz-no-banff-place-qa-9481`, plus commerce queries `Banff Gondola admission`
in Tours, `Fairmont Banff Springs` in Stays and `concerts show planning` in Guides.
The map receipt key and `DEVICE-map-input-SLUG-PHASE.json` names remain unchanged;
commerce records use `nativeCommerceInputObservations` and
`DEVICE-commerce-input-SECTION-SLUG-PHASE.json`. Every successful run requires all
six stages in each collection, exact section/query identities, complete native
field values both before and after dismissal, and no duplicate stage. iPhone
evidence requires a ready native keyboard and Search key before typing, followed
by the actual ready Search key for dismissal. An iPad heading fallback is valid
only when the actual visible heading was observed and its exact label matches
the map or that commerce section. Failed runs retain the actual bounded partial
stages without completing or correcting their values or claiming success.

On the 1.3 candidate the first test also toggles Next Stop on and off in My Trip
and checks for an app-reported refresh failure. Home Screen presentation still
needs device verification. Each text query is entered in one native action. A
bounded wait allows the accessibility value to settle before recording it and
pressing Search. The test never retypes a query. Each flow allows six minutes
for simulator interruptions, with a seven-minute upper limit and a one-hour
job limit. The same nine journeys and evidence requirements apply.

Missing evidence fails the job. It records alpha/transparency compatibility separately.
The existing 48 MiB total evidence limit remains unchanged. Only the small
evidence folder is uploaded for **one day**; applications, Pods,
DerivedData, full result bundles, videos and caches are excluded.

The first run starts when a PR changes this workflow/harness. Once merged, a
maintainer may use Actions → Native iOS Simulator QA → Run workflow, or:

```sh
gh workflow run native-ios-qa.yml --ref main
gh run list --workflow native-ios-qa.yml --limit 1
gh run download RUN_ID --name native-ios-simulator-qa-RUN_ID-ATTEMPT --dir /tmp/banffbound-native-qa-evidence
```

Before publishing screenshots, inspect every PNG and `receipt.json`, retain
approved release evidence before the one-day expiry, and confirm the source
matches the submitted build. Simulator success is distinct from physical-device
TestFlight validation. The browser observation records only domain or query text
that the native address UI exposes. A visible provider host alone is not partner
query or attribution proof, and a hidden address is explicitly recorded as such.
Opening the provider is limited to the public tour link: no booking, login,
consent selection or permission request is performed. This harness does not
validate location/notification permissions, real bookings, external provider
page availability, affiliate attribution, real network-offline
behavior, current map facilities/menu content, surveyed entrances, or physical
device accessibility. It never uploads to App Store Connect
or submits an app for review.

Local harness checks (no Xcode required):

```sh
python3 -m unittest discover -s mobile/release/native-qa -p '*_test.py'
bash -n mobile/release/native-qa/run-ios-qa.sh
ruby -c mobile/release/native-qa/prepare-ios-ui-tests.rb
```

## iPhone Duo

The separate Duo candidate requires Xcode 27.1 and the
actual iPhone Duo simulator on the public `xcode-27` runner. It checks the
compiled SDK and scene manifest, runs the nine native flows on the booted
display, and rotates Map to landscape while checking that its WebView and
selected tab survive. The receipt records actual capture dimensions and the
display they match. This run covers one display in two orientations.

For a store candidate, also test the following in Xcode 27.1 Device Hub on a
fresh simulator sandbox. Build the same reviewed source with the iOS 27.1 SDK.

1. Start on the outer display in portrait. Open Explore, enter a search and
   unfold. Confirm the query, focus and selected tab carry onto the inner display.
2. Open a restaurant detail from Map and close the device. Check that the sheet
   stays visible and its close control and menu link fit the safe area.
3. Rotate both displays. Check both sides of the reserved camera/status area,
   the keyboard and map controls. On the inner display, try partial folding and
   Split View while editing a trip. Reopen the trip and verify the edit persisted.
4. Capture real app screens from both displays once the flows pass. Apple lists
   portrait artwork at 1398 × 2034 for the outer display and 2007 × 2853 for the
   inner display, with dimensions reversed in landscape. Use the display's own
   capture as the source for each scenic composition.

[Apple Device Hub guidance](https://developer.apple.com/videos/play/tech-talks/111461/)
· [Apple screenshot sizes](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)

Official references checked 2026-10-30:

- [Apple screenshot sizes and no-alpha requirement](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/)
- [GitHub standard public runner billing](https://docs.github.com/en/actions/concepts/billing-and-usage)
- [Installed macOS 26 arm64 image, Xcode and simulators](https://github.com/actions/runner-images/blob/main/images/macos/macos-26-arm64-Readme.md)
- [Expo SDK 57 requirements and Xcode 27 scene caveat](https://expo.dev/changelog/sdk-57)
- [Apple native Safari controller controls and dismissal](https://developer.apple.com/documentation/safariservices/sfsafariviewcontroller/)
