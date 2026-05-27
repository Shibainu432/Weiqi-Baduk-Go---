import fs from 'fs';
import https from 'https';
import AdmZip from 'adm-zip';
import { spawn } from 'child_process';
import path from 'path';

export const KATAGO_DIR = path.join(process.cwd(), 'katago_bin');
export const KATAGO_EXE = path.join(KATAGO_DIR, 'katago');
export const KATAGO_MODEL = path.join(KATAGO_DIR, 'model.bin.gz');

function downloadFile(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        if (!res.headers.location) return reject(new Error('Redirect missing location'));
        return downloadFile(res.headers.location, dest).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) {
        return reject(new Error(`Failed to download: ${res.statusCode}`));
      }
      const file = fs.createWriteStream(dest);
      res.pipe(file);
      file.on('finish', () => { file.close(); resolve(); });
    }).on('error', reject);
  });
}

export async function ensureKatago() {
  if (fs.existsSync(KATAGO_EXE) && fs.existsSync(KATAGO_MODEL)) {
    return;
  }
  
  if (!fs.existsSync(KATAGO_DIR)) {
    fs.mkdirSync(KATAGO_DIR, { recursive: true });
  }

  const zipPath = path.join(KATAGO_DIR, 'kata.zip');
  
  console.log('Downloading KataGo Eigen AVX2 engine (approx 35MB)...');
  await downloadFile(
    'https://github.com/lightvector/KataGo/releases/download/v1.16.4/katago-v1.16.4-eigenavx2-linux-x64.zip',
    zipPath
  );
  
  console.log('Unzipping...');
  const zip = new AdmZip(zipPath);
  zip.extractAllTo(KATAGO_DIR, true);
  
  const extractedExe = path.join(KATAGO_DIR, 'katago');
  fs.chmodSync(extractedExe, 0o755);

  console.log('Extracting AppImage (to bypass container FUSE limitation)...');
  await new Promise<void>((resolve, reject) => {
    const p = spawn(extractedExe, ['--appimage-extract'], { cwd: KATAGO_DIR });
    p.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`AppImage extraction failed with code ${code}`));
    });
  });

  // The extracted executable is now at: katago_bin/squashfs-root/usr/bin/katago
  // Wait, let's just move it to KATAGO_EXE and cleanup
  const finalExe = path.join(KATAGO_DIR, 'squashfs-root', 'usr', 'bin', 'katago');
  if (fs.existsSync(finalExe)) {
    fs.copyFileSync(finalExe, KATAGO_EXE);
    fs.chmodSync(KATAGO_EXE, 0o755);
    fs.rmSync(path.join(KATAGO_DIR, 'squashfs-root'), { recursive: true, force: true });
  } else {
    // If it was already a raw executable and not an AppImage
    console.log('Not an AppImage, keeping original katago executable.');
  }

  console.log('Downloading KataGo b20 Network Model (approx 20MB)...');
  await downloadFile(
    'https://github.com/lightvector/KataGo/releases/download/v1.4.5/g170e-b20c256x2-s5303129600-d1228401921.bin.gz',
    KATAGO_MODEL
  );

  console.log('Cleaning up zip...');
  if (fs.existsSync(zipPath)) {
    fs.rmSync(zipPath);
  }

  console.log('KataGo setup complete!');
}
