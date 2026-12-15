const fs=require('fs');
const p='C:/Users/USER/.local/share/opencode/shell/0a6170393325ff2d10a3183dfdc1220af05a2130/sh_27586525f001j9RmSwA6XUSf6d.out';
try{const s=fs.readFileSync(p,'utf8'); console.log(s.slice(-1500));}catch(e){console.log('ERR',e.message)}
