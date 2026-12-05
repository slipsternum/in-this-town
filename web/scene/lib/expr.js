// Expression -> face parameters, in units of head radius (from the look study's first round).
// brow: [innerUp, dy] per side; mouth: { w, c (smile+), open, a (smirk), dx }; eye: open scale per side
export const EXPR = {
  neutral: { brow: { P: [0, 0], N: [0, 0] }, eye: { P: 1, N: 1 }, mouth: { w: 0.34, c: 0, open: 0, a: 0 }, body: [0, 0, 0] },
  happy: { brow: { P: [0.12, 0.07], N: [0.12, 0.07] }, eye: { P: 'arc', N: 'arc' }, mouth: { w: 0.56, c: 0.75, open: 0.38, a: 0 }, body: [-0.1, 0, 0], lean: -0.03 },
  angry: { brow: { P: [-0.6, -0.05], N: [-0.6, -0.05] }, eye: { P: 0.8, N: 0.8 }, mouth: { w: 0.46, c: -0.55, open: 0.5, a: 0 }, body: [0.1, 0, 0], lean: 0.12 },
  sceptical: { brow: { P: [-0.1, 0.17], N: [-0.25, -0.06] }, eye: { P: 1, N: 0.5 }, mouth: { w: 0.42, c: 0.12, open: 0, a: 0.45 }, body: [-0.1, 0, 0.13], lean: -0.07 },
  confused: { brow: { P: [0.5, 0.1], N: [-0.15, -0.02] }, eye: { P: 1.1, N: 0.9 }, mouth: { w: 0.26, c: -0.2, open: 0.3, a: -0.3, dx: 0.06 }, body: [0, 0, 0.12], lean: 0 },
};
