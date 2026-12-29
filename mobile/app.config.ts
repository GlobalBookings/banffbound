import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "BanffBound",
  slug: "banffbound",
  owner: "spiresdigital",
  version: "1.3.0",
  scheme: "banffbound",
  orientation: "portrait",
  userInterfaceStyle: "light",
  icon: "./assets/icon.png",
  ios: {
    appleTeamId: "P7A6HRL2B7",
    bundleIdentifier: "com.banffbound.app",
    supportsTablet: true,
    infoPlist: {
      // Keep the Expo portrait setting for Android while allowing iOS rotation.
      UISupportedInterfaceOrientations: [
        "UIInterfaceOrientationPortrait",
        "UIInterfaceOrientationPortraitUpsideDown",
        "UIInterfaceOrientationLandscapeLeft",
        "UIInterfaceOrientationLandscapeRight",
      ],
      ITSAppUsesNonExemptEncryption: false,
      NSLocationWhenInUseUsageDescription:
        "Show your location when you choose to find nearby Banff places.",
    },
  },
  android: {
    package: "com.banffbound.app",
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: "#163b31",
    },
    permissions: ["ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "POST_NOTIFICATIONS"],
    blockedPermissions: [
      "RECORD_AUDIO",
      "READ_CONTACTS",
      "READ_PHONE_STATE",
      "READ_CALENDAR",
      "WRITE_CALENDAR",
    ],
  },
  web: {
    bundler: "metro",
    output: "single",
    name: "BanffBound",
    shortName: "BanffBound",
    description: "Your Banff trip, organised and ready for the day.",
    themeColor: "#163b31",
    backgroundColor: "#f8f7f2",
    favicon: "./assets/favicon.png",
  },
  plugins: [
    ["expo-build-properties", { ios: { enableSceneSupport: true } }],
    [
      "expo-calendar",
      {
        calendarPermission: "Add a trip time to your calendar when you choose.",
        writeOnlyAccess: true,
        writeOnlyCalendarPermission:
          "Add a trip time to your calendar when you choose. BanffBound does not read your events.",
        remindersPermission: false,
      },
    ],
    "expo-web-browser",
    [
      "expo-widgets",
      {
        bundleIdentifier: "com.banffbound.app.nextstop",
        groupIdentifier: "group.com.banffbound.app",
        widgets: [
          {
            name: "NextStop",
            displayName: "Next stop",
            description: "Your next planned stop in Banff. Enable in My Trip.",
            ios: { supportedFamilies: ["systemSmall", "systemMedium"] },
          },
        ],
      },
    ],
    [
      "expo-splash-screen",
      {
        image: "./assets/splash.png",
        imageWidth: 180,
        backgroundColor: "#163b31",
      },
    ],
    [
      "expo-location",
      {
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        // expo-location links CMMotionActivityManager even when only a foreground fix is used.
        motionUsagePermission:
          "The location library can use motion to tell walking from driving. BanffBound uses only your location to find nearby places and does not collect motion data.",
        locationWhenInUsePermission: "Find places near you when you choose to share your location.",
      },
    ],
    ["expo-notifications", { color: "#163b31" }],
  ],
  experiments: { baseUrl: process.env.BANFFBOUND_WEB_BASE || "/app" },
  extra: {
    eas: { projectId: "bc4566b5-997f-45fa-abca-eabf5b98630c" },
    contentOrigin: "https://banffbound.com",
    privacyUrl: "https://banffbound.com/app/privacy/",
  },
};
export default config;
