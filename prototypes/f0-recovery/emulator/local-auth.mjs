// Auth dell'emulatore ufficiale, senza risoluzione di progetti o telemetria del wrapper CLI.
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {AuthEmulator,SingleProjectMode}=require('firebase-tools/lib/emulator/auth/index.js');
const auth=new AuthEmulator({host:'127.0.0.1',port:19159,projectId:'demo-utr-recovery',singleProjectMode:SingleProjectMode.ERROR});
await auth.start();
console.log('Auth demo inizializzato');
process.once('SIGTERM',async()=>{
  try {await auth.stop();console.log('Auth demo arrestato');}
  catch {console.error('Chiusura esplicita Auth fallita');process.exitCode=1;}
});
