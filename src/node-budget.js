// Release distant unread nodes, keeping the root, reading area and read paths.
export class NodeBudget {
  constructor(root, { limit = 5000, target = 4000, viewport, onVisible } = {}) {
    this.root = root; this.limit = limit; this.target = target;
    this.warned = false;
    this.read = new WeakSet(); this.watched = new WeakSet();
    this.visible = new Set();
    if (viewport && typeof IntersectionObserver === 'function') {
      this.observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          const node = entry.target;
          if (!this.watched.has(node)) continue;
          if (entry.isIntersecting) {
            this.read.add(node);
            this.visible.add(node);
            onVisible?.();
          } else this.visible.delete(node);
        }
      }, { root: viewport, threshold: .01 });
    }
  }
  touch(node) { if (node) this.read.add(node); }
  observe(nodes) {
    if (!this.observer) return;
    for (const node of nodes) {
      if (this.watched.has(node) || !node.firstElementChild) continue;
      this.watched.add(node);
      // Observe the retained outer node, not content that viewport unloading
      // replaces; otherwise this observer would keep released card DOM alive.
      this.observer.observe(node);
      node._disposeBudget = () => {
        this.observer.unobserve(node);
        this.watched.delete(node);
        this.visible.delete(node);
      };
    }
  }
  count() { return this.root.querySelectorAll('.tree-node').length; }
  bounds(node, scale = 1) {
    // Reading a skipped child's header forces content-visibility to lay it out
    // and changes preceding estimates. Measure the outer box instead.
    const rect = node.getBoundingClientRect?.() || node.firstElementChild?.getBoundingClientRect?.();
    if (!rect) return null;
    return { top: rect.top, bottom: node.classList.contains('branch') ? Math.min(rect.bottom, rect.top + 80 * scale) : rect.bottom, left: rect.left, right: rect.right };
  }
  notify() { this.warned = true; this.warningCount = this.count(); return true; }
  update(count) {
    if (this.warned && (count ?? this.count()) < Math.min(this.limit, this.warningCount)) this.warned = false;
    return this.warned;
  }
  reset() { this.observer?.disconnect(); this.warned = false; this.read = new WeakSet(); this.watched = new WeakSet(); this.visible.clear(); }
  async reclaim(viewport, { pause, current = () => true, scale = 1, beforeTrim, afterTrim } = {}) {
    const nodes = [...this.root.querySelectorAll('.tree-node')];
    const before = nodes.length;
    const protectedNodes = new Set(), parents = new Map(), distances = new Map();
    const sizes = new Map();
    let anchor;
    for (const [index, node] of nodes.entries()) {
      if (!current()) return null;
      let parent = node.parentElement;
      while (parent && parent !== this.root && !parent.classList.contains('tree-node')) parent = parent.parentElement;
      parents.set(node, parent === this.root ? null : parent);
      const rect = this.bounds(node, scale);
      const distance = nodeDistance(rect, viewport);
      distances.set(node, distance);
      if (distance <= 400) protectedNodes.add(node);
      if (!anchor && distance === 0 && rect.top < viewport.bottom && rect.bottom > viewport.top) anchor = node;
      if (pause && index % 80 === 79) await pause();
    }
    if (!current()) return null;
    for (const node of [...nodes].reverse()) {
      const parent = parents.get(node);
      const size = (sizes.get(node) || 0) + 1;
      sizes.set(node, size);
      if (parent) sizes.set(parent, (sizes.get(parent) || 0) + size);
      if (this.read.has(node)) protectedNodes.add(node);
      if (protectedNodes.has(node) && parent) protectedNodes.add(parent);
    }
    const rootNode = this.root.firstElementChild;
    const trimmable = node => node && node !== rootNode && !protectedNodes.has(node) && parents.get(node)?._trimChildren;
    // Only score disjoint subtrees. Counting descendants once avoids repeatedly
    // walking overlapping branches while selecting what to remove.
    const candidates = nodes.filter(node => trimmable(node) && !trimmable(parents.get(node)))
      .sort((a, b) => distances.get(b) - distances.get(a));
    const target = this.warned
      ? Math.min(this.target, Math.max(1, this.warningCount - (this.limit - this.target)))
      : this.target;
    let remaining = before;
    const groups = new Map();
    for (const node of candidates) {
      if (remaining <= target) break;
      remaining -= sizes.get(node);
      const parent = parents.get(node);
      if (!groups.has(parent)) groups.set(parent, new Set());
      groups.get(parent).add(node);
    }
    beforeTrim?.(anchor);
    const pauseTrim = pause && (() => {
      afterTrim?.();
      return pause();
    });
    let groupCount = 0;
    for (const [parent, children] of groups) {
      if (!current()) return null;
      await parent._trimChildren(children, pauseTrim, current);
      if (pauseTrim && ++groupCount % 8 === 0) await pauseTrim();
    }
    afterTrim?.();
    if (!current()) return null;
    const after = this.count(); this.update(after);
    return { before, after, removed: before - after };
  }
}

export function nodeDistance(rect, viewport) {
  if (!rect || !viewport) return Infinity;
  if (rect.left === rect.right && rect.top === rect.bottom) return Infinity;
  const distance = Math.max(viewport.top - rect.bottom, rect.top - viewport.bottom,
    viewport.left - rect.right, rect.left - viewport.right, 0);
  return Number.isFinite(distance) ? distance : Infinity;
}
