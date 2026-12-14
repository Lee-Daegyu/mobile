const OPTIONS = {
  scrollEl: '.scroll-list',
  prevEl: '.prev',
  nextEl: '.next',
  draggable: true,
};

const tools = new Scroller('[data-scroller]', { ...OPTIONS, initialEl: '.active' });
const bothTool = new Scroller('#scroll-both', { ...OPTIONS, direction: 'both' });
const selfTool = new Scroller('#scroll-self', { draggable: true });

// 상태 줄
const STATUS_AXES = [
  { pos: 'scrollLeft', scrollSize: 'scrollWidth', clientSize: 'clientWidth' },
  { pos: 'scrollTop', scrollSize: 'scrollHeight', clientSize: 'clientHeight' },
];

document.querySelectorAll('.scroll-box').forEach((box) => {
  const list = box.querySelector('.scroll-list') || box;
  const status = document.createElement('p');
  const settled = STATUS_AXES.map((axis) => list[axis.pos]);
  const moves = STATUS_AXES.map(() => 0);

  status.className = 'scroll-status';
  box.after(status);

  const render = () => {
    const classes = Array.from(box.classList).filter((name) => name.startsWith('is-scroll'));
    const parts = [`class: ${classes.join(' ') || '-'}`];

    ['prev', 'next'].forEach((name) => {
      const button = box.querySelector(`.${name}`);
      if (button) parts.push(`${name}: ${button.disabled ? 'disabled' : 'on'}`);
    });

    STATUS_AXES.forEach((axis, index) => {
      const max = list[axis.scrollSize] - list[axis.clientSize];
      const move = moves[index];
      if (max > 0) parts.push(`${axis.pos}: ${Math.round(list[axis.pos])} / ${max} (마지막 이동 ${move > 0 ? '+' : ''}${move})`);
    });

    status.textContent = parts.join(' · ');
  };

  list.addEventListener('scroll', render, { passive: true });
  list.addEventListener('scrollend', () => {
    STATUS_AXES.forEach((axis, index) => {
      moves[index] = Math.round(list[axis.pos] - settled[index]);
      settled[index] = list[axis.pos];
    });
    render();
  });
  new MutationObserver(render).observe(box, {
    attributes: true,
    attributeFilter: ['class', 'disabled'],
    subtree: true,
  });
  new ResizeObserver(render).observe(list);
  render();
});

// to() 테스트
const toTool = new Scroller('#scroll-to', OPTIONS);

document.querySelectorAll('[data-to]').forEach((button) => {
  button.addEventListener('click', () => toTool.to(button.dataset.to));
});

// update() / destroy() 테스트
const manualBox = document.querySelector('#scroll-manual');
const manualList = manualBox.querySelector('.scroll-list');
let manualTool = new Scroller(manualBox, OPTIONS);

manualBox.closest('.scroll-case').querySelector('.scroll-controls').addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;

  const action = button.dataset.action;
  if (action === 'add') {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = '#';
    link.textContent = `항목 ${manualList.children.length + 1}`;
    item.append(link);
    manualList.append(item);
  }
  if (action === 'remove' && manualList.lastElementChild) manualList.lastElementChild.remove();
  if (action === 'grow') manualList.classList.toggle('is-large');
  if (action === 'update') manualTool.update();
  if (action === 'destroy') manualTool.destroy();
  if (action === 'create') {
    const instance = new Scroller(manualBox, OPTIONS);
    console.log('기존 인스턴스 반환:', instance === manualTool, instance);
    manualTool = instance;
  }
});
