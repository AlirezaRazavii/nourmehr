import { spawn, spawnSync } from 'node:child_process'

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const shell = process.platform === 'win32'

const tasks = [
  spawn(npm, ['run', 'dev'], { stdio: 'inherit', shell }),
  spawn(npm, ['--prefix', 'backend', 'run', 'dev'], { stdio: 'inherit', shell }),
]

let closing = false

function killTree(task) {
  if (task.exitCode !== null || !task.pid) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(task.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    task.kill()
  }
}

function shutdown(code = 0) {
  if (closing) return
  closing = true
  for (const task of tasks) killTree(task)
  process.exit(code)
}

for (const task of tasks) {
  task.on('exit', (code) => {
    if (!closing && code !== 0) {
      console.error(`[dev] one of the processes exited with code ${code}; stopping the other one...`)
      shutdown(code || 1)
    }
  })
  task.on('error', (err) => {
    console.error('[dev] failed to start a process:', err.message)
    shutdown(1)
  })
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))
