import { router } from 'expo-router';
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

  canGoBack(): boolean {
    return this.history.length > 1;
  }

  goBack(): boolean {
    if (!this.canGoBack()) {
      router.replace('/(tabs)/home');
      return false;
    }
    
    this.history.pop();
    
    const previous = this.history[this.history.length - 1];
    if (previous) {
      router.back();
      return true;
    }
    
    router.replace('/(tabs)/home');
    return true;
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
