import type { StoryState } from '@/lib/store';
import { commitBook, sameBook } from './ledger';
import { putRescue, removeRescue, RESCUE } from './rescue';

// One queue per mounted book. The base advances only after the whole
// transaction succeeds. A rejected write never poisons later retries.
export class BookWriter {
  base: StoryState;
  draft: StoryState;
  private key: string;
  private rescued = false;
  private tail: Promise<void> = Promise.resolve();
  private queued?: StoryState;
  private pending = 0;
  constructor(readonly project: string, initial: StoryState, private defaults: StoryState) {
    this.base = this.draft = initial;
    this.key = RESCUE + project + ':' + crypto.randomUUID();
  }
  get dirty() { return this.pending > 0 || this.base !== this.draft; }

  safeguard() {
    if (!this.dirty) return true;
    const success = putRescue(this.key, this.draft);
    this.rescued ||= success;
    return success;
  }

  adopt(state: StoryState) {
    this.base = this.draft = state;
    if (this.rescued) removeRescue(this.key);
    this.rescued = false;
  }

  write(target = this.draft, restoring = false): Promise<void> {
    if (!restoring && this.queued === target) return this.tail;
    this.pending++;
    this.queued = target;
    const previous = this.draft;
    const task = this.tail.catch(() => {}).then(async () => {
      if (restoring && (this.draft !== previous || !sameBook(previous, this.base))) {
        throw new Error('Newer edits pending');
      }
      await commitBook(this.project, this.defaults, this.base, target, restoring);
      this.base = target;
      if (restoring && this.draft === previous) this.draft = target;
      if (this.draft === target && this.rescued) {
        removeRescue(this.key);
        this.rescued = false;
      }
    }).finally(() => {
      this.pending--;
      if (!this.pending) this.queued = undefined;
    });
    this.tail = task;
    return task;
  }
}
