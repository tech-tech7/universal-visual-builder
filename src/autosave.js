// Coalesce edits for a bounded interval. A durable head advances only after
// the database commits. Edits arriving during a write remain in latest.
export class Autosave {
  constructor(library, head, report) {
    this.library = library;
    this.head = head;
    this.latest = head.project;
    this.report = report;
    this.timer = null;
    this.flight = null;
    this.error = null;
  }
  get dirty() {
    return this.head.project !== this.latest;
  }
  update(project) {
    if (project === this.latest) return;
    this.latest = project;
    if (this.error) return;
    this.report("Saving…");
    if (!this.timer && !this.flight)
      this.timer = setTimeout(() => this.flush().catch(() => {}), 120);
  }
  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    if (this.flight) return this.flight;
    if (this.error) return Promise.reject(this.error);
    this.flight = this.drain().finally(() => {
      this.flight = null;
    });
    return this.flight;
  }
  async drain() {
    try {
      while (this.dirty)
        this.head = await this.library.save(this.head, this.latest);
      this.report("Saved locally");
    } catch (error) {
      this.error = error;
      this.report("Unsaved · project menu", error);
      throw error;
    }
  }
  retry() {
    this.error = null;
    return this.flush();
  }
}
