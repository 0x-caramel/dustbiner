/* Dustbiner - keyed virtual list: renders only the visible rows; when the data changes
   the rows that stay slide to their new position. */
(function () {
  'use strict';
  class VList {
    constructor(scroller, inner, rowH, render) {
      this.s = scroller; this.inner = inner; this.h = rowH; this.render = render;
      this.items = []; this.live = new Map(); this.free = [];
      scroller.addEventListener('scroll', () => this.update(false), { passive: true });
      new ResizeObserver(() => this.update(false)).observe(scroller);
    }
    setItems(items, animate) {
      this.items = items;
      this.inner.style.height = items.length * this.h + 'px';
      if (animate) {
        this.inner.classList.add('moving');
        clearTimeout(this.mt);
        this.mt = setTimeout(() => this.inner.classList.remove('moving'), 500);
      }
      this.update(true);
    }
    update(force) {
      const top = this.s.scrollTop, H = this.s.clientHeight || 600;
      const first = Math.max(0, Math.floor(top / this.h) - 4);
      const last = Math.min(this.items.length, Math.ceil((top + H) / this.h) + 4);
      const keep = new Set();
      for (let i = first; i < last; i++) {
        const it = this.items[i];
        keep.add(it.key);
        let el = this.live.get(it.key);
        const fresh = !el;
        if (fresh) {
          el = this.free.pop() || this.make();
          this.live.set(it.key, el);
          el.style.transition = 'none';
          el.classList.remove('vanish', 'err');
        }
        if (fresh || force || el._idx !== i) this.render(it, i, el);
        el._idx = i;
        el._item = it;
        el.style.transform = 'translateY(' + i * this.h + 'px)';
        if (fresh) { void el.offsetWidth; el.style.transition = ''; }
      }
      for (const [key, el] of this.live) {
        if (!keep.has(key)) { this.live.delete(key); el.style.transform = 'translateY(-9999px)'; el._item = null; this.free.push(el); }
      }
    }
    make() {
      const el = document.createElement('div');
      el.className = 'row';
      this.inner.appendChild(el);
      return el;
    }
    elFor(key) { return this.live.get(key) || null; }
    refresh() { for (const el of this.live.values()) if (el._item) this.render(el._item, el._idx, el); }
    scrollToKey(key) {
      const i = this.items.findIndex((x) => x.key === key);
      if (i < 0) return false;
      const top = i * this.h, H = this.s.clientHeight;
      if (top < this.s.scrollTop || top + this.h > this.s.scrollTop + H) this.s.scrollTo({ top: Math.max(0, top - H / 2 + this.h / 2), behavior: 'smooth' });
      return true;
    }
  }
  window.VList = VList;
})();
