// Clipping check (Node, no browser) over the poses the scene uses, on figures built from real residents of
// a sample log (derived build, clothing, hair and accessories), for each skin build.
// Usage: node web/scene/dev/clip-run.mjs [samples/base_n40.json] [tolerance_mm]
import fs from 'fs';
import { makeRig, setState, POSES } from '../lib/rig.js';
import { buildHybrid4, hybridMorph } from '../lib/skin.js';
import { checkRig, benchSolids } from '../lib/clipcheck.js';
import { residentSpec } from '../people.js';

const file = process.argv[2] || 'samples/base_n40.json', TOL = +(process.argv[3] || 8);
const residents = JSON.parse(fs.readFileSync(file, 'utf8')).residents.slice(0, 24);
const USED = ['idle', 'idle2', 'phone', 'clap', 'handChest', 'present', 'chin', 'crossed', 'hips', 'point', 'pointP', 'facepalm', 'scratch', 'shrug', 'sitUpright', 'sitPhone', 'sitSlump', 'leanRail'];
const fails = []; let checked = 0, worst = 0;
for (const kind of ['h', 'hmid', 'hfar']) {
  for (const res of residents) {
    const spec = residentSpec(res);
    const rig = makeRig(spec); rig.root.updateMatrixWorld(true);
    const mesh = buildHybrid4(kind, rig, null);
    for (const pose of USED) {
      const sit = !!POSES[pose].sit;
      for (const gz of [null, [3, 1.5, 1.2], [-3, 1.5, 1.2]]) {
        setState(rig, { pose, gaze: POSES[pose].gazePhone ? null : gz, seat: sit ? 0.44 : undefined, railH: pose === 'leanRail' ? 0.87 : undefined, railD: 0.42 }, 0);
        if (kind !== 'h') hybridMorph(rig, kind === 'hmid' ? 9 : 20);
        const r = checkRig(rig, mesh, mesh.userData.ranges, mesh.userData.vol, { sitting: sit, solids: sit ? benchSolids(0, 0.06, 0, { seat: 0.44, depth: 0.44, front: 0.22 }) : [] });
        checked++; worst = Math.max(worst, r.max);
        if (r.max > TOL) fails.push(`${kind} ${pose} ${spec.fem ? 'F' : 'M'} ${spec.build} hair=${spec.hair.style} bottom=${spec.clothing.bottom.kind}: ${JSON.stringify(r.worst)}`);
      }
    }
  }
}
const uniq = [...new Set(fails.map(f => f.split(':')[0]))];
console.log(`checked ${checked} pose states, worst ${worst.toFixed(1)} mm, over ${TOL} mm: ${fails.length}`);
uniq.slice(0, 30).forEach(f => console.log("  " + f)); fails.slice(0, 3).forEach(f => console.log(f));
