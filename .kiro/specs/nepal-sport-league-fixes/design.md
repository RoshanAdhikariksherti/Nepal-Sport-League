# Design Document - Nepal Sport League App Fixes

## Overview

This document provides the technical design for addressing critical navigation, UI, and data issues in the Nepal Sport League React Native/Expo application. The design covers eight major areas: navigation history service, select dropdown component, calendar improvements, profile navigation fixes, team selection improvements, sports category expansion, team profile navigation, and feature flags system.

## Architecture

### Technology Stack
- **Framework**: React Native with Expo SDK
- **Navigation**: Expo Router (file-based routing)
- **Backend**: Supabase (PostgreSQL + Realtime)
- **State Management**: React Context + Custom Hooks
- **UI Components**: Custom glassmorphic theme system
- **Platform**: iOS (primary), Android (secondary)

### Project Structure
```
src/
├── lib/
│   ├── navigation-history.ts    # NEW: Navigation history service
│   └── feature-flags.ts         # NEW: Feature flags system
├── hooks/
│   └── use-app-navigation.ts    # MODIFIED: Use navigation history
├── components/ui/
│   └── Select.tsx               # NEW: Select dropdown component
└── app/
    ├── calendarscreen.tsx       # MODIFIED: Day detail, event CRUD
    ├── userprofilescreen.tsx    # MODIFIED: More menu navigation
    ├── creatematchscreen.tsx    # MODIFIED: Use Select component
    └── teamprofiledetailscreen.tsx  # MODIFIED: Tool navigation
```

## Components and Interfaces

---

## Component Specifications

### 1. Navigation History Service

**File**: `src/lib/navigation-history.ts`

#### Purpose
Provide reliable back button navigation across all screens by tracking navigation history in memory.

#### Interface

```typescript
interface NavigationEntry {
  pathname: string;
  params?: Record<string, string>;
  timestamp: number;
}

interface NavigationHistoryService {
  push(pathname: string, params?: Record<string, string>): void;
  canGoBack(): boolean;
  goBack(): boolean;
  clear(): void;
  clearToTab(tabPath: string): void;
}
```

#### Implementation Details

- **In-Memory Storage**: Uses an array with maximum size of 50 entries to prevent unbounded growth
- **Deduplication**: Skips consecutive duplicate entries (same pathname)
- **Timestamp Tracking**: Records navigation time for potential analytics
- **Tab Clearing**: Provides method to clear history when switching tabs to prevent back navigation to previous tab

#### Integration with useAppNavigation

The navigation hook wraps all navigation calls to track history:

```typescript
const navigate = useCallback((screen, params) => {
  // ... existing route lookup ...
  if (params) {
    router.push({ pathname: route, params } as any);
  } else {
    router.push(route as any);
  }
  // Track navigation
  navigationHistory.push(route, params);
}, [router]);

const goBack = useCallback(() => {
  return navigationHistory.goBack();
}, [router]);
```

---

### 2. Select Dropdown Component

**File**: `src/components/ui/Select.tsx`

#### Purpose
Create a reusable dropdown component for selecting from lists (teams, grounds) with platform-specific behavior.

#### Props Interface

```typescript
type SelectOption = {
  value: string;
  label: string;
  sublabel?: string;
  icon?: string;
};

type SelectProps = {
  value: string | null;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  error?: string;
  searchable?: boolean;
  disabled?: boolean;
};
```

#### Platform-Specific Behavior

**iOS Implementation**:
- Uses `ActionSheetIOS.showActionSheetWithOptions` for native iOS picker experience
- Displays options in a slide-up action sheet
- Includes cancel button for dismissal

**Android/Other Implementation**:
- Uses Modal-based dropdown with custom styling
- Animated slide-up presentation
- Modal backdrop with tap-to-dismiss

#### Search Functionality

- Activates when `searchable` is true AND options exceed 10 items
- Filters by both `label` and `sublabel` fields
- Case-insensitive matching
- Real-time filtering as user types

#### Error Handling

- Displays error message below the select button when `error` prop is provided
- Red border highlight on error state
- Error text uses danger color from theme

---

### 3. Calendar Screen Improvements

**File**: `src/app/calendarscreen.tsx`

#### New Features

1. **Day Detail View**: Modal/popup showing events for selected day
2. **Create Event FAB**: Floating action button for quick event creation
3. **Delete Event**: Swipe-to-delete with confirmation
4. **Pagination**: Removes 10-event cap, adds proper pagination
5. **Error State**: Error display with retry button
6. **Pull-to-Refresh**: Standard refresh control for data reload

#### Data Flow

```typescript
// Event query without limit cap
const { data: events, error, refetch } = await supabase
  .from('calendar_events')
  .select('*')
  .gte('date', `${year}-${String(month + 1).padStart(2, '0')}-01`)
  .lte('date', `${year}-${String(month + 1).padStart(2, '0')}-31`)
  .order('date', { ascending: true });

// Day selection state
const [selectedDay, setSelectedDay] = useState<number | null>(null);

// Filter events for selected day
const selectedDayEvents = useMemo(() => {
  if (!selectedDay) return [];
  return events?.filter(e => {
    const d = new Date(e.date);
    return d.getDate() === selectedDay;
  }) ?? [];
}, [events, selectedDay]);
```

---

### 4. Profile More Section Navigation

**File**: `src/app/userprofilescreen.tsx`

#### Menu Item Structure

```typescript
type MenuItem = {
  key: string;
  icon: string;
  label: string;
  route: string;
  requiresLeague?: boolean;
  featureFlag?: FeatureFlag;
};
```

#### Navigation Handling

- Each menu item maps to a route in the app
- Feature flags check before navigation (e.g., `verification` flag)
- Requires league check for tournament-specific features
- Graceful fallback with toast message for unavailable features

---

### 5. Create Match Screen - Select Integration

**File**: `src/app/creatematchscreen.tsx`

#### Integration with Select Component

Replaces list-based selection with Select dropdown:

```typescript
// Ground selection
<Select
  label="Venue"
  value={groundId || (useCustomVenue ? 'custom' : null)}
  options={[
    ...grounds.map(g => ({
      value: g.id,
      label: g.name,
      sublabel: g.area_label || undefined,
      icon: 'location-outline',
    })),
    { value: 'custom', label: 'Other venue...', icon: 'add-circle-outline' },
  ]}
  onChange={(value) => {
    if (value === 'custom') {
      setUseCustomVenue(true);
      setGroundId('');
    } else {
      setGroundId(value);
      setUseCustomVenue(false);
    }
  }}
  searchable
  error={!useCustomVenue && !groundId ? 'Choose a venue' : undefined}
/>

// Team selection
<Select
  label="Home team"
  value={teamId}
  options={matchingTeams.map(t => ({
    value: t.id,
    label: t.name,
    icon: 'shield-checkmark-outline',
  }))}
  onChange={setTeamId}
  error={!teamId ? 'Pick your team' : undefined}
/>
```

---

### 6. Sports Category Database

#### Database Schema

The `sports` table must include:

| Sport | Slug | Min Team | Max Team | Default |
|-------|------|----------|----------|---------|
| Football | football | 7 | 11 | 7 |
| Cricket | cricket | 11 | 15 | 11 |
| Basketball | basketball | 5 | 12 | 5 |
| Volleyball | volleyball | 6 | 12 | 6 |
| Table Tennis | table-tennis | 1 | 4 | 2 |
| Badminton | badminton | 1 | 4 | 2 |
| Swimming | swimming | 1 | 10 | 4 |
| Athletics | athletics | 1 | 20 | 10 |

#### Dynamic Loading
Sports are loaded via `list_sports` RPC function, allowing automatic inclusion of new sports without code changes.

---

### 7. Team Profile Navigation

**File**: `src/app/teamprofiledetailscreen.tsx`

#### Tool Navigation with Parameters

All tool navigation includes required `teamId` parameter:

```typescript
const toolItems = [
  { key: 'roster', icon: 'people', label: 'Roster', route: 'TeamPlayers', params: { teamId: team.id } },
  { key: 'matches', icon: 'calendar', label: 'Matches', route: 'TeamMatches', params: { teamId: team.id } },
  { key: 'stats', icon: 'stats-chart', label: 'Statistics', route: 'TeamStatistics', params: { teamId: team.id } },
  { key: 'recruitment', icon: 'person-add', label: 'Recruitment', route: 'Recruitment', params: { teamId: team.id } },
  { key: 'posts', icon: 'newspaper', label: 'Posts', route: 'TeamPostsFeed', params: { teamId: team.id } },
  { key: 'chat', icon: 'chatbubbles', label: 'Team Chat', route: 'TeamChat', params: { teamId: team.id } },
  { key: 'invite', icon: 'person-add-outline', label: 'Invite', route: 'TeamInvite', params: { teamId: team.id } },
  { key: 'share', icon: 'share-social', label: 'Share', route: 'ShareTeamSheet', params: { teamId: team.id } },
];
```

---

### 8. Feature Flags System

**File**: `src/lib/feature-flags.ts`

#### Feature Flag Types

```typescript
type FeatureFlag = 'verification' | 'phone_otp' | 'whatsapp' | 'push_notifications' | 'achievements';

interface FeatureFlags {
  verification: boolean;
  phone_otp: boolean;
  whatsapp: boolean;
  push_notifications: boolean;
  achievements: boolean;
}
```

#### Default Configuration

```typescript
const defaultFlags: FeatureFlags = {
  verification: false,    // Server-side not ready
  phone_otp: false,
  whatsapp: false,
  push_notifications: false,
  achievements: false,   // No persistence yet
};
```

#### Loading Strategy

1. Attempt to load from server via `get_feature_flags` RPC
2. Merge server response with defaults (server values override)
3. If load fails, use conservative defaults (all disabled)
4. Cache result in memory for session

---

## Data Models

### Navigation Entry
```typescript
interface NavigationEntry {
  pathname: string;
  params?: Record<string, string>;
  timestamp: number;
}
```

### Select Option
```typescript
interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
  icon?: string;
}
```

### Calendar Event
```typescript
interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  description?: string;
  location?: string;
  team_id?: string;
  created_by: string;
  created_at: string;
}
```

### Menu Item
```typescript
interface MenuItem {
  key: string;
  icon: string;
  label: string;
  route: string;
  requiresLeague?: boolean;
  featureFlag?: FeatureFlag;
}
```

---

## Error Handling

### Navigation Errors
- Empty history: Navigate to home tab
- Deep link without valid route: Fallback to home

### Select Component Errors
- No matching option: Display placeholder
- Search with no results: Display "No options found"

### Calendar Errors
- Database error: Display error state with retry
- Empty month: Display empty state message
- Network timeout: Display timeout-specific message

### Feature Flag Errors
- Server unreachable: Use conservative defaults
- Invalid flag value: Ignore and use default

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Navigation History Deduplication

*For any* navigation request to a pathname, if that pathname is the same as the most recent entry in the navigation history, the history SHALL not grow.

**Validates: Requirements 1.1**

### Property 2: Back Navigation Returns to Previous Screen

*For any* navigation history with more than one entry, when goBack() is called, the system SHALL navigate to the pathname of the second-to-last entry.

**Validates: Requirements 1.2**

### Property 3: Back Navigation Falls Back to Home

*For any* navigation history with one or fewer entries, when goBack() is called, the system SHALL navigate to the home tab path.

**Validates: Requirements 1.3**

### Property 4: Select Dropdown Filters Correctly

*For any* set of select options and search text, the filtered options SHALL contain only options whose label or sublabel contains the search text (case-insensitive).

**Validates: Requirements 2.5**

### Property 5: Select Dropdown Preserves Selection

*For any* select component with a value that exists in the options, when the component renders, the displayed label SHALL match the label of the option with that value.

**Validates: Requirements 2.6**

### Property 6: Calendar Day Filter Returns Correct Events

*For any* set of calendar events and a selected day number, the filtered events SHALL only include events where the event date's day matches the selected day.

**Validates: Requirements 3.1**

### Property 7: Feature Flag Defaults are Conservative

*For any* feature flag that cannot be loaded from the server, the system SHALL default to disabled (false).

**Validates: Requirements 9.5**

### Property 8: Navigation Includes Required Parameters

*For any* team tool navigation request, the destination route SHALL receive the teamId parameter.

**Validates: Requirements 6.1, 6.4**

---

## Testing Strategy

### Unit Tests
- NavigationHistoryService methods
- Select component filtering logic
- Calendar event filtering by day
- Feature flag loading and caching

### Property-Based Tests
- Navigation history deduplication across random navigation sequences
- Select filtering consistency across various option sets
- Calendar day filtering correctness

### Integration Tests
- Full navigation flow with back navigation
- Select component user interaction flow
- Calendar event CRUD operations

---

## Implementation Notes

1. **Backward Compatibility**: All changes maintain existing API contracts
2. **Performance**: Navigation history uses in-memory storage with size limits
3. **Accessibility**: Select component supports VoiceOver/TalkBack
4. **Offline Support**: Feature flags cached in memory for offline access
5. **Type Safety**: Full TypeScript coverage for all new components