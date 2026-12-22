# ALERT.CONVERSION RECIPE (Alert.alert → design-system Toast/ConfirmDialog)

Goal: replace raw `Alert.alert` with the design-system `showToast` / `showConfirm`,
**presentation only**. The backend contract must stay byte-identical.

## Setup (per file)
- Ensure import exists: `import { showToast, showConfirm } from '@/components/ui';`
- After all conversions, if NO `Alert.` reference remains in the file, remove `Alert` from the
  `react-native` import list. If any `Alert.` remains (e.g. `Alert.prompt`), STOP on that file and report it.

## Case A — info alert: `Alert.alert(title, message)` (2 args, no buttons array)
Convert to a toast. **Arg order flips**: `showToast.type(message, title)`.
Pick the type by the TITLE first, then MESSAGE (case-insensitive):
- `error` if matches: error | fail | could not | invalid | not allowed | denied | unauthor | problem | wrong | missing | expired
- else `success` if matches: success | saved | sent | updated | created | deleted | removed | copied | done | ready | verified | completed | accepted | added | joined | left | changed | cleared | enabled
- else `warn` if message starts with (or title is): enter | type | check | choose | select | add | please | required | sign in | confirm
- else `info`
If only a title is given (`Alert.alert(title)`), use `showToast.info(title)`.

## Case B — confirm alert: `Alert.alert(title, message, [ {cancel}, {confirm, onPress} ])`
Convert to an awaited dialog. The enclosing handler MUST be `async` (add `async` if missing).
```
const ok = await showConfirm({
  title,
  message,
  confirmText: <text of the non-cancel button>,
  cancelText: <text of the style:'cancel' button, omit if none>,
  destructive: <true if the confirm button style === 'destructive'>,
});
if (!ok) return;
<the confirm button's onPress body, byte-for-byte>
```
- Keep the confirm `onPress` body EXACTLY (same calls, same awaits, same text).
- If the confirm button had NO onPress (just dismisses), drop the body (nothing).
- If there are MORE THAN 2 buttons, or a button with a nested alert, STOP on that file and report.
- After making a handler async, update its call sites: `onPress={handler}` → `onPress={() => void handler()}`
  (and `onPress={handler}` inside `disabled={...}` rows too). Search the whole file for the handler name.

## HARD RULES
- Do NOT change ANY line that is not an `Alert.alert(...)` call, its import, or a handler's
  `async`/call-site change required by Case B.
- Never add/remove/rename: `.rpc(`, `.from(`, `supabase.`, `functions.invoke`, `auth.`, realtime,
  `navigation.`/`router.` targets+params, validation regex/logic, permission/role checks, `signOut*`,
  `Linking.*`, `Clipboard.*`, `AsyncStorage.*`.
- Preserve every text string exactly (including `tx('en','ne')` bilingual calls).
- Do NOT edit shared files (`src/components/ui/*`, `_layout.tsx`, `index.ts`) — they are already set up.

## After editing (per file)
Run: `npx eslint <file>` and fix any unused-import / error you introduced (e.g. leftover `Alert`).
Do NOT run whole-project `tsc`. Report: file, count converted (toast/confirm), any STOPPED cases.
