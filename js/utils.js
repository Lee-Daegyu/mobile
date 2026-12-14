////////////////////////////////////////
// defer 없는 공통 유틸
////////////////////////////////////////

/**
 * 연속 호출 시 마지막 호출만 실행 (검색 입력, 리사이즈 등에 사용)
 * @param {Function} func - 실행할 함수
 * @param {number} delay - 대기 시간 (ms)
 * @returns {Function}
 * @example
 * window.addEventListener('resize', debounce(() => { console.log('리사이즈 끝') }, 300));
 * @example
 * window.addEventListener('resize', debounce(myFunction,100));
 */
function debounce(func, delay) {
	let timer;
	return function(...args) {
		clearTimeout(timer);
		timer = setTimeout(() => {
			func.apply(this, args);
		}, delay);
	}
}
/**
 * 연속 호출 시 일정 간격으로만 실행 (스크롤 이벤트 등에 사용)
 * @param {Function} func - 실행할 함수
 * @param {number} delay - 간격 시간 (ms)
 * @param {boolean} [trailing=true] - true: 마지막 호출도 실행 / false: 첫 호출만 실행
 * @returns {Function}
 * @example
 * window.addEventListener('scroll', throttle(() => { console.log('스크롤 중') }, 200));
 */
function throttle(func, delay, trailing = true) {
  let isThrottled = false;
  let trailingTimer;
  return function(...args) {
    if (trailing) {
      clearTimeout(trailingTimer);
      trailingTimer = setTimeout(() => {
        func.apply(this, args);
      }, delay);
    }
    if (isThrottled) return;
    func.apply(this, args);
    isThrottled = true;
    setTimeout(() => {
      isThrottled = false;
    }, delay);
  }
}

/**
 * 쿠키 저장 (만료일 자정 기준)
 * @param {string} name - 쿠키 이름
 * @param {string} value - 쿠키 값
 * @param {number} days - 유지 일수
 * @example setCookie('popup_01', 'done', 1);  // 오늘 하루 닫기
 */
function setCookie(name, value, days) {
	const date = new Date();
	date.setDate(date.getDate() + days);
	date.setHours(0, 0, 0, 0);
	document.cookie = name + '=' + encodeURIComponent(value) + '; path=/; expires=' + date.toUTCString();
}

/**
 * 쿠키 값 가져오기
 * @param {string} name - 쿠키 이름
 * @returns {string|null} 쿠키 값 (없으면 null)
 * @example
 * if (getCookie('popup_01') === 'done') { /* 팝업 숨김 *\/ }
 */
function getCookie(name) {
	const nameEQ = name + '=';
	const ca = document.cookie.split(';');
	for (let i = 0; i < ca.length; i++) {
		const c = ca[i].trim();
		if (c.indexOf(nameEQ) === 0) return decodeURIComponent(c.substring(nameEQ.length));
	}
	return null;
}

/** 쿠키 삭제 @param {string} name - 쿠키 이름 */
function removeCookie(name) {
	document.cookie = name + '=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC';
}

function focusTrap(trap) {
  const selectors = 'a, button, [tabindex="0"], input, textarea, select';

  trap.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;

    const focusables = [...trap.querySelectorAll(selectors)].filter(el => el.tabIndex !== -1 && !el.disabled);

    if (!focusables.length) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    if (event.shiftKey && (document.activeElement === first || document.activeElement === trap)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

}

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
     * @version 0.5.1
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
      this._listen(this.scrollEl, 'dragstart', (event) => event.preventDefault());
      this._listen(this.scrollEl, 'click', (event) => this._onClickCapture(event), true);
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

const Tabs = (() => {
  'use strict';

  const ID_PREFIX = 'tabs';
  const ACTIVE_CLASS = 'active';
  const URL_PARAM = 'tabs';

  const instances = new WeakMap();
  let autoPrefixId = 0;

  const isElement = (value) => Boolean(value) && value.nodeType === 1;

  const resolveTargets = (target) => {
    let candidates = [];

    if (typeof target === 'string') {
      try {
        candidates = Array.from(document.querySelectorAll(target));
      } catch (error) {
        return [];
      }
    } else if (isElement(target)) {
      candidates = [target];
    } else if (target && typeof target.length === 'number') {
      candidates = Array.from(target);
    }

    return Array.from(new Set(candidates.filter(isElement)));
  };

  const getKey = (element) => element.getAttribute('data-tab-key').trim();

  const isDisabled = (button) => button.disabled || button.getAttribute('aria-disabled') === 'true';

  const groupByKey = (elements) => {
    const groups = new Map();

    elements.forEach((element) => {
      const key = getKey(element);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(element);
    });

    return groups;
  };

  const toIdPart = (value) => String(value).trim().replace(/\s+/g, '-');

  const createPrefix = (element) => {
    const raw = element.getAttribute('data-tabs').trim();
    if (raw) return toIdPart(raw);

    autoPrefixId += 1;
    return `${ID_PREFIX}-${autoPrefixId}`;
  };

  class Tabs {
    /**
     * @version 1.0.0
     * @param {string|Element|NodeList|Array<Element>} target - 탭 루트
     * 
     * @example
     * - 기본 사용법
     * ```html
     *  <div data-tabs>
     *   <ul role="tablist">
     *     <li>
     *       <button type="button" data-tab-key="1" class="active">btn1</button>
     *     </li>
     *     <li>
     *       <button type="button" data-tab-key="2">btn2</button>
     *     </li>
     *   </ul>
     *   <div data-tab-key="1" class="active">panel1</div>
     *   <div data-tab-key="2" hidden>panel2</div>
     *  </div>
     * ```
     * - 이벤트 예시
     * ```js
     * const tabs = new Tabs('[data-tabs="notice"]');
     * tabs.on('change', (instance, btn, panel) => {
     *   console.log(instance, btn, panel);
     * });
     * ```
     * - URL로 초기 탭 설정
     *
     *  `...sub01_01.do?tabs=my-tab-1`
     * 
     * 스크롤 필요시: `sub01_01.do?tabs=my-tab-1#my-contents`
     * 
     * - 비활성 탭: 버튼에 disabled 또는 aria-disabled="true" (선택·포커스 이동 불가, 패널은 숨김)
     * 
     * - 세로 탭: [role="tablist"]에 aria-orientation="vertical" 추가
     * ```html
     * <div role="tablist" aria-orientation="vertical"></div>
     * ```
     * 
     * - 방향키로 포커스만 이동시 data-tabs-manual 속성 추가
     * ```html
     * <div data-tabs data-tabs-manual>
     * ```
     * 
     */
    constructor(target) {
      const targets = resolveTargets(target);

      if (!targets.length) {
        return new TabsCollection();
      }

      if (targets.length > 1) {
        const collection = new TabsCollection();

        targets.forEach((element) => {
          const instance = new Tabs(element);
          if (instance instanceof Tabs) collection.push(instance);
        });

        return collection;
      }

      const element = targets[0];
      const existing = instances.get(element);
      if (existing) return existing;

      if (!element.hasAttribute('data-tabs')) {
        console.warn('[Tabs] 요소에 data-tabs 속성 필요', element);
        return new TabsCollection();
      }

      this.el = element;
      this._listeners = [];
      this._changeHandlers = [];
      this._attrRecords = new Map();
      this._classRecords = new Map();
      this._destroyed = false;
      this._prefix = createPrefix(element);
      this._resetState();

      if (!this._build()) {
        return new TabsCollection();
      }

      instances.set(this.el, this);
    }

    /**
     * @callback TabsHandler
     * @param {Tabs} tabs - 인스턴스
     * @param {Element} btn - 활성 탭 버튼
     * @param {Element} panel - 활성 탭 패널
     */

    /**
     * scope 안의 [data-tabs]들을 실행(scope 자신 포함)
     * @param {Document|Element} [scope=document]
     * @returns {Tabs|TabsCollection}
     */
    static init(scope = document) {
      const roots = Array.from(scope.querySelectorAll('[data-tabs]'));
      if (scope.matches?.('[data-tabs]')) roots.unshift(scope);

      return new Tabs(roots);
    }

    _resetState() {
      this.listEl = null;
      this.btns = [];
      this.panels = [];
      this.activeBtn = null;
      this.activePanel = null;
      this.activeIndex = -1;
      this._keys = [];
      this._focusIndex = -1;
    }

    _build(previous) {
      if (!this._collect()) return false;

      this._applyA11y();
      this._activate(previous ? this._getPreviousIndex(previous) : this._getInitialIndex(), false);
      this._bindEvents();
      return true;
    }

    _collect() {
      this.listEl = this._queryOwned('[role="tablist"]')[0] || null;

      if (!this.listEl) {
        console.warn('[Tabs] role="tablist" 요소가 없음', this.el);
        return false;
      }

      const buttons = groupByKey(
        this._queryOwned('[data-tab-key]', this.listEl).filter((element) => element.matches('button, a'))
      );
      const panels = groupByKey(
        this._queryOwned('[data-tab-key]').filter((element) => !this.listEl.contains(element))
      );

      new Set([...buttons.keys(), ...panels.keys()]).forEach((key) => {
        const buttonGroup = buttons.get(key) || [];
        const panelGroup = panels.get(key) || [];

        if (key && buttonGroup.length === 1 && panelGroup.length === 1) {
          this.btns.push(buttonGroup[0]);
          this.panels.push(panelGroup[0]);
          this._keys.push(key);
          return;
        }

        const reason = key
          ? `버튼 ${buttonGroup.length}개, 패널 ${panelGroup.length}개 (각각 1개여야 함)`
          : '값이 비어 있음';
        console.warn(`[Tabs] data-tab-key="${key}" 탭을 제외함: ${reason}`, ...buttonGroup, ...panelGroup);
      });

      if (!this.btns.some((button) => !isDisabled(button))) {
        console.warn('[Tabs] 활성화할 수 있는 탭이 없음', this.el);
        return false;
      }

      return true;
    }

    _queryOwned(selector, scope = this.el) {
      return Array.from(scope.querySelectorAll(selector))
        .filter((element) => this._isOwned(element));
    }

    _isOwned(element) {
      return element.closest('[data-tabs]') === this.el;
    }

    _applyA11y() {
      this.btns.forEach((button, index) => {
        const panel = this.panels[index];
        const idPart = toIdPart(this._keys[index]);

        if (!button.id) {
          this._setAttribute(button, 'id', this._uniqueId(`${this._prefix}-tab-${idPart}`));
        }
        if (!panel.id) {
          this._setAttribute(panel, 'id', this._uniqueId(`${this._prefix}-tabpanel-${idPart}`));
        }

        this._setAttribute(button, 'role', 'tab');
        this._setAttribute(button, 'aria-controls', panel.id);
        this._setAttribute(panel, 'role', 'tabpanel');
        this._setAttribute(panel, 'aria-labelledby', button.id);

        if (button.tagName === 'BUTTON' && !button.hasAttribute('type')) {
          this._setAttribute(button, 'type', 'button');
        }

        const listItem = button.parentElement;
        if (listItem && listItem.tagName === 'LI' && listItem.parentElement === this.listEl) {
          this._setAttribute(listItem, 'role', 'none');
        }
      });
    }

    _uniqueId(base) {
      let id = base;
      let suffix = 2;

      while (document.getElementById(id)) {
        id = `${base}-${suffix}`;
        suffix += 1;
      }

      return id;
    }

    _getInitialIndex() {
      const id = new URLSearchParams(location.search).get(URL_PARAM);

      const candidates = [
        this._indexById(id),
        this.btns.findIndex((button) => button.classList.contains(ACTIVE_CLASS)),
        this.panels.findIndex((panel) => panel.classList.contains(ACTIVE_CLASS)),
        this.btns.findIndex((button) => !isDisabled(button)),
      ];

      return candidates.find((index) => this._isValidIndex(index));
    }

    _getPreviousIndex({ btn, key, index }) {
      const candidates = [
        this.btns.indexOf(btn),
        this._keys.indexOf(key),
        Math.min(index, this.btns.length - 1),
      ];

      const matched = candidates.find((candidate) => this._isValidIndex(candidate));
      return matched === undefined ? this._getInitialIndex() : matched;
    }

    _bindEvents() {
      this.btns.forEach((button, index) => {
        this._listen(button, 'click', (event) => {
          if (button.tagName === 'A') event.preventDefault();
          this._activate(index, true);
        });

        this._listen(button, 'keydown', (event) => {
          this._onKeydown(event, index);
        });
      });

      this._listen(this.listEl, 'focusout', (event) => {
        if (this.listEl.contains(event.relatedTarget)) return;

        this._focusIndex = this.activeIndex;
        this._updateTabIndexes();
      });
    }

    _onKeydown(event, index) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;

      const button = this.btns[index];
      const vertical = this.listEl.getAttribute('aria-orientation') === 'vertical';
      let targetIndex;

      if (event.key === 'ArrowLeft' || (vertical && event.key === 'ArrowUp')) {
        targetIndex = this._getOffsetIndex(index, -1);
      } else if (event.key === 'ArrowRight' || (vertical && event.key === 'ArrowDown')) {
        targetIndex = this._getOffsetIndex(index, 1);
      } else if (event.key === 'Home') {
        targetIndex = this._getOffsetIndex(-1, 1);
      } else if (event.key === 'End') {
        targetIndex = this._getOffsetIndex(this.btns.length, -1);
      } else if (event.key === ' ' && button.tagName === 'A') {
        event.preventDefault();
        button.click();
        return;
      } else {
        return;
      }

      event.preventDefault();
      this._focusIndex = targetIndex;
      this._updateTabIndexes();

      this.btns[targetIndex].focus();
      if (!this.el.hasAttribute('data-tabs-manual')) this._activate(targetIndex, true);
    }

    _activate(index, emit) {
      if (!this._isValidIndex(index)) return;

      const changed = this.activeIndex !== index;

      this.activeIndex = index;
      this.activeBtn = this.btns[index];
      this.activePanel = this.panels[index];
      this._focusIndex = index;

      this.btns.forEach((button, itemIndex) => {
        const panel = this.panels[itemIndex];
        const active = itemIndex === index;

        this._setAttribute(button, 'aria-selected', String(active));
        this._toggleActive(button, active);
        this._toggleHidden(panel, !active);
        this._toggleActive(panel, active);
      });

      this._updateTabIndexes();

      if (changed && emit) {
        this._changeHandlers.forEach((handler) => this._run(handler));
      }
    }

    _run(handler) {
      handler.call(this, this, this.activeBtn, this.activePanel);
    }

    _updateTabIndexes() {
      this.btns.forEach((button, index) => {
        this._setAttribute(button, 'tabindex', index === this._focusIndex ? '0' : '-1');
      });
    }

    _isValidIndex(index) {
      return Number.isInteger(index)
        && index >= 0
        && index < this.btns.length
        && !isDisabled(this.btns[index]);
    }

    _getOffsetIndex(fromIndex, offset) {
      const length = this.btns.length;
      let index = fromIndex;

      for (let count = 0; count < length; count += 1) {
        index = (index + offset + length) % length;
        if (!isDisabled(this.btns[index])) return index;
      }

      return fromIndex;
    }

    _indexById(id) {
      const index = this.btns.findIndex((button) => button.id === id);
      return index >= 0 ? index : this.panels.findIndex((panel) => panel.id === id);
    }

    _resolveIndex(target) {
      if (typeof target === 'number') return target;

      if (isElement(target)) {
        const index = this.btns.indexOf(target);
        return index >= 0 ? index : this.panels.indexOf(target);
      }

      if (typeof target === 'string' && target) {
        const index = this._keys.indexOf(target);
        return index >= 0 ? index : this._indexById(target);
      }

      return -1;
    }

    _listen(element, eventName, handler) {
      element.addEventListener(eventName, handler);
      this._listeners.push(() => element.removeEventListener(eventName, handler));
    }

    _removeListeners() {
      this._listeners.forEach((remove) => remove());
      this._listeners = [];
    }

    _record(records, element, key, value) {
      if (!records.has(element)) records.set(element, new Map());

      const saved = records.get(element);
      if (!saved.has(key)) saved.set(key, value);
    }

    _setAttribute(element, name, value) {
      this._record(this._attrRecords, element, name, element.getAttribute(name));
      element.setAttribute(name, value);
    }

    _toggleActive(element, force) {
      if (!this._classRecords.has(element)) {
        this._classRecords.set(element, element.classList.contains(ACTIVE_CLASS));
      }
      element.classList.toggle(ACTIVE_CLASS, force);
    }

    _toggleHidden(element, force) {
      this._record(this._attrRecords, element, 'hidden', element.getAttribute('hidden'));
      element.hidden = force;
    }

    _restoreAll() {
      this._attrRecords.forEach((attributes, element) => {
        attributes.forEach((value, name) => {
          if (value === null) element.removeAttribute(name);
          else element.setAttribute(name, value);
        });
      });

      this._classRecords.forEach((had, element) => {
        element.classList.toggle(ACTIVE_CLASS, had);
      });

      this._attrRecords.clear();
      this._classRecords.clear();
    }

    /**
     * @param {string|number|Element} target - **해당 탭으로 이동**
     * - `String`: data-tab-key 값 | 버튼이나 패널 id
     * - `Number`: 인덱스
     * - `Element`: 버튼이나 패널 요소
     */
    to(target) {
      if (this._destroyed) return this;

      this._activate(this._resolveIndex(target), true);
      return this;
    }

    /**
     * 이벤트 등록
     * - init: 이벤트 등록시 한번 호출
     * - change: 탭 변경 시 호출
     * @param {'init'|'change'} name - 이벤트 이름
     * @param {TabsHandler} handler - 실행할 함수
     */
    on(name, handler) {
      if (this._destroyed) return this;

      if (name === 'init') this._run(handler);
      else if (name === 'change') this._changeHandlers.push(handler);
      else console.warn(`[Tabs] 지원하지 않는 이벤트: ${name}`);

      return this;
    }

    /** 탭 상태 업데이트 (마크업 변경 시 호출) */
    update() {
      if (this._destroyed) return this;

      const previous = { btn: this.activeBtn, key: this._keys[this.activeIndex], index: this.activeIndex };

      this._removeListeners();
      this._restoreAll();
      this._resetState();
      this._build(previous);
      return this;
    }

    /** 이벤트를 해제하고, 속성과 클래스를 초기 상태로 되돌림 */
    destroy() {
      if (this._destroyed) return this;

      this._removeListeners();
      this._restoreAll();
      this._changeHandlers = [];

      instances.delete(this.el);
      this._destroyed = true;

      return this;
    }
  }

  class TabsCollection extends Array {
    to(target) {
      this.forEach((instance) => instance.to(target));
      return this;
    }

    on(name, handler) {
      this.forEach((instance) => instance.on(name, handler));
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => Tabs.init(), { once: true });
  } else {
    Tabs.init();
  }

  return Tabs;
})();

class SwiperCustom {

  // 기능 옵션 기본값
  static defaults = {
    autoBtn:        null,
    timer:          false,
    edgeClass:      false,
    slideFocus:     true,
    bulletsAria:    true,
  };
  static config = {
    timerVar:       'auto-progress',
  };

  /**
   * @version 2.4.4
   * @param {Swiper} swiper - Swiper 인스턴스
   * @param {SwiperCustomOption} [option] - 옵션
   *
   * @example
   * new SwiperCustom(mySwiper, {
   *   autoBtn: null,
   *   timer: false,
   *   timerVar: 'auto-progress',
   *   edgeClass: false,
   *   slideFocus: true,
   *   bulletsAria: true,
   * });
   */
  constructor(swiper, option = {}) {
    if (Array.isArray(swiper)) {
      swiper.forEach(sw => new SwiperCustom(sw, option));
      return;
    }

    if (!swiper || !swiper.el) {
      const target = swiper?.originalParams?.el || swiper?.params?.el || swiper;
      console.warn(`SwiperCustom: 유효한 Swiper가 아닙니다. (${target})`);
      return;
    }

    this.swiper = swiper;
    this.autoBtnEls = null;
    this.timerEls = null;
    this._listeners = [];
    this._wasRunning = null;

    this.option = { ...SwiperCustom.defaults, ...SwiperCustom.config, ...option };

    this.setup();

    this.swiper.on('beforeDestroy', () => {
      this._listeners.forEach(fn => fn());
      this._listeners = [];
      this.autoBtnEls = null;
      this.timerEls = null;
    });
  }


  // ─── 내부 유틸리티 ──────────────────────────────────────

  setup() {
    for (const key in SwiperCustom.defaults) {
      if (!this.option[key]) continue;
      const method = `init${key[0].toUpperCase()}${key.slice(1)}`;
      if (typeof this[method] === 'function') this[method]();
    }

    this.on('autoplayStart', () => {
      if (this.swiper.isLocked) {
        this.swiper.autoplay?.stop();
        return;
      }
      this.updateAutoState();
    });
    this.on('autoplayStop', () => {
      this.resetTimerVar();
      this.updateAutoState();
    });
    this.on('lock', () => {
      this.stopForLock();
    });
    this.on('unlock', () => {
      this.updateLockClass();
      if (this._wasRunning) {
        this.swiper.autoplay?.start();
      }
    });
    this.on('breakpoint', () => {
      if (!this.swiper.isLocked && this.swiper.params.autoplay?.enabled) {
        this.swiper.autoplay?.start();
      } else {
        this.swiper.autoplay?.stop();
      }
    });
    
    if (this.swiper.isLocked) {
      this.stopForLock();
    } else {
      this.updateAutoState();
    }
  }

  /**
   * CSS 선택자 또는 DOM 요소를 받아 배열로 반환
   * swiper.el → 상위 3단계 → document 순서로 탐색
   */
  getEl(target) {
    const list = Array.isArray(target) ? target : [target];
    return list.map(t => {
      if (t instanceof Element) return t;
      if (typeof t !== 'string') return null;

      let el = this.swiper.el;
      for (let i = 0; i < 3; i++) {
        const found = el?.querySelector(t);
        if (found) return found;
        el = el?.parentElement;
      }
      return document.querySelector(t);
    }).filter(Boolean);
  }

  /** swiper 이벤트 등록 + destroy 시 자동 해제 */
  on(event, handler) {
    this.swiper.on(event, handler);
    this._listeners.push(() => this.swiper.off(event, handler));
  }

  /** 외부 DOM 이벤트 등록 + destroy 시 자동 해제 */
  listen(target, event, handler, options) {
    target.addEventListener(event, handler, options);
    this._listeners.push(() => target.removeEventListener(event, handler, options));
  }

  /** 자동재생 버튼·타이머 상태 UI 동기화, wrapperEl에 aria-live 세팅 보완 */
  updateAutoState() {
    const running = !!this.swiper.autoplay?.running;
    this.autoBtnEls?.forEach(btn => {
      btn.setAttribute('aria-pressed', running);
      btn.classList.toggle('paused', !running);
    });
    this.swiper.wrapperEl.setAttribute('aria-live', running ? 'off' : 'polite');
  }

  /** timer 초기화 */
  resetTimerVar() {
    this.timerEls?.forEach(el => el.style.setProperty('--' + this.option.timerVar, '0'));
  }

  /** lock 시 autoplay 정지 + 상태 저장 */
  stopForLock() {
    this._wasRunning = !!this.swiper.autoplay?.running;
    this.swiper.autoplay?.stop();
    this.resetTimerVar();
    this.updateAutoState();
    this.updateLockClass();
  }

  /** lock 상태에 따라 autoBtnEls에 lockClass 토글 */
  updateLockClass() {
    const lockClass = this.swiper.params?.navigation?.lockClass || 'swiper-button-lock';
    this.autoBtnEls?.forEach(btn => {
      btn.classList.toggle(lockClass, this.swiper.isLocked);
    });
  }


  // ─── 기능 초기화 (옵션별) ───────────────────────────────
  /**
   * @typedef {Object} SwiperCustomOption
   *
   * @property {string|Element|Array} [autoBtn=null]
   * 자동재생 버튼 지정 (aria-pressed 상태 전달)
   * - `null`: 자동재생 버튼 미적용 **(기본값)**
   * - `'선택자'`: CSS 선택자 문자열
   * - `DOM`: document.querySelector() 등으로 가져온 요소
   * - `['선택자', DOM, ...]`: 여러 개일 때 배열로 전달
   * 
   * **※`aria-label` 미설정 시 `aria-label="Autoplay"` 자동 부여**
   * 
   * @property {boolean|string|Element|Array} [timer=false]
   * 자동재생 진행도 CSS변수(`--timerVar`) 적용 대상 지정
   * - `false`: 미적용 **(기본값)**
   * - `true`: swiper.el + autoBtn에 적용
   * - `'선택자'`: CSS 선택자 문자열
   * - `DOM`: document.querySelector() 등으로 가져온 요소
   * - `['선택자', DOM, ...]`: 여러 개일 때 배열로 전달
   * 
   * @property {string} [timerVar='--auto-progress']
   * 자동재생 타이머 CSS변수 이름 지정
   * - **기본값**: `'auto-progress'`
   * - 예시: `'swiper-autoplay-timer'`
   *
   * @property {boolean|string|Element} [edgeClass=false]
   * Swiper 진행도에 따라 클래스 업데이트
   * - `false`: 미적용 **(기본값)**
   * - `true`: swiper.el에 적용
   * - `'선택자'`: CSS 선택자 문자열
   * - `DOM`: document.querySelector() 등으로 가져온 요소
   * 
   * **※`loop` 설정 시 is-begin/is-end는 미적용**
   * 
   * @property {boolean} [slideFocus=true]
   * - `true`: 보이는 슬라이드만 포커싱 **(기본값)**
   * - `false`: 모든 슬라이드 포커싱
   */

  initAutoBtn() {
    this.autoBtnEls = this.getEl(this.option.autoBtn);
    if (!this.autoBtnEls.length) {
      console.warn('SwiperCustom Warning: autoBtn 요소를 찾을 수 없습니다.', this.swiper.el);
      return;
    }

    this.autoBtnEls.forEach(btn => {
      if (!btn.hasAttribute('aria-label')) btn.setAttribute('aria-label', 'Autoplay');
      const wrapperId = this.swiper.wrapperEl.id;
      if (wrapperId) btn.setAttribute('aria-controls', wrapperId);
      this.listen(btn, 'click', () => {
        if (this.swiper.isLocked) return;
        this.swiper.autoplay?.running
          ? this.swiper.autoplay?.stop()
          : this.swiper.autoplay?.start();
      });
    });
  }

  initTimer() {
    this.timerEls = [];
    if (this.option.timer === true) {
      this.timerEls.push(this.swiper.el);
      if (this.autoBtnEls?.length) this.timerEls.push(...this.autoBtnEls);
    } else {
      this.timerEls.push(...this.getEl(this.option.timer));
      if (!this.timerEls.length) {
        console.warn('SwiperCustom Warning: timer 요소를 찾을 수 없습니다.', this.swiper.el);
      }
    }

    if (this.timerEls.length) {
      this.on('autoplayTimeLeft', (s, t, p) => {
        const value = (1 - p).toFixed(4);
        this.timerEls.forEach(el => el.style.setProperty('--' + this.option.timerVar, value));
      });
    }
  }

  initEdgeClass() {
    const sw = this.swiper;
    const target = this.option.edgeClass === true
      ? sw.el
      : this.getEl(this.option.edgeClass)[0];

    if (!target) return;

    const update = () => {
      if (!sw.params.loop) {
        target.classList.toggle('is-begin', sw.progress === 0);
        target.classList.toggle('is-end', sw.progress === 1);
      }
      target.classList.toggle('is-overflow', !sw.isLocked);
    };

    update();
    this.on('progress', update);
  }

  initSlideFocus() {
    const sw = this.swiper;
    const visibleClass = sw.params.slideVisibleClass || 'swiper-slide-visible';
    sw.params.watchSlidesProgress = true;
    if (sw.size > 0) sw.update();

    const focusableSelector = 'a, button, input, select, textarea, [tabindex], iframe, video, audio';

    const update = () => {
      if (!sw.slides?.length) return;
      if (sw.size > 0) sw.update();
      sw.slides.forEach(slide => {
        const hidden = !slide.classList.contains(visibleClass);
        slide.setAttribute('aria-hidden', String(hidden));
        if (hidden) {
          slide.setAttribute('tabindex', '-1');
          slide.querySelectorAll(focusableSelector).forEach(el => el.setAttribute('tabindex', '-1'));
        } else {
          slide.removeAttribute('tabindex');
          slide.querySelectorAll(focusableSelector).forEach(el => el.removeAttribute('tabindex'));
        }
      });
    };

    update();
    this.on('slideChangeTransitionStart', update);
    this.on('observerUpdate', update);
    this.on('resize', update);
    this.listen(window, 'load', update);
  }

  initBulletsAria() {
    if (!this.swiper.pagination?.bullets?.length) return;
    const activeClass = this.swiper.pagination.bulletActiveClass || 'swiper-pagination-bullet-active';
    const update = () => {
      const bullets = this.swiper.pagination.bullets;
      if (!bullets?.length) return;
      bullets.forEach(bullet => bullet.removeAttribute('title'));
      const active = [...bullets].find(b => b.classList.contains(activeClass));
      active?.setAttribute('title', '선택됨');
    };
    update();
    this.on('slideChange', update);
  }
}