import { reportPageErrors } from './serve.mjs';

process.argv.push('--addressed-only');
await import('./perf_3d_counters.mjs');
if (await reportPageErrors()) throw new Error('Uncaught browser error in the 3D live-update witness');
console.log('PROCESS_NEXT_RESULT ' + JSON.stringify({ status: 'passed', counts: { tests: 3, passed: 3, failed: 0, skipped: 0 } }));
