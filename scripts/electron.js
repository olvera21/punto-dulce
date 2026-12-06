// Lanza Electron con los argumentos dados. Quita ELECTRON_RUN_AS_NODE (VS Code lo define en su
// terminal integrada y haría que Electron se comporte como Node en vez de abrir la ventana).
const { spawn } = require('node:child_process');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const hijo = spawn(require('electron'), process.argv.slice(2), { env, stdio: 'inherit' });
hijo.on('exit', (code) => process.exit(code ?? 0));
