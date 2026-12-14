const fs=require('fs');
const s=fs.readFileSync('ai/tools/ground-truth.html','utf8');
const needles=['export','download','clips.csv','manifest','video','file input','open','count','keyboard'];
for (const n of needles) {
  const i=s.toLowerCase().indexOf(n.toLowerCase());
  if (i>=0) console.log('==',n,'\n'+s.slice(Math.max(0,i-80), i+180).replace(/\s+/g,' '));
}
