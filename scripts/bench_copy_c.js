const fs=require('fs');
fs.mkdirSync('ai/output/bench_c/traffic example',{recursive:true});
fs.copyFileSync('ai/output/traffic_example_y056_mh1/traffic example_summary.json','ai/output/bench_c/traffic example/traffic example_summary.json');
console.log('ok');
