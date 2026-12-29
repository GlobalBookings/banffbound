import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  ImageBackground,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import * as WebBrowser from "expo-web-browser";
import {
  places,
  guides,
  dataVersion,
  plannerTemplatesForApp,
  photoCredits,
  type Place,
  type Guide,
} from "./src/data/catalog";
import {
  activityById,
  activityFitsSeason,
  plannerActivities,
  plannerTemplates,
  tripPlanWarnings,
  type TripBase,
} from "./src/data/planner.generated";
import {
  calculateParkPassPlan,
  defaultParkPassInputs,
  formatParkPassMoney,
  parkPassReviewedAt,
  parkPassOptions,
} from "./src/data/parkPass.generated";
import {
  fetchEcccWeather,
  unavailableMobileWeather,
  WEATHER_MAX_AGE_MS,
  type MobileWeather,
  type WeatherArea,
} from "./src/data/weather";
import { useTripStore } from "./src/lib/useTripStore";
import {
  addActivity,
  addPlaceToDay,
  addCalendarDays,
  addDay,
  applyTemplate,
  banffDate,
  budgetTotal,
  changeSeason,
  importTripPack,
  isValidDate,
  isValidTime,
  moveActivity,
  newBookingId,
  packingItems,
  removeActivity,
  removeDay,
  removeTripDay,
  selectDayPlace,
  tripDayIndex,
  warningsForTrip,
  formatBanffDateTime,
  BANFF_TIME_POLICY,
  type AppState,
  type Booking,
  type Budget,
} from "./src/lib/trip";
import { requestReminderPermission, syncBookingReminders } from "./src/lib/notifications";
import {
  clearOfflinePack,
  saveOfflinePack,
  shareTrip,
  shareTripPack,
  pickTripPack,
} from "./src/lib/offline";
import {
  Today,
  StopTools,
  DayPanel,
  ImportDay,
  LakePlanner,
  ExploreMatches,
  calendarDraft,
  photo,
} from "./src/components/Companion";
import { DateControl } from "./src/components/DateControl";
import { refreshWidget } from "./src/lib/widget";
import { parseDay } from "./src/lib/publicDay";
import { stopKey, stopName, pinById, placeById, addStop, dayStops } from "./src/lib/places";
import { suggestedSeason } from "./src/lib/trip";
import { AppState as Lifecycle } from "react-native";
import * as Network from "expo-network";
import MapBrowser, { MapDetails } from "./src/components/MapBrowser";
import SearchInput, { type SearchInputHandle } from "./src/components/SearchInput";
import { mapPoints } from "./src/data/map.generated";
import CommerceBrowser, { RelatedCommerceLinks } from "./src/components/CommerceBrowser";
import type { CommerceSection } from "./src/data/commerce";
import { admissionGuidance } from "./src/lib/admission";
import { currentCatalogue, useCatalogueRefresh } from "./src/lib/useCatalogue";
import { handoff, type Placement } from "./src/lib/catalogue";
import { appLayout } from "./src/lib/appLayout";
import {
  Button,
  Card,
  Chip,
  Empty,
  Field,
  Loading,
  Notice,
  SectionTitle,
  baseNames,
  categoryIcons,
  categoryNames,
  colors,
  s,
  serif,
} from "./src/components/ui";

type Tab = "Today" | "Explore" | "Map" | "My Trip" | "Essentials";
type ExploreMode = "places" | CommerceSection;
const exploreModes: { id: ExploreMode; title: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: "places", title: "Places", icon: "compass-outline" },
  { id: "tours", title: "Tours & tickets", icon: "ticket-outline" },
  { id: "stays", title: "Stays", icon: "bed-outline" },
  { id: "guides", title: "Guides", icon: "book-outline" },
  { id: "extras", title: "Trip extras", icon: "bag-outline" },
];
type Panel =
  | { type: "lake" }
  | { type: "day"; day: number }
  | { type: "receive"; code: string }
  | { type: "pin"; id: string }
  | { type: "activity-detail"; activityId: string }
  | { type: "place"; place: Place }
  | { type: "guide"; guide: Guide }
  | { type: "activities"; day: number }
  | { type: "booking"; booking?: Booking }
  | {
      type:
        | "settings"
        | "templates"
        | "budget"
        | "pass"
        | "offline"
        | "privacy"
        | "saved"
        | "about"
        | "import"
        | "reset";
    };
const tabIcons: Record<Tab, keyof typeof Ionicons.glyphMap> = {
  Today: "sunny-outline",
  Explore: "compass-outline",
  Map: "map-outline",
  "My Trip": "calendar-outline",
  Essentials: "grid-outline",
};
const pictures = {
  lake: require("./assets/lake.jpg"),
  moraine: require("./assets/moraine.jpg"),
  town: require("./assets/town.jpg"),
  winter: require("./assets/winter.jpg"),
  canmore: require("./assets/canmore.jpg"),
  gondola: require("./assets/gondola.jpg"),
  food: require("./assets/food.jpg"),
};
function picture(place: Place) {
  if (place.id === "lake-louise") return photo.louise;
  if (place.id === "moraine-lake") return photo.moraine;
  if (place.id === "minnewanka") return photo.minnewanka;
  if (place.category === "lakes")
    return place.name.includes("Moraine") ? pictures.moraine : pictures.lake;
  if (place.area === "canmore") return pictures.canmore;
  if (place.category === "food") return pictures.food;
  if (place.category === "winter") return pictures.winter;
  if (place.name.includes("Gondola")) return pictures.gondola;
  return pictures.town;
}
function dateLabel(date: string, short = false) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    month: short ? "short" : "long",
    day: "numeric",
    ...(!short ? { weekday: "long" as const } : {}),
  }).format(new Date(`${date}T12:00:00Z`));
}
function openUrl(url: string) {
  if (!/^https:\/\//.test(url)) return;
  void Linking.openURL(url).catch(() =>
    Alert.alert("Unable to open link", "Check your connection and try again."),
  );
}
async function openCommerceUrl(raw: string, placement: Placement = "place") {
  const url = handoff(currentCatalogue().items, raw, Platform.OS, placement);
  if (!url) {
    Alert.alert("Link unavailable", "Please choose a booking link from the BanffBound directory.");
    return;
  }
  try {
    if (Platform.OS === "web") {
      (globalThis as any).open(url, "_blank", "noopener,noreferrer");
      return;
    }
    // A browser session preserves partner attribution; a universal-link handoff
    // can open a provider app whose affiliate programme does not support it.
    let browserPackage: string | undefined;
    if (Platform.OS === "android") {
      const available = await WebBrowser.getCustomTabsSupportingBrowsersAsync();
      const supporting = available.browserPackages.filter((name) =>
        available.servicePackages.includes(name),
      );
      browserPackage =
        [available.preferredBrowserPackage, available.defaultBrowserPackage, ...supporting].find(
          (name) => !!name && supporting.includes(name),
        ) || undefined;
      if (!browserPackage) {
        Alert.alert(
          "Browser needed",
          "Install or enable a browser that supports secure custom tabs, then try this booking link again.",
        );
        return;
      }
    }
    const result = await WebBrowser.openBrowserAsync(url, {
      ...(browserPackage ? { browserPackage } : {}),
      toolbarColor: colors.pine,
      controlsColor: colors.pine,
      showTitle: true,
      enableBarCollapsing: true,
    });
    if (result.type === "locked") {
      Alert.alert("Browser already open", "Close the current booking page, then try again.");
    }
  } catch {
    Alert.alert(
      "Unable to open booking page",
      "Check your connection and try again. Bookings open in your browser.",
    );
  }
}
function distance(a: { latitude: number; longitude: number }, p: Place) {
  if (p.latitude === undefined || p.longitude === undefined) return Infinity;
  const r = Math.PI / 180,
    dlat = (p.latitude - a.latitude) * r,
    dlon = (p.longitude - a.longitude) * r;
  return (
    6371 *
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin(dlat / 2) ** 2 +
          Math.cos(a.latitude * r) * Math.cos(p.latitude * r) * Math.sin(dlon / 2) ** 2,
      ),
    )
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <BanffApp />
    </SafeAreaProvider>
  );
}
function BanffApp() {
  useCatalogueRefresh();
  const { state, ready, error, update, reset } = useTripStore();
  const [undo, setUndo] = useState<{ before: AppState; after: AppState } | null>(null);
  const [expanded, expandMap] = useState(false);
  const [visitedMap, setVisitedMap] = useState(false);
  const [queries, setQueries] = useState<Partial<Record<CommerceSection, string>>>({});
  const [libraries, setLibraries] = useState<CommerceSection[]>([]);
  const positions = useRef<Record<string, number>>({});
  const [tab, setTab] = useState<Tab>("Today");
  const [exploreMode, setExploreMode] = useState<ExploreMode>("places");
  const scrollKey = tab === "Explore" ? exploreMode : tab;
  const fullMap = tab === "Map" && expanded;
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!ready) return;
    try {
      refreshWidget(state);
    } catch {
      if (state.widget) setToast("Your widget could not refresh. Reopen My Trip and retry.");
    }
  }, [ready, state, revision]);
  useEffect(() => {
    const open = (url: string | null) => {
      if (url?.startsWith("banffbound://day/") && parseDay(url))
        setPanel({ type: "receive", code: url });
    };
    void Linking.getInitialURL()
      .then(open)
      .catch(() => {});
    const link = Linking.addEventListener("url", (e) => open(e.url));
    const active = Lifecycle.addEventListener("change", (v) => {
      if (v === "active") setRevision((n) => n + 1);
    });
    return () => {
      link.remove();
      active.remove();
    };
  }, []);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [search, setSearch] = useState("");
  const placeSearchInput = useRef<SearchInputHandle>(null);
  const [category, setCategory] = useState("all");
  const [area, setArea] = useState("all");
  const [savedOnly, setSavedOnly] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [position, setPosition] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [locationMessage, setLocationMessage] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(true);
  const scroll = useRef<ScrollView>(null);
  const [{ width, height }, setShellSize] = useState({ width: 0, height: 0 });
  const { bottom } = useSafeAreaInsets();
  const { sidebarWidth, contentPadding, twoColumns, mapHeight } = appLayout(width, height, bottom);
  const hasSidebar = sidebarWidth > 0;
  useEffect(() => {
    let current = true;
    if (ready)
      void syncBookingReminders(state.bookings, state.remindersEnabled)
        .then((result) => {
          if (current && result.denied) {
            update((s) => ({ ...s, remindersEnabled: false }));
            setToast("Reminders are off. Check notification permissions in Settings.");
          }
        })
        .catch(() => setToast("Reminders could not be updated. Check notification permissions."));
    return () => {
      current = false;
    };
  }, [state.bookings, ready, state.remindersEnabled, revision, update]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const y = fullMap ? 0 : positions.current[scrollKey] || 0;
    const id = requestAnimationFrame(() => scroll.current?.scrollTo({ y, animated: false }));
    return () => cancelAnimationFrame(id);
  }, [scrollKey, fullMap]);
  useEffect(() => {
    if (Platform.OS !== "web") {
      const refresh = (n: Network.NetworkState) =>
        setOnline(n.isConnected !== false && n.isInternetReachable !== false);
      void Network.getNetworkStateAsync()
        .then(refresh)
        .catch(() => {});
      const listener = Network.addNetworkStateListener(refresh);
      return () => listener.remove();
    }
    const win = globalThis as any;
    const refresh = () => setOnline(win.navigator.onLine);
    refresh();
    win.addEventListener("online", refresh);
    win.addEventListener("offline", refresh);
    return () => {
      win.removeEventListener("online", refresh);
      win.removeEventListener("offline", refresh);
    };
  }, []);
  const visible = useMemo(
    () =>
      places
        .filter(
          (p) =>
            (category === "all" || p.category === category) &&
            (area === "all" || p.area === area) &&
            (!savedOnly || state.savedPlaceIds.includes(p.id)) &&
            (!search ||
              `${p.name} ${p.description} ${categoryNames[p.category]} ${baseNames[p.area]}`
                .toLowerCase()
                .includes(search.toLowerCase())),
        )
        .sort((a, b) => (position ? distance(position, a) - distance(position, b) : 0)),
    [search, category, area, savedOnly, state.savedPlaceIds, position],
  );
  const toggleSave = (id: string) =>
    update((prev) => ({
      ...prev,
      savedPlaceIds: prev.savedPlaceIds.includes(id)
        ? prev.savedPlaceIds.filter((v) => v !== id)
        : [...prev.savedPlaceIds, id],
    }));
  const navigate = (next: Tab) => {
    if (next === "Map") setVisitedMap(true);
    setTab(next);
    setPanel(null);
  };
  const browse = (section: CommerceSection, query?: string) => {
    if (query !== undefined) setQueries((prev) => ({ ...prev, [section]: query }));
    setLibraries((prev) => (prev.includes(section) ? prev : [...prev, section]));
    setExploreMode(section);
    navigate("Explore");
  };
  const book = (booking: Booking) => setPanel({ type: "booking", booking });
  const lakes = () => {
    const lakeIndex = state.trip.days.findIndex(
      (ids, i) =>
        ids.some((id) => ["lake", "moraine", "agnes"].includes(id)) ||
        state.stops[i]?.includes("lake-louise"),
    );
    if (lakeIndex >= 0 && state.lake.ticket === "none" && state.lake.day === 0 && lakeIndex !== 0)
      update((prev) => ({ ...prev, lake: { ...prev.lake, day: lakeIndex } }));
    setPanel({ type: "lake" });
  };
  const inspect = (id: string) => {
    const place = placeById.get(id);
    if (place) setPanel({ type: "place", place });
    else if (pinById.has(id)) setPanel({ type: "pin", id });
  };
  const tools = (id: string, insideMap = false) => (
    <StopTools
      state={state}
      update={update}
      toggle={toggleSave}
      id={id}
      openBooking={insideMap ? undefined : book}
    />
  );
  const remove = (op: Parameters<Update>[0]) => {
    const after = update(op);
    if (after) {
      setUndo({ before: state, after });
      setToast("Removed · Undo");
    }
  };
  useEffect(() => {
    if (!undo) return;
    if (!ready || state !== undo.after || toast !== "Removed · Undo") {
      setUndo(null);
      if (toast === "Removed · Undo") setToast("");
    }
  }, [state, ready, toast, undo]);
  const dayIndex = tripDayIndex(state);
  const shownDay = dayIndex ?? 0;
  const dayIds = state.trip.days[shownDay] || [];
  const warnings = warningsForTrip(state);
  const featured = places
    .filter(
      (p) =>
        ["lakes", "attractions", "winter"].includes(p.category) &&
        p.season !== (state.trip.season === "winter" ? "summer" : "winter"),
    )
    .slice(0, 4);
  const openActivity = (id: string, day: number) => {
    const place = places.find((p) => p.id === state.dayPlaces[`${day}:${id}`]);
    if (place) setPanel({ type: "place", place });
    else setPanel({ type: "activity-detail", activityId: id });
  };
  async function locate() {
    setLocationMessage("Finding your location…");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        setLocationMessage("Location is off. You can still choose an area and browse every place.");
        return;
      }
      const result = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setPosition(result.coords);
      setLocationMessage(
        "Places with coordinates are sorted by distance. Distances are straight-line estimates.",
      );
    } catch {
      setLocationMessage("Your location is unavailable. Choose an area instead.");
    }
  }
  async function download(snapshot: AppState = state) {
    setBusy(true);
    try {
      const result = await saveOfflinePack(snapshot);
      update((prev) => ({ ...prev, downloadedAt: result.savedAt }));
      setToast(result.message);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Could not save this trip. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function enableReminders() {
    try {
      const allowed = await requestReminderPermission();
      if (!allowed) {
        setToast(
          Platform.OS === "web"
            ? "Booking reminders are available in the iPhone and Android apps."
            : "Notifications are off. Enable them in device settings to use reminders.",
        );
        return;
      }
      update((prev) => ({ ...prev, remindersEnabled: true }));
      const result = await syncBookingReminders(state.bookings, true);
      setToast(
        `${result.scheduled} upcoming reminder${result.scheduled === 1 ? "" : "s"} scheduled. All booking times use Banff time.`,
      );
    } catch {
      setToast("Reminders could not be enabled. Check your device settings.");
    }
  }
  if (!ready) return <Loading />;
  return (
    <SafeAreaView style={a.safe} edges={["top", "left", "right"]}>
      <StatusBar style="dark" />
      <View
        style={[a.shell, hasSidebar && a.wideShell]}
        onLayout={({ nativeEvent: { layout } }) => {
          setShellSize((previous) =>
            previous.width === layout.width && previous.height === layout.height
              ? previous
              : { width: layout.width, height: layout.height },
          );
        }}
      >
        {hasSidebar && (
          <SafeAreaView edges={["bottom"]} style={[a.sidebar, { width: sidebarWidth }]}>
            <ScrollView contentContainerStyle={a.sidebarContent}>
              <View style={a.brandRow}>
                <Image source={require("./assets/icon.png")} style={a.logo} />
                <Text style={a.wordmark}>BanffBound</Text>
              </View>
              <Text style={[s.eyebrow, { marginTop: 10, marginBottom: 42 }]}>
                A LITTLE CLOSER TO THE MOUNTAINS
              </Text>
              {(Object.keys(tabIcons) as Tab[]).map((name) => (
                <Pressable
                  key={name}
                  accessibilityRole="tab"
                  accessibilityLabel={name}
                  aria-selected={tab === name}
                  accessibilityState={{ selected: tab === name }}
                  onPress={() => navigate(name)}
                  style={[a.sideItem, tab === name && { backgroundColor: colors.pale }]}
                >
                  <Ionicons name={tabIcons[name]} size={22} color={colors.pine} />
                  <Text
                    style={{
                      color: colors.pine,
                      fontWeight: tab === name ? "700" : "400",
                      fontSize: 15,
                    }}
                  >
                    {name}
                  </Text>
                </Pressable>
              ))}
              <View style={{ flex: 1 }} />
              <Notice>Made for your time in Banff, Lake Louise & Canmore.</Notice>
              <Pressable
                onPress={() => setPanel({ type: "privacy" })}
                accessibilityRole="button"
                style={{ marginTop: 24 }}
              >
                <Text style={s.link}>Privacy & your data</Text>
              </Pressable>
            </ScrollView>
          </SafeAreaView>
        )}
        <View style={a.main}>
          {!fullMap && (
            <View style={a.header}>
              <View style={a.headerCopy}>
                <Text style={s.eyebrow}>
                  {tab === "Today"
                    ? "YOUR ROCKIES COMPANION"
                    : tab === "My Trip"
                      ? "A LITTLE PLANNING. A LOT OF POSSIBILITY."
                      : "BANFF · LAKE LOUISE · CANMORE"}
                </Text>
                <Text style={a.pageTitle}>
                  {tab === "Today"
                    ? "Hello, adventure."
                    : tab === "Explore"
                      ? "Find your kind of Banff."
                      : tab === "Map"
                        ? "Get your bearings."
                        : tab === "My Trip"
                          ? "Your trip, your pace."
                          : "The useful little things."}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open trip settings"
                onPress={() => setPanel({ type: "settings" })}
                style={a.profile}
              >
                <Ionicons name="options-outline" size={22} color={colors.pine} />
              </Pressable>
            </View>
          )}
          <ScrollView
            ref={scroll}
            scrollEventThrottle={100}
            onScroll={(event) => {
              if (!fullMap) positions.current[scrollKey] = event.nativeEvent.contentOffset.y;
            }}
            style={{ flex: 1 }}
            contentContainerStyle={[
              a.content,
              {
                paddingHorizontal: fullMap ? 0 : width < 370 ? 12 : contentPadding,
                gap: tab === "Map" ? 8 : 18,
              },
            ]}
            keyboardShouldPersistTaps="handled"
          >
            {error && <Notice icon="warning-outline">{error}</Notice>}
            {!online && (
              <Notice icon="cloud-offline-outline">
                You're offline. Your saved trip and bundled guides are here; maps and external links
                need a connection.
              </Notice>
            )}
            {tab === "Today" && (
              <>
                <Today
                  state={state}
                  update={update}
                  settings={() => setPanel({ type: "settings" })}
                  day={(day) => setPanel({ type: "day", day })}
                  lakes={lakes}
                  trip={() => navigate("My Trip")}
                  book={book}
                  nearby={() => {
                    navigate("Map");
                    void locate();
                  }}
                  conditions={<WeatherCard area={state.trip.base} />}
                />
                <Card style={a.pineCard}>
                  <View style={s.row}>
                    <Ionicons name="trail-sign-outline" size={28} color={colors.gold} />
                    <View style={{ flex: 1 }}>
                      <Text style={[s.h2, { color: colors.white }]}>Before you head out</Text>
                      <Text
                        style={{
                          color: "#d8e3d9",
                          fontSize: 14,
                          lineHeight: 22,
                          marginTop: 7,
                        }}
                      >
                        A quick check makes a better mountain day.
                      </Text>
                    </View>
                  </View>
                  <View style={[s.wrap, { marginTop: 18 }]}>
                    <Button
                      title="Official weather"
                      variant="secondary"
                      small
                      icon="cloud-outline"
                      onPress={() =>
                        openUrl("https://weather.gc.ca/en/location/index.html?coords=51.18,-115.57")
                      }
                    />
                    <Button
                      title="Road reports"
                      variant="secondary"
                      small
                      icon="car-outline"
                      onPress={() => openUrl("https://511.alberta.ca/")}
                    />
                    <Button
                      title="Trail conditions"
                      variant="secondary"
                      small
                      icon="trail-sign-outline"
                      onPress={() =>
                        openUrl(
                          "https://parks.canada.ca/pn-np/ab/banff/activ/randonnee-hiking/etat-sentiers-trail-conditions",
                        )
                      }
                    />
                  </View>
                  <Text
                    style={{
                      fontSize: 12,
                      color: "#bccfc4",
                      lineHeight: 19,
                      marginTop: 15,
                    }}
                  >
                    Official reports open with a connection. A saved plan does not confirm current
                    access or conditions.
                  </Text>
                </Card>
                <Card style={{ backgroundColor: colors.pale, gap: 13 }}>
                  <Text style={s.eyebrow}>MAKE MORE OF YOUR MOUNTAIN DAYS</Text>
                  <Text style={s.h2}>Find the experience. Make it yours.</Text>
                  <Text style={s.body}>
                    Browse tours, compare places to stay and find your next good read. Check dates
                    and book with our travel partners.
                  </Text>
                  <View style={s.wrap}>
                    <Button
                      title="Tours & tickets"
                      icon="ticket-outline"
                      onPress={() => browse("tours")}
                    />
                    <Button
                      title="Find a stay"
                      icon="bed-outline"
                      variant="secondary"
                      onPress={() => browse("stays")}
                    />
                    <Button
                      title="All travel guides"
                      icon="book-outline"
                      variant="ghost"
                      onPress={() => browse("guides")}
                    />
                  </View>
                  <Text style={[s.body, { fontSize: 11, lineHeight: 17 }]}>
                    Affiliate booking links may earn BanffBound a commission. The provider handles
                    your booking and payment.
                  </Text>
                </Card>
              </>
            )}
            {tab === "Explore" && (
              <ScrollView
                testID="explore-mode-strip"
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
              >
                {exploreModes.map((mode) => (
                  <Chip
                    key={mode.id}
                    label={mode.title}
                    icon={mode.icon}
                    selected={exploreMode === mode.id}
                    onPress={() => {
                      if (mode.id === "places") setExploreMode("places");
                      else browse(mode.id);
                    }}
                  />
                ))}
              </ScrollView>
            )}
            {libraries.map((section) => (
              <View
                key={section}
                style={
                  tab === "Explore" && exploreMode === section ? undefined : { display: "none" }
                }
              >
                <CommerceBrowser
                  key={section + (queries[section] || "")}
                  initialQuery={queries[section]}
                  section={section}
                  onOpenUrl={(url) => openCommerceUrl(url, section)}
                  twoColumns={twoColumns}
                />
              </View>
            ))}
            {visitedMap && (
              <View style={tab === "Map" ? undefined : { display: "none" }}>
                <MapBrowser
                  tools={(p) => tools(stopKey(p), true)}
                  lakes={lakes}
                  expanded={expanded}
                  expand={() => expandMap((v) => !v)}
                  onOpenUrl={openUrl}
                  onOpenCommerceUrl={(url) => openCommerceUrl(url, "map")}
                  focusPlaceId={selectedPlace?.id}
                  position={position}
                  onLocate={locate}
                  locationMessage={locationMessage}
                  twoColumns={twoColumns}
                  mapHeight={fullMap ? Math.max(260, height - bottom - 155) : mapHeight}
                />
              </View>
            )}
            {tab === "Explore" && exploreMode === "places" && (
              <>
                <SearchInput
                  ref={placeSearchInput}
                  initialQuery={search}
                  onSearch={setSearch}
                  accessibilityLabel="Search places"
                  testID="places-search"
                  placeholder="Places, washrooms, shuttles, tours…"
                />
                <ExploreMatches
                  query={search}
                  select={inspect}
                  lakes={lakes}
                  library={(section) => browse(section, search)}
                />
                <View style={s.wrap}>
                  <Button
                    title="Nearby"
                    icon="locate-outline"
                    variant="secondary"
                    small
                    onPress={() => void locate()}
                  />
                  <Button
                    title="Saved places"
                    icon="bookmark-outline"
                    variant="ghost"
                    small
                    onPress={() => setPanel({ type: "saved" })}
                  />
                  <Button small variant="ghost" title="Map view" onPress={() => navigate("Map")} />
                </View>
                {!!locationMessage && <Notice>{locationMessage}</Notice>}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8, paddingBottom: 3 }}
                >
                  {[
                    "all",
                    "lakes",
                    "walks",
                    "attractions",
                    "food",
                    "winter",
                    "stays",
                    "essentials",
                  ].map((key) => (
                    <Chip
                      key={key}
                      label={categoryNames[key]}
                      icon={categoryIcons[key]}
                      selected={category === key}
                      onPress={() => setCategory(key)}
                    />
                  ))}
                </ScrollView>
                <View style={[s.wrap, { alignItems: "center" }]}>
                  {["all", "banff", "louise", "canmore"].map((key) => (
                    <Chip
                      key={key}
                      label={key === "all" ? "All areas" : baseNames[key as TripBase]}
                      selected={area === key}
                      onPress={() => setArea(key)}
                    />
                  ))}
                  <Chip
                    label="Saved"
                    icon="bookmark-outline"
                    selected={savedOnly}
                    onPress={() => setSavedOnly(!savedOnly)}
                  />
                </View>
                <View style={s.sectionTitle}>
                  <Text style={[s.h2, s.sectionTitleText]}>A place for every kind of day</Text>
                  <Text style={[s.body, s.sectionTitleAction]}>{visible.length}</Text>
                </View>
                {!visible.length ? (
                  <Empty
                    title="A little further afield?"
                    body="Try a different area or category, or clear your search."
                    action="Reset filters"
                    onPress={() => {
                      placeSearchInput.current?.clear();
                      setSearch("");
                      setArea("all");
                      setCategory("all");
                      setSavedOnly(false);
                    }}
                  />
                ) : (
                  <View style={[a.placeGrid, twoColumns && a.twoCols]}>
                    {visible.map((place) => (
                      <PlaceCard
                        key={place.id}
                        place={place}
                        saved={state.savedPlaceIds.includes(place.id)}
                        onSave={() => toggleSave(place.id)}
                        onPress={() => setPanel({ type: "place", place })}
                        wide={twoColumns}
                      />
                    ))}
                  </View>
                )}
              </>
            )}
            {tab === "My Trip" && (
              <>
                <Card>
                  <View style={[s.row, { justifyContent: "space-between" }]}>
                    <View>
                      <Text style={s.eyebrow}>YOUR {state.trip.season.toUpperCase()} GETAWAY</Text>
                      <Text style={[s.h2, { marginTop: 7 }]}>
                        {state.trip.days.length} days in the Rockies
                      </Text>
                      <Text style={[s.body, { marginTop: 7 }]}>
                        {dateLabel(state.startDate, true)} · {baseNames[state.trip.base]} ·{" "}
                        {state.trip.transport === "drive" ? "With a car" : "Car-free"}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Edit trip details"
                      onPress={() => setPanel({ type: "settings" })}
                    >
                      <Ionicons name="create-outline" size={25} color={colors.green} />
                    </Pressable>
                  </View>
                  <View style={[s.wrap, { marginTop: 20 }]}>
                    <Button
                      title="Trip details"
                      variant="secondary"
                      small
                      icon="options-outline"
                      onPress={() => setPanel({ type: "settings" })}
                    />
                    <Button
                      title="Trip ideas"
                      variant="ghost"
                      small
                      icon="sparkles-outline"
                      onPress={() => setPanel({ type: "templates" })}
                    />
                    <Button
                      title="Share"
                      variant="ghost"
                      small
                      icon="share-outline"
                      onPress={() => void shareTrip(state).catch((e) => setToast(e.message))}
                    />
                  </View>
                </Card>
                <View style={s.wrap}>
                  <Button
                    title="Share or save a day"
                    small
                    onPress={() => setPanel({ type: "day", day: shownDay })}
                  />
                  <Button
                    title="Open day code"
                    small
                    variant="secondary"
                    onPress={() => setPanel({ type: "receive", code: "" })}
                  />
                  <Button title="Lake planner" small variant="secondary" onPress={lakes} />
                  {Platform.OS === "ios" && (
                    <Chip
                      label={state.widget ? "Next stop widget on" : "Enable next stop widget"}
                      selected={state.widget}
                      onPress={() => update((v) => ({ ...v, widget: !v.widget }))}
                    />
                  )}
                </View>
                {Platform.OS === "ios" && (
                  <Text style={s.body}>
                    Add the BanffBound widget from your Home Screen. When enabled, it shows planned
                    stop names or task types and times. Booking titles and notes stay private.
                  </Text>
                )}
                {state.trip.days.map((ids, index) => (
                  <View key={index}>
                    <SectionTitle
                      title={`Day ${index + 1} · ${dateLabel(addCalendarDays(state.startDate, index), true)}`}
                      action={state.trip.days.length > 1 ? "Remove day" : undefined}
                      onPress={() => remove((prev) => removeTripDay(prev, index))}
                    />
                    <Card>
                      {ids.length ? (
                        ids.map((id, activityIndex) => (
                          <View key={id}>
                            <ActivityRow
                              id={id}
                              index={activityIndex}
                              placeId={state.dayPlaces[`${index}:${id}`]}
                              onPress={() => openActivity(id, index)}
                            />
                            <View
                              style={{
                                flexDirection: "row",
                                gap: 14,
                                flexWrap: "wrap",
                                marginLeft: 20,
                                marginBottom: 16,
                              }}
                            >
                              {activityIndex > 0 && (
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={`Move ${activityById[id].name} earlier`}
                                  onPress={() =>
                                    update((prev) => ({
                                      ...prev,
                                      trip: moveActivity(prev.trip, index, activityIndex, -1),
                                    }))
                                  }
                                >
                                  <Text style={s.link}>↑ Earlier</Text>
                                </Pressable>
                              )}
                              {activityIndex < ids.length - 1 && (
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={`Move ${activityById[id].name} later`}
                                  onPress={() =>
                                    update((prev) => ({
                                      ...prev,
                                      trip: moveActivity(prev.trip, index, activityIndex, 1),
                                    }))
                                  }
                                >
                                  <Text style={s.link}>↓ Later</Text>
                                </Pressable>
                              )}
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Remove ${activityById[id].name}`}
                                onPress={() =>
                                  remove((prev) => ({
                                    ...prev,
                                    trip: removeActivity(prev.trip, index, id),
                                  }))
                                }
                              >
                                <Text style={[s.link, { color: colors.muted }]}>Remove</Text>
                              </Pressable>
                            </View>
                          </View>
                        ))
                      ) : (
                        <Text style={[s.body, { marginBottom: 18 }]}>
                          Room for a rest, a spontaneous coffee or a new adventure.
                        </Text>
                      )}
                      <Button
                        title={
                          ids.length >= 3 ? "Day is full · three outings maximum" : "Add an outing"
                        }
                        disabled={ids.length >= 3}
                        variant="secondary"
                        icon="add-outline"
                        onPress={() => setPanel({ type: "activities", day: index })}
                      />
                      {(state.stops[index] || []).map((id) => (
                        <View key={id} style={[s.row, { marginTop: 12 }]}>
                          <View style={{ flex: 1 }}>
                            <Button
                              title={stopName(id) || "Retired stop"}
                              small
                              variant="ghost"
                              onPress={() => inspect(id)}
                            />
                          </View>
                          <Button
                            title="Remove"
                            variant="ghost"
                            small
                            onPress={() =>
                              remove((v) => ({
                                ...v,
                                stops: {
                                  ...v.stops,
                                  [index]: v.stops[index].filter((x) => x !== id),
                                },
                              }))
                            }
                          />
                        </View>
                      ))}
                      <Button
                        title="Day card and backup plan"
                        variant="ghost"
                        small
                        onPress={() => setPanel({ type: "day", day: index })}
                      />
                    </Card>
                  </View>
                ))}
                {state.trip.days.length < 7 && (
                  <Button
                    title="Add another day"
                    variant="ghost"
                    icon="add-outline"
                    onPress={() => update((prev) => ({ ...prev, trip: addDay(prev.trip) }))}
                  />
                )}
                {warnings.length > 0 && (
                  <View>
                    <SectionTitle title="A little planning advice" />
                    <Card style={{ gap: 13 }}>
                      {warnings.map((warning, index) => (
                        <Text key={index} style={[s.body, { fontSize: 13 }]}>
                          • {warning}
                        </Text>
                      ))}
                    </Card>
                  </View>
                )}
                <View>
                  <SectionTitle
                    title="Bookings & little reminders"
                    action="Add"
                    onPress={() => setPanel({ type: "booking" })}
                  />
                  {!state.bookings.length ? (
                    <Empty
                      icon="ticket-outline"
                      title="Keep the details together"
                      body="Add reservation times, transport tasks and meeting-point notes. You control your checklist."
                      action="Add a booking task"
                      onPress={() => setPanel({ type: "booking" })}
                    />
                  ) : (
                    <Card style={{ gap: 18 }}>
                      {state.bookings.map((booking) => (
                        <View key={booking.id}>
                          <View style={s.row}>
                            <Pressable
                              accessibilityRole="checkbox"
                              accessibilityState={{
                                checked: booking.markedBooked,
                              }}
                              aria-checked={booking.markedBooked}
                              accessibilityLabel={booking.title}
                              onPress={() =>
                                update((prev) => ({
                                  ...prev,
                                  bookings: prev.bookings.map((b) =>
                                    b.id === booking.id
                                      ? { ...b, markedBooked: !b.markedBooked }
                                      : b,
                                  ),
                                }))
                              }
                              hitSlop={9}
                            >
                              <Ionicons
                                name={booking.markedBooked ? "checkbox" : "square-outline"}
                                size={24}
                                color={colors.green}
                              />
                            </Pressable>
                            <View style={{ flex: 1 }}>
                              <Text style={s.h3}>{booking.title}</Text>
                              <Text style={s.body}>
                                {booking.date ? dateLabel(booking.date, true) : "Date to confirm"}
                                {booking.time ? ` · ${booking.time} Banff time` : ""}
                              </Text>
                              <Text style={[s.body, { fontSize: 12 }]}>
                                {booking.markedBooked
                                  ? "Marked booked by you"
                                  : "Still on your checklist"}
                              </Text>
                              {!!booking.notes && (
                                <Text style={[s.body, { fontSize: 13 }]}>{booking.notes}</Text>
                              )}
                              {booking.time && Platform.OS !== "web" && (
                                <Button
                                  title="Calendar draft"
                                  variant="ghost"
                                  small
                                  onPress={() => void calendarDraft(booking)}
                                />
                              )}
                            </View>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Edit ${booking.title}`}
                              onPress={() => setPanel({ type: "booking", booking })}
                              hitSlop={9}
                            >
                              <Ionicons name="create-outline" size={20} color={colors.green} />
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Delete ${booking.title}`}
                              onPress={() =>
                                remove((prev) => ({
                                  ...prev,
                                  bookings: prev.bookings.filter((b) => b.id !== booking.id),
                                }))
                              }
                            >
                              <Ionicons name="trash-outline" size={19} color={colors.muted} />
                            </Pressable>
                          </View>
                        </View>
                      ))}
                      <Button
                        title={
                          state.remindersEnabled
                            ? "Refresh device reminders"
                            : "Enable device reminders"
                        }
                        variant="secondary"
                        icon="notifications-outline"
                        onPress={enableReminders}
                      />
                      {state.remindersEnabled && (
                        <Button
                          variant="ghost"
                          title="Disable reminders"
                          onPress={() => update((s) => ({ ...s, remindersEnabled: false }))}
                        />
                      )}
                      <Text style={[s.body, { fontSize: 12 }]}>
                        The next 60 timed tasks can remind you 30 minutes early. Checklist entries
                        are your notes, not confirmation from an operator. Reminders run on your
                        device and use Banff time.
                      </Text>
                    </Card>
                  )}
                </View>
                <View>
                  <SectionTitle title="Pack a little peace of mind" />
                  <Card style={{ gap: 18 }}>
                    {packingItems.map((item) => (
                      <Pressable
                        key={item.id}
                        accessibilityRole="checkbox"
                        accessibilityState={{
                          checked: state.checkedPackingIds.includes(item.id),
                        }}
                        aria-checked={state.checkedPackingIds.includes(item.id)}
                        onPress={() =>
                          update((prev) => ({
                            ...prev,
                            checkedPackingIds: prev.checkedPackingIds.includes(item.id)
                              ? prev.checkedPackingIds.filter((v) => v !== item.id)
                              : [...prev.checkedPackingIds, item.id],
                          }))
                        }
                        style={[s.row, { alignItems: "flex-start" }]}
                      >
                        <Ionicons
                          name={
                            state.checkedPackingIds.includes(item.id)
                              ? "checkbox"
                              : "square-outline"
                          }
                          size={23}
                          color={colors.green}
                        />
                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              color: colors.ink,
                              fontSize: 14,
                              fontWeight: "600",
                            }}
                          >
                            {item.title}
                          </Text>
                          <Text style={[s.body, { fontSize: 12, lineHeight: 19, marginTop: 4 }]}>
                            {item.detail}
                          </Text>
                        </View>
                      </Pressable>
                    ))}
                  </Card>
                </View>
                <View style={s.wrap}>
                  <Button
                    title="Trip budget"
                    variant="secondary"
                    icon="wallet-outline"
                    onPress={() => setPanel({ type: "budget" })}
                  />
                  <Button
                    title="Save offline"
                    icon="cloud-download-outline"
                    onPress={() => setPanel({ type: "offline" })}
                  />
                </View>
              </>
            )}
            {tab === "Essentials" && (
              <>
                <Button title="Check lake transport" icon="bus-outline" onPress={lakes} />

                <View style={[a.placeGrid, twoColumns && a.twoCols]}>
                  {[
                    {
                      title: "Park-pass planner",
                      body: "Compare admission for your party and journey.",
                      icon: "ticket-outline" as const,
                      type: "pass" as const,
                    },
                    {
                      title: "Your trip budget",
                      body: "Keep your own CAD estimates in one place.",
                      icon: "wallet-outline" as const,
                      type: "budget" as const,
                    },
                    {
                      title: "Ready for offline",
                      body: "Keep your trip and guides within reach.",
                      icon: "cloud-download-outline" as const,
                      type: "offline" as const,
                    },
                    {
                      title: "Saved places",
                      body: "A little collection of your kind of Banff.",
                      icon: "bookmark-outline" as const,
                      type: "saved" as const,
                    },
                  ].map((item) => (
                    <Pressable
                      key={item.title}
                      accessibilityRole="button"
                      onPress={() => setPanel({ type: item.type })}
                      style={{ width: twoColumns ? "48%" : "100%" }}
                    >
                      <Card style={{ minHeight: 135, gap: 8 }}>
                        <Ionicons name={item.icon} size={23} color={colors.green} />
                        <Text style={s.h3}>{item.title}</Text>
                        <Text style={[s.body, { fontSize: 13, lineHeight: 19 }]}>{item.body}</Text>
                      </Card>
                    </Pressable>
                  ))}
                </View>
                <View>
                  <SectionTitle title="Good to know before you go" />
                  <Card>
                    {guides.map((guide, index) => (
                      <Pressable
                        key={guide.id}
                        accessibilityRole="button"
                        onPress={() => setPanel({ type: "guide", guide })}
                        style={[
                          a.guideRow,
                          index < guides.length - 1 && {
                            borderBottomWidth: 1,
                            borderBottomColor: colors.line,
                          },
                        ]}
                      >
                        <View style={a.roundIcon}>
                          <Ionicons name="book-outline" size={19} color={colors.green} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              fontSize: 15,
                              fontWeight: "600",
                              color: colors.ink,
                            }}
                          >
                            {guide.title}
                          </Text>
                          <Text numberOfLines={1} style={[s.body, { fontSize: 12 }]}>
                            {guide.summary}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={17} color={colors.muted} />
                      </Pressable>
                    ))}
                  </Card>
                </View>
                <Card>
                  <SectionTitle title="Useful connections" />
                  {[
                    {
                      name: "Parks Canada visitor information",
                      url: "https://parks.canada.ca/pn-np/ab/banff",
                    },
                    {
                      name: "Roam public transit",
                      url: "https://roamtransit.com/",
                    },
                    {
                      name: "Road conditions · 511 Alberta",
                      url: "https://511.alberta.ca/",
                    },
                    {
                      name: "Official Banff weather · ECCC",
                      url: "https://weather.gc.ca/en/location/index.html?coords=51.18,-115.57",
                    },
                    {
                      name: "Town of Banff events",
                      url: "https://banff.ca/Calendar.aspx",
                    },
                  ].map((item) => (
                    <Pressable
                      accessibilityRole="link"
                      key={item.name}
                      onPress={() => openUrl(item.url)}
                      style={[
                        s.row,
                        {
                          justifyContent: "space-between",
                          paddingVertical: 13,
                        },
                      ]}
                    >
                      <Text style={[s.link, { flex: 1 }]}>{item.name}</Text>
                      <Ionicons name="open-outline" size={17} color={colors.green} />
                    </Pressable>
                  ))}
                </Card>
                <Notice icon="call-outline">
                  For an emergency, call 911 where a connection is available. Mobile coverage is
                  limited in parts of the park; prepare for your actual outing.
                </Notice>
                <View style={s.wrap}>
                  <Button
                    title="Privacy & your data"
                    variant="ghost"
                    small
                    onPress={() => setPanel({ type: "privacy" })}
                  />
                  <Button
                    title="About BanffBound"
                    variant="ghost"
                    small
                    onPress={() => setPanel({ type: "about" })}
                  />
                  <Button
                    title="Import a saved trip"
                    variant="ghost"
                    small
                    onPress={() => setPanel({ type: "import" })}
                  />
                </View>
                <Card style={{ backgroundColor: colors.pale, gap: 13 }}>
                  <Text style={s.h2}>The rest of your trip, in one place.</Text>
                  <Text style={s.body}>
                    Explore the full BanffBound library and compare tours, hotels, holiday rentals
                    and practical trip extras.
                  </Text>
                  <View style={s.wrap}>
                    <Button
                      title="Browse tours"
                      small
                      icon="ticket-outline"
                      onPress={() => browse("tours")}
                    />
                    <Button
                      title="Hotels & stays"
                      small
                      variant="secondary"
                      icon="bed-outline"
                      onPress={() => browse("stays")}
                    />
                    <Button
                      title="Online guides"
                      small
                      variant="secondary"
                      icon="book-outline"
                      onPress={() => browse("guides")}
                    />
                    <Button
                      title="Cars & packing"
                      small
                      variant="ghost"
                      icon="bag-outline"
                      onPress={() => browse("extras")}
                    />
                  </View>
                  <Notice>
                    Full guides and partner booking pages need a connection. Your saved field notes
                    and trip stay on this device.
                  </Notice>
                </Card>
                <Text style={[s.body, { textAlign: "center", fontSize: 11 }]}>
                  BanffBound 1.3 · Content {dataVersion}
                </Text>
              </>
            )}
            <View style={{ height: 20 }} />
          </ScrollView>
          {!hasSidebar && (
            <SafeAreaView edges={["bottom"]} style={a.bottomBar}>
              <View style={{ flexDirection: "row" }}>
                {(Object.keys(tabIcons) as Tab[]).map((name) => (
                  <Pressable
                    key={name}
                    accessibilityRole="tab"
                    accessibilityLabel={name}
                    aria-selected={tab === name}
                    accessibilityState={{ selected: tab === name }}
                    onPress={() => navigate(name)}
                    style={a.bottomItem}
                  >
                    <View style={[a.tabIcon, tab === name && { backgroundColor: colors.pale }]}>
                      <Ionicons
                        name={tabIcons[name]}
                        size={23}
                        color={tab === name ? colors.pine : colors.muted}
                      />
                    </View>
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: tab === name ? "700" : "400",
                        color: tab === name ? colors.pine : colors.muted,
                        marginTop: 3,
                      }}
                    >
                      {name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </SafeAreaView>
          )}
        </View>
      </View>
      {!!toast && (
        <Pressable
          accessibilityRole={undo ? "button" : "alert"}
          accessibilityLiveRegion="polite"
          onPress={() => {
            if (ready && undo) update((latest) => (latest === undo.after ? undo.before : latest));
            setToast("");
          }}
          style={a.toast}
        >
          <Text style={{ color: colors.white, lineHeight: 21, fontSize: 14 }}>{toast}</Text>
        </Pressable>
      )}
      {panel && (
        <Modal
          visible
          transparent
          animationType="slide"
          supportedOrientations={["portrait", "landscape"]}
          onRequestClose={() => setPanel(null)}
        >
          <SafeAreaProvider>
            <KeyboardAvoidingView
              accessibilityViewIsModal
              behavior={Platform.OS === "ios" ? "padding" : undefined}
              style={a.modalBackdrop}
            >
              <SafeAreaView style={a.modal}>
                <View style={a.modalHeader}>
                  <Text style={[s.eyebrow, s.sectionTitleText]}>
                    BANFFBOUND · MADE FOR YOUR TRIP
                  </Text>
                  {panel.type === "settings" && Platform.OS === "ios" && (
                    <Pressable
                      accessibilityRole="button"
                      onPress={Keyboard.dismiss}
                      style={a.hideKeyboard}
                    >
                      <Text style={s.link}>Hide keyboard</Text>
                    </Pressable>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close panel"
                    onPress={() => setPanel(null)}
                    style={a.closeButton}
                  >
                    <Ionicons name="close" size={24} color={colors.pine} />
                  </Pressable>
                </View>
                <ScrollView
                  key={panel.type}
                  testID="trip-panel-content"
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={a.modalContent}
                >
                  {panel.type === "lake" && (
                    <LakePlanner
                      state={state}
                      update={update}
                      online={online}
                      busy={busy}
                      openBooking={book}
                      offer={(url) => openCommerceUrl(url, "lakes")}
                      save={() => {
                        const i = state.lake.day;
                        let next = addStop(state, i, "lake-louise");
                        if (
                          state.lake.moraine &&
                          state.trip.season === "summer" &&
                          /^(06|07|08|09|10)$/.test(addCalendarDays(state.startDate, i).slice(5, 7))
                        )
                          next = addStop(next, i, "moraine-lake");
                        if (
                          !dayStops(next, i).some(
                            (x) => x.id === "lake-louise" || x.activity === "lake",
                          )
                        ) {
                          Alert.alert("Free a stop first");
                          return;
                        }
                        update(() => next);
                        setPanel(null);
                        void download(next);
                      }}
                    />
                  )}
                  {panel.type === "day" && (
                    <DayPanel
                      state={state}
                      update={update}
                      initial={panel.day}
                      openBooking={book}
                      openLake={(day) => {
                        update((prev) => ({ ...prev, lake: { ...prev.lake, day } }));
                        setPanel({ type: "lake" });
                      }}
                      save={() => {
                        setPanel(null);
                        void download();
                      }}
                      busy={busy}
                    />
                  )}
                  {panel.type === "receive" && (
                    <ImportDay
                      initial={panel.code}
                      state={state}
                      update={update}
                      done={() => navigate("My Trip")}
                    />
                  )}
                  {panel.type === "pin" && pinById.has(panel.id) && (
                    <MapDetails
                      selected={pinById.get(panel.id)!}
                      tools={tools(panel.id)}
                      onOpenUrl={openUrl}
                      onOpenCommerceUrl={(url) => openCommerceUrl(url, "place")}
                    />
                  )}
                  {panel.type === "place" && (
                    <>
                      <Image source={picture(panel.place)} style={a.detailImage} />
                      <Text style={s.eyebrow}>
                        {categoryNames[panel.place.category].toUpperCase()} ·{" "}
                        {baseNames[panel.place.area].toUpperCase()}
                      </Text>
                      <Text style={s.h1}>{panel.place.name}</Text>
                      <Text style={s.body}>{panel.place.description}</Text>
                      {tools(panel.place.id)}
                      {panel.place.durationHours && (
                        <Text style={s.link}>Allow {panel.place.durationHours}h</Text>
                      )}
                      {pinById.get(panel.place.id)?.menuUrl && (
                        <Button
                          title="View the venue menu"
                          onPress={() => openUrl(pinById.get(panel.place.id)!.menuUrl!)}
                        />
                      )}
                      {pinById.has(panel.place.id) && (
                        <Button
                          title="Map details and facilities"
                          variant="secondary"
                          onPress={() => setPanel({ type: "pin", id: panel.place.id })}
                        />
                      )}
                      {["lake-louise", "moraine-lake"].includes(panel.place.id) && (
                        <Button title="Plan lake transport" onPress={lakes} />
                      )}
                      {panel.place.bookingRequired && (
                        <Notice icon="ticket-outline">
                          Check whether a reservation is required for your date and chosen service.
                        </Notice>
                      )}
                      {panel.place.tips.map((tip, i) => (
                        <Text key={i} style={s.body}>
                          • {tip}
                        </Text>
                      ))}
                      {panel.place.offlineGuideId &&
                        guides.find((g) => g.id === panel.place.offlineGuideId) && (
                          <Button
                            title="Read the offline guide"
                            variant="secondary"
                            icon="book-outline"
                            onPress={() =>
                              setPanel({
                                type: "guide",
                                guide: guides.find((g) => g.id === panel.place.offlineGuideId)!,
                              })
                            }
                          />
                        )}
                      <RelatedCommerceLinks placeId={panel.place.id} onOpenUrl={openCommerceUrl} />
                      <Button
                        title="Read the BanffBound guide"
                        icon="open-outline"
                        variant="secondary"
                        onPress={() => openUrl(panel.place.guideUrl)}
                      />
                      <Button
                        title="Check the official source"
                        icon="open-outline"
                        variant="ghost"
                        onPress={() => openUrl(panel.place.sourceUrl)}
                      />
                      {mapPoints.some((point) => point.relatedPlaceId === panel.place.id) && (
                        <Button
                          title="Show on map"
                          icon="map-outline"
                          variant="ghost"
                          onPress={() => {
                            setSelectedPlace(panel.place);
                            navigate("Map");
                          }}
                        />
                      )}
                      <Text style={[s.body, { fontSize: 11 }]}>
                        Reviewed {panel.place.reviewedAt}.{" "}
                        {["lake-louise", "minnewanka", "moraine-lake"].includes(panel.place.id)
                          ? "Location photograph."
                          : "Illustrative area image."}{" "}
                        {panel.place.coordinateNote || ""}
                      </Text>
                    </>
                  )}
                  {panel.type === "guide" && (
                    <>
                      <Text style={s.eyebrow}>THE OFFLINE FIELD NOTES</Text>
                      <Text style={s.h1}>{panel.guide.title}</Text>
                      <Text style={s.body}>{panel.guide.summary}</Text>
                      {panel.guide.sections.map((section, index) => (
                        <View key={index} style={{ gap: 9 }}>
                          <Text style={s.h2}>{section.title}</Text>
                          <Text style={s.body}>{section.body}</Text>
                        </View>
                      ))}
                      <Button
                        title="Check the official source"
                        variant="secondary"
                        icon="open-outline"
                        onPress={() => openUrl(panel.guide.sourceUrl)}
                      />
                      <Text style={[s.body, { fontSize: 11 }]}>
                        Reviewed {panel.guide.reviewedAt}. Saved guidance is not a current
                        conditions report.
                      </Text>
                    </>
                  )}
                  {panel.type === "activity-detail" && (
                    <>
                      <Text style={s.eyebrow}>YOUR ITINERARY IDEA</Text>
                      <Text style={s.h1}>{activityById[panel.activityId].name}</Text>
                      <Text style={s.body}>{activityById[panel.activityId].description}</Text>
                      <Notice>
                        Allow {activityById[panel.activityId].hours} hours for the activity, plus
                        travel and breaks. Check operations and return arrangements for your date.
                      </Notice>
                      <RelatedCommerceLinks
                        activityId={panel.activityId}
                        onOpenUrl={(url) => openCommerceUrl(url, "activity")}
                      />
                      <Button
                        title="Read the BanffBound guide"
                        variant="secondary"
                        icon="book-outline"
                        onPress={() =>
                          openUrl(`https://banffbound.com${activityById[panel.activityId].guide}`)
                        }
                      />
                      <Button
                        title="Check the official source"
                        variant="ghost"
                        icon="open-outline"
                        onPress={() => openUrl(activityById[panel.activityId].source)}
                      />
                      {places.some((p) => p.plannerActivityId === panel.activityId) && (
                        <>
                          <Text style={s.h2}>Explore places for this outing</Text>
                          {places
                            .filter((p) => p.plannerActivityId === panel.activityId)
                            .map((place) => (
                              <Button
                                key={place.id}
                                title={place.name}
                                variant="secondary"
                                onPress={() => setPanel({ type: "place", place })}
                              />
                            ))}
                        </>
                      )}
                    </>
                  )}
                  {panel.type === "settings" && (
                    <TripSettings
                      state={state}
                      update={update}
                      done={() => {
                        setPanel(null);
                        setToast("Trip details saved on this device.");
                      }}
                    />
                  )}
                  {panel.type === "templates" && (
                    <>
                      <Text style={s.h1}>A starting point for good days.</Text>
                      <Text style={s.body}>
                        Choose a reviewed itinerary, then make it yours. Applying an idea replaces
                        your day-by-day outings; your bookings and saved places stay here.
                      </Text>
                      {plannerTemplates
                        .filter((t) => plannerTemplatesForApp.includes(t.id))
                        .map((template) => (
                          <Card key={template.id} style={{ gap: 12 }}>
                            <Text style={s.eyebrow}>
                              {template.season.toUpperCase()} · {template.days.length} DAYS
                            </Text>
                            <Text style={s.h2}>{template.name}</Text>
                            <Text style={s.body}>{template.description}</Text>
                            <Button
                              title="Use this itinerary"
                              variant="secondary"
                              onPress={() => {
                                update((prev) => ({
                                  ...prev,
                                  trip: applyTemplate(prev.trip, template.id),
                                  dayPlaces: {},
                                  stops: {},
                                  lake: { ...prev.lake, day: 0, ticket: "none", moraine: false },
                                }));
                                navigate("My Trip");
                                setToast(
                                  "Itinerary added. Check the days against your dates and transport.",
                                );
                              }}
                            />
                          </Card>
                        ))}
                    </>
                  )}
                  {panel.type === "activities" && (
                    <>
                      <Text style={s.h1}>Make room for something good.</Text>
                      <Text style={s.body}>
                        Add an outing to day {panel.day + 1}. Allow extra time for transfers and
                        breaks.
                      </Text>
                      {plannerActivities
                        .filter(
                          (p) =>
                            activityFitsSeason(p, state.trip.season) &&
                            !state.trip.days[panel.day].includes(p.id),
                        )
                        .map((activity) => (
                          <Card key={activity.id} style={{ gap: 10 }}>
                            <Text style={s.h3}>
                              {activity.icon} {activity.name}
                            </Text>
                            <Text style={s.body}>{activity.description}</Text>
                            <Text style={s.eyebrow}>
                              {baseNames[activity.area].toUpperCase()} · ALLOW {activity.hours}H
                            </Text>
                            <Button
                              title="Add to this day"
                              variant="secondary"
                              small
                              onPress={() => {
                                update((prev) => ({
                                  ...prev,
                                  trip: addActivity(prev.trip, panel.day, activity.id),
                                }));
                                setPanel(null);
                              }}
                            />
                          </Card>
                        ))}
                    </>
                  )}
                  {panel.type === "budget" && <BudgetPanel state={state} update={update} />}
                  {panel.type === "pass" && <PassPanel state={state} />}
                  {panel.type === "booking" && (
                    <BookingPanel
                      state={state}
                      booking={panel.booking}
                      onSave={(booking) => {
                        update((prev) => ({
                          ...prev,
                          bookings: prev.bookings.some((b) => b.id === booking.id)
                            ? prev.bookings.map((b) => (b.id === booking.id ? booking : b))
                            : [...prev.bookings, booking],
                        }));
                        setPanel(null);
                        setToast(
                          "Booking task saved. Confirm the actual reservation with your operator.",
                        );
                      }}
                    />
                  )}
                  {panel.type === "offline" && (
                    <>
                      <View style={a.roundIcon}>
                        <Ionicons name="cloud-download-outline" size={27} color={colors.green} />
                      </View>
                      <Text style={s.h1}>A little less signal. A little more freedom.</Text>
                      <Text style={s.body}>
                        Your app includes {guides.length} guides and {places.length} place
                        summaries. Save your personal trip before you head out, then reopen it
                        without a connection.
                      </Text>
                      <Card style={{ gap: 13 }}>
                        {[
                          "Your editable itinerary and saved places",
                          "Original guides and practical planning notes",
                          "Your packing list, budget and booking notes",
                        ].map((t) => (
                          <View key={t} style={s.row}>
                            <Ionicons name="checkmark-circle" size={20} color={colors.green} />
                            <Text style={[s.body, { flex: 1 }]}>{t}</Text>
                          </View>
                        ))}
                      </Card>
                      <Notice>
                        Online maps, directions, current reports, external guides and booking
                        websites need a connection. Offline content does not confirm that a route or
                        service is operating.
                      </Notice>
                      {state.downloadedAt && (
                        <Text style={s.body}>
                          Last saved {new Date(state.downloadedAt).toLocaleString()}. Save again
                          after changing your trip.
                        </Text>
                      )}
                      <Button
                        title={busy ? "Saving your trip…" : "Save trip for offline"}
                        icon="download-outline"
                        onPress={() => void download()}
                        disabled={busy}
                      />
                      <Button
                        title="Share a trip summary"
                        variant="secondary"
                        icon="share-outline"
                        onPress={() => void shareTrip(state).catch((e) => setToast(e.message))}
                      />
                      <Button
                        title="Export personal backup (.json)"
                        variant="ghost"
                        icon="document-text-outline"
                        onPress={() => void shareTripPack(state).catch((e) => setToast(e.message))}
                      />
                      <Text style={[s.body, { fontSize: 12 }]}>
                        Backups include your budget, party, saved places and booking times. Titles
                        and private notes are excluded. Keep the file private. Use a day link to
                        share public stops instead.
                      </Text>
                    </>
                  )}
                  {panel.type === "saved" && (
                    <>
                      <Text style={s.h1}>Your little collection.</Text>
                      {state.savedPlaceIds.length ? (
                        <View style={{ gap: 15 }}>
                          {state.savedPlaceIds
                            .filter((id) => !placeById.has(id) && pinById.has(id))
                            .map((id) => (
                              <Button
                                key={id}
                                title={stopName(id)!}
                                variant="secondary"
                                onPress={() => inspect(id)}
                              />
                            ))}
                          {places
                            .filter((p) => state.savedPlaceIds.includes(p.id))
                            .map((place) => (
                              <PlaceCard
                                key={place.id}
                                place={place}
                                saved
                                onSave={() => toggleSave(place.id)}
                                onPress={() => setPanel({ type: "place", place })}
                              />
                            ))}
                        </View>
                      ) : (
                        <Empty
                          icon="bookmark-outline"
                          title="Keep what catches your eye"
                          body="Tap the bookmark on a place to keep it here."
                          action="Find a favourite"
                          onPress={() => navigate("Explore")}
                        />
                      )}
                    </>
                  )}
                  {panel.type === "privacy" && (
                    <PrivacyPanel
                      onReset={() => setPanel({ type: "reset" })}
                      onDisableReminders={async () => {
                        update((prev) => ({
                          ...prev,
                          remindersEnabled: false,
                        }));
                        await syncBookingReminders([], false);
                        setToast("Device reminders switched off.");
                      }}
                    />
                  )}
                  {panel.type === "reset" && (
                    <>
                      <Text style={s.h1}>Clear this device's trip?</Text>
                      <Text style={s.body}>
                        This removes your itinerary, booking notes, saved places, packing
                        selections, budget and offline trip file from this device. It does not
                        cancel bookings with operators.
                      </Text>
                      <Button title="Keep my trip" onPress={() => setPanel(null)} />
                      <Button
                        title="Clear my trip and notes"
                        variant="danger"
                        onPress={async () => {
                          try {
                            await syncBookingReminders([], false);
                            await clearOfflinePack();
                            await reset();
                            setPanel(null);
                            setToast("Your trip and notes have been cleared from this device.");
                          } catch {
                            setToast("Some data could not be cleared. Please try again.");
                          }
                        }}
                      />
                    </>
                  )}
                  {panel.type === "import" && (
                    <ImportPanel
                      onImport={(next) => {
                        update(() => next);
                        navigate("My Trip");
                        setToast("Trip imported on this device.");
                      }}
                    />
                  )}
                  {panel.type === "about" && (
                    <>
                      <Text style={s.eyebrow}>BANFFBOUND</Text>
                      <Text style={s.h1}>For the days you'll remember.</Text>
                      <Text style={s.body}>
                        An independent trip companion for Banff, Lake Louise and Canmore. We bring
                        the practical details together so you can make more of your time in the
                        mountains.
                      </Text>
                      <Text style={s.body}>
                        BanffBound is independent of Parks Canada, transit providers and activity
                        operators. Official conditions and operator terms remain the source for
                        current access and reservations.
                      </Text>
                      <Button
                        title="Visit BanffBound"
                        variant="secondary"
                        onPress={() => openUrl("https://banffbound.com")}
                      />
                      <Button
                        title="Get help or suggest a correction"
                        variant="ghost"
                        onPress={() => openUrl("https://banffbound.com/contact")}
                      />
                      <Text style={s.h3}>Images & sources</Text>
                      <Text style={s.body}>
                        Bundled scenic images are reused from the BanffBound editorial library and
                        illustrate the area. Place records link to their reviewed information
                        sources. Some images are illustrative rather than a precise view of the
                        selected place.
                      </Text>
                      <Text style={[s.body, { fontSize: 11 }]}>
                        Photographs by Colin Hobson, David Wirzba, Charles Aldus and Tevin Trinh via
                        Unsplash. Route sketches by BanffBound. Version 1.3.0 · {dataVersion}
                      </Text>
                    </>
                  )}
                </ScrollView>
              </SafeAreaView>
            </KeyboardAvoidingView>
          </SafeAreaProvider>
        </Modal>
      )}
    </SafeAreaView>
  );
}

function WeatherCard({ area }: { area: WeatherArea }) {
  const [weather, setWeather] = useState<MobileWeather>(() => unavailableMobileWeather(area));
  const [refreshing, setRefreshing] = useState(false);
  const [tick, setTick] = useState(Date.now());
  const refresh = async () => {
    setRefreshing(true);
    const next = await fetchEcccWeather(area);
    setWeather(next);
    setTick(Date.now());
    setRefreshing(false);
  };
  useEffect(() => {
    let active = true;
    setWeather(unavailableMobileWeather(area));
    setRefreshing(true);
    void fetchEcccWeather(area).then((next) => {
      if (active) {
        setWeather(next);
        setRefreshing(false);
        setTick(Date.now());
      }
    });
    const timer = setInterval(() => {
      if (active) {
        setTick(Date.now());
        void fetchEcccWeather(area).then((next) => {
          if (active) setWeather(next);
        });
      }
    }, 15 * 60000);
    const expiryTimer = setInterval(() => {
      if (active) setTick(Date.now());
    }, 60000);
    return () => {
      active = false;
      clearInterval(timer);
      clearInterval(expiryTimer);
    };
  }, [area]);
  const current =
    weather.available &&
    weather.observedAt &&
    tick - Date.parse(weather.observedAt) <= WEATHER_MAX_AGE_MS;
  return (
    <Card>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>A LOOK OUTSIDE · {baseNames[area].toUpperCase()}</Text>
          <Text style={[s.h2, { marginTop: 8 }]}>
            {current
              ? `${weather.temperature?.toFixed(1)}°C${/not observed|unavailable/i.test(weather.condition) ? "" : " · " + weather.condition}`
              : refreshing
                ? "Checking the official observation…"
                : "Check the weather before you go"}
          </Text>
          <Text style={[s.body, { fontSize: 12, marginTop: 6 }]}>
            {current
              ? `${weather.station} · observed ${formatBanffDateTime(new Date(weather.observedAt!), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} Banff time`
              : "An observation is unavailable here. Open the official report for the latest information."}
          </Text>
        </View>
        <Ionicons name="partly-sunny-outline" size={30} color={colors.gold} />
      </View>
      <View style={[s.wrap, { marginTop: 15 }]}>
        <Button
          title="Official weather"
          variant="secondary"
          small
          icon="open-outline"
          onPress={() => openUrl(weather.sourceUrl)}
        />
        <Button
          title={refreshing ? "Checking…" : "Refresh"}
          variant="ghost"
          small
          onPress={refresh}
          disabled={refreshing}
        />
      </View>
      <Text style={[s.body, { fontSize: 10, marginTop: 12 }]}>
        Environment and Climate Change Canada · observations expire after three hours. Conditions
        can differ at elevation.
      </Text>
    </Card>
  );
}
function ActivityRow({
  id,
  index,
  onPress,
  placeId,
}: {
  id: string;
  index: number;
  onPress: () => void;
  placeId?: string;
}) {
  const activity = activityById[id];
  const place = places.find((p) => p.id === placeId);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[s.row, { alignItems: "flex-start", paddingVertical: 10 }]}
    >
      <View style={a.activityIndex}>
        <Text style={{ color: colors.green, fontSize: 12, fontWeight: "700" }}>
          {String(index + 1).padStart(2, "0")}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text
          style={{
            color: colors.ink,
            fontSize: 15,
            fontWeight: "600",
            lineHeight: 22,
          }}
        >
          {place?.name || activity.name}
        </Text>
        <Text style={[s.body, { fontSize: 12 }]}>
          {baseNames[place?.area || activity.area]} · Allow {activity.hours}h
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.muted} />
    </Pressable>
  );
}
function PlaceCard({
  place,
  saved,
  onSave,
  onPress,
  wide = false,
  mapAction,
}: {
  place: Place;
  saved: boolean;
  onSave: () => void;
  onPress: () => void;
  wide?: boolean;
  mapAction?: () => void;
}) {
  return (
    <View style={[a.placeCard, wide && { width: "48%" }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View ${place.name}`}
        onPress={onPress}
      >
        <Image source={picture(place)} style={a.placeImage} />
        <View style={a.placeBody}>
          <Text style={s.eyebrow}>
            {baseNames[place.area].toUpperCase()} · {categoryNames[place.category].toUpperCase()}
          </Text>
          <Text style={[s.h2, { fontSize: 22, lineHeight: 27, marginTop: 8 }]}>{place.name}</Text>
          <Text numberOfLines={2} style={[s.body, { fontSize: 13, lineHeight: 20, marginTop: 8 }]}>
            {place.description}
          </Text>
          <View style={[s.row, { justifyContent: "space-between", marginTop: 13 }]}>
            <Text style={[s.body, { fontSize: 11 }]}>
              {place.season === "all"
                ? "Across the seasons"
                : place.season === "winter"
                  ? "Winter idea"
                  : "Summer idea"}
            </Text>
            <Ionicons name="arrow-forward" size={18} color={colors.green} />
          </View>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${saved ? "Unsave" : "Save"} ${place.name}`}
        onPress={onSave}
        style={a.bookmark}
      >
        <Ionicons name={saved ? "bookmark" : "bookmark-outline"} size={20} color={colors.pine} />
      </Pressable>
      {mapAction && (
        <View style={{ paddingHorizontal: 18, paddingBottom: 14 }}>
          <Button
            title="Focus on map"
            icon="locate-outline"
            small
            variant="secondary"
            onPress={mapAction}
          />
        </View>
      )}
    </View>
  );
}

type Update = (fn: (previous: AppState) => AppState) => void;
function TripSettings({
  state,
  update,
  done,
}: {
  state: AppState;
  update: Update;
  done: () => void;
}) {
  const [start, setStart] = useState(state.startDate);
  const [adults, setAdults] = useState(String(state.party.adults));
  const [children, setChildren] = useState(String(state.party.children));
  const [base, setBase] = useState(state.trip.base);
  const [season, setSeason] = useState(state.trip.season);
  const [transport, setTransport] = useState(state.trip.transport);
  const [error, setError] = useState("");
  return (
    <>
      <Text style={s.h1}>Make yourself at home.</Text>
      <Text style={s.body}>
        A few details help your itinerary fit the way you travel. Everything stays on this device.
      </Text>
      <DateControl
        label="First day · YYYY-MM-DD"
        value={start}
        change={(v) => {
          setStart(v);
          if (isValidDate(v)) setSeason(suggestedSeason(v));
        }}
      />
      <Text style={s.h3}>Where are you staying?</Text>
      <View style={s.wrap}>
        {(["banff", "louise", "canmore"] as const).map((v) => (
          <Chip key={v} label={baseNames[v]} selected={base === v} onPress={() => setBase(v)} />
        ))}
      </View>
      <Text style={s.h3}>Getting around</Text>
      <View style={s.wrap}>
        <Chip
          label="Car-free"
          icon="bus-outline"
          selected={transport === "car-free"}
          onPress={() => setTransport("car-free")}
        />
        <Chip
          label="With a car"
          icon="car-outline"
          selected={transport === "drive"}
          onPress={() => setTransport("drive")}
        />
      </View>
      <Text style={s.h3}>Your season</Text>
      <View style={s.wrap}>
        <Chip
          label="Winter"
          icon="snow-outline"
          selected={season === "winter"}
          onPress={() => setSeason("winter")}
        />
        <Chip
          label="Summer"
          icon="sunny-outline"
          selected={season === "summer"}
          onPress={() => setSeason("summer")}
        />
      </View>
      {season !== state.trip.season && (
        <Notice>
          Changing season removes outings that do not fit. Opening dates and mountain conditions
          still need checking.
        </Notice>
      )}
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Field label="Adults" value={adults} onChangeText={setAdults} numeric />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Children" value={children} onChangeText={setChildren} numeric />
        </View>
      </View>
      {!!error && <Notice icon="warning-outline">{error}</Notice>}
      <Button
        title="Save trip details"
        onPress={() => {
          if (
            !isValidDate(start) ||
            !/^\d+$/.test(adults) ||
            !/^\d+$/.test(children) ||
            Number(adults) < 1 ||
            Number(adults) > 30 ||
            Number(children) > 30
          ) {
            setError("Enter a valid date, 1–30 adults and 0–30 children.");
            return;
          }
          update((prev) => ({
            ...prev,
            startDate: start,
            party: { adults: Number(adults), children: Number(children) },
            trip: { ...changeSeason(prev.trip, season), base, transport },
          }));
          done();
        }}
      />
    </>
  );
}
function BudgetPanel({ state, update }: { state: AppState; update: Update }) {
  const [values, setValues] = useState(
    Object.fromEntries(
      Object.entries(state.budget).map(([k, v]) => [k, v === null ? "" : String(v)]),
    ),
  );
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const labels: Record<keyof Budget, string> = {
    accommodation: "Accommodation",
    transport: "Transport, shuttles & parking",
    activities: "Activities & equipment",
    food: "Food & drinks",
    admission: "Park admission & permits",
    arrival: "Getting here & home",
    other: "Other trip costs",
  };
  const known = Object.values(values)
    .filter((v) => v.trim())
    .reduce((total, v) => total + (Number(v) || 0), 0);
  const missing = Object.values(values).filter((v) => !v.trim()).length;
  return (
    <>
      <Text style={s.h1}>A budget that fits your trip.</Text>
      <Text style={s.body}>
        Enter whole-trip amounts for your entire party in Canadian dollars. Use your own quotes,
        including taxes and required fees.
      </Text>
      <Card style={{ gap: 8 }}>
        <Text style={s.eyebrow}>{missing ? "ENTERED SUBTOTAL" : "YOUR ENTERED TOTAL"} · CAD</Text>
        <Text style={s.h1}>
          $
          {known.toLocaleString("en-CA", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </Text>
        <Text style={s.body}>
          {missing
            ? `${missing} categories still blank. This is a partial estimate.`
            : `For ${state.party.adults + state.party.children} travellers across ${state.trip.days.length} days.`}
        </Text>
      </Card>
      {(Object.keys(labels) as (keyof Budget)[]).map((key) => (
        <Field
          key={key}
          label={`${labels[key]} · CAD`}
          value={values[key]}
          onChangeText={(v) => {
            setValues((prev) => ({ ...prev, [key]: v }));
            setSaved(false);
          }}
          placeholder="Amount unknown"
          numeric
        />
      ))}
      <Notice>
        Blank amounts are unknown. Admission, shuttles, parking and activity tickets are separate
        costs; avoid counting a package inclusion twice.
      </Notice>
      {!!error && <Text style={{ color: colors.danger }}>{error}</Text>}
      <Button
        title={saved ? "Budget saved" : "Save entered amounts"}
        onPress={() => {
          if (
            Object.values(values).some(
              (v) => (v.trim() && !/^\d+(\.\d{1,2})?$/.test(v.trim())) || Number(v) > 1e6,
            )
          ) {
            setError("Use amounts from 0 to 1,000,000 CAD with at most two decimals.");
            return;
          }
          update((prev) => ({
            ...prev,
            budget: Object.fromEntries(
              Object.entries(values).map(([k, v]) => [k, v.trim() === "" ? null : Number(v)]),
            ) as Budget,
          }));
          setError("");
          setSaved(true);
        }}
      />
    </>
  );
}
function PassPanel({ state }: { state: AppState }) {
  const [input, setInput] = useState({
    ...defaultParkPassInputs,
    adults: String(state.party.adults),
    youth: String(state.party.children),
    units: String(state.trip.days.length),
    vehicle: state.trip.transport === "drive" ? "yes" : "no",
  });
  const [group, setGroup] = useState<"all" | "none" | "mixed" | "unknown">("unknown");
  const info = admissionGuidance(state.startDate, state.trip.days.length, input, group);
  const result = info.comparison ?? calculateParkPassPlan(input);
  const set = (key: string, v: string) => setInput((prev) => ({ ...prev, [key]: v }));
  return (
    <>
      <Text style={s.h1}>One less thing to wonder about.</Text>
      <Text style={s.body}>
        Compare park admission for your actual journey. Published rates reviewed 29 December 2026.
        Check the official seller for your dates.
      </Text>
      <Text style={s.h3}>
        {state.startDate} – {addCalendarDays(state.startDate, state.trip.days.length - 1)}
      </Text>
      {info.applies && (
        <Card style={{ gap: 12 }}>
          <Text style={s.body}>{info.note}</Text>
          <Button
            variant="ghost"
            title="Check Parks Canada eligibility"
            onPress={() => openUrl("https://parks.canada.ca/voyage-travel/admission")}
          />
          <Text style={s.h3}>Who qualifies for summer admission?</Text>
          <View style={s.wrap}>
            {(["all", "mixed", "none", "unknown"] as const).map((id, i) => (
              <Chip
                key={id}
                label={["Everyone", "Some", "Nobody", "Check later"][i]}
                selected={group === id}
                onPress={() => setGroup(id)}
              />
            ))}
          </View>
          {!!info.guidance && <Notice>{info.guidance}</Notice>}
        </Card>
      )}
      <Text style={s.h3}>What is your journey?</Text>
      <View style={{ gap: 8 }}>
        {parkPassOptions.purpose.map(([id, label]) => (
          <Chip
            key={id}
            label={label}
            selected={input.purpose === id}
            onPress={() => set("purpose", id)}
          />
        ))}
      </View>
      {result.showCoverage && (
        <>
          <Text style={s.h3}>What do you need?</Text>
          <View style={{ gap: 8 }}>
            {parkPassOptions.coverage.map(([id, label]) => (
              <Chip
                key={id}
                label={label}
                selected={input.coverage === id}
                onPress={() => set("coverage", id)}
              />
            ))}
          </View>
        </>
      )}
      {!!info.comparison && result.activePartyFields && (
        <>
          <View style={s.row}>
            {[
              ["adults", "Adults 18–64"],
              ["seniors", "Seniors 65+"],
              ["youth", "Youth 0–17"],
            ].map(([key, label]) => (
              <View key={key} style={{ flex: 1 }}>
                <Field
                  label={label}
                  value={input[key as keyof typeof input]}
                  onChangeText={(v) => set(key, v)}
                  numeric
                />
              </View>
            ))}
          </View>
          <Field
            label="Chargeable daily admission units"
            value={input.units}
            onChangeText={(v) => set("units", v)}
            numeric
          />
          <Text style={[s.body, { fontSize: 12 }]}>
            A unit is not automatically a calendar day. Confirm the admission period with the
            seller.
          </Text>
          <View style={{ gap: 8 }}>
            {parkPassOptions.vehicle.map(([id, label]) => (
              <Chip
                key={id}
                label={label}
                selected={input.vehicle === id}
                onPress={() => set("vehicle", id)}
              />
            ))}
          </View>
        </>
      )}
      {info.comparison && (
        <>
          {result.errors.map((e) => (
            <Notice key={e.field} icon="warning-outline">
              {e.message}
            </Notice>
          ))}
          <Card style={{ gap: 13 }}>
            <Text style={s.h3}>{result.summary}</Text>
            {result.rows.map((row) => (
              <View key={row.id} style={{ gap: 4 }}>
                <Text style={s.h3}>
                  {row.label}
                  {row.amountCents !== null ? ` · ${formatParkPassMoney(row.amountCents)}` : ""}
                </Text>
                <Text style={[s.body, { fontSize: 12 }]}>{row.detail}</Text>
              </View>
            ))}
            <Text style={s.body}>{result.detail}</Text>
          </Card>
        </>
      )}
      <Button
        title="Check official admission & fees"
        variant="secondary"
        icon="open-outline"
        onPress={() => openUrl("https://parks.canada.ca/pn-np/ab/banff/visit/tarifs-fees")}
      />
    </>
  );
}
function BookingPanel({
  state,
  booking,
  onSave,
}: {
  state: AppState;
  booking?: Booking;
  onSave: (booking: Booking) => void;
}) {
  const [kind, setKind] = useState<NonNullable<Booking["kind"]>>(booking?.kind || "booking");
  const [title, setTitle] = useState(booking?.title || "");
  const [date, setDate] = useState(booking?.date || state.startDate);
  const [time, setTime] = useState(booking?.time || "");
  const [notes, setNotes] = useState(booking?.notes || "");
  const [error, setError] = useState("");
  return (
    <>
      <Text style={s.h1}>Keep the little details.</Text>
      <Text style={s.body}>
        Add a reservation or a task to check. This does not make or verify a booking.
      </Text>
      <Field
        label="Booking or task"
        value={title}
        onChangeText={setTitle}
        placeholder="Shuttle, dinner, rental collection…"
      />
      <View style={s.wrap}>
        {(["booking", "meal", "transfer", "return", "reservation"] as const).map((k) => (
          <Chip key={k} label={k} selected={k === kind} onPress={() => setKind(k)} />
        ))}
      </View>
      <DateControl label="Date · YYYY-MM-DD" value={date} change={setDate} />
      <DateControl time label="Time in Banff · HH:MM (optional)" value={time} change={setTime} />
      <Notice>
        Booking times use Banff local time. From 1 November 2026, Alberta stays on UTC−6 year round.
      </Notice>
      <Button
        title="Alberta local-time information"
        variant="ghost"
        small
        icon="open-outline"
        onPress={() => openUrl(BANFF_TIME_POLICY.sourceUrl)}
      />
      <Field
        label="Private notes (optional)"
        value={notes}
        onChangeText={setNotes}
        multiline
        placeholder="Meeting point, return plans, useful details…"
      />
      {!!error && <Notice icon="warning-outline">{error}</Notice>}
      <Button
        title={booking?.id ? "Save booking changes" : "Add to my checklist"}
        onPress={() => {
          if (
            (!booking?.id && state.bookings.length >= 80) ||
            !title.trim() ||
            title.length > 120 ||
            !isValidDate(date) ||
            (time && !isValidTime(time)) ||
            notes.length > 2000
          ) {
            setError(
              "Add a title (up to 120 characters), valid date and 24-hour time if entered. Notes can be up to 2,000 characters.",
            );
            return;
          }
          onSave({
            id: booking?.id || newBookingId(),
            kind,
            title: title.trim(),
            date,
            time,
            notes,
            markedBooked: booking?.markedBooked || false,
          });
        }}
      />
    </>
  );
}
function ImportPanel({ onImport }: { onImport: (state: AppState) => void }) {
  const [raw, setRaw] = useState("");
  const [error, setError] = useState("");
  return (
    <>
      <Text style={s.h1}>Bring your saved trip.</Text>
      <Text style={s.body}>
        Paste a BanffBound trip-pack JSON export. Importing replaces your current trip, bookings and
        saved places on this device.
      </Text>
      <Button
        title="Choose a trip backup file"
        variant="secondary"
        icon="document-outline"
        onPress={async () => {
          try {
            const next = await pickTripPack();
            if (next) onImport(next);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Unable to read that file.");
          }
        }}
      />
      <Field
        label="Trip pack JSON"
        value={raw}
        onChangeText={setRaw}
        multiline
        placeholder='{"format":"banffbound-trip",…}'
      />
      {!!error && <Notice icon="warning-outline">{error}</Notice>}
      <Button
        title="Replace with this trip"
        onPress={() => {
          const next = importTripPack(raw);
          if (!next) {
            setError(
              "This is not a valid BanffBound trip pack. Check that you copied the complete JSON file.",
            );
            return;
          }
          onImport(next);
        }}
      />
    </>
  );
}
function PrivacyPanel({
  onReset,
  onDisableReminders,
}: {
  onReset: () => void;
  onDisableReminders: () => void;
}) {
  return (
    <>
      <Text style={s.h1}>Your trip belongs to you.</Text>
      <Text style={s.body}>
        Your itinerary, saved places, budget, packing selections and booking notes are stored on
        this device. This version has no BanffBound account, advertising SDK or behavioural
        analytics.
      </Text>
      <Text style={s.h2}>Permissions you choose</Text>
      <Text style={s.body}>
        Location is requested only when you tap Near me. It is used to sort places and is not
        uploaded to a BanffBound server. Device reminders require your notification permission. You
        can use the app without either permission.
      </Text>
      <Text style={s.h2}>When you go online</Text>
      <Text style={s.body}>
        Online maps load OpenStreetMap, official weather comes from Environment and Climate Change
        Canada, and external links open the chosen provider. Those services receive normal
        connection information and apply their own privacy policies. BanffBound hosting receives
        normal request logs when serving the web app and its assets.
      </Text>
      <Text style={s.h2}>Travel partners and affiliate links</Text>
      <Text style={s.body}>
        BanffBound may earn a commission when you book through a partner link. Booking pages open in
        a browser with our publisher and campaign references. We check BanffBound for catalogue
        corrections. Day links share a date and public stop codes with anyone you send them to.
        Widget and calendar previews omit booking titles and private notes. We do not add your trip
        notes, party details, location or a personal tracking identifier to these links. Each
        provider handles its own cookies, booking and payment under its privacy policy and terms.
      </Text>
      <Text style={s.h2}>Downloads and sharing</Text>
      <Text style={s.body}>
        Offline trip files stay on this device. Shared trip summaries omit private booking notes.
        Browser data can be removed by clearing site storage; uninstalling the app can remove app
        data. Keep operator confirmations separately.
      </Text>
      <Text style={s.h2}>Help and corrections</Text>
      <Text style={s.body}>
        Contact hello@banffbound.com through our website. This independent app is not operated by
        Parks Canada or transit and activity providers.
      </Text>
      <Button
        title="Contact BanffBound"
        variant="secondary"
        onPress={() => openUrl("https://banffbound.com/contact")}
      />
      <Button title="Turn off device reminders" variant="ghost" onPress={onDisableReminders} />
      <Button title="Clear my trip from this device" variant="danger" onPress={onReset} />
      <Text style={[s.body, { fontSize: 11 }]}>Privacy disclosure · 31 October 2026</Text>
    </>
  );
}

const a = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  shell: { flex: 1, width: "100%", maxWidth: 1500, alignSelf: "center" },
  wideShell: { flexDirection: "row" },
  sidebar: {
    borderRightWidth: 1,
    borderRightColor: colors.line,
    backgroundColor: colors.white,
  },
  sidebarContent: { flexGrow: 1, padding: 20, paddingTop: 30 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: { width: 35, height: 35, borderRadius: 9 },
  wordmark: { flexShrink: 1, fontFamily: serif, fontSize: 23, color: colors.pine },
  sideItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 12,
    marginBottom: 9,
  },
  main: { flex: 1, minWidth: 0 },
  header: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  headerCopy: { flex: 1, minWidth: 0 },
  pageTitle: {
    fontFamily: serif,
    fontSize: 29,
    lineHeight: 36,
    color: colors.ink,
    marginTop: 7,
  },
  profile: {
    height: 44,
    width: 44,
    flexShrink: 0,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
  },
  content: { paddingBottom: 22, gap: 27 },
  hero: { minHeight: 350, overflow: "hidden", borderRadius: 23 },
  heroShade: {
    flex: 1,
    padding: 24,
    justifyContent: "space-between",
    borderRadius: 23,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  whitePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,.5)",
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: "rgba(20,50,40,.2)",
  },
  pillText: { color: colors.white, fontSize: 11 },
  heroBadge: {
    color: colors.white,
    fontSize: 8,
    fontWeight: "700",
    letterSpacing: 1.7,
  },
  heroTitle: {
    fontFamily: serif,
    color: colors.white,
    fontSize: 34,
    lineHeight: 40,
  },
  heroSub: { color: "#e3e9dd", fontSize: 12, marginTop: 11, lineHeight: 19 },
  heroButton: {
    backgroundColor: colors.white,
    padding: 12,
    paddingHorizontal: 17,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
    alignSelf: "flex-start",
    marginTop: 19,
  },
  quickRow: { flexDirection: "row", gap: 9, marginTop: -7 },
  quickItem: {
    flex: 1,
    backgroundColor: colors.white,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 17,
    alignItems: "center",
    gap: 8,
  },
  quickText: { fontSize: 11, color: colors.ink, fontWeight: "500" },
  roundIcon: {
    height: 44,
    width: 44,
    borderRadius: 23,
    backgroundColor: colors.pale,
    alignItems: "center",
    justifyContent: "center",
  },
  activityIndex: {
    height: 33,
    width: 33,
    borderRadius: 17,
    backgroundColor: colors.pale,
    alignItems: "center",
    justifyContent: "center",
  },
  placeGrid: { gap: 17 },
  twoCols: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  placeCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: "hidden",
    width: "100%",
  },
  placeImage: { width: "100%", height: 175 },
  placeBody: { padding: 18 },
  bookmark: {
    position: "absolute",
    top: 13,
    right: 13,
    backgroundColor: "rgba(255,255,255,.95)",
    width: 36,
    height: 36,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  pineCard: {
    backgroundColor: colors.pine,
    borderColor: colors.pine,
    padding: 23,
  },
  searchBox: {
    minHeight: 51,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.white,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 15,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    color: colors.ink,
    paddingVertical: 15,
    outlineStyle: "none" as any,
  },
  guideRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    paddingVertical: 17,
  },
  bottomBar: {
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  bottomItem: {
    flex: 1,
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 9,
    minHeight: 67,
  },
  tabIcon: { paddingHorizontal: 16, paddingVertical: 5, borderRadius: 19 },
  toast: {
    position: "absolute",
    bottom: 90,
    left: 22,
    right: 22,
    alignSelf: "center",
    maxWidth: 650,
    backgroundColor: colors.pine,
    padding: 17,
    borderRadius: 14,
    boxShadow: "0px 4px 18px rgba(0,0,0,.15)",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(9,27,21,.5)",
    justifyContent: "flex-end",
    alignItems: "center",
  },
  modal: {
    backgroundColor: colors.cream,
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    width: "100%",
    maxWidth: 650,
    maxHeight: "96%",
    overflow: "hidden",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  closeButton: {
    height: 44,
    width: 44,
    flexShrink: 0,
    borderRadius: 22,
    backgroundColor: colors.pale,
    alignItems: "center",
    justifyContent: "center",
  },
  hideKeyboard: {
    minHeight: 44,
    maxWidth: "42%",
    justifyContent: "center",
  },
  modalContent: { padding: 24, paddingBottom: 40, gap: 22 },
  detailImage: { width: "100%", height: 210, borderRadius: 16 },
  metaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: colors.pale,
  },
});
