/** Measures synchronous numerical calls, including unsuccessful trials, not idle time. */
export function createComputeTimer(now = () => performance.now()) {
  let milliseconds = 0;
  return {
    measure(operation) {
      const start = now();
      try { return operation(); }
      finally { milliseconds += Math.max(0, now() - start); }
    },
    reset() { milliseconds = 0; },
    get seconds() { return milliseconds / 1000; },
  };
}
