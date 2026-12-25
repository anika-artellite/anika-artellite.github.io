// Cycle-accurate model of the MiniMatrix array (output-stationary, N x N).
// Every register updates together on the clock edge, the same as always_ff.
(function (root) {
  "use strict";

  const MIN = -128, MAX = 127; // signed 8-bit operands

  const grid = (rows, cols, v) =>
    Array.from({ length: rows }, () => Array(cols).fill(v));

  // One cycle: read the wires, then clock the registers.
  // regs: a, av (value/valid leaving each PE to the right), b, bv (leaving down), acc
  function busesFrom(regs, inp, N) {
    const a = grid(N, N, 0), av = grid(N, N, 0), b = grid(N, N, 0), bv = grid(N, N, 0);
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        a[r][c]  = c === 0 ? inp.a[r]  : regs.a[r][c - 1];
        av[r][c] = c === 0 ? inp.av[r] : regs.av[r][c - 1];
        b[r][c]  = r === 0 ? inp.b[c]  : regs.b[r - 1][c];
        bv[r][c] = r === 0 ? inp.bv[c] : regs.bv[r - 1][c];
      }
    }
    return { a, av, b, bv };
  }

  // Skewed feed: row i of A and column j of B start i and j cycles late.
  function feed(A, B, N, t) {
    const inp = { a: Array(N).fill(0), av: Array(N).fill(0), b: Array(N).fill(0), bv: Array(N).fill(0) };
    if (t < 0) return inp;
    for (let i = 0; i < N; i++) {
      const k = t - i;
      if (k >= 0 && k < N) {
        inp.a[i] = A[i][k]; inp.av[i] = 1;
        inp.b[i] = B[k][i]; inp.bv[i] = 1;
      }
    }
    return inp;
  }

  // Runs the whole job. Step 0 is the clear cycle, steps 1..3N-2 feed, step 3N-1 is done.
  // Each entry is what you'd see on the wires during that cycle, before the next edge.
  function run(A, B) {
    const N = A.length;
    const last = 3 * N - 1;
    let regs = { a: grid(N, N, 0), av: grid(N, N, 0), b: grid(N, N, 0), bv: grid(N, N, 0), acc: grid(N, N, 0) };
    const steps = [];
    let macs = 0;
    for (let s = 0; s <= last; s++) {
      const clear = s === 0 ? 1 : 0;
      const bus = busesFrom(regs, feed(A, B, N, s - 1), N);
      const active = grid(N, N, 0);
      const next = { a: bus.a, av: bus.av, b: bus.b, bv: bus.bv, acc: grid(N, N, 0) };
      let busy = 0;
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const go = bus.av[r][c] && bus.bv[r][c] && !clear;
          active[r][c] = go ? 1 : 0;
          busy += active[r][c];
          next.acc[r][c] = clear ? 0 : go ? (regs.acc[r][c] + bus.a[r][c] * bus.b[r][c]) | 0 : regs.acc[r][c];
        }
      }
      steps.push({
        s, t: s - 1, clear,
        phase: s === 0 ? "clear" : s === last ? "done" : "feed",
        a: bus.a, av: bus.av, b: bus.b, bv: bus.bv, active, busy,
        acc: regs.acc, macs
      });
      macs += busy;
      regs = next;
    }
    return { N, last, steps, result: steps[last].acc };
  }

  // Plain software version, used to check the array's answer.
  function tripleLoop(A, B) {
    const N = A.length, C = grid(N, N, 0);
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++)
        for (let k = 0; k < N; k++) C[i][j] += A[i][k] * B[k][j];
    return C;
  }

  // Which column (for A) or row (for B) a value is at during feed time t.
  // Negative means it is still waiting outside the array, N or more means it has left.
  const hop = (lane, k, t) => t - lane - k;

  const api = { MIN, MAX, run, tripleLoop, hop };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MiniMatrix = api;
})(typeof self !== "undefined" ? self : this);
