import { execFileSync } from 'node:child_process'

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  .split('\0').filter(Boolean)
const invalid = files.filter(file => {
  const name = file.split('/').at(-1)
  return name.startsWith('.env') && file !== '.env.example'
})
if (invalid.length) {
  console.error('Tracked local environment files are forbidden:', invalid.join(', '))
  process.exitCode = 1
}
if (!files.includes('.env.example')) {
  console.error('A safe root .env.example is required.')
  process.exitCode = 1
}
