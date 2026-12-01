import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
function fixture(){
 const row=(id,data={},configured=true)=>({id,getString:key=>typeof data[key]==='object'?JSON.stringify(data[key]):String(data[key]??''),getBool:key=>Boolean(data[key]),collection:()=>({fields:{getByName:()=>configured?{}:null}})});
 const school=row('bf',{name:'Bergenfield',public_slug:'lightbridge-bergenfield',active:true,allow_substitutions:true,public_substitutions_enabled:true,sub_option_names:{A:'Tuesday'},sub_a_label:'Nuggets'});
 const room=row('room',{name:'Purple Cats',daycare:'bf',active:true});
 const kid=row('kid',{name:'Jane Elizabeth Doe',daycare:'bf',classroom:'room',active:true,service_days:['Tuesday','Wednesday'],note:'Private allergy notes',email:'private@example.test'});
 const sub=row('sub',{daycare:'bf',student:'kid',weekday:'Tuesday',recurring:true,code:'A',note:'Private medical info'});
 const records={classrooms:[room],students:[kid],substitutions:[sub]};
 const optionContext={module:{exports:{}}};vm.runInNewContext(fs.readFileSync(new URL('../pb_hooks/substitution-options.js',import.meta.url),'utf8'),optionContext);
 const app={findRecordsByFilter:type=>records[type]};const c={module:{exports:{}},__hooks:'hooks',require:path=>path.endsWith('substitution-options.js')?optionContext.module.exports:({nyDate:()=> '2026-12-01'})};vm.runInNewContext(fs.readFileSync(new URL('../pb_hooks/public-substitutions.js',import.meta.url),'utf8'),c);
 return {lib:c.module.exports,row,school,records,app};
}
test('public substitutions return only shortened names and current recurring assignments',()=>{
 const f=fixture();f.records.substitutions.push(f.row('duplicate',{daycare:'bf',student:'kid',weekday:'Tuesday',recurring:true,code:'A'}),f.row('oneoff',{daycare:'bf',student:'kid',weekday:'Wednesday',recurring:false,code:'V'}),f.row('crossschool',{daycare:'other',student:'kid',weekday:'Wednesday',recurring:true,code:'V'}),f.row('nonscheduled',{daycare:'bf',student:'kid',weekday:'Friday',recurring:true,code:'V'}));
 const data=JSON.parse(JSON.stringify(f.lib.build(f.app,f.school)));
 assert.deepEqual(data.days.map(d=>d.day),['Monday','Tuesday','Wednesday','Thursday','Friday']);
 assert.deepEqual(data.days[1].entries,[{student:'Jane D.',substitution:'Tuesday'}]);
 assert.equal(data.days.reduce((n,d)=>n+d.entries.length,0),1);
 assert.deepEqual(data.legend[0],{label:'Tuesday',description:'Nuggets'});
 assert.ok(!JSON.stringify(data).includes('Purple Cats'));assert.ok(!JSON.stringify(data).includes('classroom'));assert.ok(!JSON.stringify(data).includes('Elizabeth'));assert.ok(!JSON.stringify(data).includes('medical'));assert.ok(!JSON.stringify(data).includes('private@'));assert.ok(!JSON.stringify(data).includes('"id"'));
});
test('archived, departed and cross-school students and classrooms stay private',()=>{
 const f=fixture();for(const [id,overrides]of [['archived',{active:false}],['departed',{last_lunch_date:'2026-11-30'}],['other',{daycare:'other'}],['unassigned',{classroom:'unknown'}]]){
  f.records.students.push(f.row(id,{name:'Hidden Person',daycare:'bf',classroom:'room',active:true,service_days:['Tuesday'],...overrides}));f.records.substitutions.push(f.row('sub-'+id,{daycare:'bf',student:id,weekday:'Tuesday',recurring:true,code:'A'}));
 }
 assert.equal(f.lib.build(f.app,f.school).days[1].entries.length,1);
 f.records.classrooms[0]=f.row('room',{name:'Private Other Room',daycare:'other',active:true});assert.equal(f.lib.build(f.app,f.school).days[1].entries.length,0);
});
test('visibility respects each school toggle and safely defaults Bergenfield only before migration',()=>{
 const f=fixture();const base={public_slug:'lightbridge-bergenfield',active:true,allow_substitutions:true};
 assert.equal(f.lib.enabled(f.row('bf',base,false)),true);
 assert.equal(f.lib.enabled(f.row('other',{...base,public_slug:'other-school'},false)),false);
 assert.equal(f.lib.enabled(f.row('bf',{...base,public_substitutions_enabled:false})),false);
 assert.equal(f.lib.enabled(f.row('other',{...base,public_slug:'other-school',public_substitutions_enabled:true})),true);
 for(const override of [{active:false},{allow_substitutions:false}])assert.equal(f.lib.enabled(f.row('bf',{...base,public_substitutions_enabled:true,...override})),false);
 assert.equal(f.lib.shortName('  Jane   Doe  '),'Jane D.');assert.equal(f.lib.shortName('RJ'),'RJ');
});
test('only active CLC superadmins may save public visibility; reject nonboolean settings before mutation',()=>{
 const f=fixture();const app={runInTransaction:()=>assert.fail('must reject before any write')};
 for(const actor of [null,f.row('u',{active:true,role:'daycare_admin'}),f.row('u',{active:false,role:'clc_admin'})])assert.throws(()=>f.lib.save(app,actor,{daycare:'bf',enabled:true}),/CLC admin/);
 assert.throws(()=>f.lib.save(app,f.row('u',{active:true,role:'clc_admin'}),{daycare:'bf',enabled:'true'}),/visibility setting/);
});
