import * as opaque from '@serenity-kit/opaque';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';

await opaque.ready;

const mode = process.argv[2];
if (mode === '--setup' || mode === '--setup-env') {
  const serverSetup = opaque.server.createSetup();
  const lookupKey = randomBytes(32).toString('base64');
  if (mode === '--setup-env') {
    console.log(`OPENFIT_PAKE_SETUP=${serverSetup}\nOPENFIT_LOOKUP_KEY=${lookupKey}\nPOSTGRES_PASSWORD=${randomBytes(32).toString('hex')}`);
  } else {
    console.log(JSON.stringify({ serverSetup, lookupKey }));
  }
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
