const fs=require('fs');
fs.mkdirSync('ai/output/bench_a/traffic example',{recursive:true});
fs.copyFileSync('ai/output/traffic_example/traffic example_summary.json','ai/output/bench_a/traffic example/traffic example_summary.json');
fs.mkdirSync('ai/output/bench_b/traffic example',{recursive:true});
fs.copyFileSync('ai/output/traffic_example_y058_mh2/traffic example_summary.json','ai/output/bench_b/traffic example/traffic example_summary.json');
console.log('ok');
