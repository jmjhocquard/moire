// Runs in the page. Draws one sheet of small pictures with their names.
window.drawSheet = ({ cells, columns, width = 240, height = 180, detail = 2 }) => {
  const {
    compose,
    STUDIES,
    normalize,
    chooseForm,
    choosePattern,
    createRenderer,
    centered,
    buildScene,
    evaluate,
  } = window.engine;
  window.renderer ??= (() => {
    const canvas = document.createElement('canvas');
    return { canvas, draw: createRenderer(canvas, false) };
  })();
  const { canvas, draw } = window.renderer;
  const first = STUDIES[0].composition;
  document.querySelector('#sheet')?.remove();
  const sheet = document.createElement('canvas');
  sheet.id = 'sheet';
  const rows = Math.ceil(cells.length / columns);
  sheet.width = columns * (width + 8) + 8;
  sheet.height = rows * (height + 24) + 8;
  const context = sheet.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, sheet.width, sheet.height);
  context.fillStyle = '#000';
  context.font = '12px sans-serif';
  cells.forEach(({ name, study, pattern, second, form, set = {}, seed, at = 0 }, i) => {
    const plain = {
      ...first,
      ground: '#f4efe4',
      form: { ...first.form, kind: 'flat', x: 0, y: 0 },
      a: { ...first.a, pitch: 22, angle: 0, weight: 50, inks: ['#111111'] },
      b: { ...first.b, pitch: 104, inks: ['#111111'] },
    };
    let made = study ? STUDIES.find(({ id }) => id === study).composition : plain;
    if (seed) made = compose(seed);
    if (pattern) made = choosePattern(made, 'a', pattern);
    if (second) made = choosePattern({ ...made, b: { ...made.b, on: true } }, 'b', second);
    if (form) made = chooseForm(made, form);
    const merged = { ...made, ...set };
    for (const key of ['form', 'a', 'b', 'c', 'finish'])
      merged[key] = { ...made[key], ...set[key] };
    canvas.width = width * detail;
    canvas.height = height * detail;
    const whole = normalize(merged, first);
    draw.draw(buildScene(evaluate(whole, at), whole), centered(canvas.width, canvas.height, 4));
    const x = 8 + (i % columns) * (width + 8);
    const y = 20 + Math.floor(i / columns) * (height + 24);
    context.drawImage(canvas, x, y, width, height);
    context.fillText(name, x, y - 5);
  });
  document.body.style.margin = 0;
  document.body.append(sheet);
  return { width: sheet.width, height: sheet.height };
};
