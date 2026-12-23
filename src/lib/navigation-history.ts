import { registerSessionCacheReset } from './session-caches';

interface NavigationEntry {
  pathname: string;
  params?: Record<string, string>;
  timestamp: number;
}

class NavigationHistoryService {
  private history: NavigationEntry[] = [];
  private maxHistorySize = 50;

  push(pathname: string, params?: Record<string, string>) {
    const lastEntry = this.history[this.history.length - 1];
    if (lastEntry?.pathname === pathname) return;
    
    this.history.push({ pathname, params, timestamp: Date.now() });
    
    if (this.history.length > this.maxHistorySize) {
      this.history = this.history.slice(-this.maxHistorySize);
    }
  }

  /**
   * Drops the current top entry after the navigator itself popped a screen.
   * Keeps the tracked stack aligned with the real navigation stack without
   * issuing any navigation of its own.
   */
  pop(): NavigationEntry | undefined {
    return this.history.pop();
  }

  clear() {
    this.history = [];
  }

  clearToTab(tabPath: string) {
    this.history = this.history.filter(entry => 
      entry.pathname.startsWith(tabPath)
    );
  }

  getLength(): number {
    return this.history.length;
  }
}

export const navigationHistory = new NavigationHistoryService();

registerSessionCacheReset(() => {
  navigationHistory.clear();
});
