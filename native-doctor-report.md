# Native Doctor — Project Health Report

> **Health Score**: **80/100 [ HEALTHY ]** | Technical Debt: **HIGH**

## Project Overview

- **Target Path**: `C:\xampp\htdocs\AI_Project\nepal-sport-league`
- **Architecture Workflow**: `expo-bare-or-prebuilt`
- **Scanner Version**: `v0.8.0`
- **Scan Scope**: 220 relevant files (197 code files, 18 native files)
- **Execution Timing**: file scan 674ms | static analysis 2210ms | rules run: 16

## Summary of Findings

| Severity | Count | Description |
| :--- | :---: | :--- |
| **Errors** | **0** | Action required; potential build failure, crash, or breaking misconfiguration |
| **Warnings** | **72** | Review and fix before release; architecture, performance, or native defect |
| **Suggestions** | **0** | Best-practice recommendations and modernization improvements |
| **Reviews** | **2** | Heuristic observation requiring developer investigation |

## Category Health Scores

| Category | Score | Status |
| :--- | :---: | :--- |
| **ui** | **100/100** | Optimal |
| **accessibility** | **100/100** | Optimal |
| **architecture** | **86/100** | Good |
| **code** | **0/100** | Action Required |
| **correctness** | **100/100** | Optimal |
| **performance** | **0/100** | Action Required |
| **native** | **100/100** | Optimal |
| **security** | **100/100** | Optimal |
| **dependencies** | **100/100** | Optimal |
| **config** | **100/100** | Optimal |

## 12-Dimension Mobile Health Scorecard

| Dimension | Score | Status | Focus Area |
| :--- | :---: | :--- | :--- |
| **Performance (Render)** | **10/100** | Action Needed | UI re-renders, unmemoized array transforms |
| **Smoothness / FPS** | **100/100** | Healthy | JS-driven animations, 60fps frame drops |
| **Memory & Leak Safety** | **100/100** | Healthy | Event listener leaks, lingering subscriptions |
| **CPU & Thermal Health** | **100/100** | Healthy | Runaway timers, background workers |
| **Battery & Background** | **100/100** | Healthy | High-frequency progress bridge intervals |
| **Cold Startup / TTI** | **100/100** | Healthy | Synchronous storage reads during launch |
| **Network & Waterfalls** | **100/100** | Healthy | Sequential independent awaits |
| **Native Toolchain** | **100/100** | Healthy | Android 14+ FGS, permissions, CocoaPods |
| **Correctness & Safety** | **100/100** | Healthy | Race conditions, edge-case safety |
| **Code Quality (DRY)** | **10/100** | Action Needed | Dead code, duplicate utilities |
| **Architecture & Layers** | **60/100** | Action Needed | Single responsibility, layer boundaries |
| **Build & Store Health** | **100/100** | Healthy | 16 KB pages, targetSdk 34, privacy manifests |
| **OVERALL MOBILE SCORE** | **80/100** | **HEALTHY** | Holistic weighted mobile index |

---

## Project Behavioral Baseline Audit

> The project behavioral baseline captures the live application structure before any fixes are applied, ensuring zero regression.

| Baseline Dimension | Monitored Count | Status |
| :--- | :---: | :--- |
| **Registered Routes** | **100** | Monitored ✓ |
| **Navigation Screens** | **83** | Monitored ✓ |
| **React Components** | **137** | Monitored ✓ |
| **Native Modules & Bridge** | **30** | Monitored ✓ |
| **API Endpoints** | **2** | Monitored ✓ |
| **Persistent Storage Keys** | **0** | Monitored ✓ |
| **Declared Permissions** | **6** | Monitored ✓ |
| **Expo Config Plugins** | **3** | Monitored ✓ |
| **Android Services** | **0** | Monitored ✓ |
| **iOS Capabilities** | **0** | Monitored ✓ |

---

## Deep Architecture & 5-Pillar Feature Matrix

| Feature Domain | Status | JS Layer | Android Native | iOS Native | Build Config | Docs |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Push Notifications** | `HEALTHY` | ✓ | ✓ | — | ✓ | ✓ |
| **Deep Linking & Universal Links** | `HEALTHY` | ✓ | ✓ | — | ✓ | ✓ |
| **Camera & Media Capture** | `HEALTHY` | ✓ | ✓ | — | ✓ | ✓ |
| **App Routing & Screen Navigation** | `WARNING` | ▲ | ✓ | — | ✓ | ✓ |

---

## Codebase Cleanup & Simplification Intelligence

| Category | Detected Items | Risk Level | Remediation |
| :--- | :---: | :--- | :--- |
| **Dead / Unused Code** | **40** | Low | Verify reachability, safely prune unreachable exports |
| **Unused Dependencies** | **0** | Low | Remove from package.json to trim bundle |
| **Duplicate Logic / Utilities** | **18** | Medium | Consolidate duplicate helper functions |
| **Over-Complex Functions** | **66** | Medium | Decompose into smaller focused pure functions |
| **Unnecessary Abstractions** | **0** | Medium | Simplify pass-through wrappers |
| **Organization / SRP Smells** | **1** | Medium | Separate mixed concerns |

---

## Build & Release Preflight (Store Readiness)

> **Preflight Status**: **BLOCKED (Resolve blockers before building)** | Blockers: **1** | Warnings: **3** | Passed: **6**

| Check | Status | Detail |
| :--- | :---: | :--- |
| **EAS Build Profiles Configured** | `PASS` | Detected 3 build profile(s): development, preview, production. |
| **Version String Synchronized** | `PASS` | Consistent version '1.0.0' across app.json and package.json. |
| **App Icon Configured** | `PASS` | Found valid app icon at './assets/icon.png'. |
| **Android Adaptive Icon Configured** | `PASS` | Adaptive icon foreground image found at './assets/images/android-icon-foreground.png'. |
| **Target SDK Level Compliant (API 34)** | `PASS` | App targets Android 14 (API 34), meeting Google Play Store requirements. |
| **Android versionCode Configured (1)** | `PASS` | versionCode is set to 1. |
| **Missing POST_NOTIFICATIONS Permission on API 33+** | `WARNING` | Notification libraries detected in dependencies, but android.permission.POST_NOTIFICATIONS is not declared in AndroidManifest.xml. *(Fix: Add <uses-permission android:name="android.permission.POST_NOTIFICATIONS" /> to AndroidManifest.xml.)* |
| **Restricted Permission(s) Declared: android.permission.SYSTEM_ALERT_WINDOW** | `WARNING` | Google Play requires explicit declaration and core-use justification forms for these sensitive permissions in Play Console. *(Fix: Verify that these permissions are strictly necessary. Remove them if not central to app functionality to avoid policy strikes.)* |
| **Missing Apple Privacy Manifest (PrivacyInfo.xcprivacy)** | `WARNING` | App Store Connect enforces PrivacyInfo.xcprivacy for apps consuming Required Reason APIs (User Defaults, Disk Space, System Boot). *(Fix: Add PrivacyInfo.xcprivacy to your Xcode project root declaring NSPrivacyAccessedAPITypes.)* |
| **Missing iOS buildNumber / CFBundleVersion** | `BLOCKER` | App Store Connect requires a non-empty string or incrementing buildNumber for every archive upload. *(Fix: Set 'ios.buildNumber' (e.g. '1') in app.json or CFBundleVersion in Info.plist.)* |

---

## Safe Existing-Project Preservation & Hard-Locks

> Native Doctor guarantees safe preservation of working applications. Destructive rewrites and blind deletions are blocked by default.

- **Preservation Mode**: `ACTIVE` (Strict change budget: Max 1 file, Max 5 lines per patch)
- **Hard-Locked Findings**: **0** protected critical/native finding(s) (recommendation-only)

---

## Detailed Findings

### [REVIEW] RNDOCTOR-PERF-011 — Repeated setInterval timer detected

- **Category**: `performance`
- **Confidence**: `MEDIUM`
- **Location**: `src/hooks/use-live-map-challenges.ts:24`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Repeated setInterval timer detected.

**Why it matters:**
> Timers can create unnecessary JS thread load, battery drain, or duplicated native-state polling when not cleaned up.

**Official platform guidance:**
> Confirm cleanup is guaranteed and prefer event-driven/native updates when the platform provides them.

**Recommended fix:**
> Ensure clearInterval is called on unmount, or switch to an event subscription.

**Do not add:**
> Do not replace it with another polling loop abstraction without checking existing event APIs.

**Documentation:**
- [https://developer.android.com/topic/performance/anrs/keep-your-app-responsive](https://developer.android.com/topic/performance/anrs/keep-your-app-responsive)


### [REVIEW] RNDOCTOR-PERF-011 — Repeated setInterval timer detected

- **Category**: `performance`
- **Confidence**: `MEDIUM`
- **Location**: `src/app/newchallengescreen.tsx:204`
- **File Classification**: `ROUTE`

**What was found:**
> Repeated setInterval timer detected.

**Why it matters:**
> Timers can create unnecessary JS thread load, battery drain, or duplicated native-state polling when not cleaned up.

**Official platform guidance:**
> Confirm cleanup is guaranteed and prefer event-driven/native updates when the platform provides them.

**Recommended fix:**
> Ensure clearInterval is called on unmount, or switch to an event subscription.

**Do not add:**
> Do not replace it with another polling loop abstraction without checking existing event APIs.

**Documentation:**
- [https://developer.android.com/topic/performance/anrs/keep-your-app-responsive](https://developer.android.com/topic/performance/anrs/keep-your-app-responsive)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/lib/i18n.tsx:95`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/lib/messaging.ts:82`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/lib/messaging.ts:112`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/lib/messaging.ts:136`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/lib/messaging.ts:293`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/lib/messaging.ts:309`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/lib/secureStorage.ts:105`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/lib/storage.ts:100`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/chatslistscreen.tsx:97`
- **File Classification**: `ROUTE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/createpostmodalscreen.tsx:34`
- **File Classification**: `ROUTE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/edituserprofilescreen.tsx:133`
- **File Classification**: `ROUTE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/manageteamdetailsscreen.tsx:74`
- **File Classification**: `ROUTE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/newchallengescreen.tsx:181`
- **File Classification**: `ROUTE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/teammanagementscreen.tsx:39`
- **File Classification**: `ROUTE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/(tabs)/explore.tsx:56`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/(tabs)/home.tsx:230`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `supabase/functions/delete-account/index.ts:19`
- **File Classification**: `ENTRY_POINT`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `supabase/functions/send-invitation-code/index.ts:126`
- **File Classification**: `ENTRY_POINT`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `supabase/functions/send-whatsapp-otp/index.ts:55`
- **File Classification**: `ENTRY_POINT`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `supabase/functions/send-whatsapp-otp/index.ts:91`
- **File Classification**: `ENTRY_POINT`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `supabase/functions/send-whatsapp-otp/index.ts:101`
- **File Classification**: `ENTRY_POINT`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-SEQUENTIAL-AWAITS — Sequential independent awaits (Run in parallel with Promise.all)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `supabase/functions/verify-whatsapp-otp/index.ts:73`
- **File Classification**: `ENTRY_POINT`

**What was found:**
> Sequential independent await expression detected.

**Why it matters:**
> This await does not depend on the previous await result. Running independent asynchronous operations sequentially causes unnecessary waterfall latency.

**Official platform guidance:**
> React Doctor Performance Guide: Wrap independent async operations in Promise.all([...]) so they execute concurrently.

**Recommended fix:**
> Wrap the independent awaits in Promise.all([ ... ]) so they run at the same time in parallel.

**Do not add:**
> Do not leave independent network requests or file reads waiting sequentially.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await](https://react.doctor/docs/rules/react-doctor/server-sequential-independent-await)


### [WARNING] REACT-INLINE-RENDER-ITEM — Inline renderItem function in FlatList / FlashList (Forces Full List Re-render)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/appnotificationscreen.tsx:113`
- **File Classification**: `ROUTE`

**What was found:**
> Inline arrow function passed to FlatList renderItem prop.

**Why it matters:**
> An inline function creates a new reference on every render of the parent component, forcing every list item to re-render even if its item data did not change.

**Official platform guidance:**
> React Native Performance Guide: Extract renderItem to a standalone function outside the component or wrap it with useCallback so item memoization remains effective.

**Recommended fix:**
> Extract renderItem into a named component or wrap it in useCallback(renderItem, [deps]) outside the JSX body.

**Do not add:**
> Do not declare renderItem inline inside JSX on large lists.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem](https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem)


### [WARNING] REACT-INLINE-RENDER-ITEM — Inline renderItem function in FlatList / FlashList (Forces Full List Re-render)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/chatslistscreen.tsx:165`
- **File Classification**: `ROUTE`

**What was found:**
> Inline arrow function passed to FlatList renderItem prop.

**Why it matters:**
> An inline function creates a new reference on every render of the parent component, forcing every list item to re-render even if its item data did not change.

**Official platform guidance:**
> React Native Performance Guide: Extract renderItem to a standalone function outside the component or wrap it with useCallback so item memoization remains effective.

**Recommended fix:**
> Extract renderItem into a named component or wrap it in useCallback(renderItem, [deps]) outside the JSX body.

**Do not add:**
> Do not declare renderItem inline inside JSX on large lists.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem](https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem)


### [WARNING] REACT-INLINE-RENDER-ITEM — Inline renderItem function in FlatList / FlashList (Forces Full List Re-render)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/chatslistscreen.tsx:165`
- **File Classification**: `ROUTE`

**What was found:**
> Inline arrow function passed to FlatList renderItem prop.

**Why it matters:**
> An inline function creates a new reference on every render of the parent component, forcing every list item to re-render even if its item data did not change.

**Official platform guidance:**
> React Native Performance Guide: Extract renderItem to a standalone function outside the component or wrap it with useCallback so item memoization remains effective.

**Recommended fix:**
> Extract renderItem into a named component or wrap it in useCallback(renderItem, [deps]) outside the JSX body.

**Do not add:**
> Do not declare renderItem inline inside JSX on large lists.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem](https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem)


### [WARNING] REACT-INLINE-RENDER-ITEM — Inline renderItem function in FlatList / FlashList (Forces Full List Re-render)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/leaderboardscreen.tsx:110`
- **File Classification**: `ROUTE`

**What was found:**
> Inline arrow function passed to FlatList renderItem prop.

**Why it matters:**
> An inline function creates a new reference on every render of the parent component, forcing every list item to re-render even if its item data did not change.

**Official platform guidance:**
> React Native Performance Guide: Extract renderItem to a standalone function outside the component or wrap it with useCallback so item memoization remains effective.

**Recommended fix:**
> Extract renderItem into a named component or wrap it in useCallback(renderItem, [deps]) outside the JSX body.

**Do not add:**
> Do not declare renderItem inline inside JSX on large lists.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem](https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem)


### [WARNING] REACT-INLINE-RENDER-ITEM — Inline renderItem function in FlatList / FlashList (Forces Full List Re-render)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/leaderboardscreen.tsx:133`
- **File Classification**: `ROUTE`

**What was found:**
> Inline arrow function passed to FlatList renderItem prop.

**Why it matters:**
> An inline function creates a new reference on every render of the parent component, forcing every list item to re-render even if its item data did not change.

**Official platform guidance:**
> React Native Performance Guide: Extract renderItem to a standalone function outside the component or wrap it with useCallback so item memoization remains effective.

**Recommended fix:**
> Extract renderItem into a named component or wrap it in useCallback(renderItem, [deps]) outside the JSX body.

**Do not add:**
> Do not declare renderItem inline inside JSX on large lists.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem](https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem)


### [WARNING] REACT-INLINE-RENDER-ITEM — Inline renderItem function in FlatList / FlashList (Forces Full List Re-render)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/leaguescreen.tsx:144`
- **File Classification**: `ROUTE`

**What was found:**
> Inline arrow function passed to FlatList renderItem prop.

**Why it matters:**
> An inline function creates a new reference on every render of the parent component, forcing every list item to re-render even if its item data did not change.

**Official platform guidance:**
> React Native Performance Guide: Extract renderItem to a standalone function outside the component or wrap it with useCallback so item memoization remains effective.

**Recommended fix:**
> Extract renderItem into a named component or wrap it in useCallback(renderItem, [deps]) outside the JSX body.

**Do not add:**
> Do not declare renderItem inline inside JSX on large lists.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem](https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem)


### [WARNING] REACT-INLINE-RENDER-ITEM — Inline renderItem function in FlatList / FlashList (Forces Full List Re-render)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/leaguestandingsscreen.tsx:131`
- **File Classification**: `ROUTE`

**What was found:**
> Inline arrow function passed to FlatList renderItem prop.

**Why it matters:**
> An inline function creates a new reference on every render of the parent component, forcing every list item to re-render even if its item data did not change.

**Official platform guidance:**
> React Native Performance Guide: Extract renderItem to a standalone function outside the component or wrap it with useCallback so item memoization remains effective.

**Recommended fix:**
> Extract renderItem into a named component or wrap it in useCallback(renderItem, [deps]) outside the JSX body.

**Do not add:**
> Do not declare renderItem inline inside JSX on large lists.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem](https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem)


### [WARNING] REACT-INLINE-RENDER-ITEM — Inline renderItem function in FlatList / FlashList (Forces Full List Re-render)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/livescorescreen.tsx:126`
- **File Classification**: `ROUTE`

**What was found:**
> Inline arrow function passed to FlatList renderItem prop.

**Why it matters:**
> An inline function creates a new reference on every render of the parent component, forcing every list item to re-render even if its item data did not change.

**Official platform guidance:**
> React Native Performance Guide: Extract renderItem to a standalone function outside the component or wrap it with useCallback so item memoization remains effective.

**Recommended fix:**
> Extract renderItem into a named component or wrap it in useCallback(renderItem, [deps]) outside the JSX body.

**Do not add:**
> Do not declare renderItem inline inside JSX on large lists.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem](https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem)


### [WARNING] REACT-INLINE-RENDER-ITEM — Inline renderItem function in FlatList / FlashList (Forces Full List Re-render)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/mymatcheslistscreen.tsx:99`
- **File Classification**: `ROUTE`

**What was found:**
> Inline arrow function passed to FlatList renderItem prop.

**Why it matters:**
> An inline function creates a new reference on every render of the parent component, forcing every list item to re-render even if its item data did not change.

**Official platform guidance:**
> React Native Performance Guide: Extract renderItem to a standalone function outside the component or wrap it with useCallback so item memoization remains effective.

**Recommended fix:**
> Extract renderItem into a named component or wrap it in useCallback(renderItem, [deps]) outside the JSX body.

**Do not add:**
> Do not declare renderItem inline inside JSX on large lists.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem](https://reactnative.dev/docs/optimizing-flatlist-configuration#renderitem)


### [WARNING] REACT-LAZY-STATE-INIT — Eager function call in useState initial state (Use Lazy Initial State)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/creatematchscreen.tsx:102`
- **File Classification**: `ROUTE`

**What was found:**
> Function call "todayIso()" passed directly as useState initial argument.

**Why it matters:**
> When you pass a function call directly to useState, JavaScript executes it on EVERY render of the component, even though React only uses the initial value on the first mount.

**Official platform guidance:**
> React Docs: If you pass a function call to useState, it will run on every render. Pass the function itself (useState(fn)) or an arrow function (useState(() => fn())) for lazy initialization.

**Recommended fix:**
> Convert eager call to lazy initializer: useState(() => todayIso()).

**Do not add:**
> Do not pass expensive calculations, storage reads, or JSON.parse directly into useState.

**Documentation:**
- [https://react.dev/reference/react/useState#avoiding-recreating-the-initial-state](https://react.dev/reference/react/useState#avoiding-recreating-the-initial-state)


### [WARNING] REACT-LAZY-STATE-INIT — Eager function call in useState initial state (Use Lazy Initial State)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/createtournamentscreen.tsx:82`
- **File Classification**: `ROUTE`

**What was found:**
> Function call "todayIso()" passed directly as useState initial argument.

**Why it matters:**
> When you pass a function call directly to useState, JavaScript executes it on EVERY render of the component, even though React only uses the initial value on the first mount.

**Official platform guidance:**
> React Docs: If you pass a function call to useState, it will run on every render. Pass the function itself (useState(fn)) or an arrow function (useState(() => fn())) for lazy initialization.

**Recommended fix:**
> Convert eager call to lazy initializer: useState(() => todayIso()).

**Do not add:**
> Do not pass expensive calculations, storage reads, or JSON.parse directly into useState.

**Documentation:**
- [https://react.dev/reference/react/useState#avoiding-recreating-the-initial-state](https://react.dev/reference/react/useState#avoiding-recreating-the-initial-state)


### [WARNING] REACT-LAZY-STATE-INIT — Eager function call in useState initial state (Use Lazy Initial State)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/createtournamentscreen.tsx:83`
- **File Classification**: `ROUTE`

**What was found:**
> Function call "plusDaysIso()" passed directly as useState initial argument.

**Why it matters:**
> When you pass a function call directly to useState, JavaScript executes it on EVERY render of the component, even though React only uses the initial value on the first mount.

**Official platform guidance:**
> React Docs: If you pass a function call to useState, it will run on every render. Pass the function itself (useState(fn)) or an arrow function (useState(() => fn())) for lazy initialization.

**Recommended fix:**
> Convert eager call to lazy initializer: useState(() => plusDaysIso()).

**Do not add:**
> Do not pass expensive calculations, storage reads, or JSON.parse directly into useState.

**Documentation:**
- [https://react.dev/reference/react/useState#avoiding-recreating-the-initial-state](https://react.dev/reference/react/useState#avoiding-recreating-the-initial-state)


### [WARNING] REACT-LAZY-STATE-INIT — Eager function call in useState initial state (Use Lazy Initial State)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/createtournamentscreen.tsx:84`
- **File Classification**: `ROUTE`

**What was found:**
> Function call "plusDaysIso()" passed directly as useState initial argument.

**Why it matters:**
> When you pass a function call directly to useState, JavaScript executes it on EVERY render of the component, even though React only uses the initial value on the first mount.

**Official platform guidance:**
> React Docs: If you pass a function call to useState, it will run on every render. Pass the function itself (useState(fn)) or an arrow function (useState(() => fn())) for lazy initialization.

**Recommended fix:**
> Convert eager call to lazy initializer: useState(() => plusDaysIso()).

**Do not add:**
> Do not pass expensive calculations, storage reads, or JSON.parse directly into useState.

**Documentation:**
- [https://react.dev/reference/react/useState#avoiding-recreating-the-initial-state](https://react.dev/reference/react/useState#avoiding-recreating-the-initial-state)


### [WARNING] REACT-JS-SET-MAP-LOOKUPS — Linear Array lookup inside loop (Use Set/Map for O(1) lookups)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/asktoplayscreen.tsx:57`
- **File Classification**: `ROUTE`

**What was found:**
> Array .indexOf() linear lookup inside loop iteration.

**Why it matters:**
> Calling array .indexOf() inside a loop creates O(N * M) quadratic time complexity. Converting the target collection to a Set gives O(1) constant time lookups.

**Official platform guidance:**
> JavaScript & React Performance Best Practice: Use Set.has() or Map.get() for lookups in loops to achieve O(1) performance.

**Recommended fix:**
> Construct a new Set(array) outside the loop and use set.has(item) instead of array.includes(item).

**Do not add:**
> Do not perform repeated array linear scans inside loops.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-set-map-lookups](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)


### [WARNING] REACT-JS-SET-MAP-LOOKUPS — Linear Array lookup inside loop (Use Set/Map for O(1) lookups)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/asktoplayscreen.tsx:57`
- **File Classification**: `ROUTE`

**What was found:**
> Array .indexOf() linear lookup inside loop iteration.

**Why it matters:**
> Calling array .indexOf() inside a loop creates O(N * M) quadratic time complexity. Converting the target collection to a Set gives O(1) constant time lookups.

**Official platform guidance:**
> JavaScript & React Performance Best Practice: Use Set.has() or Map.get() for lookups in loops to achieve O(1) performance.

**Recommended fix:**
> Construct a new Set(array) outside the loop and use set.has(item) instead of array.includes(item).

**Do not add:**
> Do not perform repeated array linear scans inside loops.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-set-map-lookups](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)


### [WARNING] REACT-JS-SET-MAP-LOOKUPS — Linear Array lookup inside loop (Use Set/Map for O(1) lookups)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/bookgroundscreen.tsx:274`
- **File Classification**: `ROUTE`

**What was found:**
> Array .includes() linear lookup inside loop iteration.

**Why it matters:**
> Calling array .includes() inside a loop creates O(N * M) quadratic time complexity. Converting the target collection to a Set gives O(1) constant time lookups.

**Official platform guidance:**
> JavaScript & React Performance Best Practice: Use Set.has() or Map.get() for lookups in loops to achieve O(1) performance.

**Recommended fix:**
> Construct a new Set(array) outside the loop and use set.has(item) instead of array.includes(item).

**Do not add:**
> Do not perform repeated array linear scans inside loops.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-set-map-lookups](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)


### [WARNING] REACT-JS-SET-MAP-LOOKUPS — Linear Array lookup inside loop (Use Set/Map for O(1) lookups)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/edituserprofilescreen.tsx:193`
- **File Classification**: `ROUTE`

**What was found:**
> Array .includes() linear lookup inside loop iteration.

**Why it matters:**
> Calling array .includes() inside a loop creates O(N * M) quadratic time complexity. Converting the target collection to a Set gives O(1) constant time lookups.

**Official platform guidance:**
> JavaScript & React Performance Best Practice: Use Set.has() or Map.get() for lookups in loops to achieve O(1) performance.

**Recommended fix:**
> Construct a new Set(array) outside the loop and use set.has(item) instead of array.includes(item).

**Do not add:**
> Do not perform repeated array linear scans inside loops.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-set-map-lookups](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)


### [WARNING] REACT-JS-SET-MAP-LOOKUPS — Linear Array lookup inside loop (Use Set/Map for O(1) lookups)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/edituserprofilescreen.tsx:194`
- **File Classification**: `ROUTE`

**What was found:**
> Array .includes() linear lookup inside loop iteration.

**Why it matters:**
> Calling array .includes() inside a loop creates O(N * M) quadratic time complexity. Converting the target collection to a Set gives O(1) constant time lookups.

**Official platform guidance:**
> JavaScript & React Performance Best Practice: Use Set.has() or Map.get() for lookups in loops to achieve O(1) performance.

**Recommended fix:**
> Construct a new Set(array) outside the loop and use set.has(item) instead of array.includes(item).

**Do not add:**
> Do not perform repeated array linear scans inside loops.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-set-map-lookups](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)


### [WARNING] REACT-JS-SET-MAP-LOOKUPS — Linear Array lookup inside loop (Use Set/Map for O(1) lookups)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/edituserprofilescreen.tsx:195`
- **File Classification**: `ROUTE`

**What was found:**
> Array .includes() linear lookup inside loop iteration.

**Why it matters:**
> Calling array .includes() inside a loop creates O(N * M) quadratic time complexity. Converting the target collection to a Set gives O(1) constant time lookups.

**Official platform guidance:**
> JavaScript & React Performance Best Practice: Use Set.has() or Map.get() for lookups in loops to achieve O(1) performance.

**Recommended fix:**
> Construct a new Set(array) outside the loop and use set.has(item) instead of array.includes(item).

**Do not add:**
> Do not perform repeated array linear scans inside loops.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-set-map-lookups](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)


### [WARNING] REACT-JS-SET-MAP-LOOKUPS — Linear Array lookup inside loop (Use Set/Map for O(1) lookups)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/edituserprofilescreen.tsx:237`
- **File Classification**: `ROUTE`

**What was found:**
> Array .includes() linear lookup inside loop iteration.

**Why it matters:**
> Calling array .includes() inside a loop creates O(N * M) quadratic time complexity. Converting the target collection to a Set gives O(1) constant time lookups.

**Official platform guidance:**
> JavaScript & React Performance Best Practice: Use Set.has() or Map.get() for lookups in loops to achieve O(1) performance.

**Recommended fix:**
> Construct a new Set(array) outside the loop and use set.has(item) instead of array.includes(item).

**Do not add:**
> Do not perform repeated array linear scans inside loops.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-set-map-lookups](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)


### [WARNING] REACT-JS-SET-MAP-LOOKUPS — Linear Array lookup inside loop (Use Set/Map for O(1) lookups)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/lineupscreen.tsx:167`
- **File Classification**: `ROUTE`

**What was found:**
> Array .includes() linear lookup inside loop iteration.

**Why it matters:**
> Calling array .includes() inside a loop creates O(N * M) quadratic time complexity. Converting the target collection to a Set gives O(1) constant time lookups.

**Official platform guidance:**
> JavaScript & React Performance Best Practice: Use Set.has() or Map.get() for lookups in loops to achieve O(1) performance.

**Recommended fix:**
> Construct a new Set(array) outside the loop and use set.has(item) instead of array.includes(item).

**Do not add:**
> Do not perform repeated array linear scans inside loops.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-set-map-lookups](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)


### [WARNING] REACT-JS-SET-MAP-LOOKUPS — Linear Array lookup inside loop (Use Set/Map for O(1) lookups)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/managetournamentsscreen.tsx:69`
- **File Classification**: `ROUTE`

**What was found:**
> Array .includes() linear lookup inside loop iteration.

**Why it matters:**
> Calling array .includes() inside a loop creates O(N * M) quadratic time complexity. Converting the target collection to a Set gives O(1) constant time lookups.

**Official platform guidance:**
> JavaScript & React Performance Best Practice: Use Set.has() or Map.get() for lookups in loops to achieve O(1) performance.

**Recommended fix:**
> Construct a new Set(array) outside the loop and use set.has(item) instead of array.includes(item).

**Do not add:**
> Do not perform repeated array linear scans inside loops.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-set-map-lookups](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)


### [WARNING] REACT-JS-SET-MAP-LOOKUPS — Linear Array lookup inside loop (Use Set/Map for O(1) lookups)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/rateindividualplayersscreen.tsx:62`
- **File Classification**: `ROUTE`

**What was found:**
> Array .includes() linear lookup inside loop iteration.

**Why it matters:**
> Calling array .includes() inside a loop creates O(N * M) quadratic time complexity. Converting the target collection to a Set gives O(1) constant time lookups.

**Official platform guidance:**
> JavaScript & React Performance Best Practice: Use Set.has() or Map.get() for lookups in loops to achieve O(1) performance.

**Recommended fix:**
> Construct a new Set(array) outside the loop and use set.has(item) instead of array.includes(item).

**Do not add:**
> Do not perform repeated array linear scans inside loops.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-set-map-lookups](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)


### [WARNING] REACT-JS-SET-MAP-LOOKUPS — Linear Array lookup inside loop (Use Set/Map for O(1) lookups)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/rateindividualplayersscreen.tsx:120`
- **File Classification**: `ROUTE`

**What was found:**
> Array .includes() linear lookup inside loop iteration.

**Why it matters:**
> Calling array .includes() inside a loop creates O(N * M) quadratic time complexity. Converting the target collection to a Set gives O(1) constant time lookups.

**Official platform guidance:**
> JavaScript & React Performance Best Practice: Use Set.has() or Map.get() for lookups in loops to achieve O(1) performance.

**Recommended fix:**
> Construct a new Set(array) outside the loop and use set.has(item) instead of array.includes(item).

**Do not add:**
> Do not perform repeated array linear scans inside loops.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-set-map-lookups](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)


### [WARNING] REACT-JS-SET-MAP-LOOKUPS — Linear Array lookup inside loop (Use Set/Map for O(1) lookups)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/rateindividualplayersscreen.tsx:120`
- **File Classification**: `ROUTE`

**What was found:**
> Array .includes() linear lookup inside loop iteration.

**Why it matters:**
> Calling array .includes() inside a loop creates O(N * M) quadratic time complexity. Converting the target collection to a Set gives O(1) constant time lookups.

**Official platform guidance:**
> JavaScript & React Performance Best Practice: Use Set.has() or Map.get() for lookups in loops to achieve O(1) performance.

**Recommended fix:**
> Construct a new Set(array) outside the loop and use set.has(item) instead of array.includes(item).

**Do not add:**
> Do not perform repeated array linear scans inside loops.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-set-map-lookups](https://react.doctor/docs/rules/react-doctor/js-set-map-lookups)


### [WARNING] REACT-JS-FLATMAP-FILTER — .map().filter() chained iteration (Use flatMap or single loop)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `scripts/check-schema.mjs:57`
- **File Classification**: `SCRIPT`

**What was found:**
> .map().filter(Boolean) chained iteration loops over the array twice.

**Why it matters:**
> Chaining .map() followed immediately by .filter() allocates an unnecessary intermediate array and loops twice over all elements.

**Official platform guidance:**
> React Doctor Performance Guide: Use .flatMap() with a conditional return ([] to discard, [item] to keep) or a single for-of loop to avoid intermediate allocations.

**Recommended fix:**
> Replace .map().filter(Boolean) with a single for...of loop, reduce, or .flatMap().

**Do not add:**
> Do not create intermediate array allocations in hot paths.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-flatmap-filter](https://react.doctor/docs/rules/react-doctor/js-flatmap-filter)


### [WARNING] REACT-JS-FLATMAP-FILTER — .map().filter() chained iteration (Use flatMap or single loop)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `scripts/codemod-themed-styles.mjs:65`
- **File Classification**: `SCRIPT`

**What was found:**
> .map().filter(Boolean) chained iteration loops over the array twice.

**Why it matters:**
> Chaining .map() followed immediately by .filter() allocates an unnecessary intermediate array and loops twice over all elements.

**Official platform guidance:**
> React Doctor Performance Guide: Use .flatMap() with a conditional return ([] to discard, [item] to keep) or a single for-of loop to avoid intermediate allocations.

**Recommended fix:**
> Replace .map().filter(Boolean) with a single for...of loop, reduce, or .flatMap().

**Do not add:**
> Do not create intermediate array allocations in hot paths.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-flatmap-filter](https://react.doctor/docs/rules/react-doctor/js-flatmap-filter)


### [WARNING] REACT-JS-FLATMAP-FILTER — .map().filter() chained iteration (Use flatMap or single loop)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `scripts/codemod-themed-styles.mjs:94`
- **File Classification**: `SCRIPT`

**What was found:**
> .map().filter(Boolean) chained iteration loops over the array twice.

**Why it matters:**
> Chaining .map() followed immediately by .filter() allocates an unnecessary intermediate array and loops twice over all elements.

**Official platform guidance:**
> React Doctor Performance Guide: Use .flatMap() with a conditional return ([] to discard, [item] to keep) or a single for-of loop to avoid intermediate allocations.

**Recommended fix:**
> Replace .map().filter(Boolean) with a single for...of loop, reduce, or .flatMap().

**Do not add:**
> Do not create intermediate array allocations in hot paths.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-flatmap-filter](https://react.doctor/docs/rules/react-doctor/js-flatmap-filter)


### [WARNING] REACT-JS-FLATMAP-FILTER — .map().filter() chained iteration (Use flatMap or single loop)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `scripts/fixup-theme-imports.mjs:88`
- **File Classification**: `SCRIPT`

**What was found:**
> .map().filter(Boolean) chained iteration loops over the array twice.

**Why it matters:**
> Chaining .map() followed immediately by .filter() allocates an unnecessary intermediate array and loops twice over all elements.

**Official platform guidance:**
> React Doctor Performance Guide: Use .flatMap() with a conditional return ([] to discard, [item] to keep) or a single for-of loop to avoid intermediate allocations.

**Recommended fix:**
> Replace .map().filter(Boolean) with a single for...of loop, reduce, or .flatMap().

**Do not add:**
> Do not create intermediate array allocations in hot paths.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-flatmap-filter](https://react.doctor/docs/rules/react-doctor/js-flatmap-filter)


### [WARNING] REACT-JS-FLATMAP-FILTER — .map().filter() chained iteration (Use flatMap or single loop)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/hooks/use-live-map-challenges.ts:42`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> .map().filter(Boolean) chained iteration loops over the array twice.

**Why it matters:**
> Chaining .map() followed immediately by .filter() allocates an unnecessary intermediate array and loops twice over all elements.

**Official platform guidance:**
> React Doctor Performance Guide: Use .flatMap() with a conditional return ([] to discard, [item] to keep) or a single for-of loop to avoid intermediate allocations.

**Recommended fix:**
> Replace .map().filter(Boolean) with a single for...of loop, reduce, or .flatMap().

**Do not add:**
> Do not create intermediate array allocations in hot paths.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-flatmap-filter](https://react.doctor/docs/rules/react-doctor/js-flatmap-filter)


### [WARNING] REACT-JS-FLATMAP-FILTER — .map().filter() chained iteration (Use flatMap or single loop)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/lib/auth-profile.ts:10`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> .map().filter(Boolean) chained iteration loops over the array twice.

**Why it matters:**
> Chaining .map() followed immediately by .filter() allocates an unnecessary intermediate array and loops twice over all elements.

**Official platform guidance:**
> React Doctor Performance Guide: Use .flatMap() with a conditional return ([] to discard, [item] to keep) or a single for-of loop to avoid intermediate allocations.

**Recommended fix:**
> Replace .map().filter(Boolean) with a single for...of loop, reduce, or .flatMap().

**Do not add:**
> Do not create intermediate array allocations in hot paths.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-flatmap-filter](https://react.doctor/docs/rules/react-doctor/js-flatmap-filter)


### [WARNING] REACT-JS-FLATMAP-FILTER — .map().filter() chained iteration (Use flatMap or single loop)

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/postopenspotsscreen.tsx:90`
- **File Classification**: `ROUTE`

**What was found:**
> .map().filter(Boolean) chained iteration loops over the array twice.

**Why it matters:**
> Chaining .map() followed immediately by .filter() allocates an unnecessary intermediate array and loops twice over all elements.

**Official platform guidance:**
> React Doctor Performance Guide: Use .flatMap() with a conditional return ([] to discard, [item] to keep) or a single for-of loop to avoid intermediate allocations.

**Recommended fix:**
> Replace .map().filter(Boolean) with a single for...of loop, reduce, or .flatMap().

**Do not add:**
> Do not create intermediate array allocations in hot paths.

**Documentation:**
- [https://react.doctor/docs/rules/react-doctor/js-flatmap-filter](https://react.doctor/docs/rules/react-doctor/js-flatmap-filter)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/bookgroundscreen.tsx:256`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/chatslistscreen.tsx:163`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/findmatch.tsx:181`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/fixturesscreen.tsx:114`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/groundlocationsscreen.tsx:152`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/leaguescreen.tsx:124`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/manageteamdetailsscreen.tsx:96`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/newchallengescreen.tsx:360`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/playersneededscreen.tsx:137`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/postopenspotsscreen.tsx:122`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/reportcontentscreen.tsx:85`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/resultsscreen.tsx:115`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/searchfiltersmodalscreen.tsx:240`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/teamdirectoryscreen.tsx:100`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-PERF-004 — Unvirtualized list rendered inside ScrollView

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/tournamentdetailsscreen.tsx:177`
- **File Classification**: `ROUTE`

**What was found:**
> Dynamic array .map() rendered inside ScrollView instead of a virtualized list component.

**Why it matters:**
> ScrollView renders all child items into memory at once. For dynamic or unbounded lists, this creates massive view hierarchies, leading to memory spikes and scroll stutter.

**Official platform guidance:**
> React Native official performance guide states: 'FlatList and SectionList render only items currently visible on screen to conserve memory and maintain 60 FPS scrolling.'

**Recommended fix:**
> Use FlatList or FlashList to enable windowed virtualization for dynamic collections.

**Documentation:**
- [https://reactnative.dev/docs/optimizing-flatlist-configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)


### [WARNING] RNDOCTOR-LAYER-VIOLATION — Architectural Layer Boundary Violation (DOMAIN → UI)

- **Category**: `architecture`
- **Confidence**: `HIGH`
- **Location**: `src/app/(tabs)/chats.tsx`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> src/app/(tabs)/chats.tsx (DOMAIN) imports src/app/chatslistscreen.tsx (UI).

**Why it matters:**
> Lower architectural layers (Services, Data, Domain) must remain decoupled from presentation components to ensure testability and prevent cyclic re-renders.

**Official platform guidance:**
> Software Architecture Guidance: Dependencies must point inwards towards pure domain logic, never backwards to UI components.

**Recommended fix:**
> Pass UI callbacks or handlers via function arguments or use event listeners / reactive hooks.

**Do not add:**
> Do not add a circular barrel export or import Screens directly into services.


### [WARNING] RNDOCTOR-LAYER-VIOLATION — Architectural Layer Boundary Violation (DOMAIN → UI)

- **Category**: `architecture`
- **Confidence**: `HIGH`
- **Location**: `src/app/(tabs)/profile.tsx`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> src/app/(tabs)/profile.tsx (DOMAIN) imports src/app/userprofilescreen.tsx (UI).

**Why it matters:**
> Lower architectural layers (Services, Data, Domain) must remain decoupled from presentation components to ensure testability and prevent cyclic re-renders.

**Official platform guidance:**
> Software Architecture Guidance: Dependencies must point inwards towards pure domain logic, never backwards to UI components.

**Recommended fix:**
> Pass UI callbacks or handlers via function arguments or use event listeners / reactive hooks.

**Do not add:**
> Do not add a circular barrel export or import Screens directly into services.


### [WARNING] RNDOCTOR-LAYER-VIOLATION — Architectural Layer Boundary Violation (DOMAIN → UI)

- **Category**: `architecture`
- **Confidence**: `HIGH`
- **Location**: `src/app/(tabs)/team.tsx`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> src/app/(tabs)/team.tsx (DOMAIN) imports src/app/teammanagementscreen.tsx (UI).

**Why it matters:**
> Lower architectural layers (Services, Data, Domain) must remain decoupled from presentation components to ensure testability and prevent cyclic re-renders.

**Official platform guidance:**
> Software Architecture Guidance: Dependencies must point inwards towards pure domain logic, never backwards to UI components.

**Recommended fix:**
> Pass UI callbacks or handlers via function arguments or use event listeners / reactive hooks.

**Do not add:**
> Do not add a circular barrel export or import Screens directly into services.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: expo-env.d.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `expo-env.d.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references expo-env.d.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: jest.setup.js

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `jest.setup.js`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references jest.setup.js
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/constants.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/constants.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/constants.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/components/live-map-types.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/components/live-map-types.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/components/live-map-types.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/components/live-map.native.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/components/live-map.native.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/components/live-map.native.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/components/live-map.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/components/live-map.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/components/live-map.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/components/live-map.web.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/components/live-map.web.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/components/live-map.web.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/components/shimmer.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/components/shimmer.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/components/shimmer.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/components/stadium-floodlights.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/components/stadium-floodlights.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/components/stadium-floodlights.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/components/ThemeSelector.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/components/ThemeSelector.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/components/ThemeSelector.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/hooks/onboarding-state.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/hooks/onboarding-state.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/hooks/onboarding-state.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/hooks/use-app-navigation.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/hooks/use-app-navigation.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/hooks/use-app-navigation.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/hooks/use-home-highlights.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/hooks/use-home-highlights.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/hooks/use-home-highlights.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/hooks/use-live-map-challenges.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/hooks/use-live-map-challenges.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/hooks/use-live-map-challenges.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/hooks/use-paginated-list.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/hooks/use-paginated-list.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/hooks/use-paginated-list.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/hooks/use-platform-admin.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/hooks/use-platform-admin.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/hooks/use-platform-admin.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/hooks/use-post-auth-redirect.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/hooks/use-post-auth-redirect.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/hooks/use-post-auth-redirect.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/auth-errors.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/auth-errors.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/auth-errors.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/auth-profile.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/auth-profile.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/auth-profile.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/list-perf.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/list-perf.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/list-perf.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/messaging.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/messaging.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/messaging.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/navigation.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/navigation.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/navigation.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/nearby.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/nearby.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/nearby.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/pagination.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/pagination.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/pagination.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/realtime-service.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/realtime-service.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/realtime-service.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/schemas.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/schemas.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/schemas.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/sign-out.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/sign-out.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/sign-out.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/signup-diagnostics.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/signup-diagnostics.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/signup-diagnostics.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/storage.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/storage.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/storage.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/lib/team-roles.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/team-roles.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/lib/team-roles.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/theme/styles.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/theme/styles.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/theme/styles.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/theme/tokens.ts

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/theme/tokens.ts`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/theme/tokens.ts
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/app/auth/callback.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/auth/callback.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/app/auth/callback.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/app/auth/enter-invitation-code.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/auth/enter-invitation-code.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/app/auth/enter-invitation-code.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/app/auth/forgot-password.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/auth/forgot-password.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/app/auth/forgot-password.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/app/auth/login.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/auth/login.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/app/auth/login.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/app/auth/reset-password.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/auth/reset-password.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/app/auth/reset-password.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/app/auth/send-invitation.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/auth/send-invitation.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/app/auth/send-invitation.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/app/auth/verify-email.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/auth/verify-email.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/app/auth/verify-email.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [HIGH] RNDOCTOR-DEADCODE-FILE — Dead / Unused File: src/app/auth/verify-whatsapp.tsx

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/auth/verify-whatsapp.tsx`
- **File Classification**: `SAFE_SOURCE`

**Detected Components:**
- [x] Entry points analyzed: src/app/_layout.tsx, src/app/(tabs)/_layout.tsx
- [x] Zero inbound import edges from active component tree
- [x] Zero dynamic string references

**Problem / Architectural Break:**
> The file is completely disconnected from the active runtime execution graph.

**Expected:**
`All files in src/ should be reachable by the application or routes.`

**Actual:**
`File is completely unreachable.`

**Why it matters:**
> Unused source files increase bundle size, slow down build and IDE indexing times, and create maintenance confusion.

**Official platform guidance:**
> React Native Performance Guidance: Eliminate dead source trees to minimize bundle size and JS parse time.

**Recommended fix:**
> Safely delete this file or register its route in your navigation structure.

**Do not add:**
> Do not keep obsolete files for historical reasons — rely on version control (git).

**Verification Checklist:**
- [ ] 1. Verify no external native bundle references src/app/auth/verify-whatsapp.tsx
- [ ] 2. Remove file and run tsc to confirm zero broken imports.


### [MEDIUM] RNDOCTOR-SIMPLIFY-ARRAY-PIPELINE — Chained .map().filter() Array Iteration

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `scripts/check-schema.mjs:57`
- **File Classification**: `SCRIPT`

**What was found:**
> Detected array.map(...).filter(...) iterating twice over the same list.

**Why it matters:**
> Chaining .map().filter() creates unnecessary intermediate array allocations in memory and traverses the collection multiple times.

**Recommended fix:**
> Combine into a single .flatMap(), .reduce(), or iterative for-of loop.


### [MEDIUM] RNDOCTOR-SIMPLIFY-ARRAY-PIPELINE — Chained .map().filter() Array Iteration

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `scripts/codemod-themed-styles.mjs:65`
- **File Classification**: `SCRIPT`

**What was found:**
> Detected array.map(...).filter(...) iterating twice over the same list.

**Why it matters:**
> Chaining .map().filter() creates unnecessary intermediate array allocations in memory and traverses the collection multiple times.

**Recommended fix:**
> Combine into a single .flatMap(), .reduce(), or iterative for-of loop.


### [MEDIUM] RNDOCTOR-SIMPLIFY-ARRAY-PIPELINE — Chained .map().filter() Array Iteration

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `scripts/codemod-themed-styles.mjs:94`
- **File Classification**: `SCRIPT`

**What was found:**
> Detected array.map(...).filter(...) iterating twice over the same list.

**Why it matters:**
> Chaining .map().filter() creates unnecessary intermediate array allocations in memory and traverses the collection multiple times.

**Recommended fix:**
> Combine into a single .flatMap(), .reduce(), or iterative for-of loop.


### [MEDIUM] RNDOCTOR-SIMPLIFY-ARRAY-PIPELINE — Chained .map().filter() Array Iteration

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `scripts/fixup-theme-imports.mjs:88`
- **File Classification**: `SCRIPT`

**What was found:**
> Detected array.map(...).filter(...) iterating twice over the same list.

**Why it matters:**
> Chaining .map().filter() creates unnecessary intermediate array allocations in memory and traverses the collection multiple times.

**Recommended fix:**
> Combine into a single .flatMap(), .reduce(), or iterative for-of loop.


### [MEDIUM] RNDOCTOR-SIMPLIFY-ARRAY-PIPELINE — Chained .map().filter() Array Iteration

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/hooks/use-live-map-challenges.ts:42`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Detected array.map(...).filter(...) iterating twice over the same list.

**Why it matters:**
> Chaining .map().filter() creates unnecessary intermediate array allocations in memory and traverses the collection multiple times.

**Recommended fix:**
> Combine into a single .flatMap(), .reduce(), or iterative for-of loop.


### [MEDIUM] RNDOCTOR-SIMPLIFY-ARRAY-PIPELINE — Chained .map().filter() Array Iteration

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/lib/auth-profile.ts:10`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Detected array.map(...).filter(...) iterating twice over the same list.

**Why it matters:**
> Chaining .map().filter() creates unnecessary intermediate array allocations in memory and traverses the collection multiple times.

**Recommended fix:**
> Combine into a single .flatMap(), .reduce(), or iterative for-of loop.


### [MEDIUM] RNDOCTOR-SIMPLIFY-ARRAY-PIPELINE — Chained .map().filter() Array Iteration

- **Category**: `performance`
- **Confidence**: `HIGH`
- **Location**: `src/app/postopenspotsscreen.tsx:90`
- **File Classification**: `ROUTE`

**What was found:**
> Detected array.map(...).filter(...) iterating twice over the same list.

**Why it matters:**
> Chaining .map().filter() creates unnecessary intermediate array allocations in memory and traverses the collection multiple times.

**Recommended fix:**
> Combine into a single .flatMap(), .reduce(), or iterative for-of loop.


### [MEDIUM] RNDOCTOR-DUP-FUNCTIONAL — Functional Duplication: Multiple Duration / Time Formatters

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/nearby.ts:34`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Identical formatting responsibility independently reimplemented in multiple modules.

**Why it matters:**
> Multiple copies of the same formatting utility lead to subtle formatting inconsistencies across screens and duplicate unit tests.

**Recommended fix:**
> Consolidate into a single shared utility in "src/utils/timeFormatters.ts".


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "walk"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `scripts/check-schema.mjs:22`
- **File Classification**: `SCRIPT`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "walk" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "initials"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/hooks/use-home-highlights.ts:14`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "initials" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "run"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/hooks/use-post-auth-redirect.ts:56`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "run" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "updatePassword"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/auth.ts:362`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "updatePassword" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "load"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/i18n.tsx:65`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "load" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "timeLabel"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/lib/realtime-service.ts:111`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "timeLabel" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "submit"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/asktoplayscreen.tsx:45`
- **File Classification**: `ROUTE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "submit" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "decide"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/challengedetailscreen.tsx:84`
- **File Classification**: `ROUTE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "decide" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "todayIso"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/creatematchscreen.tsx:39`
- **File Classification**: `ROUTE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "todayIso" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "pad"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/creatematchscreen.tsx:41`
- **File Classification**: `ROUTE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "pad" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "handleSubmit"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/creatematchscreen.tsx:202`
- **File Classification**: `ROUTE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "handleSubmit" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "save"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/edituserprofilescreen.tsx:153`
- **File Classification**: `ROUTE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "save" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "handleDelete"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/managechallengesscreen.tsx:25`
- **File Classification**: `ROUTE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "handleDelete" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "category"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/matchratingscreen.tsx:55`
- **File Classification**: `ROUTE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "category" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "buildTheme"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/theme/colors.ts:138`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "buildTheme" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "handleVerify"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `src/app/auth/verify-email.tsx:31`
- **File Classification**: `SAFE_SOURCE`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "handleVerify" into a shared module and import it.


### [MEDIUM] RNDOCTOR-DUP-EXACT — Exact Duplicate Function Declaration: "json"

- **Category**: `code`
- **Confidence**: `HIGH`
- **Location**: `supabase/functions/delete-account/index.ts:6`
- **File Classification**: `ENTRY_POINT`

**What was found:**
> Identical function symbol exists across multiple modules.

**Why it matters:**
> Duplicated functions cause maintenance drift when bug fixes are applied to one copy but forgotten in the other.

**Recommended fix:**
> Consolidate "json" into a shared module and import it.


### [HIGH] RNDOCTOR-ORG-MULTI-RESPONSIBILITY — Multi-Responsibility Smells: appsettingsscreen.tsx (3 responsibilities)

- **Category**: `architecture`
- **Confidence**: `HIGH`
- **Location**: `src/app/appsettingsscreen.tsx`
- **File Classification**: `ROUTE`

**What was found:**
> Detected mixed responsibilities in src/app/appsettingsscreen.tsx (563 LOC): UI Presentation & Styling, Local Storage & Persistence, Application State Management.

**Why it matters:**
> Mixing presentation, network fetching, hardware audio lifecycles, and persistent storage in one module causes massive re-render waterfalls, prevents unit testing, and makes bugs difficult to isolate.

**Official platform guidance:**
> Clean Architecture Guidance: Single Responsibility Principle (SRP) — a module should have one, and only one, reason to change.

**Recommended fix:**
> Decompose into focused modules:
  • appsettingsscreenView (UI components & presentation)
  • appsettingsscreenService (network calls & lifecycle)
  • appsettingsscreenStore (reactive state only)


---

## Remediation & Next Steps

```bash
# 1. Apply safe automatic AST fixes (unused imports & legacy permissions)
npx native-doctor --fix

# 2. Safely preview a targeted patch within change budget
npx native-doctor patch <findingId> --dry-run

# 3. Run full scan and 12-dimension health audit
npx native-doctor --full-scan

# 4. Run performance and runtime audit
npx native-doctor performance
```

---
*Generated by native-doctor v0.8.0 — Developed by Mavrix Technologies*