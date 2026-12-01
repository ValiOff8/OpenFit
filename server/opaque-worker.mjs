import * as opaque from '@serenity-kit/opaque';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';

await opaque.ready;

if (process.argv[2] === '--setup') {
  console.log(JSON.stringify({
    serverSetup: opaque.server.createSetup(),
    lookupKey: randomBytes(32).toString('base64'),
  }));
} else {
  const serverSetup = process.env.OPENFIT_PAKE_SETUP;
  if (!serverSetup) throw new Error('OPENFIT_PAKE_SETUP is required');
  opaque.server.getPublicKey(serverSetup);
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    try {
      const { action, ...args } = JSON.parse(line);
      let result;
      if (action === 'ready') {
        result = true;
      } else if (action === 'registration') {
        result = opaque.server.createRegistrationResponse({ ...args, serverSetup });
      } else if (action === 'login') {
        result = opaque.server.startLogin({ ...args, serverSetup });
      } else if (action === 'finish') {
        opaque.server.finishLogin(args);
        result = true;
      } else {
        throw new Error('Invalid operation');
      }
      console.log(JSON.stringify(result));
    } catch {
      console.log('null');
    }
  }
}
