import { createApp, loadDotEnv } from '../server.mjs';
import { spawn } from 'node:child_process';
loadDotEnv();
const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT in .env');
const { server, llm } = await createApp();
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Close the other server first.` : e.message); process.exitCode = 1; });
server.listen(port, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${port}`;
  console.log(`Expertise is running at ${url}`);
  console.log(llm.status().label);
  console.log('Keep this window open. Press Ctrl+C to stop the server.');
  if (process.platform === 'win32') {
    const child = spawn('cmd.exe', ['/d', '/c', 'start', '', url], { stdio: 'ignore', windowsHide: true });
    child.on('error', () => console.log(`Open ${url} manually.`));
  }
});
