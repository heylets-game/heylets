// When each target of an ability is struck, as far as what is shown goes. A move (render/moves) plays its
// animation, and says when each target is hit by it: a bolt arriving, a wave reaching them, a whole area taken at
// once. Everything that comes of the blow waits for that: the target's flinch, the damage number over their head,
// the line in the log, the sound of it landing. The fight's playback (ZoneView) asks `when(id, go)` for each
// target, and `go` runs the moment that target is struck, or at once if it already has been.
//
// An ability that makes everyone in an area save, or strikes an area, is struck all at once: one `strikeAll()`
// lands every target in the same frame. Striking them one at a time in turn is for a wave or a chain that really
// does reach them one after another.

export class Strikes {
  private done = new Set<string>();
  private waiting = new Map<string, (() => void)[]>();
  private first: (() => void)[] = [];
  private everyone = false;
  private any = false;

  /** Whether anyone has been struck yet. */
  get started(): boolean {
    return this.any;
  }

  /** Whether every target has been. */
  get all(): boolean {
    return this.everyone;
  }

  /** Whether `id` has been struck (all of them having been struck counts). */
  struck(id: string): boolean {
    return this.everyone || this.done.has(id);
  }

  /** Run `go` when `id` is struck: at once if they have been. */
  when(id: string, go: () => void) {
    if (this.struck(id)) return go();
    const list = this.waiting.get(id) ?? [];
    list.push(go);
    this.waiting.set(id, list);
  }

  /** Run `go` when the first target is struck (or everyone is): at once if that has happened. */
  onFirst(go: () => void) {
    if (this.any) return go();
    this.first.push(go);
  }

  private begin() {
    if (this.any) return;
    this.any = true;
    const run = this.first;
    this.first = [];
    for (const go of run) go();
  }

  /** `id` is struck now. */
  strike(id: string) {
    if (this.struck(id)) return;
    this.done.add(id);
    this.begin();
    const run = this.waiting.get(id) ?? [];
    this.waiting.delete(id);
    for (const go of run) go();
  }

  /** Every target is struck now, together: the whole area at once. Targets asked about later are struck already. */
  strikeAll() {
    if (this.everyone) return;
    this.everyone = true;
    this.begin();
    const all = [...this.waiting.values()].flat();
    this.waiting.clear();
    for (const go of all) go();
  }
}
