const fs=require('fs');
const path=require('path');
function copyDir(src,dst){
  fs.mkdirSync(dst,{recursive:true});
  for(const f of fs.readdirSync(src)){
    fs.copyFileSync(path.join(src,f), path.join(dst,f));
  }
  console.log('copied',src,'->',dst);
}
copyDir('ai/output/traffic_example','ai/output/traffic example');
copyDir('ai/output/traffic_example_y058_mh2','ai/output/traffic example_y058_mh2');
