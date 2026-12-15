/** Observe the transformed canvas in screen coordinates. Retain lightweight
 * shells while the caller releases payload DOM; no tree state lives here. */
const SUSPEND_BATCH_SIZE = 16;
const SUSPEND_BUDGET_MS = 4;

export class ViewportWindow {
  #observer; #records = new Map(); #timer = null; #continuation = null; #scan = null;
  constructor(root, { Observer = globalThis.IntersectionObserver, delay = 700,
    now = () => performance.now(), schedule = (fn, ms) => setTimeout(fn, ms), cancel = id => clearTimeout(id) } = {}) {
    this.delay = delay; this.now = now; this.schedule = (fn, ms) => schedule(fn, ms); this.cancel = id => cancel(id);
    if (Observer) this.#observer = new Observer(entries => {
      for (const entry of entries) {
        const record = this.#records.get(entry.target);
        if (!record) continue;
        record.near = entry.isIntersecting;
        if (record.near) this.wake(entry.target);
        else { record.farSince = this.now(); record.controller?.abort(); this.#queue(); }
      }
    }, { root, rootMargin: '800px' });
  }
  get enabled() { return !!this.#observer; }
  watch(node, operations) {
    if (!this.#observer || this.#records.has(node)) return;
    const record = { ...operations, near: true, sleeping: false, farSince: 0, protectedUntil: 0, loading: null, controller: null };
    this.#records.set(node, record);
    node._disposeViewport = () => this.unwatch(node);
    node._wakeViewport = () => this.wake(node, true);
    this.#observer.observe(node);
  }
  unwatch(node) {
    const record = this.#records.get(node);
    record?.controller?.abort(); this.#observer?.unobserve(node); this.#records.delete(node);
    delete node._disposeViewport; delete node._wakeViewport;
    if (!this.#records.size) this.#cancelSweep();
  }
  clear() {
    for (const node of this.#records.keys()) this.unwatch(node);
    this.#cancelSweep();
  }
  #cancelSweep() {
    if (this.#timer !== null) this.cancel(this.#timer);
    if (this.#continuation !== null) this.cancel(this.#continuation);
    this.#timer = this.#continuation = this.#scan = null;
  }
  #queue() {
    if (this.#timer !== null) return;
    this.#timer = this.schedule(() => {
      this.#timer = null;
      if (this.#scan) this.#queue();
      else this.sweep();
    }, this.delay);
  }
  sweep() {
    if (this.#scan || !this.#records.size) return;
    this.#scan = this.#records.entries();
    this.#suspendBatch();
  }
  #suspendBatch() {
    const deadline = this.now() + SUSPEND_BUDGET_MS;
    const prepared = [];
    // Read geometry before any card is replaced in this batch.
    do {
      const entry = this.#scan.next();
      if (entry.done) { this.#scan = null; break; }
      const [node, record] = entry.value;
      if (node.isConnected === false) { this.unwatch(node); continue; }
      if (record.near || record.sleeping || record.loading) continue;
      if (this.now() < Math.max(record.farSince + this.delay, record.protectedUntil)) { this.#queue(); continue; }
      const measurement = record.measure?.();
      if (measurement !== false) prepared.push([record, measurement]);
    } while (this.#scan && prepared.length < SUSPEND_BATCH_SIZE && this.now() < deadline);

    for (const [record, measurement] of prepared) {
      if (record.suspend(measurement) !== false) record.sleeping = true;
    }
    if (this.#scan) {
      this.#continuation = this.schedule(() => {
        this.#continuation = null;
        this.#suspendBatch();
      }, 0);
    }
  }
  wake(node, force = false) {
    const record = this.#records.get(node);
    if (!record) return Promise.resolve(true);
    if (force) record.protectedUntil = this.now() + 1500;
    if (record.loading) return record.loading;
    if (!record.sleeping) return Promise.resolve(true);
    const controller = new AbortController(); record.controller = controller;
    record.loading = Promise.resolve().then(() => {
      if (controller.signal.aborted) return false;
      return record.resume(controller.signal);
    }).then(restored => {
      if (!controller.signal.aborted && this.#records.get(node) === record && restored !== false) record.sleeping = false;
      return restored;
    }).catch(() => false).finally(() => {
      record.loading = null; record.controller = null;
      if (this.#records.get(node) !== record) return;
      if (record.near && record.sleeping && controller.signal.aborted) this.wake(node);
      else if (!record.near && !record.sleeping) this.#queue();
    });
    return record.loading;
  }
  async restoreAll() {
    // Limit concurrent native reads during an explicit layout/size change.
    const nodes = [...this.#records.keys()]; let cursor = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (cursor < nodes.length) await this.wake(nodes[cursor++], true);
    }));
  }
}
