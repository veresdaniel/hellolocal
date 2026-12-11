/**
 * One content-draft job at a time. Parallel applies were overwriting each
 * other because each editor saved from a stale form snapshot.
 */
type DraftTask = {
  key: string;
  run: () => Promise<void>;
};

const queue: DraftTask[] = [];
const keys = new Set<string>();
let pumping = false;

export function enqueueContentDraft(key: string, run: () => Promise<void>): boolean {
  if (keys.has(key)) return false;
  keys.add(key);
  queue.push({ key, run });
  void pump();
  return true;
}

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (queue.length > 0) {
      const task = queue.shift()!;
      try {
        await task.run();
      } finally {
        keys.delete(task.key);
      }
    }
  } finally {
    pumping = false;
    if (queue.length > 0) void pump();
  }
}

/** Let the editor commit the applied text before the next field is written. */
export function waitForDraftApply(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}
