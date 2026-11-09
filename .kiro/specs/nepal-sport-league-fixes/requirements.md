# Requirements Document

## Introduction

This document specifies requirements for fixing critical navigation, UI, and data issues in the Nepal Sport League React Native/Expo application. The app enables users to find sports teams and matches in Nepal, with a Supabase backend, Expo Router navigation, and a glassmorphic theme system. These fixes address P1 critical issues that impact core user flows.

## Glossary

- **System**: The Nepal Sport League React Native/Expo mobile application

## Requirements
- **Navigation History Stack**: An in-memory record of visited screens used to provide reliable back navigation
- **Select Component**: A dropdown UI component for single or multi-select from a list of options
- **Deep Link**: A URL that navigates directly to a specific screen within the app
- **RLS**: Row Level Security - Supabase PostgreSQL security feature
- **RPC**: Remote Procedure Call - Supabase database function
- **FAB**: Floating Action Button - a circular button for primary screen actions
- **Feature Flag**: A configuration toggle that enables or disables features based on server availability

---

## Requirement 1: Back Button Navigation

**User Story:** As a user navigating through nested screens, I want reliable back button behavior, so that I can return to previous screens without being unexpectedly sent to the home screen.

### Acceptance Criteria

1. WHEN a user navigates to any screen via `router.push()` or `navigation.navigate()`, THE System SHALL add the screen to the navigation history stack.

2. WHEN a user taps the back button on any screen, THE System SHALL navigate to the previous screen in the history stack if one exists.

3. WHEN the navigation history stack is empty and the user taps the back button, THE System SHALL navigate to the home tab.

4. WHEN a user navigates via a deep link, THE System SHALL add an appropriate "Back" affordance that navigates to a logical parent screen or the home tab.

5. WHEN a user navigates to a tab screen from any depth, THE System SHALL clear the navigation history stack to prevent incorrect back navigation.

6. WHILE the navigation history stack contains more than one entry, THE System SHALL display a back button in the header.

---

## Requirement 2: Create Match Screen Dropdowns

**User Story:** As a team captain creating a match, I want to select ground and team from searchable dropdowns, so that I can quickly find and select from many options without scrolling through long lists.

### Acceptance Criteria

1. WHEN the Create Match screen loads with more than 5 ground options, THE System SHALL display grounds in a dropdown selector instead of a vertical list.

2. WHEN the Create Match screen loads with more than 5 team options for a sport, THE System SHALL display teams in a dropdown selector instead of a vertical list.

3. WHEN a user taps on a collapsed dropdown, THE System SHALL expand to show all available options.

4. WHEN a dropdown is expanded and contains more than 10 options, THE System SHALL display a search input at the top of the dropdown.

5. WHEN a user types in the dropdown search input, THE System SHALL filter options to show only those matching the search text.

6. WHEN a user selects an option from a dropdown, THE System SHALL collapse the dropdown and display the selected value.

7. WHEN a dropdown is expanded on iOS, THE System SHALL use ActionSheetIOS for platform-native feel.

8. WHEN a dropdown is expanded on Android, THE System SHALL use a modal-based picker for platform-native feel.

---

## Requirement 3: Calendar Screen Improvements

**User Story:** As a user viewing my calendar, I want to see events for specific days, create new events, and manage existing events, so that I can track my sports schedule effectively.

### Acceptance Criteria

1. WHEN a user taps on a day cell in the calendar, THE System SHALL display a detailed view of that day's events.

2. WHEN a day has no events, THE System SHALL display an empty state message indicating no events are scheduled.

3. WHEN a user taps the create event action (FAB or header button), THE System SHALL display an event creation form.

4. WHEN a user fills out the event creation form and submits, THE System SHALL create the event in the database and refresh the calendar.

5. WHEN a user swipes left on an event, THE System SHALL reveal a delete action.

6. WHEN a user confirms deletion of an event, THE System SHALL remove the event from the database and refresh the display.

7. WHEN the calendar screen encounters an error loading events, THE System SHALL display an error state with a retry button.

8. WHEN a user pulls down on the calendar view, THE System SHALL refresh the event list.

9. WHEN more than 10 events exist for a month, THE System SHALL display all events without an artificial cap.

---

## Requirement 4: Profile "More" Section Links

**User Story:** As a user exploring the profile "More" menu, I want each option to navigate to a working screen with proper data, so that I can access all features without encountering broken links or empty states.

### Acceptance Criteria

1. WHEN a user taps "My teams" in the More menu, THE System SHALL navigate to a screen displaying the user's teams with proper data loading.

2. WHEN a user taps "Achievements" in the More menu, THE System SHALL navigate to an achievements screen with persisted badge data or a proper empty state.

3. WHEN a user taps "Reviews" in the More menu, THE System SHALL navigate to a reviews screen displaying all user reviews without a 10-item cap.

4. WHEN a user taps "Bracket" in the More menu, THE System SHALL navigate to a bracket screen with real tournament data or a proper empty state.

5. WHEN a user taps "Calendar" in the More menu, THE System SHALL navigate to the improved calendar screen per Requirement 3.

6. WHEN a user taps "Verification status" in the More menu, THE System SHALL display a verification screen with appropriate messaging if server-blocked.

7. WHEN a destination screen cannot load data, THE System SHALL display an error state with a retry action.

8. WHEN a feature is temporarily unavailable due to server restrictions, THE System SHALL display a feature-unavailable message instead of a broken screen.

---

## Requirement 5: Sports Category Expansion

**User Story:** As a user selecting sports for my profile or team, I want access to a comprehensive list of sports categories, so that I can accurately represent my sporting interests.

### Acceptance Criteria

1. WHEN the sports catalog loads, THE System SHALL include football (soccer), cricket, basketball, volleyball, table tennis, badminton, swimming, and athletics.

2. WHEN a sport has an associated icon, THE System SHALL display the sport icon in the sport selection UI.

3. WHEN a user is on the sport selection screen, THE System SHALL allow selection of multiple sports for player profiles.

4. WHEN a new sport is added to the database, THE System SHALL automatically appear in the sports catalog without code changes.

---

## Requirement 6: Team Management Improvements

**User Story:** As a team member or captain, I want team tools to work with proper context, so that I can manage my team effectively without encountering missing data errors.

### Acceptance Criteria

1. WHEN a user navigates to any team management tool, THE System SHALL pass the `teamId` parameter to the destination screen.

2. WHEN a team profile screen loads without ratings data, THE System SHALL display "New team" instead of a fallback to no-team data.

3. WHEN a user views the recruitment/players-needed section, THE System SHALL display the team context including sport and skill level.

4. WHEN a user taps a team tool button, THE System SHALL navigate with all required context parameters.

---

## Requirement 7: Message Attachments

**User Story:** As a user sending a message, I want to attach images or documents to my messages, so that I can share relevant content with teammates and opponents.

### Acceptance Criteria

1. WHEN a user taps the attachment button in a chat screen, THE System SHALL display options to select an image or document.

2. WHEN a user selects an image from the picker, THE System SHALL upload the image to the `chat_media` storage bucket.

3. WHEN an attachment upload fails, THE System SHALL display an error message and allow retry.

4. WHEN an attachment message is rendered, THE System SHALL display an attachment bubble with appropriate preview.

5. WHEN a user taps on an image attachment, THE System SHALL open a full-screen image viewer.

6. WHEN a user taps on a document attachment, THE System SHALL open the document in an appropriate viewer.

---

## Requirement 8: Error Handling and Loading States

**User Story:** As a user encountering loading or error states, I want clear visual feedback and retry options, so that I understand what is happening and can recover from errors.

### Acceptance Criteria

1. WHEN any screen is loading data, THE System SHALL display a skeleton loader matching the expected content layout.

2. WHEN any screen encounters a data loading error, THE System SHALL display an error message with a retry button.

3. WHEN a user taps the retry button on an error state, THE System SHALL attempt to reload the data.

4. WHEN a network request times out, THE System SHALL display a timeout-specific error message.

5. WHEN a user is offline and attempts a network operation, THE System SHALL display an offline indicator and queue the operation if appropriate.

---

## Requirement 9: Feature Flags System

**User Story:** As a developer, I want feature flags to gracefully disable features when server dependencies are unavailable, so that users do not encounter broken functionality.

### Acceptance Criteria

1. WHEN a feature requires a server dependency that is unavailable, THE System SHALL check the feature flag before enabling the feature.

2. WHEN a feature flag is disabled, THE System SHALL hide or disable the associated feature in the UI.

3. WHEN a user attempts to access a disabled feature, THE System SHALL display a "Feature temporarily unavailable" message.

4. WHEN the app starts, THE System SHALL load feature flag configuration from the server.

5. WHEN feature flags cannot be loaded, THE System SHALL use conservative defaults that disable optional features.
