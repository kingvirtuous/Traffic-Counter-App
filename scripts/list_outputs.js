const fs=require('fs');
function sh(p){try{console.log(p,'=>',fs.readdirSync(p).join(', '));}catch(e){console.log(p,'ERR',e.message);} }
sh('ai/output');
sh('ai/output/traffic_example');
sh('ai/output/traffic_example_y058_mh2');
