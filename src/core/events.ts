import type { GameEvents } from './types';

type Handler<T> = (payload: T) => void;
export class EventBus {
  private map = new Map<keyof GameEvents, Set<Handler<never>>>();
  on<K extends keyof GameEvents>(key: K, fn: Handler<GameEvents[K]>): () => void {
    let set = this.map.get(key);
    if (!set) this.map.set(key, (set = new Set()));
    set.add(fn as Handler<never>);
    return () => set.delete(fn as Handler<never>);
  }
  emit<K extends keyof GameEvents>(key: K, payload: GameEvents[K]): void {
    this.map.get(key)?.forEach((fn) => (fn as Handler<GameEvents[K]>)(payload));
  }
}
