import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {substitutionCodes,enabledSubstitutionCodes} from '../frontend/src/substitutionLabels.ts';
import {rosterExcel} from '../frontend/src/rosterExport.ts';
function backend(){const context={module:{exports:{}},__hooks:'hooks',require:()=>({nyDate:()=> '2026-12-01'})};vm.runInNewContext(fs.readFileSync(new URL('../pb_hooks/substitution-options.js',import.meta.url),'utf8'),context);return context.module.exports;}
const record=(data,previous=data)=>({id:'school',getString:key=>data[key]&&typeof data[key]==='object'?JSON.stringify(data[key]):String(data[key]??''),getBool:key=>Boolean(data[key]),original:()=>record(previous)});
test('8 slots retain legacy defaults, per-school enabled choices and an explicitly empty set',()=>{
 const lib=backend();assert.equal(substitutionCodes.length,8);
 for(const school of [undefined,{}, {sub_enabled_codes:null}])assert.deepEqual(enabledSubstitutionCodes(school),['A','B','C','V']);
 assert.deepEqual(enabledSubstitutionCodes({sub_enabled_codes:['G','A','D','D','Z']}),['A','D','G']);
 assert.deepEqual(enabledSubstitutionCodes({sub_enabled_codes:[]}),[]);
 assert.deepEqual(Array.from(lib.enabledCodes(record({sub_enabled_codes:['A','G']}))),['A','G']);
 assert.equal(lib.isEnabled(record({sub_enabled_codes:['A','G']}),'D'),false);
 assert.equal(lib.isEnabled(record({sub_enabled_codes:['A','G']}),'G'),true);
});
test('disabling assigned options rejects the whole configuration change and scopes checks to the school',()=>{
 const lib=backend(),before={sub_enabled_codes:['A','B','C','V','D']},after={sub_enabled_codes:['A','B','C','V']};
 for(const table of ['substitutions','lunch_requests']){
  const app={findRecordsByFilter:(collection,_filter,_sort,_limit,_offset,params)=>{assert.equal(params.school,'school');assert.equal(params.code,'D');return collection===table?[{}]:[];}};
  assert.throws(()=>lib.validateSchoolChange(app,record(after,before)),/assigned to a student|upcoming lunch request/);
 }
 const app={findRecordsByFilter:()=>[]};assert.doesNotThrow(()=>lib.validateSchoolChange(app,record(after,before)));
 assert.throws(()=>lib.validateSchoolChange(app,record({sub_enabled_codes:['A','A']},before)),/eight valid/);
 assert.throws(()=>lib.validateSchoolChange(app,record({sub_enabled_codes:['Z']},before)),/eight valid/);
});
test('enabled display labels must be unique, and ordinary labels cannot collide with object prototypes',()=>{
 const lib=backend(),app={findRecordsByFilter:()=>[]};
 assert.throws(()=>lib.validateSchoolChange(app,record({sub_enabled_codes:['A','D'],sub_option_names:{A:'Tuesday',D:'tuesday'}},{})),/must be different/);
 assert.doesNotThrow(()=>lib.validateSchoolChange(app,record({sub_enabled_codes:['A','D'],sub_option_names:{A:'constructor',D:'Tuesday'}},{})));
});
test('only active superadmins can change option configuration, with strict boolean toggles and at most eight known slots',()=>{
 const lib=backend(),app={runInTransaction:()=>assert.fail('invalid request must never begin a transaction')};
 for(const actor of [null,record({active:false,role:'clc_admin'}),record({active:true,role:'daycare_admin'})])assert.throws(()=>lib.save(app,actor,{daycare:'school',code:'D',field:'enabled',value:true}),/CLC admin/);
 const actor=record({active:true,role:'clc_admin'});
 assert.throws(()=>lib.save(app,actor,{daycare:'school',code:'D',field:'enabled',value:'true'}),/whether this option/);
 assert.throws(()=>lib.save(app,actor,{daycare:'school',code:'Z',field:'enabled',value:true}),/valid substitution/);
});
test('Excel dropdowns contain only enabled choices and expand the named range for eight options',async()=>{
 const xml=new TextDecoder().decode(await rosterExcel('School',[],{D:'Turkey Lunch'},[...substitutionCodes]).arrayBuffer());
 assert.ok(xml.includes('Options!$A$1:$A$10'));assert.ok(xml.includes('<t>Sub Turkey Lunch</t>'));assert.ok(xml.includes('<t>Sub G</t>'));
 const filtered=new TextDecoder().decode(await rosterExcel('School',[],{D:'Turkey Lunch'},['A','D']).arrayBuffer());
 const choices=filtered.match(/xl\/worksheets\/sheet2.xml(<worksheet[\s\S]+?<\/worksheet>)/)[1];
 assert.ok(filtered.includes('Options!$A$1:$A$4'));assert.ok(choices.includes('<t>Sub A</t>'));assert.ok(choices.includes('<t>Sub Turkey Lunch</t>'));assert.ok(!choices.includes('<t>Sub B</t>'));
});
