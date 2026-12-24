// Rebuild the shared cast with the same bind space as operator.glb.
// BZ_PYTHON=/path/to/venv/bin/python node scripts/blockzero/cyber/build.mjs SOURCE WORK
// See cyber_rocketbox_paint.py for the Rocketbox and Poly Haven source layout.
// The work folder holds the leather scans, the baked atlases and both raw GLBs.
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const paths = process.argv.slice(2).map(p => resolve(p));
if (paths.length !== 2) throw Error("Usage: node scripts/blockzero/cyber/build.mjs SOURCE WORK");
const script = name => fileURLToPath(new URL("../" + name + ".py", import.meta.url));
const options = { stdio: "inherit", env: {
  ...process.env, TMPDIR: paths[1], TEMP: paths[1], TMP: paths[1],
  LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "", NVIDIA_VISIBLE_DEVICES: "none",
  PYTHONDONTWRITEBYTECODE: "1", OPENBLAS_NUM_THREADS: "1",
} };
execFileSync(process.env.BZ_PYTHON ?? "python3", [script("cyber_rocketbox_paint"), ...paths], options);
for (const name of ["cyber_rocketbox", "civilians_rocketbox"]) {
  execFileSync(process.env.BLENDER ?? "blender", ["-b", "-t", "8", "--factory-startup",
    "--python-exit-code", "1", "-P", script(name), "--", ...paths], options);
}
