import { debounce } from './debounce';

describe('debounce', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  it('runs once for a burst of calls', () => {
    const spy = jest.fn();
    const { run } = debounce(spy, 100);
    run();
    run();
    run();
    expect(spy).not.toHaveBeenCalled();
    jest.advanceTimersByTime(100);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('passes the latest arguments', () => {
    const spy = jest.fn();
    const { run } = debounce(spy, 50);
    run('first');
    run('second');
    jest.advanceTimersByTime(50);
    expect(spy).toHaveBeenCalledWith('second');
  });

  it('cancel prevents the pending call', () => {
    const spy = jest.fn();
    const { run, cancel } = debounce(spy, 30);
    run();
    cancel();
    jest.advanceTimersByTime(100);
    expect(spy).not.toHaveBeenCalled();
  });
});
