# Nepal Sport League — सम्पूर्ण Project Audit (नेपाली)

**Audit मिति:** २०२६-१२-१२  
**दायरा:** `src/`, ९४ Expo Router route, Supabase migrations/functions, security/config, test/CI, र सुरक्षित web smoke test।  
**महत्त्वपूर्ण सीमा:** Production/hosted Supabase, Cloudinary, WhatsApp, OAuth, email, push provider वा वास्तविक user account मा login/write/destructive action गरिएको छैन। `.env` तथा `supabase/functions/.env` का values खोलिएको वा report मा राखिएको छैन।

## १. छोटो निर्णय

यो **Nepal-केंद्रित community sports league/team-organizing app** हो—खेलाडी र कप्तानले साथी/टोली खोज्ने, team/challenge/match बनाउने, league/tournament खेल्ने, venue खोज्ने/book गर्ने, र chat/community मार्फत मिलेर खेल्ने उद्देश्यले बनाइएको। यो सानो static demo जस्तो मात्र होइन: Expo/React Native app, Supabase Postgres/Auth/RLS/RPC/Realtime/Edge Functions, Cloudinary image path, Android/iOS project र web client का वास्तविक code surface छन्।

तर “सबै feature end-to-end काम गर्छ” भन्न **प्रमाण छैन**। आजको source/test audit अनुसार:

- **९४ routed screens** र **७९ tracked feature targets** छन्। Route हुनु वा RPC migration भेटिनु मात्रै काम गरेको प्रमाण होइन।
- Fresh `npm run ci` पास: TypeScript, source↔schema contract (९७ RPC/३१ table), QA inventory, **२५ Jest suite/३६१ tests**, र Supabase Edge mock suite (**१६० pass, १ PostgreSQL test skip**)।
- `npm run lint` को fresh run मा **० errors, २६ warnings**। त्यसअघि recruitment screen को error पत्ता लाग्यो र ठीक गरियो।
- **Web, Android र iOS JS bundle export** सबै dotenv बन्द गरेर सफल। Browser मा onboarding र login screen खोलियो; एउटै viewport (६०६×७८१ CSS px) मा horizontal overflow भेटिएन। यो पूर्ण device/UI/feature QA होइन।
- Track गरिएका feature मध्ये पुरानो, repo-आधारित QA tracker ले **७ partially tested** र बाँकी **७२ not executed** भन्छ। पूर्णतया end-to-end passed feature वा screen यस audit बाट प्रमाणित भएन। Fresh UI बाट २ route मात्र smoke-open गरियो; ९४ screen को विस्तृत manual test भएको छैन।
- Hosted Supabase अवस्था, migration deployment, RLS/PostgREST parity, OAuth/OTP/provider setup, push delivery, Cloudinary preset र production build/store readiness **अप्रमाणित** छन्।
- Dependency जोखिम छ: lockfile–manifest mismatch ले clean `npm ci` असफल हुन्थ्यो; isolated lock sync गरेर ठीक गरियो। Sync पछिको isolated dependency audit मा **१ critical, ४ high, १२ moderate** बाँकी छन् (Expo dependency tree का केही finding build-time/tooling हुन्; यो आफैँ production exploit प्रमाण होइन)।

**Verdict:** राम्रो feature/architecture आधार भएको **production-intent beta**, तर “production-ready/high-level app” भनेर release गर्नुअघि push, config/deployment proof, dependency remediation, UI/E2E, privacy/store compliance, responsiveness र अन्तिम missing product features पूरा गर्नुपर्छ। “सबै feature perfect” भन्ने दाबी अहिले उचित छैन।

## २. App कसका लागि हो?

1. **खेलाडी:** account/profile बनाउने, sport/क्षेत्र छान्ने, खेलाडी/टोली/match/venue खोज्ने, challenge मा सहभागी हुने, lineup/result हेर्ने, rating/review गर्ने, chat गर्ने।
2. **टोली सदस्य/कप्तान/टिम व्यवस्थापक:** team बनाउने/सम्पादन गर्ने, roster र roles व्यवस्थापन गर्ने, invite/join request स्वीकार्ने, team-post/recruitment राख्ने, match/challenge schedule गर्ने, lineup/share sheet र result व्यवस्थापन गर्ने।
3. **Tournament/league आयोजक:** tournament बनाउने/व्यवस्थापन गर्ने, participant/fixtures/bracket/standing/results सञ्चालन गर्ने।
4. **Ground/venue व्यवस्थापक:** venue/location र availability व्यवस्थापन गर्ने, booking हेर्ने/सम्हाल्ने। भूमिकाको hosted authorization र live booking flow यहाँ परीक्षण गरिएको छैन।
5. **Platform admin/moderator:** report review/resolve गर्ने, user/team/ground moderation गर्ने र admin dashboard हेर्ने। Admin अधिकार कुन account मा छन् र सुरक्षित छन् भन्ने hosted test छैन।
6. **अतिथि/नयाँ प्रयोगकर्ता:** onboarding र public/discovery अनुभव हेर्ने; केही database data, account-required screen वा actions login बिना गर्न नमिल्न सक्छन्। Guest RLS behavior मात्र scratch/test evidence मा छ; hosted मा होइन।

## ३. प्रयोगकर्ताले app बाट के गर्न सक्छन्?

### मुख्य user journey (source मा उपलब्ध path)

1. App खोल्ने → onboarding → email signup/login, Google OAuth वा Nepal phone/WhatsApp verification विकल्प।
2. Email/WhatsApp confirm वा invitation/referral code → profile, खेल, भूमिका र क्षेत्र सेटअप।
3. Home/Discover बाट खेलाडी, team, open match/challenge, tournament/league र venue खोज्ने; location अनुमति पाए nearby सुविधा प्रयोग गर्ने।
4. Player ले team join/challenge request गर्ने; captain ले approve/decline गर्ने, team roster व्यवस्थापन गर्ने र match बनाउने।
5. Match मा lineup/chat/live-score/result submit र opponent confirmation; पूरा भएपछि team/player rating र comment दिन सक्ने।
6. Team/community post, open spots/recruitment, chat, notification, profile/settings र account controls चलाउने।
7. Admin/organizer ले report, tournament, ground र competition management चलाउने।

यो **code मा देखिने intended journey** हो। Email verification, provider callback, OTP delivery, permissions, backend persistence वा वास्तविक role ले प्रत्येक step काम गर्‍यो भनेर यो audit ले प्रमाणित गरेको छैन।

### ७९ tracked feature को पूर्ण सूची

Status शब्दको अर्थ: **Partial** = केही unit/mock/source evidence मात्र; **Not run** = यो audit मा app/backend end-to-end प्रमाण छैन। “Not run” को अर्थ सबै source बाट feature absent भन्ने होइन।

| ID | क्षेत्र | Feature | QA स्थिति |
|---|---|---|---|
| FT-001 | Auth | Email signup | Not run |
| FT-002 | Auth | Email login | Not run |
| FT-003 | Auth | Logout | Not run |
| FT-004 | Auth | Session persistence/restore | Not run |
| FT-005 | Auth | Auth callback/deep link | Not run |
| FT-006 | Auth | Email verification/resend | Not run |
| FT-007 | Auth | Password recovery request | Not run |
| FT-008 | Auth | Password reset | Not run |
| FT-009 | Auth | Google OAuth (UI/source छ; hosted setup नखुलेको) | Not run |
| FT-010 | Auth | WhatsApp phone validation | Not run |
| FT-011 | Auth | WhatsApp OTP request | Not run |
| FT-012 | Auth | WhatsApp OTP verification | Not run |
| FT-013 | Auth | OTP reuse/expiry/rate limit | Not run |
| FT-014 | Auth | Invitation/referral code redemption | Not run |
| FT-015 | Auth | Invitation delivery | **Partial** |
| FT-016 | Onboarding/account | Onboarding sequence | Not run |
| FT-017 | Onboarding/account | Profile setup | Not run |
| FT-018 | Onboarding/account | Sports selection | Not run |
| FT-019 | Onboarding/account | Role selection | Not run |
| FT-020 | Onboarding/account | Profile view | Not run |
| FT-021 | Onboarding/account | Profile editing | Not run |
| FT-022 | Onboarding/account | Profile-picture change/lock | Not run |
| FT-023 | Sports discovery | Sports categories | Not run |
| FT-024 | Sports discovery | Home feed/highlights | Not run |
| FT-025 | Sports discovery | Explore/search | Not run |
| FT-026 | Sports discovery | Search filters | Not run |
| FT-027 | Sports discovery | Player directory | Not run |
| FT-028 | Sports discovery | Player profiles/statistics | Not run |
| FT-029 | Teams/players | Team creation | Not run |
| FT-030 | Teams/players | Team edit/management | Not run |
| FT-031 | Teams/players | Join request/decision | Not run |
| FT-032 | Teams/players | Team invitations | Not run |
| FT-033 | Teams/players | Member/roster management | Not run |
| FT-034 | Teams/players | Team profile | Not run |
| FT-035 | Teams/players | Team posts | Not run |
| FT-036 | Teams/players | Team stats | Not run |
| FT-037 | Teams/players | Team rating/reviews | Not run |
| FT-038 | Teams/players | Team-sheet sharing | Not run |
| FT-039 | Matches/challenges | Challenge discovery | Not run |
| FT-040 | Matches/challenges | Challenge creation | Not run |
| FT-041 | Matches/challenges | Challenge request/accept/decline | Not run |
| FT-042 | Matches/challenges | Match creation | Not run |
| FT-043 | Matches/challenges | Match discovery | Not run |
| FT-044 | Matches/challenges | My matches/history | Not run |
| FT-045 | Matches/challenges | Match details | Not run |
| FT-046 | Matches/challenges | Lineups | Not run |
| FT-047 | Matches/challenges | Match chat | Not run |
| FT-048 | Matches/challenges | Result submit/confirmation | Not run |
| FT-049 | Matches/challenges | Player ratings | Not run |
| FT-050 | Competitions | League discovery | Not run |
| FT-051 | Competitions | Tournament discovery/creation | Not run |
| FT-052 | Competitions | Tournament details/dashboard | Not run |
| FT-053 | Competitions | Tournament management | Not run |
| FT-054 | Competitions | Standings/leaderboards | Not run |
| FT-055 | Competitions | Brackets | Not run |
| FT-056 | Competitions | Fixtures/calendar | Not run |
| FT-057 | Ground/location | Venue discovery | Not run |
| FT-058 | Ground/location | Map/location selection | Not run |
| FT-059 | Ground/location | Venue availability | Not run |
| FT-060 | Ground/location | Ground booking | Not run |
| FT-061 | Social/messaging | Community feed | Not run |
| FT-062 | Social/messaging | Post creation | Not run |
| FT-063 | Social/messaging | Open spots/player recruitment | Not run |
| FT-064 | Social/messaging | User follow/unfollow | Not run; implementation not located |
| FT-065 | Social/messaging | Chat inbox/direct chat | Not run |
| FT-066 | Social/messaging | Notifications/preferences | **Partial** |
| FT-067 | Social/messaging | Block/report/moderation | Not run |
| FT-068 | Social/messaging | Post comments/replies | Not run; implementation not located |
| FT-069 | Account/monetization | Settings/theme/language | **Partial** |
| FT-070 | Account/monetization | Premium entitlement | Not run; DB entitlement surface छ, purchase flow पुष्टि छैन |
| FT-071 | Account/monetization | Rewarded ads | Not run; SDK/handler भेटिएन |
| FT-072 | Account/monetization | Referral code/invitation share | **Partial** |
| FT-073 | Account/monetization | NPR 5 referral reward/idempotency | **Partial** |
| FT-074 | Account/monetization | Achievements | Not run |
| FT-075 | Account/monetization | Account-data export | **Partial** |
| FT-076 | Account/monetization | Account deletion/anonymization | Not run (handler mock मात्र) |
| FT-077 | Administration | Admin dashboard | Not run |
| FT-078 | Administration | Moderation report/resolution | Not run |
| FT-079 | Media/storage | Cloudinary images/avatar/team/post | **Partial** |

९४ route को ठ्याक्कै file-by-file register: [`SCREEN_INVENTORY.md`](./SCREEN_INVENTORY.md)। Feature QA को existing detailed notes: [`FEATURE_BY_FEATURE_RESULTS.md`](./FEATURE_BY_FEATURE_RESULTS.md)।

## ४. कस्ता काम गर्न सकिन्छ / अहिले के गर्न सकिँदैन?

### Code मा बनाइएको/जडान भएको क्षमता

- Email/Google/WhatsApp auth entry, account setup, profile, sport/role selection।
- Teams, roster, team/member permissions, invitations, join requests, recruitment/open spots।
- Nearby/search, challenges/matches/lineup/result flow, ratings/reviews, chat तथा read/unread/typing plumbing।
- Leagues, tournaments, fixtures, brackets/standings, ground search/availability/booking।
- Community post/like, report/block/moderation, notification settings, admin surfaces।
- Account export/delete endpoints, referral code/reward schema, theme/language controls, media uploads।

### वास्तविक रूपमा निषेध/अप्रमाणित/байхгүйгээс үүс्ने सीमा

- Login/hosted backend configuration नभए authenticated database feature चल्दैन; sample `.env.example` placeholder मात्र हो।
- Follow/unfollow र post comment/reply को feature UI/RPC evidence फेला परेन। User review/comment field हुनु feed comment प्रणाली भएको अर्थ होइन।
- Rewarded-ad SDK/handler छैन। Premium entitlement table हुनु subscription वा payment/purchase flow हुनु होइन; billing provider वा purchase restore webhook भेटिएन।
- Push token registration र push sender endpoint code छन्, तर normal app से push-send call site भेटिएन; DB-trigger/automatic dispatch प्रमाण छैन। त्यसैले app बन्द हुँदा actual push पुग्छ भन्न सकिँदैन।
- Referral invitation delivery handler भए पनि app बाट invoke हुने UI caller पुष्टि भएन। Welcome-email Edge Function छ तर signup path बाट call/hosted delivery प्रमाणित छैन।
- Ground booking मा code surface छ, तर payment/settlement/venue owner payout छैन/प्रमाणित छैन।
- Social OAuth, WhatsApp provider, email provider, APNs/FCM credentials, maps key, Cloudinary preset र hosted Supabase schema/config तयार छ कि छैन थाहा छैन।
- Android/iOS bundle बने पनि installable native release, store signing, device runtime, push/APNs, Play/App Store submission यहाँ प्रमाणित छैन।
- Privacy policy, Terms of Service र support/delete-process public documents source/docs मा भेटिएनन्; store launch अगाडि आवश्यक compliance काम बाँकी छ।

## ५. UI/UX र responsive audit

### जाँचेको

- `EXPO_NO_DOTENV=1` सहित स्थानीय Expo Web dev server boot भयो। Initial onboarding र `Skip` पछि `/auth/login` route render भयो। Dev console मा web native-animation support warning आयो; routes load हुन रोकिएन।
- Browser viewport **६०६×७८१ CSS px** मा login screen का email/password input र Sign In button देखिए। `document` मापनमा `scrollWidth === innerWidth`—त्यухайн route/viewport дээр horizontal overflow хараिएन।
- App मा `useResponsive`, `formColumn`, `screenColumn`, max-width र tablet/desktop breakpoints जस्ता responsive helpers छन्।

### निष्कर्ष/अझै जाँच्नुपर्ने

- यो १ viewport र २ route को smoke मात्र; ३२०/३६०/३७५px phone, tablet/desktop, landscape, keyboard open, text scaling, Nepali copy, dark/light theme, map, authenticated screens परीक्षण भएको छैन। त्यसैले “सबै responsive” भन्न मिल्दैन।
- Home र Explore का मुख्य content अझै धेरै `ScrollView` + `.map()` मा छ; large data मा memory/scroll performance घट्न सक्छ। `FlatList`, pagination helper र cache भए पनि primary discovery feeds पूर्ण रूपमा virtualized/paginated гэन्।
- Existing 375px sweep/docs ले brackets, leagues, challenge, venue/team/filters screens मा clipping/overflow concern report गरेको छ; त्यो evidence current 2026-12-12 run मा सबै route मा पुनः बनाइएको होइन।
- Existing audit ले केही icon/filter control को tap target ४४–४८pt भन्दा सानो देखाएको छ; accessibility checker/runtime matrix छैन।
- Seven domain translation modules (`leagues`, `leaderboard`, `moderation`, `teams`, `matches`, `chat`, `directories`) empty छन्। English/Nepali settings/error strings छन् तर app-wide i18n coverage छैन। पुरानो “bilingual/full translation” दाबी बढाइचढाइ हो।
- Current source मा `glassBg`/`glassSubtle`/`createGlassCardStyle` नामका glass theme token/style र Home/Explore/auth call-sites अझै छन्। पुरानो report मा “glassmorphism 0, सबै हटाइयो” भनिएकोसँग source बाझिन्छ।

**UI फैसला:** आधुनिक route/module र responsive foundation छ, sampled login acceptable थियो; तर screen-by-screen responsive/a11y/visual sign-off छैन र performance, clipping, localization सुधार चाहिन्छ।

## ६. Backend/architecture audit

- **Client:** Expo SDK 57, React Native 0.86, React 19, TypeScript 6, Expo Router, Native/Web targets, mobile secure session storage।
- **Backend:** Supabase Auth + Postgres + RLS + RPC + Realtime + Edge Functions। १२ डिसेम्बरको worktree मा **४७ migration files/४७ ledger entries**, ८ Edge Function handler directories; `check-schema.mjs` ले app-referenced **९७ RPC र ३१ table** migration source मा भेटेको छ। यो *source-contract/static existence* हो; live DB वा ९७ function behavior test होइन।
- Migration source मा `CREATE POLICY` का ८२ occurrences, RLS enable का २४ occurrences, `SECURITY DEFINER` का २५२ declaration occurrences static scan मा भेटिए। यी *occurrences* हुन्, unique/current live-policy coverage को दाबी होइन।
- Test corpus मा account delete/export, push, welcome email र WhatsApp/invitation handlers का mocked tests छन्; WhatsApp OTP lifecycle, invitation claim/quota/ownership/concurrency, provider error behavior धेरै हदसम्म mock बाट exercise हुन्छ। Mock = hosted Edge/PostgREST/provider proof होइन।
- `supabase/tests/test_security.py` को पुरानो QA record ले scratch PostgreSQL + minimal Supabase stubs मा १४७ security cases pass भएको report गर्छ। **Энэ удаагийн ажиллуулах host дээр local PostgreSQL порт дуугараагүй тул би тэр тестийг fresh дахин ажиллуулаагүй.** Hosted DB-тэй харьцуулаагүй; тиймээс энэ нь prior isolated test evidence гэж л тайл्किने.
- Hosted project migration status, grants, RLS, Edge deploy versions, function secrets, Realtime publication र OAuth redirects सबै **unknown**; remote CLI/hosted credentials प्रयोग गरेर connect गरिएको छैन। ४७ migrations ले remote DB update भइसकेको प्रमाण दिँदैन।
- Query retry/idempotent read deduplication र long 2G timeout सँग resilience helper छ। UI-level offline/slow-network test गरिएको छैन।

## ७. Security/privacy र keys

### पाइएको राम्रो पक्ष

- Client Supabase module ले service-role key नबोकेको source comment र code बाट पुष्टि हुन्छ। Mobile app मा Supabase **publishable/anon key** हुनु सामान्य हो; सुरक्षा RLS बाट आउनुपर्छ।
- `.env` र `supabase/functions/.env` Git-ignore मा छन्; `git ls-files` ले ती tracked छैनन् देखायो। Repo history मा ती exact path नाम tracked भएको भेटिएन। **Full-history secret scanner चलाइएको छैन**, त्यसैले “सबै इतिहासमा कुनै secret कहिल्यै थिएन” भन्ने दाबी होइन। कुनै value report/echo गरिएको छैन।
- WhatsApp OTP hash र IP identity मा pepper; OTP TTL/rate limiting, atomic consume/claim तथा handler-auth guards का regression tests छन्। Account delete handler anonymization RPC fail हुँदा रोक्छ।
- Cloudinary team media का लागि client-side role preflight र permission tests थपिएका छन्; client rule मात्र security boundary होइन।

### जोखिम/सीमा

- `npm audit --omit=dev` ले पहिलाको stale lock मा १ critical/७ high/१२ moderate देखायो। Override `decode-uri-component@^0.5.1` `package.json` मा भए पनि lock मा vulnerable nested `0.2.2` थियो र `npm ci` ले “Missing 0.5.1 from lock file” भनेर fail गर्‍यो। यो audit मा lock sync गरियो; isolated re-audit मा १ critical/४ high/१२ moderate बाँकी। बाँकी Expo/React Native dependency update compatibility review गरेर remediate गर्नुपर्छ।
- Cloudinary unsigned preset र public image URL हो। Client बाट `folder/public_id` पठाइन्छ र caller patch गरेर client preflight bypass गर्न सक्छ। Preset मा format/size/folder/overwrite/moderation/quota सीमित छन् कि छैनन् hosted dashboard नहेरी पुष्टि हुँदैन। Restrict preset अथवा signed, server-authorized upload अपनाउनुहोस्।
- Push endpoint server-side tests pass भए पनि automatic dispatch chain भेटिएन।
- Edge Functions मा `SUPABASE_SERVICE_ROLE_KEY` जस्ता privileged key server secret मात्र हुनुपर्छ—client, Expo public env, repo वा report मा कहिल्यै नराख्नुहोस्।
- `.env.example` मा source code ले प्रयोग गर्ने `EXPO_PUBLIC_WHATSAPP_PROXY_URL`, `OTP_TRUSTED_PROXY_SECRET`, `WHATSAPP_ALLOWED_ORIGINS` documented छैनन्। Provider setup guide/config drift हुन्छ।
- Legal/privacy/data retention, account removal policy, children/venue-location consent, incident response र support contact जाँच/प्रमाण छैन।

## ८. कुन key/secret/config आवश्यक हुन्छ?

**Key/secret को value यस report मा जानाजानी छैन।** कुन ठाउँमा राख्ने भन्ने कुरा:

| नाम/config | आवश्यकताको अवस्था | कहाँ राख्ने/सावधानी |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Core backend; app चलाउन आवश्यक | Mobile/web client URL, गोप्य होइन तर सही hosted project चाहिन्छ। |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Core backend; app चलाउन आवश्यक | Public client key; RLS/role policy ले data जोगाउनुपर्छ। Service-role key यसमा नराख्ने। |
| `EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME`, `EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Avatar/logo/post upload का लागि | Public/client config हो, secret होइन। Unsigned preset lock down गर्नैपर्छ। |
| `OTP_HASH_SECRET` | Custom WhatsApp OTP send/verify मा आवश्यक; code ले ≥३२ characters माग्छ | Supabase Edge Function secret; production मा unique high-entropy pepper। App-side `EXPO_PUBLIC_` होइन। |
| `OTP_TRUSTED_PROXY_SECRET` | Hosted OTP मा trusted proxy IP header मान्न आवश्यक; ≥३२ characters | Edge/ingress server-side; proxy ले forwarded IP र secret header overwrite गर्ने। `.env.example` मा missing। |
| `WHATSAPP_ACCESS_TOKEN` | वास्तविक WhatsApp delivery का लागि | Edge Function secret; Meta Cloud API bearer token। |
| `WHATSAPP_PHONE_NUMBER_ID` | वास्तविक WhatsApp send का लागि | Edge Function server config। |
| `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANG` | OTP/invitation approved template प्रयोग गर्दा | Server config; Meta-मा approved template सँग मिल्नुपर्छ। |
| `WHATSAPP_ALLOWED_ORIGINS` | Browser OTP request origin allow-list | Edge server config; exact HTTPS production origins, wildcard होइन। `.env.example` मा missing। |
| `RESEND_API_KEY`, `WELCOME_EMAIL_FROM` | Welcome-email flow चलाउने हो भने | Email Edge Function secret/from setting; signup caller/delivery мөн wiring गर्नुपर्छ। |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Edge runtime Supabase-тай कुरा गर्न | Supabase host ले Edge runtime मा दिन्छ; manually repo/client मा छाप्न नहुने। |
| `SUPABASE_SERVICE_ROLE_KEY` | Admin Edge handler operations (e.g. account deletion) | Hosted Edge runtime secret मात्र; app/CI artifact/public Expo env मा कहिल्यै होइन। |
| `GOOGLE_MAPS_API_KEY` | Google basemap Native Android खोल्न optional | Android package + SHA restriction; अहिले optional भएकोले Google tile नहुन सक्छ। |
| `GOOGLE_SERVICES_JSON`/`google-services.json`, APNs credential | Android/iOS push native registration/delivery | EAS/secure build credential; repository मा raw secret/key file commit नगर्ने। वर्तमानमा FCM/APNs setup प्रमाणित छैन। |
| `EXPO_PUBLIC_WEB_URL` | Redirect/deep-link base URL | Dev ले localhost fallback गर्छ; production HTTPS/deep-link allowlist सँग मिलाउनुपर्छ। |
| `EXPO_PUBLIC_SENTRY_DSN` | Error telemetry optional | Public DSN; source मा report transport छ, configured/deployed भएको प्रमाण छैन। |
| `EXPO_PUBLIC_WHATSAPP_PROXY_URL` | वैकल्पिक custom OTP function/proxy base | Client URL मात्र; `.env.example` मा छुटेको छ; endpoint security server मा लागू गर्नुपर्छ। |
| `MOCK_WHATSAPP` | Local development मा मात्र | Production/hosted मा false/unset; handler tests ले hosted mock रोक्छ। |
| `GOOGLE_IOS_URL_SCHEME`, `WHATSAPP_WEB_JWT_SECRET`, `WHATSAPP_WEB_SESSION_TIMEOUT` | Local ignored `.env` मा नाम देखियो; current `src/`, `app.config.js`, `server.js` मा consumer भेटिएन | Required key होइनन्; unused/legacy हुनसक्छन्। `WHATSAPP_WEB_JWT_SECRET` actual credential भए unused endpoint-оос remove/rotate хийх шийдвэр гарга; value нээж шалгаагүй. |
| `ALLOW_CLIENT_SIDE_REWARD_GRANT` | `supabase/functions/.env`-д name байна; scanned handler source consumer олдоогүй | Production-д enable болгох хэрэгцээ батлагдаагүй; client-ээс reward grant зөвшөөрөх ёсгүй. Value шалгаагүй. |

**कहिल्यै app bundle मा नराख्ने:** Supabase service-role/admin secret, WhatsApp bearer token, Resend API key, OTP/proxy pepper/secret, APNs private key, Cloudinary API secret, signing keystore/private key। Public Supabase anon/publishable key, Sentry DSN, Cloudinary cloud/preset identifiers मात्र client config हुन् (तिनले secret जस्तो authorization दिँदैनन्)।

## ९. Fresh verification results

| Check | Fresh result |
|---|---|
| `npm run ci` | Pass: TypeScript, schema, inventory, Jest, Supabase mock suite |
| Jest | **२५ suites, ३६१ tests pass** |
| Supabase mock Node suite | **१६० pass, ० fail, १ skip** (PostgreSQL integration) |
| Schema contract | **९७ RPC, ३१ table source migrations मा फेला**; live schema होइन |
| QA inventory | **९४ routes, ७९ unique feature IDs** |
| `npm run lint` | **pass, ० errors, २६ warnings** |
| `npx expo export --platform web` | Pass; dotenv off; temp directory |
| `npx expo export --platform android` | Pass; २,०४७ module bundle; temp directory; native APK होइन |
| `npx expo export --platform ios` | Pass; १,९६२ module bundle; temp directory; native iOS build होइन |
| Local UI | Onboarding र login render; auth backend intentionally unconfigured; network write/provider request शून्य |
| Isolated clean install | पुरानो lock मा `npm ci` failure पुनरुत्पादन; temp lock sync पश्चात् `npm ci` pass |
| Hosted Supabase/security/provider | Not run |
| Native Android install/device/E2E/iOS simulator | Not run in this audit |

**CI सुधार:** `.github/workflows/ci.yml` ले `npm ci` पछि `npm run lint` चलाउँछ। त्यसैले CI मा lint error र पुरानो lock दुवैले build अड्किन्थे। अहिले यी दुई प्रमाणित blocker fix गरी fresh local gates पास गरियो। Lint warnings बाँकी छन्।

## १०. यो audit क्रममा गरिएको targeted change

- `src/app/playersneededscreen.tsx`: data loader ले effect बाट synchronous state update गर्ने lint violation हटाउन loader लाई data-returning बनायो; async result active हुँदा मात्र state मा apply हुन्छ। Supabase unconfigured state मा spinner नदेखाउने behavior यथावत् छ।
- `package-lock.json`: `package.json` को `decode-uri-component@^0.5.1` override सँग lock मिलायो (vulnerable nested 0.2.2 entry हटाइयो)। Scoped lock change मात्र; bulk SDK upgrade गरेन। Clean `npm ci` isolated copy मा पास भएको प्रमाण छ।
- थप QA output: यही report। पहिलेबाट uncommitted रहेका अन्य edits मेटाइएको/overwrite गरिएको छैन।

## ११. High-level सुधार roadmap

### P0 — External beta/store अघि

1. Dedicated **staging** Supabase project/account तयार गरी migrations लगाउने/compare गर्ने; RLS matrix/API, OAuth redirects, Edge auth, storage grants र Realtime test गर्ने। Production database मा destructive test नगर्ने।
2. Actual push pipeline (notification events → secure server-side dispatch/queue → Expo/APNs/FCM tickets/receipts → retry/dead-token cleanup) पूरा गर्ने; “manual token sender exists” लाई push feature नमान्ने।
3. Lockfile clean-install gate र dependency audit CI मा जोड्ने; बाँकी १C/४H/१२M finding को reachability जाँचेर compatible Expo/RN update वा isolated safe override बनाउने।
4. Cloudinary preset restrictions server-side validate गरी signed upload वा strict transformation/quota/folder configuration लगाउने।
5. Store/legal: Privacy Policy, Terms, support contact, retention/delete/export disclosure, location/media moderation policy, age/data handling र account-deletion user flow पूरा गर्ने।
6. EAS release credentials, `google-services.json` secure config/APNs, restricted maps key, production redirect URL र OAuth/WhatsApp/email provider settings verify गर्ने। Store build/upload होइन—पहिले staging pass।

### P1 — Product reliability

1. Auth → onboarding → team → challenge/match → result → rating/chat का Maestro/Appium/RNTL flows, seeded disposable account मा CI चलाउने।
2. Home/Explore/community/recruitment/search मा server pagination, FlatList/virtualized scrolling, empty/loading/error/retry/offline states र refresh behavior लागू गर्ने।
3. 320/360/375px phone, tablet/desktop, landscape, keyboard, text scaling, Nepali copy, theme, permission denied र low-network UI matrix चलाउने; target ≥४४pt; overflow fix गर्ने।
4. Nepali/English dictionaries भर्ने; accessible labels/focus order/contrast/native screen-reader test गर्ने।
5. Realtime invitations/join requests/challenge notifications, webhook/queue/outbox consistency, idempotency/dead-letter/monitoring-г verify गर्ने।
6. App versioned contract, migration test in CI, staging smoke, backup/restore, rate-limits/alerts/secret rotation runbook нэм्ने।

### P2 — Scope निर्णय गरेर гүйцэтгэх

1. User follow, post comments/replies, block-aware feed/search; moderation queue/spam prevention/retention. Бизнес шаардлага бол нэмэх, шаардлага биш бол UX-аас “follow” хэллэг हटाउने।
2. Premium/ad/online payment चाहियो भने төлбөрийн flow, restore/renew/cancel, receipt/webhook server-side verify, refund/ledger/idempotency, privacy/consent зэргийг тусад нь scope गर्ने। अड- SDK/भुक्तानी service audit/user decision अघि थप नगर्ने।
3. Achievements/leaderboard को definition र anti-cheat/score provenance; ground booking cancellation/no-show/owner confirmation/payment policy।
4. App monitoring, crash/performance telemetry, incident dashboards, push delivery funnel र privacy-safe analytics।

## १२. विस्तृत audit artifacts

- Screen register: [`SCREEN_INVENTORY.md`](./SCREEN_INVENTORY.md)
- ७९ feature detail/status: [`FEATURE_BY_FEATURE_RESULTS.md`](./FEATURE_BY_FEATURE_RESULTS.md)
- Security: [`NSL_SECURITY_AUDIT.md`](./NSL_SECURITY_AUDIT.md), [`SECURITY_TEST_RESULTS.md`](./SECURITY_TEST_RESULTS.md)
- QA execution gaps: [`NSL_TEST_PLAN.md`](./NSL_TEST_PLAN.md), [`AUTHENTICATION_DEEP_TEST.md`](./AUTHENTICATION_DEEP_TEST.md), [`FINAL_QA_REPORT.md`](./FINAL_QA_REPORT.md)
- Existing bug log: [`BUG_REPORT.md`](./BUG_REPORT.md)

## अन्तिम कुरा

यो **अगाडि बढाउन लायक ठोस base** हो, तर हाल production-complete app होइन। सबैभन्दा राम्रो पक्ष: broad real code coverage, Supabase authorization patterns, valuable isolated/mock tests र Expo cross-platform bundles। सबैभन्दा ठूला gaps: hosted proof छैन, automated end-to-end/UI QA छैन, push delivery chain छैन, locale/responsive/performance incompleteness, outstanding dependencies/config/legal readiness, र follow/comments/rewards/premium payment जस्ता feature scope।

यस audit ले secret value वा production data प्रयोग गरेको छैन। Hosted migration state, store submission, external-provider secret provisioning र real user flow шаардагдах काम **not verified** гэж тэмдэг गरिएको छ; त्यो कुरा सुटुक्क “complete” भनेर लेखिएको छैन।
