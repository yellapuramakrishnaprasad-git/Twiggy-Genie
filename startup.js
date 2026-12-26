// Railway mounts the persistent directory after the image has been built.
const fs = require('node:fs')
process.umask(0o077)
if (process.getuid() === 0) {
  fs.chownSync('/data', 1000, 1000)
  process.setgroups([])
  process.setgid(1000)
  process.setuid(1000)
}
if (process.getuid() !== 1000 || process.getgid() !== 1000) {
  throw new Error('Expected the Node image application user')
}
fs.accessSync('/data', fs.constants.W_OK | fs.constants.X_OK)
console.log('Storage ready, starting server as UID', process.getuid())
const server = require('./server')
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '0.0.0.0',
  () => console.log('Twiggy listening on', server.address().port))
