import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
process.env.NEXT_TELEMETRY_DISABLED??='1';
const require=createRequire(import.meta.url);
const child=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'build','--webpack'],{stdio:'inherit',windowsHide:true});
child.on('exit',code=>process.exit(code??1));
