const Scroller = (() => {
  'use strict';

  const MOVE_RATIO = 0.875;
  const SCROLLABLE_OVERFLOW = ['auto', 'scroll'];
  const DRAG_IGNORE = 'input, textarea, select';
  const DIRECTIONS = ['auto', 'both'];

  const instances = new WeakMap();

  const AXES = {
    x: {
      pos: 'scrollLeft',
      scrollSize: 'scrollWidth',
      clientSize: 'clientWidth',
      overflow: 'overflowX',
      coord: 'clientX',
      key: 'left',
      size: 'width',
      border: 'clientLeft',
    },
    y: {
      pos: 'scrollTop',
      scrollSize: 'scrollHeight',
      clientSize: 'clientHeight',
      overflow: 'overflowY',
      coord: 'clientY',
      key: 'top',
      size: 'height',
      border: 'clientTop',
    },
  };

  class Scroller {
    static defaults = {
      scrollEl: null,
      prevEl: null,
      nextEl: null,
      initialEl: null,
      direction: 'auto',
      draggable: false,
      prefix: 'is-scroll',
      threshold: 5,
      edgeEpsilon: 1,
    };

    /**
     * @version 0.5.2
     * @param {string|Element|NodeList|Array<Element>} target - 인스턴스 루트
     * @param {ScrollerOptions} [options] - 옵션
     *
     * @example
     * new Scroller('.scroll-box', {
     *   scrollEl: '.scroll-list',
     *   prevEl: '.prev',
     *   nextEl: '.next',
     *   initialEl: '.active',
     * });
     */
    constructor(target, options = {}) {
      const targets = Scroller.resolveTargets(target);

      if (!targets.length) {
        return new ScrollerCollection();
      }

      if (targets.length > 1) {
        const collection = new ScrollerCollection();

        targets.forEach((element) => {
          const instance = new Scroller(element, options);
          if (instance instanceof Scroller) collection.push(instance);
        });

        return collection;
      }

      const element = targets[0];
      const existing = instances.get(element);
      if (existing) return existing;

      this.el = element;
      this.options = this._getOptions(options);
      this.scrollEl = this.options.scrollEl == null ? this.el : this._resolveEl(this.options.scrollEl);

      if (!this.scrollEl) {
        return new ScrollerCollection();
      }

      this.prevEl = this._resolveEl(this.options.prevEl);
      this.nextEl = this._resolveEl(this.options.nextEl);

      this._axes = [];
      this._listeners = [];
      this._resizeObserver = new ResizeObserver(() => this._measure());
      this._drag = null;
      this._preventClick = false;
      this._destroyed = false;

      this._onPointerMove = this._onPointerMove.bind(this);
      this._onPointerEnd = this._onPointerEnd.bind(this);

      this._bindEvents();
      this._observe();
      this._measure();

      const initialEl = this._resolveItem(this.options.initialEl);
      if (initialEl) this._center(initialEl, 'smooth');

      instances.set(this.el, this);
    }

  /**
   * @typedef {Object} ScrollerOptions
   *
   * @property {null|string|Element} [scrollEl=null]
   * 실제로 스크롤되는 요소. 선택자는 루트 안에서 찾음. 넘겼는데 찾지 못하면 인스턴스를 만들지 않음
   * - `'선택자'`: CSS 선택자 문자열
   * - `DOM`: document.querySelector() 등으로 가져온 요소
   * - `null`: 루트 자신이 스크롤 요소 **(기본값)**
   *
   * @property {null|string|Element} [prevEl=null]
   * 이전 버튼. 선택자는 루트 안에서 찾음
   * - `'선택자'`: CSS 선택자 문자열
   * - `DOM`: document.querySelector() 등으로 가져온 요소
   * - `null`: 미적용 **(기본값)**
   *
   * @property {null|string|Element} [nextEl=null]
   * 다음 버튼. 선택자는 루트 안에서 찾음
   * - `'선택자'`: CSS 선택자 문자열
   * - `DOM`: document.querySelector() 등으로 가져온 요소
   * - `null`: 미적용 **(기본값)**
   *
   * @property {null|string|Element} [initialEl=null]
   * 초기화 직후 가운데로 즉시 스크롤할 요소. scrollEl의 자손이면 깊이와 무관. 선택자는 scrollEl 안에서 찾음
   * - `'선택자'`: CSS 선택자 문자열 (예: `'.active'`)
   * - `DOM`: document.querySelector() 등으로 가져온 요소
   * - `null`: 미적용 **(기본값)**
   *
   * @property {'auto'|'both'} [direction='auto']
   * 상태 클래스, 드래그, 포커스·to() 이동에 쓰는 축
   * - `'auto'`: 넘친 축 하나. 두 축 모두 넘치면 x축 — {prefix}, {prefix}-start, {prefix}-end **(기본값)**
   * - `'both'`: 두 축 각각 — {prefix}-x, {prefix}-x-start, {prefix}-x-end, {prefix}-y, {prefix}-y-start, {prefix}-y-end
   * 이전·다음 버튼은 두 값 모두 x축 우선, x축이 넘치지 않으면 y축
   *
   * @property {boolean} [draggable=false]
   * 스크롤 드래그 이동 활성화. 터치환경은 네이티브 이용
   * - **기본값**: false
   *
   * @property {string} [prefix='is-scroll']
   * 상태 클래스 접두사 — 상태 클래스는 direction 참고, 드래그 중은 {prefix}-dragging
   *
   * @property {number} [threshold=5]
   * 드래그로 판정하는 이동 거리(px). 넘긴 뒤의 click은 차단
   * - **기본값**: 5
   *
   * @property {number} [edgeEpsilon=1]
   * 넘침·시작·끝 판정 오차(px)
   * - **기본값**: 1
   */

    static isElement(value) {
      return Boolean(value && value.nodeType === 1 && typeof value.querySelectorAll === 'function');
    }

    static resolveTargets(target) {
      let candidates = [];

      if (typeof target === 'string') {
        try {
          candidates = Array.from(document.querySelectorAll(target));
        } catch (error) {
          return [];
        }
      } else if (Scroller.isElement(target)) {
        candidates = [target];
      } else if (target && typeof target.length === 'number') {
        candidates = Array.from(target);
      }

      return Array.from(new Set(candidates.filter(Scroller.isElement)));
    }

    _getOptions(options) {
      const defaults = Scroller.defaults;
      const merged = { ...defaults, ...options };
      const prefix = typeof merged.prefix === 'string' ? merged.prefix.trim() : '';

      merged.prefix = prefix && !/\s/.test(prefix) ? prefix : defaults.prefix;

      if (!DIRECTIONS.includes(merged.direction)) merged.direction = defaults.direction;

      ['threshold', 'edgeEpsilon'].forEach((key) => {
        if (!(Number.isFinite(merged[key]) && merged[key] >= 0)) merged[key] = defaults[key];
      });

      return merged;
    }

    _resolveEl(value, scope = this.el) {
      if (Scroller.isElement(value)) return value;
      if (typeof value !== 'string') return null;

      try {
        return scope.querySelector(value);
      } catch (error) {
        return null;
      }
    }

    _resolveItem(value) {
      const element = this._resolveEl(value, this.scrollEl);
      return element !== this.scrollEl && this.scrollEl.contains(element) ? element : null;
    }

    _bindEvents() {
      this._listen(this.scrollEl, 'scroll', () => this._render(), { passive: true });
      this._listen(this.scrollEl, 'focusin', (event) => this._onFocusIn(event));

      if (this.prevEl) this._listen(this.prevEl, 'click', () => this._move(-1));
      if (this.nextEl) this._listen(this.nextEl, 'click', () => this._move(1));

      if (!this.options.draggable) return;

      this._listen(this.scrollEl, 'pointerdown', (event) => this._onPointerDown(event));
      this._listen(window, 'dragstart', (event) => { if (this._drag) event.preventDefault(); }, true);
      this._listen(window, 'click', (event) => this._onClickCapture(event), true);
    }

    _observe() {
      this._resizeObserver.disconnect();
      this._resizeObserver.observe(this.scrollEl);
      Array.from(this.scrollEl.children).forEach((child) => this._resizeObserver.observe(child));
    }

    _measure() {
      const style = getComputedStyle(this.scrollEl);
      const axes = ['x', 'y'].filter((key) => this._canScroll(style, key));

      this._axes = this.options.direction === 'both' ? axes : axes.slice(0, 1);
      this._render();
    }

    _canScroll(style, key) {
      const axis = AXES[key];
      if (!SCROLLABLE_OVERFLOW.includes(style[axis.overflow])) return false;

      return this.scrollEl[axis.scrollSize] - this.scrollEl[axis.clientSize] > this.options.edgeEpsilon;
    }

    _getEdges(key) {
      if (!this._axes.includes(key)) return null;

      const axis = AXES[key];
      const { edgeEpsilon } = this.options;
      const max = this.scrollEl[axis.scrollSize] - this.scrollEl[axis.clientSize];
      const pos = this.scrollEl[axis.pos];

      return { start: pos <= edgeEpsilon, end: pos >= max - edgeEpsilon };
    }

    _render() {
      const x = this._getEdges('x');
      const y = this._getEdges('y');
      const main = x || y;

      this._toggleClasses(x, y);
      this.prevEl?.toggleAttribute('disabled', !main || main.start);
      this.nextEl?.toggleAttribute('disabled', !main || main.end);
    }

    _toggleClasses(x, y) {
      const { prefix } = this.options;
      const states = this.options.direction === 'both'
        ? [[`${prefix}-x`, x], [`${prefix}-y`, y]]
        : [[prefix, x || y]];

      states.forEach(([name, edges]) => {
        this.el.classList.toggle(name, Boolean(edges));
        this.el.classList.toggle(`${name}-start`, Boolean(edges?.start));
        this.el.classList.toggle(`${name}-end`, Boolean(edges?.end));
      });
    }

    _move(sign) {
      const key = this._axes[0];
      if (!key) return;

      const axis = AXES[key];
      this.scrollEl.scrollBy({
        [axis.key]: sign * Math.floor(this.scrollEl[axis.clientSize] * MOVE_RATIO),
        behavior: 'smooth',
      });
    }

    _center(element, behavior) {
      if (!this._axes.length) return;

      const scrollRect = this.scrollEl.getBoundingClientRect();
      const targetRect = element.getBoundingClientRect();
      const options = { behavior };

      this._axes.forEach((key) => {
        const axis = AXES[key];
        const viewCenter = scrollRect[axis.key] + this.scrollEl[axis.border] + this.scrollEl[axis.clientSize] / 2;
        const targetCenter = targetRect[axis.key] + targetRect[axis.size] / 2;
        options[axis.key] = targetCenter - viewCenter;
      });

      this.scrollEl.scrollBy(options);
    }

    _onFocusIn(event) {
      const { target } = event;
      if (target === this.scrollEl || !target.matches(':focus-visible')) return;

      // 브라우저 기본 포커스 스크롤이 끝난 뒤에 맞춘다
      requestAnimationFrame(() => {
        if (!this._destroyed) this._center(target, 'smooth');
      });
    }

    _onPointerDown(event) {
      if (event.button !== 0 || event.pointerType !== 'mouse' || !this._axes.length) return;
      if (event.target.closest(DRAG_IGNORE)) return;

      this._drag = {
        pointerId: event.pointerId,
        origins: this._axes.map((key) => {
          const axis = AXES[key];
          return { axis, coord: event[axis.coord], pos: this.scrollEl[axis.pos] };
        }),
        snapType: '',
        active: false,
      };

      this._toggleWindowListeners(true);
    }

    _onPointerMove(event) {
      const drag = this._drag;
      if (!drag || event.pointerId !== drag.pointerId) return;

      // 창 밖에서 버튼을 떼 pointerup을 놓친 경우
      if (!(event.buttons & 1)) {
        this._endDrag();
        return;
      }

      const deltas = drag.origins.map(({ axis, coord }) => event[axis.coord] - coord);

      if (!drag.active) {
        if (deltas.every((delta) => Math.abs(delta) <= this.options.threshold)) return;
        this._startDrag(drag);
      }

      const position = { behavior: 'instant' };
      drag.origins.forEach(({ axis, pos }, index) => {
        position[axis.key] = pos - deltas[index];
      });
      this.scrollEl.scrollTo(position);
    }

    _onPointerEnd(event) {
      const drag = this._drag;
      if (!drag) return;
      if ('pointerId' in event && event.pointerId !== drag.pointerId) return;

      this._endDrag();
    }

    _startDrag(drag) {
      drag.active = true;
      drag.snapType = this.scrollEl.style.scrollSnapType;
      this._preventClick = true;

      this.el.classList.add(`${this.options.prefix}-dragging`);
      this.scrollEl.style.scrollSnapType = 'none';
      window.getSelection()?.removeAllRanges();
    }

    _endDrag() {
      const drag = this._drag;
      if (!drag) return;

      this._drag = null;
      this._toggleWindowListeners(false);

      if (!drag.active) return;

      this.el.classList.remove(`${this.options.prefix}-dragging`);
      this.scrollEl.style.scrollSnapType = drag.snapType;

      // click은 pointerup과 같은 태스크에서 발생하므로, 다음 태스크에서 해제
      setTimeout(() => {
        this._preventClick = false;
      });
    }

    _toggleWindowListeners(bind) {
      const method = bind ? 'addEventListener' : 'removeEventListener';

      window[method]('pointermove', this._onPointerMove);
      window[method]('pointerup', this._onPointerEnd);
      window[method]('pointercancel', this._onPointerEnd);
      window[method]('blur', this._onPointerEnd);
    }

    _onClickCapture(event) {
      if (!this._preventClick) return;

      event.preventDefault();
      event.stopPropagation();
    }

    _listen(element, eventName, handler, options) {
      element.addEventListener(eventName, handler, options);
      this._listeners.push(() => element.removeEventListener(eventName, handler, options));
    }

    /**
     * scrollEl 안 요소를 가운데로 스크롤. scrollEl의 자손이면 깊이와 무관
     * @param {string|Element} target - 선택자는 scrollEl 안에서 찾음
     */
    to(target) {
      if (this._destroyed) return this;

      const element = this._resolveItem(target);
      if (element) this._center(element, 'smooth');
      return this;
    }

    update() {
      if (this._destroyed) return this;

      this._observe();
      this._measure();
      return this;
    }

    destroy() {
      if (this._destroyed) return this;

      this._endDrag();
      this._listeners.forEach((remove) => remove());
      this._listeners = [];
      this._resizeObserver.disconnect();

      this._toggleClasses(null, null);
      this.prevEl?.removeAttribute('disabled');
      this.nextEl?.removeAttribute('disabled');

      instances.delete(this.el);
      this._destroyed = true;

      return this;
    }
  }

  class ScrollerCollection extends Array {
    to(target) {
      this.forEach((instance) => instance.to(target));
      return this;
    }
    update() {
      this.forEach((instance) => instance.update());
      return this;
    }
    destroy() {
      this.forEach((instance) => instance.destroy());
      return this;
    }
  }

  return Scroller;
})();