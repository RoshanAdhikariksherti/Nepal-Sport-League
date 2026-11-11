import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme/theme-context';
import {
  Button,
  Card,
  Pill,
  Avatar,
  IconTile,
  Chip,
  ChipGroup,
  Input,
  TextArea,
  SwitchRow,
  Select,
  MetricCard,
  StarRating,
  Progress,
  Scoreboard,
  CachedImage,
  RateLimitFeedback,
  EmptyState,
} from '@/components/ui';

type ComponentSection =
  | 'Buttons'
  | 'Cards & Layout'
  | 'Badges & Chips'
  | 'Form & Inputs'
  | 'Avatars & Media'
  | 'Feedback & Security';

const SECTIONS: ComponentSection[] = [
  'Buttons',
  'Cards & Layout',
  'Badges & Chips',
  'Form & Inputs',
  'Avatars & Media',
  'Feedback & Security',
];

/**
 * Interactive Component Storybook viewer showcasing all UI library components,
 * variants, and states across active themes.
 */
export function StorybookViewer() {
  const { colors, name: currentTheme, setPreference } = useTheme();
  const [activeSection, setActiveSection] = useState<ComponentSection>('Buttons');
  const [textInputVal, setTextInputVal] = useState('Kathmandu Strikers');
  const [switchVal, setSwitchVal] = useState(true);
  const [selectVal, setSelectVal] = useState('futsal');

  const themes: Array<'purple' | 'red' | 'blue' | 'white' | 'orange' | 'black'> = [
    'purple',
    'red',
    'blue',
    'white',
    'orange',
    'black',
  ];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Top Bar with Theme Switcher */}
      <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
        <View style={styles.topBarHeader}>
          <Ionicons name="cube-outline" size={24} color={colors.accent} />
          <Text style={[styles.title, { color: colors.text }]}>UI Component Storybook</Text>
        </View>

        <Text style={[styles.subLabel, { color: colors.textSecondary }]}>Active Theme:</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.themeRow}>
          {themes.map((th) => (
            <TouchableOpacity
              key={th}
              onPress={() => setPreference(th)}
              style={[
                styles.themeChip,
                {
                  backgroundColor: currentTheme === th ? colors.accent : colors.surfaceAlt,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={{
                  color: currentTheme === th ? colors.background : colors.text,
                  fontWeight: '600',
                  fontSize: 12,
                  textTransform: 'capitalize',
                }}
              >
                {th}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Navigation Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabBar}>
        {SECTIONS.map((sec) => (
          <TouchableOpacity
            key={sec}
            onPress={() => setActiveSection(sec)}
            style={[
              styles.navTab,
              activeSection === sec && { borderBottomColor: colors.accent, borderBottomWidth: 2 },
            ]}
          >
            <Text
              style={[
                styles.navTabText,
                { color: activeSection === sec ? colors.accent : colors.textSecondary },
              ]}
            >
              {sec}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Story Content Canvas */}
      <ScrollView style={styles.canvas} contentContainerStyle={styles.canvasContent}>
        {activeSection === 'Buttons' && (
          <View style={styles.section}>
            <Text style={[styles.sectionHeading, { color: colors.text }]}>Button Variants</Text>
            <View style={styles.row}>
              <Button label="Primary" variant="primary" onPress={() => {}} />
              <Button label="Soft" variant="soft" onPress={() => {}} />
              <Button label="Outline" variant="outline" onPress={() => {}} />
              <Button label="Ghost" variant="ghost" onPress={() => {}} />
              <Button label="Danger" variant="danger" onPress={() => {}} />
              <Button label="Warn" variant="warn" onPress={() => {}} />
            </View>

            <Text style={[styles.sectionHeading, { color: colors.text, marginTop: 24 }]}>Sizes</Text>
            <View style={styles.row}>
              <Button label="Small" size="sm" onPress={() => {}} />
              <Button label="Medium" size="md" onPress={() => {}} />
              <Button label="Large" size="lg" onPress={() => {}} />
            </View>

            <Text style={[styles.sectionHeading, { color: colors.text, marginTop: 24 }]}>States</Text>
            <View style={styles.row}>
              <Button label="Loading Button" loading onPress={() => {}} />
              <Button label="Disabled Button" disabled onPress={() => {}} />
            </View>
          </View>
        )}

        {activeSection === 'Cards & Layout' && (
          <View style={styles.section}>
            <Text style={[styles.sectionHeading, { color: colors.text }]}>Cards & Metrics</Text>
            <Card style={{ marginBottom: 16 }}>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: 'bold' }}>Standard Card</Text>
              <Text style={{ color: colors.textSecondary, marginTop: 4 }}>
                Supports glassmorphic backdrops, glowing borders, and rounded corners.
              </Text>
            </Card>

            <View style={{ flexDirection: 'row', gap: 12, marginBottom: 16 }}>
              <MetricCard label="Total Matches" value={42} note="+12% this month" />
              <MetricCard label="Wins" value={28} note="66% winrate" />
            </View>

            <Scoreboard
              teamA="Lalitpur City FC"
              teamB="Kathmandu RayZrs"
              scoreA={3}
              scoreB={1}
              status="Full Time"
            />
          </View>
        )}

        {activeSection === 'Badges & Chips' && (
          <View style={styles.section}>
            <Text style={[styles.sectionHeading, { color: colors.text }]}>Pills & Status Badges</Text>
            <View style={styles.badgeRow}>
              <Pill label="Default" variant="default" />
              <Pill label="Success" variant="success" />
              <Pill label="Danger" variant="danger" />
              <Pill label="Warn" variant="warn" />
              <Pill label="Info" variant="info" />
              <Pill label="Live" variant="live" />
              <Pill label="Muted" variant="muted" />
            </View>

            <Text style={[styles.sectionHeading, { color: colors.text, marginTop: 24 }]}>Chips</Text>
            <ChipGroup>
              <Chip label="Futsal" selected onPress={() => {}} />
              <Chip label="Football" onPress={() => {}} />
              <Chip label="Cricket" onPress={() => {}} />
              <Chip label="Basketball" onPress={() => {}} />
            </ChipGroup>
          </View>
        )}

        {activeSection === 'Form & Inputs' && (
          <View style={styles.section}>
            <Text style={[styles.sectionHeading, { color: colors.text }]}>Form Controls</Text>
            <Input
              label="Team Name"
              value={textInputVal}
              onChangeText={setTextInputVal}
              placeholder="Enter name"
            />
            <TextArea
              label="Team About / Notes"
              value="Training at Dasharath Stadium every Tuesday and Thursday evening."
              onChangeText={() => {}}
            />
            <Select
              label="Sport Category"
              value={selectVal}
              options={[
                { label: 'Futsal 5A', value: 'futsal' },
                { label: 'Football 11A', value: 'football' },
                { label: 'Cricket T20', value: 'cricket' },
              ]}
              onChange={(optVal) => setSelectVal(optVal)}
            />
            <SwitchRow
              label="Public Visibility"
              sublabel="Allow opposing teams to find and challenge this team"
              value={switchVal}
              onValueChange={setSwitchVal}
            />
          </View>
        )}

        {activeSection === 'Avatars & Media' && (
          <View style={styles.section}>
            <Text style={[styles.sectionHeading, { color: colors.text }]}>Avatars & Icons</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 20 }}>
              <Avatar name="Bikram Thapa" size="sm" />
              <Avatar name="Bikram Thapa" size="md" />
              <Avatar name="Bikram Thapa" size="lg" />
              <Avatar name="Bikram Thapa" size="xl" />
              <IconTile icon="trophy-outline" size="md" />
            </View>

            <Text style={[styles.sectionHeading, { color: colors.text, marginTop: 12 }]}>
              Cached Image with expo-image
            </Text>
            <CachedImage
              source="https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=600"
              style={{ width: '100%', height: 180, borderRadius: 12, marginTop: 8 }}
              accessibilityLabel="Sample stadium pitch"
            />
          </View>
        )}

        {activeSection === 'Feedback & Security' && (
          <View style={styles.section}>
            <Text style={[styles.sectionHeading, { color: colors.text }]}>Rate Limit Feedback</Text>
            <RateLimitFeedback
              isRateLimited={true}
              remainingSeconds={45}
              message="Invitation rate limit reached. Please wait "
            />

            <Text style={[styles.sectionHeading, { color: colors.text, marginTop: 24 }]}>
              Star Rating & Progress
            </Text>
            <StarRating value={4.5} size={24} style={{ marginBottom: 12 }} />
            <Progress value={0.72} style={{ marginBottom: 24 }} />

            <EmptyState
              emoji="🏆"
              title="No trophies yet"
              subtitle="Win league matches and tournaments to unlock achievements."
            />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  topBarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subLabel: {
    fontSize: 11,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  themeRow: {
    flexDirection: 'row',
  },
  themeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    marginRight: 8,
    borderWidth: 1,
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    maxHeight: 46,
  },
  navTab: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  navTabText: {
    fontSize: 13,
    fontWeight: '700',
  },
  canvas: {
    flex: 1,
  },
  canvasContent: {
    padding: 16,
  },
  section: {
    marginBottom: 24,
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 12,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
});
