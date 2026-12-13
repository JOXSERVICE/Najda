# Najda Mobile / Web Parity

Phase 0 audit only — 2026-12-13. The web app in `src/web-dashboard` is the
behavior and copy source of truth. No feature implementation is approved yet.
Status vocabulary: **Missing**, **Partial**, **Deferred**.

## Executive audit

- The native app is not a port of the citizen web app: it starts at a demo OTP
  login and has a dashboard, SOS, generic report, chat, and a Leaflet/WebView
  risk map. The citizen web routes, forms, validation, and server messages are
  not represented by matching native screens.
- Authentication is incompatible. Web citizens use
  `/api/citizen-auth/{signup,login,profile}` and a JWT; the app uses
  `/api/mobile/login` with `individualId`/OTP, pre-filled test credentials,
  AsyncStorage for JWTs, and mock/offline authentication paths. No Keychain
  module is installed.
- The app has separate English/Sinhala/Tamil JSON and a custom translator;
  web uses `react-i18next` with Arabic/English. There is no shared translation
  source or Arabic mobile locale, and language changes do not perform RTL
  layout switching/reload.
- Existing environmental setup: Node `22.23.5` satisfies the app's `>=18`
  engine; Ruby `2.6.10`, CocoaPods `1.15.2`; the standard React Native Podfile
  installed Pods and auto-linked native dependencies in the prior setup.
  Xcode `26.5` has the iOS SDK, but its iOS `26.5` Simulator runtime was not
  installed; the recorded `xcodebuild` simulator/device attempts failed with
  “iOS 26.5 Platform Not Installed.” Simulator launch is therefore unverified.
- Known static/build-quality blockers: `react-native-document-picker` is
  imported by `CivilianResponderRegistrationScreen.tsx` but absent from
  `package.json`; the mobile TypeScript check also reports DOM `document` /
  `HTMLScriptElement` errors in `hooks/useExternalScript.ts`. The root
  `tsconfig.json` excludes `src/MobileApp`, so root type-checking does not
  cover the app. Mobile has a Jest config and an `App.test.tsx`, but no `test`
  package script. The project lint script is `eslint .`.
- There is no custom native SLUDI/eSignet module. That flow uses JavaScript,
  InAppBrowser/WebView, deep links, and mock code; the feature flag is currently
  false, but the SLUDI implementation and demo credentials remain in source.
- Mobile has `react-native-maps` installed, but the current active risk map
  renders Leaflet through WebView and external tile/script URLs. Camera capture,
  Keychain storage, and a native citizen notification polling client are not
  installed/implemented.

## Web screens and mobile status

### Citizen routes

| Web route / screen | Mobile status |
|---|---|
| `/citizen` — `CitizenDashboard` | **Partial** — `DashboardScreen` is a different demo dashboard; no six hazard cards or equivalent citizen home. |
| `/citizen/login`, `/citizen/signup` | **Missing** — one OTP demo login only; no web-compatible citizen signup. |
| `/citizen/hazards` — `CitizenHazardsPage` | **Missing** — no six-type hazard detail/safety flow. |
| `/citizen/report` — `CitizenReportPage` | **Partial** — `ReportScreen` submits food/shelter/danger/medical, not the web hazard-report flow. |
| `/citizen/gas-safety` — `GasSafetyChecklistPage` | **Missing** — no gas checklist/company selection/official-number flow. |
| `/citizen/sos`, `/citizen/submit-sos`, `/citizen/sos-tracker` | **Partial** — an SOS screen exists; submit/tracking are not registered in the native navigator. |
| `/citizen/map` — `CitizenMapPage` | **Partial** — `RiskMapScreen` calls `/api/mobile/disasters`; it is not the citizen map/layers/popups/privacy behavior. |
| `/citizen/chat` — `CitizenChatPage` | **Partial** — native chat calls mobile Gemini/chat-log endpoints rather than the web public-chat contract. |
| `/citizen/emergency-contacts` | **Missing** |
| `/citizen/volunteer` | **Missing** |
| `/citizen/route-watch` | **Missing** |
| `/citizen/report-road` | **Missing** |
| `/citizen/road-incident/:incidentId` | **Missing** |
| `/citizen/safe-routes` and `/citizen/route-map` redirect | **Missing** |
| `/citizen/road-authority` | **Missing** |
| `/missing-persons/report`, `/missing-persons/search` | **Missing** |

### Staff/shared web routes

Staff routes remain **Deferred** until Phase 5 approval. None has a registered
native screen. The native responder files are not wired into `App.tsx`.

| Web route / screen | Mobile status |
|---|---|
| `/login` — staff login | **Missing** |
| `/dashboard` — role dashboard | **Missing** |
| `/sos` — SOS monitor | **Missing** |
| `/disasters` — disaster management | **Missing** |
| `/map`, `/map/disaster`, `/map/sos` | **Missing** |
| `/analytics` | **Missing** |
| `/settings` | **Missing** |
| `/missing-persons` | **Missing** |
| `/reports` | **Missing** |
| `/admin/incident-reports` | **Missing** |
| `/admin/hazards` | **Missing** |
| `/admin/road-reports` | **Missing** |
| `/admin/missing-persons/verify` | **Missing** |
| `/admin/missing-persons/review` | **Missing** |

### Supporting web UI inventory

These are web components, not additional routes. There is no native parity
implementation for the following inventory (individual components will be
mapped to their owning screen before implementation):

- Shell/auth/navigation: `CitizenNavbar`, `MobileBottomNav`, `MainLayout`,
  `DashboardRouter`, `LoginPage`, `CitizenLoginPage`, `CitizenSignupPage`,
  `ProtectedRoute`, `ErrorBoundary`, `LanguageSwitcher`, `Footer`.
- Citizen alerts/maps/reporting: `NearbyWarningsBanner`, `NotificationBell`,
  `CitizenNotificationControls`, `LocationPreview`, `SharedLocationPicker`,
  `SimpleMap`, `EnhancedMapCard`, `DisasterHeatMap`, `SOSHeatMap`,
  `SOSHeatMapNew`, `MapPage`, `CitizenSOSPage`, `CitizenSOSDashboard`,
  `SubmitSOSEmergencyPage`, `SOSEmergencyTrackerPage`, `CitizenReportPage`,
  `CitizenHazardsPage`, `CitizenMapPage`, `CitizenRoadIncidentPage`,
  `ReportRoadIssuePage`, `RouteWatchPage`, `RouteMapPage`, `SafeRoutesPage`,
  `EnhancedRouteMapPage`, `EnhancedSafeRoutesPage`, `RoadAuthorityPortalPage`,
  `EmergencyContactsPage`, `GasEmergencyPanel`, `GasSafetyChecklistPage`,
  `CitizenChatPage`, `VolunteerFormPage`.
- Missing persons: `MissingPersonsDashboard`, `MissingPersonSearchPage`,
  `MissingPersonVerificationPage`, `ReportMissingPersonPage`,
  `AdminReviewDashboard`.
- Staff dashboards/operations: `Dashboard`, `AnalyticsDashboard`,
  `AnalyticsPage`, `SOSDashboard`, `ResponderDashboard`,
  `ResponderNotifications`, `DisasterManagement`, `CreateDisasterForm`,
  `EditDisasterForm`, `DisasterDetailsModal`, `AdminIncidentReportsPage`,
  `AdminHazardsPage`, `AdminRoadReportsPage`, `ReportsDashboard`,
  `ResourceManagement`, `ReliefDataDashboard`, `ImportExportPage`,
  `Settings`.
- Resource subcomponents: `ResourceOverview`, `ResourceInventory`,
  `ResourceList`, `ResourceModal`, `AllocationModal`,
  `QuickAllocationModal`, `AllocationTracking`, `GenerateReportModal`,
  `UpdateDeploymentModal`.
- Other/legacy UI: `ConsentRequestForm`, `DemoConsentSystem`,
  `NDXPage`, `NDXDashboard`, `NDXDataProviders`, `NDXConsentManagement`,
  `NDXDataExchange`, `NDXIntegrationSummary`, `PaymentStatistics`,
  `gasCompany`.

## Web service and API crosswalk

The web frontend service inventory is:
`analyticsService`, `authService`, `citizenAuthService`,
`citizenWebPushService`, `disasterService`, `donationService`,
`externalDataService`, `geocodingService`, `importExportService`,
`missingPersonService`, `missingPersonsService`, `ndxService`,
`reportsService`, `resourceService`, `routeDetourPlanner.js` (plus its
declaration/test), and `sriLankaFloodDataService`.
Mobile has no matching service layer for these web contracts as a whole.
`AuthService`, `OfflineService`, `NDXService`, the two notification services,
and SLUDI services in MobileApp are separate legacy implementations.

| Web contract family (endpoint templates used by the web) | Backend route exists | Mobile parity |
|---|---|---|
| Staff auth `/api/auth/{login,profile,logout}`; citizen auth `/api/citizen-auth/{signup,login,profile,complete-registration}` | Yes | **Missing** — app calls `/api/mobile/login`; no web citizen sign-up/profile flow. |
| Hazards `/api/hazards` and `/api/hazards/nearby`; staff `/api/admin/hazards[/:id]` | Yes; nearby is authenticated and rate-limited | **Missing** — no nearby banner or web hazard endpoint use. |
| Public citizen `/api/public/{disasters,sos-signals,user-reports,reports,sos,chat,volunteer,ddmcu-contacts}` | Yes | **Missing/mismatched** — mobile uses legacy `/api/mobile/*` calls. |
| Geocoding `/api/geocode/{search,reverse}` | Yes | **Missing** — no equivalent shared geocoding service/place picker. |
| Road reports `/api/public/road-reports`, `/:id`, `/:id/incident`, `/:id/confirm`, `/route-impact`, `/route-stats`, `/route-status*`, `/safe-routes`, `/road-authorities/register` | Yes | **Missing** — no mobile road-report, route-watch, or safe-routes flow. |
| Citizen push `/api/citizen-push/{vapid-public-key,subscriptions,notifications}` | Yes | **Missing** — local notification modules are not this subscription/polling contract. |
| Missing persons `/api/missing-persons` (search, stats, extract, submit, sightings, updates, status, verify, approve/reject, spam) | Yes | **Missing** |
| Staff reports `/api/reports` (list/stats/generate/create/read/update/delete) | Yes | **Partial/mismatched** — mobile `/api/mobile/reports` has a different purpose/schema. |
| Disaster/admin analytics `/api/admin/disasters*`, `/api/admin/analytics/{statistics,timeline,zones-overlap,resource-summary}`, `/api/admin/sos/*` | Yes | **Missing** |
| Resources `/api/resources/*`; external data `/api/external/*`; responder notifications `/api/responder/notifications/*`; civilian responder `/api/civilian-responder/*`; map `/api/map/*` | Yes | **Missing** — there are some native responder files, but no routes/screens wired to parity. |
| NDX `/api/ndx/*`; payment/donation `/api/payment/*`, `/api/donations/*` | Route modules exist but are not mounted by the current backend app | **Out of scope for port** — remove old mobile UI/code only after phase approval. |

Current native endpoints found in active or otherwise present source include
`/api/mobile/{login,profile,disasters,reports,resources,sos,chat,chat-logs,chat/gemini,sos-signals}`,
`/api/sos/*`, and `/api/civilian-responder/*`. They are not substitutes for the
web APIs above. `DashboardScreen` also calls `/api/mobile/alerts`; no matching
route is defined in `mobileAuth.routes.js`, and its UI falls back to mock
alerts. Preserve actual backend request/response contracts; do not port that
fallback as production data.

## Locale, country-specific code, and dead-code findings

- Web locale source: `src/web-dashboard/frontend/src/locales/{ar,en}.json`,
  initialized by `frontend/src/i18n.ts` (`react-i18next`, Arabic default).
  Mobile locale source: `src/MobileApp/locales/{en,si,ta}.json`, initialized
  by `services/LanguageService.tsx` (custom translator). **Key parity: Missing**;
  files are not shared, language sets differ, and mobile includes payment/demo
  copy. Exact key-by-key migration belongs in Phase 2.
- Mobile Sri Lanka-specific code to remove in the approved implementation:
  `config/{sludi.ts,esignetConfig.ts}`, `services/{SLUDIAuthService.ts,
  SLUDIESignetService.ts}`, `components/{ESignetButton.js,
  SLUDIESignetButton.js,SLUDIESignetButton.tsx}`, SLUDI branches/mock JWT in
  `App.tsx` and `LoginScreen.js`, deep-link scheme in Android manifest,
  `LKR`/Commercial Bank/MPGS payment and donation screens/services, Sinhala and
  Tamil locales/font handling/Chat language detection, `+94` phone example,
  `gov.lk` demo email and `.lk` payment return URL. These remain untouched in
  Phase 0. No DMC-named integration was found in the MobileApp scan; the web
  retains `sriLankaFloodDataService.ts` and `ddmcu-contacts` source references,
  which must be reviewed against the live web usage before removal.
- Likely obsolete/unwired mobile files requiring a reference check before
  deletion: `App_clean.tsx`, `ExampleMultilingualScreen.tsx`,
  `MultilingualDemo.tsx`, `NetworkDebugComponent.tsx`,
  `MPGSDonationScreen.clean.tsx`, duplicate `SLUDIESignetButton.js`,
  `NotificationServiceNew.ts`, and the standalone responder/tracking screens
  not registered in `App.tsx`. Keep `RiskMapScreen`'s `LeafletMap` as active
  until the native-map replacement is approved.
- Web legacy candidates: payment/NDX route modules are not mounted in
  `backend/app.js`; `sriLankaFloodDataService.ts` has no frontend import.
  Do not remove web source during the mobile port.
- The iOS launch storyboard points at the `NajdaLogo` asset, but the login
  screen still loads `assets/logo_no_bg.png`. App icon identity has not been
  visually verified. Camera permission text and a camera native dependency
  are absent.

## Rule parity checklist

All rows are **Not ported** unless explicitly called “web source exists”; Phase
0 made no runtime behavior changes.

- [ ] Citizen login/signup use the web citizen-auth JWT flow, matching server
  errors/messages; store secrets in Keychain; no mock JWT/offline login.
- [ ] Staff authentication/screens remain excluded until Phase 5 approval.
- [ ] Use only web-defined endpoints/schemas; no new paths, hardcoded demo
  records, success-shaped fallback, or fake data.
- [ ] iPhone-first layout/design tokens and header: Najda logo, AR|EN, bell,
  account; match web loading, empty, error, card/button, spacing, and danger
  states.
- [ ] Six hazard cards and safety/legal copy; SOS; official numbers 123, 122,
  180, 121, 129; no implication Najda dispatches official responders.
- [ ] Gas-check page, existing company selector, and official gas contacts.
- [ ] Nearby warning: authenticated/rate-limited endpoint; request location
  only after citizen login; show confirmed unexpired hazards only (no SOS or
  personal emergency locations); compact/expandable list; readable place,
  distance, confirmation age, danger color, flood depth; electric/gas first;
  building address limited to area; no raw coordinates or “safe” claim; tap
  opens incident on main citizen map preserving user location; clear empty,
  retry, and logged-out states.
- [ ] One six-type hazard reporting flow with web validation, draggable pin and
  address/landmark, optional live camera (no gallery), flood depth/electric
  water hazard field, hazard safety/call guidance, grouping/dedup/409 behavior,
  and post-submit call/copy/WhatsApp actions.
- [ ] Road report, route watch, confirmed/unconfirmed route-impact, backend
  alternative-route logic, affected segment, and “no confirmed reports”
  wording; never claim “safe.”
- [ ] Citizen map uses Apple Maps on iOS, web incident/layer/popup contracts,
  location/camera permissions only when needed, and draggable-pin fallback.
- [ ] Citizen in-app notifications poll the web bell contract and open the
  relevant incident; push/APNs stays blocked until paid-account credentials
  are supplied.
- [ ] SOS, emergency contacts, configured-only AI chat with web endpoint and
  guardrails, missing-person report/search, and volunteer registration.
- [ ] Arabic/English web translation keys shared or parity-checked; toggle on
  each screen; whole-screen/navigation/tab updates; correct RTL/LTR mirroring,
  Arabic numbers/dates, and server message-code translation.
- [ ] VoiceOver/Dynamic Type/contrast, offline/error/loading states,
  performance, no console errors, unit coverage of shared business rules.
- [ ] iOS simulator screenshots for every screen in Arabic and English before
  iOS approval; Android remains deferred until explicit iOS approval.

## Dependency and validation status

- React Native `0.80.2`, React `19.1.0`, minimum iOS `15.1`; Node engine is
  `>=18`. Prior local Pod installation succeeded with CocoaPods `1.15.2`.
- `react-native-maps` exists but current map uses Leaflet/WebView. No Keychain
  or camera package is declared. `react-native-document-picker` is referenced
  but undeclared. eSignet itself is JavaScript/WebView, not a native SLUDI SDK.
- Previous mobile TypeScript result: after fixing Dashboard state scope, the
  remaining reported errors were `document`/`HTMLScriptElement` in
  `hooks/useExternalScript.ts` and missing `react-native-document-picker` in
  `CivilianResponderRegistrationScreen.tsx`. Root `tsconfig.json` excludes
  MobileApp.
- Phase 0 is documentation-only; no code was changed. Lint and tests were not
  rerun in this audit. `package.json` has no test script; a Jest config and
  test file exist. Simulator screenshots/run are **not tested** because the
  recorded Xcode build had no installed iOS Simulator runtime.

## Proposed gated plan

1. **Phase 0 — Audit (current):** document screen/rule/API parity and known
   blockers. Stop here for approval.
2. **Phase 1 — Foundation (iPhone):** remove legacy country/payment/auth
   branches only in MobileApp; establish native build, branding, env/Debug ATS,
   citizen auth/JWT Keychain, shared design primitives. Verify simulator and
   provide free-signing/device steps.
3. **Phase 2 — Language:** port web `ar.json`/`en.json` keys, align
   `react-i18next`, RTL/LTR reload and mirrored navigation; verify both
   languages before proceeding.
4. **Phase 3 — Citizen features:** port home, warnings, hazard reports, roads
   and safe routes, map, notifications, SOS, contacts, chat, missing persons,
   and volunteer features in the order approved by the user.
5. **Phase 4 — Notifications:** in-app polling first; APNs only with explicit
   user-provided paid-account credentials.
6. **Phase 5 — Staff:** implement only named staff screens after explicit
   approval; preserve web permissions and whole-incident review semantics.
7. **Phase 6 — Quality:** accessibility, all loading/empty/error/offline
   behavior, shared-rule tests, console/performance review, fixable dependency
   vulnerabilities without breaking upgrades, and bilingual screen captures.
8. **Phase 7 — Android:** begin only after explicit iOS approval.

At the end of every approved implementation phase, run mobile type-check,
lint, tests, and the iOS simulator; attach screenshots and report in simple
Arabic what is done/tested/not tested, then stop for approval before the next
phase.
