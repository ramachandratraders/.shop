# Starts (or stops) the project-local MongoDB for development.
#
# Why a replica set? Checkout, stock updates and order-status changes run inside
# MongoDB transactions. Transactions only work on a replica set, not on a
# standalone mongod. This script runs a single-node replica set on port 27018,
# leaving any MongoDB already installed on 27017 untouched. Data lives in
# mongodb-data/. Run this after `npm install` in Website/backend.
# Usage (Windows PowerShell, from the repository root):
#   powershell -ExecutionPolicy Bypass -File scripts/dev-db.ps1          # start
#   powershell -ExecutionPolicy Bypass -File scripts/dev-db.ps1 -Stop    # stop
#
# Then keep MONGODB_URI in Website/backend/.env as:
#   mongodb://127.0.0.1:27018/ramachandra?replicaSet=rs0

param(
  [switch]$Stop,
  [int]$Port = 27018
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root "Website\backend"
$dataDir = Join-Path $root "mongodb-data"
$logPath = Join-Path $dataDir "mongod.log"

if (-not (Test-Path (Join-Path $backend "node_modules\mongoose"))) {
  throw "Backend dependencies are missing. Run 'npm install' in Website/backend first - this script uses the Mongoose driver to configure the replica set."
}

function Find-Mongod {
  $cmd = Get-Command mongod -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $installed = Get-ChildItem "C:\Program Files\MongoDB\Server\*\bin\mongod.exe" -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending | Select-Object -First 1
  if ($installed) { return $installed.FullName }
  throw "mongod.exe not found. Install MongoDB 6+ or add it to PATH."
}

function Test-Port([int]$p) {
  return (Test-NetConnection 127.0.0.1 -Port $p -InformationLevel Quiet -WarningAction SilentlyContinue)
}

$mongod = Find-Mongod

if ($Stop) {
  if (-not (Test-Port $Port)) { Write-Host "Nothing is listening on port $Port."; exit 0 }
  Push-Location $backend
  try {
    node --input-type=module -e @"
import mongoose from 'mongoose';
await mongoose.connect('mongodb://127.0.0.1:$Port/ramachandra?directConnection=true');
try { await mongoose.connection.db.admin().command({ shutdown: 1 }); } catch {}
await mongoose.disconnect().catch(() => {});
"@
  } finally { Pop-Location }
  Write-Host "Stopped the development database on port $Port."
  exit 0
}

New-Item -ItemType Directory -Force -Path $dataDir | Out-Null

if (Test-Port $Port) {
  Write-Host "MongoDB is already listening on port $Port."
} else {
  Start-Process -FilePath $mongod -WindowStyle Hidden -ArgumentList @(
    '--dbpath', "`"$dataDir`"",
    '--port', "$Port",
    '--replSet', 'rs0',
    '--bind_ip', '127.0.0.1',
    '--logpath', "`"$logPath`"",
    '--logappend'
  )
  $up = $false
  for ($i = 0; $i -lt 30; $i++) {
    if (Test-Port $Port) { $up = $true; break }
    Start-Sleep -Seconds 1
  }
  if (-not $up) { throw "mongod did not start. See $logPath" }
  Write-Host "Started mongod on port $Port (data: $dataDir)."
}

# Initiate the replica set once and wait until this node is primary.
Push-Location $backend
try {
  node --input-type=module -e @"
import mongoose from 'mongoose';
await mongoose.connect('mongodb://127.0.0.1:$Port/ramachandra?directConnection=true');
const admin = mongoose.connection.db.admin();
let hello = null;
try { hello = await admin.command({ hello: 1 }); } catch {}
if (!hello || !hello.setName) {
  try {
    await admin.command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:$Port' }] } });
    console.log('Replica set rs0 initiated.');
  } catch (err) {
    if (!String(err.message).includes('already initialized')) throw err;
  }
} else {
  console.log('Replica set ' + hello.setName + ' already configured.');
}
for (let i = 0; i < 40; i++) {
  const h = await admin.command({ hello: 1 });
  if (h.isWritablePrimary) { console.log('Primary ready on 127.0.0.1:$Port.'); break; }
  if (i === 39) throw new Error('Node did not become primary.');
  await new Promise((r) => setTimeout(r, 500));
}
await mongoose.disconnect();
"@
} finally { Pop-Location }

Write-Host ""
Write-Host "MONGODB_URI=mongodb://127.0.0.1:$Port/ramachandra?replicaSet=rs0"
