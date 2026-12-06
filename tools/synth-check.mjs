#!/usr/bin/env node
// The systems through open-source synthesis (D82): GHDL 4.1's synthesis writes each system as Verilog, and Yosys
// synthesises it into generic gates. It checks two things that simulation cannot see.
//
//  1. The guardian synthesises. GHDL 4.1 stopped with an internal error on any system with a guardian, because
//     next_state read three bits of a table word with a slice whose bounds were variables, w(f + 2 downto f);
//     a shift does the same (D82). Each profile with a guardian (BASE and PLANT with tests/guard/guard_ok.s,
//     ORBIT with guard_orbit.s, all with Rods.tla) must now go through `ghdl synth --out=verilog`.
//  2. ORBIT's redundancy survives only if the flow keeps it. ORBIT keeps the core's state and pc, the trip
//     latches' causes, the restart controller and the RAM-or-I/O choice three times, and the guardian's whole
//     state three times (D56, D59, D68). The copies are written from the same voted value by the same logic,
//     so a synthesiser that merges equal registers (Yosys's opt_merge does) keeps one of each, and the
//     netlist has no redundancy left; no fault-free test can tell. The check synthesises ORBIT twice: as
//     `synth` does by default, where it expects every copy merged (if this changes, ENGINEERING.md's D82
//     paragraph must change with it), and with the flip-flops of every copy marked `keep` first (found by the
//     names below; see keepScript), where each bit that the first synthesis does not make a constant must have
//     three flip-flops of its own. GHDL's Verilog writer drops VHDL attributes, and the kernel does not read
//     them, so the list of copies lives here rather than as attributes in rtl/. Only the registers are kept
//     three times: the logic that computes their next value, and the voters, are one (D56). PLANT's shadow
//     core and the guardian's second copy hold the first copy's values of two cycles earlier, so they are not
//     equal registers and a synthesiser may not merge them; the check confirms Yosys does not.
//
//   node tools/synth-check.mjs      (needs GHDL 4.1 and Yosys: `yosys`, or YOSYS=yowasp-yosys)
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { loadNexus, programPackage } from './core-sim.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const N4 = loadNexus(process.env.NEXUS4_INDEX || join(ROOT, 'index.html'));
const YOSYS = process.env.YOSYS || 'yosys';
const work = mkdtempSync(join(tmpdir(), 'nexus4-synth-'));
let checks = 0, failures = 0;
const ok = (what) => { checks++; console.log(`ok   ${what}`); };
const fail = (what) => { checks++; failures++; console.log(`FAIL ${what}`); };
const run = (cmd, args, cwd) => spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 30 });

// ORBIT's copies, by their names in the flattened netlist (GHDL names a generate's signals and instances
// with the generate's label in front)
export const ORBIT_COPIES = [
  { what: 'the core\'s pc (D56)', names: ['core.pc_r', 'core.pc_b', 'core.pc_c'] },
  { what: 'the core\'s control state (D56)', names: ['core.state_r', 'core.state_b', 'core.state_c'] },
  { what: 'the trip latches\' causes (D59)', names: ['io.causes_a', 'io.causes_b', 'io.causes_c'] },
  { what: 'the restart request (D59)', names: ['restart_a', 'restart_b', 'restart_c'] },
  { what: 'the safe stop (D59)', names: ['stop_a', 'stop_b', 'stop_c'] },
  { what: 'the restart count (D59)', names: ['restarts_a', 'restarts_b', 'restarts_c'] },
  { what: 'the last restart\'s cause (D59)', names: ['rcause_a', 'rcause_b', 'rcause_c'] },
  { what: 'the RAM-or-I/O choice (D59)', names: ['read_io', 'read_io_b', 'read_io_c'] },
  { what: 'the guardian\'s state (D68)', names: ['with_guard_guard.st', 'with_guard_tmr_guard_b.st', 'with_guard_tmr_guard_c.st'] }
];
const PLANT_PAIRS = [
  { what: 'the shadow core\'s pc (D55)', names: ['core.pc_r', 'plant_shadow.pc_r'] },
  { what: 'the guardian\'s second copy (D68)', names: ['with_guard_guard.st', 'plant_guard_copy_guard_b.st'] }
];

function ghdlVerilog(program, setup, name) {
  const prog = N4.asm.assemble(readFileSync(join(ROOT, 'tests', 'guard', program), 'utf8'));
  const table = N4.guard.buildTla(readFileSync(join(ROOT, 'tests', 'guard', 'Rods.tla'), 'utf8'), prog);
  const dir = join(work, name);
  run('mkdir', ['-p', dir]);
  writeFileSync(join(dir, 'prog.vhd'), programPackage(prog, { ...setup, guard: table.words }).vhdl);
  const r = run('ghdl', ['synth', '--std=08', '--out=verilog', join(ROOT, 'rtl', 'nexus4_pkg.vhd'), 'prog.vhd',
    join(ROOT, 'rtl', 'nexus4_core.vhd'), join(ROOT, 'rtl', 'nexus4_soc.vhd'), '-e', 'nexus4_soc'], dir);
  if (r.status !== 0) {
    const where = /raised CONSTRAINT_ERROR : (\S+)/.exec(r.stderr)?.[1];
    fail(`${name}: ghdl synth --out=verilog stops${where ? ` with an internal error at ${where}` : ''}: ${r.stderr.split('\n').filter((l) => /error|Bug/.test(l)).slice(0, 2).join(' / ')}`);
    return null;
  }
  ok(`${name}: ghdl synth --out=verilog writes the system with its guardian (${r.stdout.split('\n').length} lines of Verilog)`);
  writeFileSync(join(dir, 'in.v'), r.stdout);
  return dir;
}

function yosys(dir, script, tag) {
  writeFileSync(join(dir, `${tag}.ys`), script);
  const r = run(YOSYS, ['-q', '-l', `${tag}.log`, `${tag}.ys`], dir);
  if (r.status !== 0) throw new Error(`yosys (${tag}): ${(existsSync(join(dir, `${tag}.log`)) ? readFileSync(join(dir, `${tag}.log`), 'utf8') : r.stderr).slice(-800)}`);
  return JSON.parse(readFileSync(join(dir, `${tag}.json`), 'utf8')).modules.nexus4_soc;
}

// per bit of a group: how many different nets the copies use (a constant is its own value)
function distinct(m, names) {
  const bits = names.map((n) => m.netnames[n]?.bits);
  if (bits.some((b) => !b)) return null;
  const out = { width: bits[0].length, constant: 0, by: [0, 0, 0, 0] };
  for (let i = 0; i < out.width; i++) {
    if (bits.every((b) => typeof b[i] === 'string')) { out.constant++; continue; }
    out.by[new Set(bits.map((b) => String(b[i]))).size]++;
  }
  return out;
}

// Marking the copies. The flip-flops that hold a copy are found in the netlist after proc and flatten and split into
// single bits (simplemap); nothing is merged before the marking. Only the bits that hold something are marked: those
// that the ordinary synthesis (`plain`, the module of its JSON) keeps as a net and not as a constant. In ORBIT with the
// rods table, most of the guardian's 822 bits of state are fields the table does not use, which synth turns into
// constants; marked, they would stay as flip-flops that only ever hold their power-up value. Then synth runs as usual.
const READ = 'read_verilog in.v\nhierarchy -top nexus4_soc\nproc\nflatten\nopt_clean\n';
const ffsDriving = (m, bits) => {
  const want = new Set(bits.filter((b) => typeof b === 'number'));
  return Object.entries(m.cells).filter(([, c]) => /dff/i.test(c.type) && (c.connections.Q || []).some((b) => want.has(b))).map(([n]) => n);
};
const esc = (n) => n.replace(/ /g, '\\ ');
export function keepScript(dir, plain, groups = ORBIT_COPIES, yosysCmd = YOSYS) {
  const step = (script, tag) => {
    writeFileSync(join(dir, `${tag}.ys`), script + `write_json ${tag}.json\n`);
    const r = run(yosysCmd, ['-q', `${tag}.ys`], dir);
    if (r.status !== 0) throw new Error(`yosys (${tag}): ${r.stderr.slice(-600)}`);
    return JSON.parse(readFileSync(join(dir, `${tag}.json`), 'utf8')).modules.nexus4_soc;
  };
  const pre = step(READ, 'pre');
  const multi = ffsDriving(pre, groups.flatMap((g) => g.names.flatMap((n) => pre.netnames[n]?.bits || [])));
  const split = READ + `simplemap ${multi.map((n) => `c:${esc(n)}`).join(' ')}\nopt_clean\n`;
  const mid = step(split, 'mid');
  const live = [];
  for (const g of groups) {
    const ref = plain.netnames[g.names[0]].bits;
    for (const n of g.names) mid.netnames[n].bits.forEach((b, i) => { if (typeof ref[i] === 'number') live.push(b); });
  }
  const single = ffsDriving(mid, live);
  return { script: split + single.map((n) => `setattr -set keep 1 c:${esc(n)}`).join('\n') + '\n', marked: single.length };
}
const PLAIN = 'read_verilog in.v\n';
const POST = 'synth -top nexus4_soc -flatten\nwrite_json TAG.json\n';

async function main() {
  console.log('1. the guardian through GHDL 4.1\'s synthesis (D82)');
  const base = ghdlVerilog('guard_ok.s', { profile: 0 }, 'BASE');
  const plant = ghdlVerilog('guard_ok.s', { profile: 1, wdt: 200 }, 'PLANT');
  const orbit = ghdlVerilog('guard_orbit.s', { profile: 2, wdt: 200 }, 'ORBIT');
  void base;

  console.log(`2. ORBIT's copies through Yosys (${run(YOSYS, ['-V']).stdout.trim().split(' (')[0]})`);
  if (orbit) {
    const plain = yosys(orbit, PLAIN + POST.replace('TAG', 'plain'), 'plain');
    let merged = 0, total = 0;
    for (const g of ORBIT_COPIES) {
      const d = distinct(plain, g.names);
      if (!d) { fail(`ORBIT, synth: ${g.what}: ${g.names.join(', ')} not all found in the netlist`); continue; }
      total += d.width - d.constant; merged += d.by[1];
    }
    if (merged === total) ok(`ORBIT, synth with no keep: all ${total} live bits of the ${ORBIT_COPIES.length} groups of copies are merged into one flip-flop each (opt_merge): no redundancy is left`);
    else fail(`ORBIT, synth with no keep: ${merged} of ${total} live bits merged; ENGINEERING.md's D82 paragraph says all are, so it must change`);

    // keep: the flip-flops that hold any bit of any copy, one bit each, marked before synth runs
    const k = keepScript(orbit, plain);
    const kept = yosys(orbit, k.script + POST.replace('TAG', 'kept'), 'kept');
    for (const g of ORBIT_COPIES) {
      const d = distinct(kept, g.names);
      if (!d) { fail(`ORBIT, keep: ${g.what}: not found`); continue; }
      const live = d.width - d.constant;
      if (d.by[3] === live) ok(`ORBIT, keep: ${g.what}: ${live === 1 ? 'its live bit has' : `each of its ${live} live bits has`} three flip-flops of its own${d.constant ? ` (${d.constant} more ${d.constant === 1 ? 'is a constant' : 'are constants'} in this system)` : ''}`);
      else fail(`ORBIT, keep: ${g.what}: only ${d.by[3]} of ${live} bits keep three copies`);
    }
    ok(`ORBIT, keep: ${k.marked} one-bit flip-flops marked before synthesis`);
  }
  if (plant) {
    const m = yosys(plant, PLAIN + POST.replace('TAG', 'plain'), 'plain');
    for (const p of PLANT_PAIRS) {
      const d = distinct(m, p.names);
      if (!d) { fail(`PLANT: ${p.what}: ${p.names.join(', ')} not found`); continue; }
      const live = d.width - d.constant;
      if (d.by[2] === live) ok(`PLANT, synth with no keep: ${p.what}: all ${live} live bits stay apart from the first copy's`);
      else fail(`PLANT: ${p.what}: ${live - d.by[2]} of ${live} bits merged with the first copy`);
    }
  }
  console.log(`\n${checks - failures} of ${checks} checks passed.`);
  process.exit(failures ? 1 : 0);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
