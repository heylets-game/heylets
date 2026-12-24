// Where a move's own figure gives way to the lasting thing it leaves on the ground (a siren, a wall, a mine). The
// picture has that thing only once its event is seen, and the move is ready for it when it is ready: whichever comes
// first waits for the other, so there is never a gap between the two, nor both at once.
export class HandOver {
  private hides: (() => void)[] = [];
  private waiting: (() => void)[] = [];
  private ready = false;
  private drawn = false;

  /** The move is ready: `hide` takes its figure away, once the lasting thing is drawn (now, if it already is). */
  offer(hide: () => void): void {
    this.ready = true;
    if (this.drawn) hide();
    else this.hides.push(hide);
    for (const go of this.waiting.splice(0)) go();
  }

  /** Run `go` once the move is ready (now, if it already is). */
  whenReady(go: () => void): void {
    if (this.ready) go();
    else this.waiting.push(go);
  }

  /** The lasting thing is drawn: the move's figure goes. */
  show(): void {
    this.drawn = true;
    for (const hide of this.hides.splice(0)) hide();
  }
}
