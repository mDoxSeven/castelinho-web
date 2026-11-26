import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {launchQuickTunnel,tunnelErrorDetails} from './quick-tunnel.mjs';

function fixture(options={}){
  const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();
  return {child,...launchQuickTunnel({executable:'cloudflared',origin:'http://127.0.0.1:3035',spawn:()=>child,timeoutMs:500,...options})};
}
test('a public URL split across log chunks is returned without treating creation as HTTP verification',async()=>{
  const run=fixture();
  run.child.stderr.write('Link: https://test-preview.trycloud');
  run.child.stderr.write('flare.com\n');
  assert.equal(await run.url,'https://test-preview.trycloudflare.com');
  run.child.emit('exit',1);
  assert.match(await run.closed,/código 1/);
});
test('DNS failure includes the real cause instead of only the exit code',async()=>{
  const run=fixture();
  const rejection=assert.rejects(run.url,/DNS do Cloudflare/);
  run.child.stderr.write('failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": dial tcp: lookup api.trycloudflare.com: no such host\n');
  run.child.emit('exit',1);
  await rejection;await run.closed;
});
test('a missing executable produces an installation message and settles both promises',async()=>{
  const run=fixture();const rejection=assert.rejects(run.url,/Tunnel não encontrado/);
  run.child.emit('error',Object.assign(new Error('spawn cloudflared ENOENT'),{code:'ENOENT'}));
  await rejection;await run.closed;
});
test('permission failures are distinguished from DNS failures',()=>{
  assert.match(tunnelErrorDetails('connect EACCES'),/negou acesso/);
  assert.match(tunnelErrorDetails('lookup EAI_AGAIN'),/DNS/);
});
test('a tunnel that never produces a link times out instead of hanging indefinitely',async()=>{
  const run=fixture({timeoutMs:15});
  await assert.rejects(run.url,/não forneceu um endereço/);
  run.child.emit('exit',1);await run.closed;
});
