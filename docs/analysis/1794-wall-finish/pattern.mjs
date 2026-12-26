// #1794: how far does a 60 cm pattern move under a fixed point of the wall?
const P = 60, len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), unit = (a, b) => [(b[0] - a[0]) / len(a, b), (b[1] - a[1]) / len(a, b)];
const anchors = { // coordinate along the face, cm
  'от начала плана': (w, p) => { const u = unit(w.a, w.b); return p[0] * u[0] + p[1] * u[1]; },
  'от начала отрезка': (w, p) => { const u = unit(w.a, w.b); return (p[0] - w.a[0]) * u[0] + (p[1] - w.a[1]) * u[1]; },
};
const shift = (f, before, after, p, q = p) => { const d = Math.abs(f(after, q) - f(before, p)) % P; return +Math.min(d, P - d).toFixed(1); };
const w = { a: [1000, 800], b: [1400, 800] }, mid = [1250, 800];
const turned = { a: w.a, b: [1400, 850] }, u = unit(turned.a, turned.b), onTurned = [1000 + u[0] * 250, 800 + u[1] * 250];
for (const [name, after, q] of [['разделён в 130 см, правая часть', { a: [1130, 800], b: w.b }], ['удлинён с конца на 35 см', { a: w.a, b: [1435, 800] }],
  ['удлинён с начала на 35 см', { a: [965, 800], b: w.b }], ['сдвинут поперёк на 35 см', { a: [1000, 835], b: [1400, 835] }, [1250, 835]],
  ['сдвинут вдоль на 35 см', { a: [1035, 800], b: [1435, 800] }, [1285, 800]], ['повёрнут вокруг угла (угол сдвинут на 50 см)', turned, onTurned]])
  console.log(name + ':', Object.entries(anchors).map(([k, f]) => `${k} ${shift(f, w, after, mid, q)} см`).join(', '));
