import { spawn } from 'node:child_process';
import { mkdir, open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Linux flock locks the inherited open file description, not the helper
// process. Node keeps the descriptor until release; no stale PID or lock-file
// cleanup is needed even if a finish process dies.
async function acquire(directory, name, signal, shared = false) {
  signal?.throwIfAborted();
  await mkdir(directory,{recursive:true,mode:0o700});
  const file=await open(join(directory,name),'a',0o600);
  try {
    await new Promise((resolve,reject)=>{
      const child=spawn('flock',[shared?'--shared':'--exclusive','3'],
        {stdio:['ignore','ignore','inherit',file.fd],signal});
      child.once('error',reject);
      child.once('exit',code=>code===0?resolve():reject(Error('Не удалось получить локальную блокировку S6: '+name)));
    });
    signal?.throwIfAborted();
    return ()=>file.close();
  } catch (error) {
    await file.close();
    throw error;
  }
}

export function localS6Resources(directory=join(homedir(),'.cache','houseplan','process-next','s6')) {
  const lock=(name,signal,shared)=>acquire(directory,name,signal,shared);
  async function acquireWave(signal) {
    const releaseIntent=await lock('priority.lock',signal,true);
    try { return await lock('runner.lock',signal); }
    finally { await releaseIntent(); }
  }
  async function acquireAdmitted(signal) {
    const releaseIntent=await lock('priority.lock',signal);
    try {
      const releaseRunner=await lock('runner.lock',signal);
      return async()=>{
        try { await releaseRunner(); } finally { await releaseIntent(); }
      };
    } catch (error) {
      await releaseIntent();
      throw error;
    }
  }
  return {acquireWave,acquireAdmitted,acquireExpansion:signal=>lock('expansion.lock',signal)};
}

// Only executable entry points bind the machine-wide locks. Importing the
// process API or using an isolated executor cannot take them implicitly.
export const runtimeS6Resources = () => process.platform === 'linux' ? localS6Resources() : null;
