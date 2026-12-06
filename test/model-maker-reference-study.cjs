// Run explicitly on the offline reference hand-back.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const folder=process.argv[2];
assert.ok(folder,'Pass the Round 8 study folder');
const data=JSON.parse(fs.readFileSync(path.join(folder,'data.json'),'utf8'));
assert.ok(data.proportions && data.anatomy,'Both measured datasets are required');
const report=fs.readFileSync(path.join(folder,'report.html'),'utf8');
for(const label of ['Proportions','Hands and feet','Horns and claws','Facial hair','Armour'])
  assert.ok(report.includes(label),'Missing study section '+label);
console.log('PASS study files and five sections');
