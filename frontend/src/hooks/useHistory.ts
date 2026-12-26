import { useCallback, useRef, useState } from 'react';

export interface HistoryOptions {
  /** Maximum number of undo snapshots retained (default: 50) */
  maxHistory?: number;
}

export interface SetHistoryOptions {
  /** If false, updates present in-place without recording history (e.g. live drag preview) */
  record?: boolean;
  /** Coalesce consecutive updates with the same key within this window (ms) */
  coalesceMs?: number;
  coalesceKey?: string;
}

export interface HistoryEntry<T> {
  id: number;
  value: T;
}

export interface HistoryTransition<T> {
  value: T;
  isDirty: boolean;
}

interface HistoryState<T> {
  past: HistoryEntry<T>[];
  present: HistoryEntry<T>;
  future: HistoryEntry<T>[];
}

export function useHistory<T>(
  initialState: T | (() => T),
  options?: HistoryOptions
) {
  const maxHistory = options?.maxHistory ?? 50;
  const nextIdRef = useRef(1);

  const [history, setHistory] = useState<HistoryState<T>>(() => {
    const val =
      typeof initialState === 'function'
        ? (initialState as () => T)()
        : initialState;
    return {
      past: [],
      present: { id: 1, value: val },
      future: [],
    };
  });

  const savedIdRef = useRef<number>(1);
  const historyRef = useRef<HistoryState<T>>(history);
  historyRef.current = history;

  const presentRef = useRef<T>(history.present.value);
  presentRef.current = history.present.value;

  const lastCoalesceRef = useRef<{ key: string; time: number } | null>(null);

  const allocId = () => {
    nextIdRef.current += 1;
    return nextIdRef.current;
  };

  const commit = useCallback((nextState: HistoryState<T>) => {
    historyRef.current = nextState;
    presentRef.current = nextState.present.value;
    setHistory(nextState);
  }, []);

  const set = useCallback(
    (nextOrUpdater: T | ((prev: T) => T), setOpts?: SetHistoryOptions) => {
      const prev = historyRef.current;
      const next =
        typeof nextOrUpdater === 'function'
          ? (nextOrUpdater as (curr: T) => T)(prev.present.value)
          : nextOrUpdater;

      if (Object.is(next, prev.present.value)) return;

      if (setOpts?.record === false) {
        commit({ ...prev, present: { id: allocId(), value: next } });
        return;
      }

      const now = Date.now();
      const coalesceMs = setOpts?.coalesceMs ?? 0;
      const coalesceKey = setOpts?.coalesceKey;

      if (
        coalesceMs > 0 &&
        coalesceKey &&
        lastCoalesceRef.current &&
        lastCoalesceRef.current.key === coalesceKey &&
        now - lastCoalesceRef.current.time < coalesceMs &&
        prev.past.length > 0
      ) {
        lastCoalesceRef.current = { key: coalesceKey, time: now };
        commit({
          past: prev.past,
          present: { id: allocId(), value: next },
          future: [],
        });
        return;
      }

      lastCoalesceRef.current =
        coalesceMs > 0 && coalesceKey ? { key: coalesceKey, time: now } : null;

      const nextPast = [...prev.past, prev.present];
      if (nextPast.length > maxHistory) {
        nextPast.splice(0, nextPast.length - maxHistory);
      }

      commit({
        past: nextPast,
        present: { id: allocId(), value: next },
        future: [],
      });
    },
    [maxHistory, commit]
  );

  /** Capture current entry (including revision id) before an unrecorded preview operation like dragging */
  const captureEntry = useCallback((): HistoryEntry<T> => {
    return historyRef.current.present;
  }, []);

  /** Record a previously captured entry onto past (e.g. after finishing a drag) */
  const pushPastEntry = useCallback(
    (entry: HistoryEntry<T>) => {
      lastCoalesceRef.current = null;
      const prev = historyRef.current;
      const nextPast = [...prev.past, entry];
      if (nextPast.length > maxHistory) {
        nextPast.splice(0, nextPast.length - maxHistory);
      }
      commit({
        past: nextPast,
        present: prev.present,
        future: [],
      });
    },
    [maxHistory, commit]
  );

  const undo = useCallback((): HistoryTransition<T> | undefined => {
    lastCoalesceRef.current = null;
    const prev = historyRef.current;
    if (prev.past.length === 0) return undefined;
    const previous = prev.past[prev.past.length - 1];
    commit({
      past: prev.past.slice(0, -1),
      present: previous,
      future: [prev.present, ...prev.future].slice(0, maxHistory),
    });
    return {
      value: previous.value,
      isDirty: previous.id !== savedIdRef.current,
    };
  }, [maxHistory, commit]);

  const redo = useCallback((): HistoryTransition<T> | undefined => {
    lastCoalesceRef.current = null;
    const prev = historyRef.current;
    if (prev.future.length === 0) return undefined;
    const next = prev.future[0];
    commit({
      past: [...prev.past, prev.present].slice(-maxHistory),
      present: next,
      future: prev.future.slice(1),
    });
    return {
      value: next.value,
      isDirty: next.id !== savedIdRef.current,
    };
  }, [maxHistory, commit]);

  const markSaved = useCallback(() => {
    savedIdRef.current = historyRef.current.present.id;
  }, []);

  const reset = useCallback(
    (nextInitial: T) => {
      lastCoalesceRef.current = null;
      const id = allocId();
      savedIdRef.current = id;
      commit({
        past: [],
        present: { id, value: nextInitial },
        future: [],
      });
    },
    [commit]
  );

  return {
    state: history.present.value,
    stateRef: presentRef,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    set,
    captureEntry,
    pushPastEntry,
    undo,
    redo,
    markSaved,
    reset,
  };
}
