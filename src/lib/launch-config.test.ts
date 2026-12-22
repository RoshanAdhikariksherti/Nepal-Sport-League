type Decision = ReturnType<typeof import('./launch-config').decideGroundBooking>;

function loadLaunchConfig(paymentsEnabled?: string): {
  decideGroundBooking: (isPaid: boolean) => Decision;
  isPaidBookingEnabled: () => boolean;
  restore: () => void;
} {
  const prev = process.env.EXPO_PUBLIC_PAYMENTS_ENABLED;
  if (paymentsEnabled === undefined) delete process.env.EXPO_PUBLIC_PAYMENTS_ENABLED;
  else process.env.EXPO_PUBLIC_PAYMENTS_ENABLED = paymentsEnabled;

  let mod!: typeof import('./launch-config');
  jest.isolateModules(() => {
    mod = jest.requireActual<typeof import('./launch-config')>('./launch-config');
  });

  return {
    decideGroundBooking: mod.decideGroundBooking,
    isPaidBookingEnabled: mod.isPaidBookingEnabled,
    restore: () => {
      if (prev === undefined) delete process.env.EXPO_PUBLIC_PAYMENTS_ENABLED;
      else process.env.EXPO_PUBLIC_PAYMENTS_ENABLED = prev;
      jest.resetModules();
    },
  };
}

describe('launch-config payments flag (G-02 launch control)', () => {
  beforeEach(() => jest.resetModules());
  afterEach(() => jest.resetModules());

  it('defaults to payments DISABLED when the flag is unset (secure launch default)', () => {
    const t = loadLaunchConfig();
    try {
      expect(t.isPaidBookingEnabled()).toBe(false);
    } finally {
      t.restore();
    }
  });

  it('blocks paid ground booking while payments are disabled', () => {
    const t = loadLaunchConfig();
    try {
      expect(t.decideGroundBooking(true)).toEqual({ allowed: false, reason: 'payments_disabled' });
    } finally {
      t.restore();
    }
  });

  it('ALWAYS allows free/public ground booking, even with payments disabled', () => {
    const t = loadLaunchConfig();
    try {
      expect(t.decideGroundBooking(false)).toEqual({ allowed: true });
    } finally {
      t.restore();
    }
  });

  it('enables paid booking only when the flag is explicitly true', () => {
    const t = loadLaunchConfig('true');
    try {
      expect(t.isPaidBookingEnabled()).toBe(true);
      expect(t.decideGroundBooking(true)).toEqual({ allowed: true });
      expect(t.decideGroundBooking(false)).toEqual({ allowed: true });
    } finally {
      t.restore();
    }
  });

  it('treats any non-"true" value as disabled (no accidental enable)', () => {
    const t = loadLaunchConfig('1');
    try {
      expect(t.isPaidBookingEnabled()).toBe(false);
      expect(t.decideGroundBooking(true).allowed).toBe(false);
    } finally {
      t.restore();
    }
  });
});
