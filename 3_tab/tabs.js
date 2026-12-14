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
