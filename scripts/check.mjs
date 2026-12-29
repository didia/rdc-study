// Runs the independent checks at the same time and prints the output of those that fail.
import {spawn} from 'node:child_process';

const tasks = ['lint', 'typecheck', 'test'];
const run = (task) =>
  new Promise((resolve) => {
    const child = spawn('npm', ['run', '--silent', task], {shell: process.platform === 'win32'});
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('close', (code) => resolve({task, code, output}));
  });

const results = await Promise.all(tasks.map(run));
for (const {task, code, output} of results) {
  console.log(`${code === 0 ? 'ok    ' : 'FAILED'} ${task}`);
  if (code !== 0) console.log(output);
}
process.exit(results.every((r) => r.code === 0) ? 0 : 1);
