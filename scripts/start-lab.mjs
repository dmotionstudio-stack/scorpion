// Run Scorpion from source with the Security Lab (Decepticon) tools turned on:
//   npm run start:lab
// This is the local/dev build. Released installers never include these tools.
import { spawn } from 'node:child_process';
import electron from 'electron';

spawn(electron, ['.'], { stdio: 'inherit', env: { ...process.env, SCORPION_SECTOOLS: '1' } })
  .on('close', (code) => process.exit(code ?? 0));
