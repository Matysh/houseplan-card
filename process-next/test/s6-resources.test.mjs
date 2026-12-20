import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';
import {localS6Resources} from '../lib/s6-resources.mjs';
import {runPlan} from '../lib/runner.mjs';

const withFlock = process.platform==='linux' && spawnSync('flock',['--version']).status===0;

test('independent WSL processes yield between waves and cancelled owners release kernel locks',{skip:!withFlock,timeout:10_000},async t=>{
  const directory=await mkdtemp(join(tmpdir(),'hp-s6-lock-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const resources=localS6Resources(directory);
  const expansion=await resources.acquireExpansion();
  const firstWave=await resources.acquireWave();
  t.after(async()=>{await firstWave();await expansion();});
  const program=`
    import {localS6Resources} from ${JSON.stringify(new URL('../lib/s6-resources.mjs',import.meta.url).href)};
    const release=await localS6Resources(process.argv[1]).acquireAdmitted();
    console.log('admitted');
    process.stdin.resume();
    process.stdin.once('end',release);
  `;
  const child=spawn(process.execPath,['--input-type=module','-e',program,directory],{stdio:['pipe','pipe','inherit']});
  t.after(()=>{if(child.exitCode===null && child.signalCode===null) child.kill('SIGKILL');});
  const lines=createInterface({input:child.stdout});
  const admitted=once(lines,'line');
  const priority=join(directory,'priority.lock');
  let busy=false;
  for(let i=0;i<100&&!busy;i++){
    busy=spawnSync('flock',['--nonblock','--shared',priority,'true']).status===1;
    if(!busy) await delay(15);
  }
  assert.equal(busy,true,'admitted worker requested priority while expanded wave was still running');
  assert.equal(spawnSync('flock',['--nonblock',join(directory,'expansion.lock'),'true']).status,1);
  const order=[];
  admitted.then(()=>order.push('admitted'));
  const secondWave=resources.acquireWave().then(release=>{order.push('second-wave');return release;});
  await firstWave();
  assert.deepEqual(await admitted,['admitted']);
  assert.deepEqual(order,['admitted']);
  const exited=once(child,'exit');
  child.kill('SIGKILL');
  await exited;
  await (await secondWave)();
  assert.deepEqual(order,['admitted','second-wave']);
  await expansion();
});

test('expanded runner releases one completed wave before starting the next exclusive check',async t=>{
  const root=await mkdtemp(join(tmpdir(),'hp-s6-waves-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  execFileSync('git',['init','-q',root]);
  execFileSync('git',['-c','user.name=Test','-c','user.email=test@example.invalid','commit','--allow-empty','-qm','Fixture'],{cwd:root});
  const steps=['first','second','exclusive','last'].map(id=>({id,name:id,command:['fixture'],inputs:[],exclusive:id==='exclusive'}));
  const observed=[], releases=[];
  let held=false;
  const report=await runPlan({event:'task',issue:1,name:'Wave fixture',layer:'product',steps},{
    root,stateDir:join(root,'local-state'),reuse:false,
    acquireWave:async()=>{
      assert.equal(held,false);
      held=true; observed.push([]);
      return async()=>{held=false;releases.push('released');};
    },
    execute:async step=>{
      assert.equal(held,true);
      observed.at(-1).push(step.id);
      await delay(step.id==='first'?15:1);
      return {status:'passed'};
    },
  });
  assert.equal(report.status,'passed');
  assert.deepEqual(observed,[['first','second'],['exclusive'],['last']]);
  assert.equal(releases.length,3);
});
