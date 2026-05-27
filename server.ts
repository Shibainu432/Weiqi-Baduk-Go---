import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { ensureKatago, KATAGO_EXE, KATAGO_MODEL } from './src/download-katago';
import { spawn, ChildProcessWithoutNullStreams } from 'child_process';
import { Mutex } from 'async-mutex';
import readline from 'readline';

let katagoProcess: ChildProcessWithoutNullStreams | null = null;
const katagoMutex = new Mutex();
let katagoReadyPromise: Promise<void> | null = null;

// The queue of responses mapped by the command we sent
// We will simply read lines from stdout. In GTP, a success response starts with '='
// For a single process approach, we use a simple command/response pairing
function sendCommand(cmd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!katagoProcess) return reject(new Error('Katago not initialized'));
    
    // Create a one-time listener for the response
    const onLine = (line: string) => {
      line = line.trim();
      if (line.startsWith('=')) {
        katagoProcess!.stdout.off('data', onData);
        resolve(line.substring(1).trim());
      } else if (line.startsWith('?')) {
        katagoProcess!.stdout.off('data', onData);
        reject(new Error(line.substring(1).trim()));
      }
      // ignored lines (like empty lines) we keep listening
    };

    let buffer = '';
    const onData = (data: Buffer) => {
      buffer += data.toString();
      const parts = buffer.split('\n');
      for (let i = 0; i < parts.length - 1; i++) {
        if (parts[i].trim().startsWith('=') || parts[i].trim().startsWith('?')) {
          onLine(parts[i]);
          return;
        }
      }
      buffer = parts[parts.length - 1]; // keep remaining
    };

    katagoProcess.stdout.on('data', onData);
    katagoProcess.stdin.write(cmd + '\n');
  });
}

async function initKatago() {
  if (katagoReadyPromise) return katagoReadyPromise;
  
  katagoReadyPromise = (async () => {
    await ensureKatago();
    console.log('Spawning KataGo engine...');
    katagoProcess = spawn(KATAGO_EXE, ['gtp', '-model', KATAGO_MODEL, '-config', 'test.cfg']); // Wait, config? By default it might work without config, but let's omit config right now
    
    // Re-spawn without config
    katagoProcess.kill();
    katagoProcess = spawn(KATAGO_EXE, ['gtp', '-model', KATAGO_MODEL]);

    katagoProcess.stderr.on('data', (d) => console.log('[KataGo Log]', d.toString().trim()));
    
    // Wait for the engine to initialize. Usually it's ready when we can successfully query the version
    try {
      const version = await sendCommand('version');
      console.log(`KataGo Engine Ready! Version: ${version}`);
    } catch(err) {
      console.error('Failed to init KataGo process:', err);
    }
  })();

  return katagoReadyPromise;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Init Katago in background
  initKatago().catch(console.error);

  app.get('/api/status', async (req, res) => {
    if (!katagoProcess) {
       res.json({ status: 'loading' });
    } else {
       res.json({ status: 'ready' });
    }
  });

  app.post('/api/genmove', async (req, res) => {
    const { history, color } = req.body; 
    // history: e.g. ['B Q16', 'W D4', ...]
    // color: 'B' or 'W'
    
    if (!katagoProcess) {
      return res.status(503).json({ error: 'KataGo is currently downloading and initializing.' });
    }

    const release = await katagoMutex.acquire();
    try {
      await sendCommand('clear_board');
      await sendCommand('boardsize 19');
      for (const move of history) {
        // move format: 'B Q16'
        await sendCommand(`play ${move}`);
      }
      const genmoveResponse = await sendCommand(`genmove ${color}`);
      res.json({ move: genmoveResponse });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    } finally {
      release();
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => res.sendFile(path.join(distPath, 'index.html')));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
