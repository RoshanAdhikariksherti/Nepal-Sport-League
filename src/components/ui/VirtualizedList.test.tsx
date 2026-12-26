import TestRenderer from 'react-test-renderer';
import { FlatList } from 'react-native';

import { buildKeyExtractor, getItemLayout } from '@/lib/list-perf';
import { Skeleton } from '@/components/ui/Feedback';
import { VirtualizedList } from '@/components/ui/VirtualizedList';

// jest.setup.js stubs react-native to only `{ Platform }`, which is enough for
// the pure-logic modules but not for rendering. Override it here with just the
// host primitives VirtualizedList + Feedback touch, so we can render in node.
jest.mock('react-native', () => {
  const { createElement } = jest.requireActual('react');
  const makeHost = (name: string) => {
    const Host = (props: Record<string, unknown>) =>
      createElement(name, props, props.children);
    Host.displayName = name;
    return Host;
  };
  const AnimatedValue = class {
    constructor(v: number) { this.value = v; }
    value: number;
    interpolate() { return 0; }
  };
  return {
    Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios },
    StyleSheet: { create: (s: unknown) => s, flatten: (x: unknown) => x, absoluteFill: {}, hairlineWidth: 1 },
    View: makeHost('View'),
    Text: makeHost('Text'),
    Pressable: makeHost('Pressable'),
    FlatList: makeHost('FlatList'),
    Animated: {
      Value: AnimatedValue,
      View: makeHost('Animated.View'),
      timing: () => ({ start: () => undefined, stop: () => undefined }),
      loop: () => ({ start: () => undefined, stop: () => undefined }),
    },
    Easing: { ease: (t: number) => t, inOut: (fn: (t: number) => number) => fn },
    useColorScheme: () => 'dark',
    useWindowDimensions: () => ({ width: 400, height: 800 }),
  };
});

type Item = { id: string; label: string };

const data: Item[] = [
  { id: 'alpha', label: 'A' },
  { id: 'bravo', label: 'B' },
  { id: 'charlie', label: 'C' },
];

describe('buildKeyExtractor (CONTRACTS §4)', () => {
  const keyExtractor = buildKeyExtractor<Item>((item) => item.id);

  it('returns the entity id, never the array index', () => {
    expect(keyExtractor(data[0], 0)).toBe('alpha');
    expect(keyExtractor(data[2], 2)).toBe('charlie');
  });

  it('ignores the index argument (stable across reorder)', () => {
    // Same item at different positions MUST yield the same key.
    expect(keyExtractor(data[1], 0)).toBe(keyExtractor(data[1], 999));
    expect(keyExtractor(data[1], 42)).toBe('bravo');
  });
});

describe('getItemLayout', () => {
  it('computes fixed-height offsets without measuring', () => {
    const layout = getItemLayout(60, 10);
    expect(layout(null, 0)).toEqual({ length: 70, offset: 0, index: 0 });
    expect(layout(null, 3)).toEqual({ length: 70, offset: 210, index: 3 });
  });
});

describe('VirtualizedList', () => {
  it('wires keyExtractor to the entity id (not index) on the FlatList', () => {
    let tree!: TestRenderer.ReactTestRenderer;
    TestRenderer.act(() => {
      tree = TestRenderer.create(
        <VirtualizedList<Item>
          data={data}
          loading={false}
          error={null}
          keyOf={(item) => item.id}
          renderItem={(item) => item.label}
        />,
      );
    });

    const list = tree.root.findByType(FlatList);
    expect(typeof list.props.keyExtractor).toBe('function');
    // The keyExtractor handed to FlatList must be id-based.
    expect(list.props.keyExtractor(data[0], 0)).toBe('alpha');
    expect(list.props.keyExtractor(data[0], 7)).toBe('alpha');
    TestRenderer.act(() => tree.unmount());
  });

  it('renders skeleton rows while loading with no data (not a spinner)', () => {
    let tree!: TestRenderer.ReactTestRenderer;
    TestRenderer.act(() => {
      tree = TestRenderer.create(
        <VirtualizedList<Item>
          data={[]}
          loading={true}
          error={null}
          keyOf={(item) => item.id}
          renderItem={(item) => item.label}
          skeleton={4}
        />,
      );
    });

    const skeletons = tree.root.findAllByType(Skeleton);
    expect(skeletons).toHaveLength(4);
    // No FlatList should be mounted during the skeleton phase.
    expect(tree.root.findAllByType(FlatList)).toHaveLength(0);
    TestRenderer.act(() => tree.unmount());
  });

  it('shows the default empty state when loaded with no rows', () => {
    let tree!: TestRenderer.ReactTestRenderer;
    TestRenderer.act(() => {
      tree = TestRenderer.create(
        <VirtualizedList<Item>
          data={[]}
          loading={false}
          error={null}
          keyOf={(item) => item.id}
          renderItem={(item) => item.label}
        />,
      );
    });
    // FlatList is mounted and handed a ListEmptyComponent.
    const list = tree.root.findByType(FlatList);
    expect(list.props.ListEmptyComponent).toBeTruthy();
    TestRenderer.act(() => tree.unmount());
  });
});
